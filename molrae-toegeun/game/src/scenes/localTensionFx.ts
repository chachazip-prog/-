import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DayEvent, DaySim } from '../core';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';

/**
 * T-288 로컬 긴장 ①② 연출(design/local-tension-spec.md §1·§2). 판정은 DaySim(core/day/localTension.ts), 여기는 그리기·소리만. 새 그림 0.
 * - ① 예고·화면 밖 복귀자 = 회색 가장자리 화살표(기존 edge_boss 프레임에 회색 칠, 걷는 동료와 같은 방식) + 발소리(볼륨 데이터, 좌우 패닝)
 * - ② 부르는 사람이 화면 밖이면 그쪽 가장자리 화살표 맥동 + 부름 문구 토스트, sfx_hey
 * - ③ 스침(T-293): 표시 시간 0.6배 슬로(판정은 고정 스텝 그대로) + 줌 1.06(플레이어 기준, '동작 줄이기'면 끔) + 숨소리 페이드 인 + 머리 위 캡션
 *   T-295: 줌은 월드만. 줌 동안 UI 카메라(스크롤·줌 없음)를 하나 더 두고 화면 고정 객체(scrollFactor 0 = HUD·조작대·화살표)는 그 카메라로만 그림 → HUD 불변
 * - ④ 숨는 곳(T-295): 바닥 반짝임(fx/cover_glint 재사용) + 숨은 동안 플레이어 둘레 남은 시간 고리 + 확인 상사 '?'·전조음(sfx_senior_hmm)·들여다보기 전조음(sfx_footstep_stop),
 *   화면 밖 확인 상사 = 가장자리 화살표 + 발소리
 * 이 객체는 content.localTension이 있는 판에서만 만들어진다(꺼진 판 = 생성 안 함).
 */
const ARROW_MARGIN = 9;
const FOOT_GAP_SEC = 0.5;
const PULSE_HZ = 3; // 깜빡임 ≤ 3Hz(번쩍임 금지)
const ARROW_POOL = 4;
/** ④ 화면 밖 확인 상사 발소리(에셋 이름, [임시] 데이터에 키 없음 → 기존 발소리 재사용) */
const CHECK_FOOT_SFX = 'sfx_footsteps_1';
const CHECK_FOOT_VOL = 0.3;

/** 복귀자 외형(배경 동료 그림 재사용, 회차마다 남녀 번갈아 = D-088) */
export const RETURNEE_SPRITES: readonly string[] = ['bg_b_f', 'bg_c_m', 'bg_a_f', 'bg_b_m'];

export class LocalTensionFx {
  private arrows: Phaser.GameObjects.Image[] = [];
  private t = 0;
  private footAt = 0;
  private footLeft = 0;
  // ③ 스침
  private slowLeft = 0;
  private zoomAge = -1;
  private caption: UIText | null = null;
  private captionLeft = 0;
  private readonly reduceMotion: boolean;
  // ③ 줌 동안 UI 카메라(HUD 불변)
  private uiCam: Phaser.Cameras.Scene2D.Camera | null = null;
  // ④ 숨는 곳
  private hideGlints: Phaser.GameObjects.Sprite[] = [];
  private ring: Phaser.GameObjects.Graphics | null = null;
  private qMark: UIText | null = null;
  private checkFootAt = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: () => number,
    private readonly cameraLeft: () => number, private readonly cameraTop: () => number, private readonly toast: (text: string, sec?: number) => void,
    private readonly playerPos: () => { x: number; y: number }) {
    let rm = false;
    try { rm = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { rm = false; }
    this.reduceMotion = rm;
    for (let i = 0; i < ARROW_POOL; i++) this.arrows.push(scene.add.image(0, 0, ATLAS_KEY, 'edge_boss/down_2').setScrollFactor(0).setDepth(9000).setVisible(false));
    const hd = sim.content.localTension?.hide;
    if (hd) {
      const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
      for (const sp of hd.spots) {
        const g = scene.add.sprite(offsetX() + sp.tile.x * TILE + TILE / 2, sp.tile.y * TILE + TILE / 2, ATLAS_KEY, tex?.has('fx/cover_glint_0') ? 'fx/cover_glint_0' : undefined).setDepth(sp.tile.y * TILE + 1);
        if (scene.anims.exists('fx/cover_glint')) g.play({ key: 'fx/cover_glint', startFrame: (sp.tile.x + sp.tile.y + 2) % 4 });
        this.hideGlints.push(g);
      }
      this.ring = scene.add.graphics().setDepth(8500);
      this.qMark = addPixelText(scene, 0, 0, '?', { role: 'body', color: color('point') }).setDepth(8001).setVisible(false);
    }
  }

  onDayEvent(e: DayEvent): void {
    const lt = this.sim.content.localTension;
    if (!lt) return;
    const str = getStrings();
    if (e.type === 'overtime' && e.stage === 'announce' && lt.overtimeReturn) {
      // 예고 1.0초 동안 발소리(생성 순간까지)
      this.footLeft = lt.overtimeReturn.announceSec;
      this.footAt = 0;
    } else if (e.type === 'waitCall' && e.stage === 'call' && lt.waitCall) {
      const w = lt.waitCall;
      if (audio.knows(w.tellSfx)) audio.sfx(w.tellSfx, Math.min(lt.fairness.maxSfxVolume, 0.5));
      const ck = e.again ? w.int01.recentCallKey : w.callKey;
      if (e.offscreen && ck && str.has(ck)) this.toast(str.t(ck), w.tellSec + w.decideSec);
    } else if (e.type === 'hideCheck' && lt.hide) {
      const c = lt.hide.check, vmax = lt.fairness.maxSfxVolume;
      if (e.stage === 'tell' && c.tellSfx && audio.knows(c.tellSfx)) audio.sfxFade(c.tellSfx, Math.min(vmax, 0.45), lt.fairness.minSfxFadeInSec);
      if (e.stage === 'peekTell' && c.peekTellSfx && audio.knows(c.peekTellSfx)) audio.sfxFade(c.peekTellSfx, Math.min(vmax, 0.45), lt.fairness.minSfxFadeInSec);
      if (e.stage === 'walk') this.checkFootAt = 0;
    } else if (e.type === 'graze' && lt.graze) {
      const g = lt.graze;
      this.slowLeft = g.slowMoSec;
      if (!(g.respectReduceMotion && this.reduceMotion) && g.zoomScale > 1) this.zoomAge = 0;
      // 숨소리: sfx_breath_hold가 매니페스트에 있으면 그것(사양 §3 '생기면 교체'), 없으면 데이터 sfx
      const sfx = audio.knows('sfx_breath_hold') ? 'sfx_breath_hold' : g.breathSfx;
      audio.sfxFade(sfx, g.breathVolume, g.breathFadeInSec);
      // 무음 짝(visualCues.alwaysOn): 머리 위 캡션
      if (g.captionKey && str.has(g.captionKey)) {
        if (!this.caption) this.caption = addPixelText(this.scene, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(8000);
        setPixelText(this.caption, str.t(g.captionKey));
        this.captionLeft = g.captionSec;
      }
    }
  }

  /** ③ 표시 시간 배율(슬로). 씬이 sim.timeScale·fun.timeScale과 작은 쪽을 쓴다. 판정 무관 */
  get timeScale(): number {
    const g = this.sim.content.localTension?.graze;
    return g && this.slowLeft > 0 ? g.slowMoScale : 1;
  }

  /** ③ 줌(들어가기 → 슬로 동안 유지 → 나오기). 플레이어 화면 위치를 줌 원점으로 */
  private zoomStep(dt: number): void {
    const g = this.sim.content.localTension?.graze;
    const cam = this.scene.cameras.main;
    if (!g || this.zoomAge < 0) return;
    this.zoomAge += dt;
    const a = this.zoomAge, hold = Math.max(g.zoomInSec, g.slowMoSec);
    let z: number;
    if (a < g.zoomInSec) z = 1 + (g.zoomScale - 1) * (a / g.zoomInSec);
    else if (a < hold) z = g.zoomScale;
    else if (a < hold + g.zoomOutSec) z = g.zoomScale - (g.zoomScale - 1) * ((a - hold) / g.zoomOutSec);
    else { z = 1; this.zoomAge = -1; }
    const p = this.playerPos();
    cam.setOrigin(Phaser.Math.Clamp((p.x - cam.scrollX) / cam.width, 0, 1), Phaser.Math.Clamp((p.y - cam.scrollY) / cam.height, 0, 1));
    if (z !== 1) this.splitUi(); // 줌 전에 화면 고정 객체를 UI 카메라로
    cam.setZoom(z);
    if (z === 1) { cam.setOrigin(0.5, 0.5); this.joinUi(); }
  }

  /** 줌 동안: 화면 고정(scrollFactor 0) 객체 = UI 카메라만, 나머지 = 메인 카메라만. 매 프레임 다시 나눔(줌 중 새로 생긴 객체 포함) */
  private splitUi(): void {
    const sc = this.scene, main = sc.cameras.main;
    if (!this.uiCam) this.uiCam = sc.cameras.add(main.x, main.y, main.width, main.height, false, 'lt_ui').setScroll(0, 0);
    const ui = this.uiCam;
    for (const o of sc.children.list) {
      const sf = o as unknown as { scrollFactorX?: number; scrollFactorY?: number; cameraFilter: number };
      const fixed = sf.scrollFactorX === 0 && sf.scrollFactorY === 0;
      sf.cameraFilter = (sf.cameraFilter & ~(main.id | ui.id)) | (fixed ? main.id : ui.id);
    }
  }

  /** 줌 끝: UI 카메라 제거, 필터 원래대로(메인 카메라 하나) */
  private joinUi(): void {
    const ui = this.uiCam;
    if (!ui) return;
    const main = this.scene.cameras.main;
    for (const o of this.scene.children.list) {
      const sf = o as unknown as { cameraFilter: number };
      sf.cameraFilter &= ~(main.id | ui.id);
    }
    this.scene.cameras.remove(ui, true);
    this.uiCam = null;
  }

  /** 화면 좌표(가장자리) 화살표: 위·아래(가로 스크롤 층은 좌우도) */
  private placeArrow(i: number, wx: number, wy: number, alpha: number): boolean {
    const ar = this.arrows[i];
    const cam = this.sim.floor.camera;
    if (!ar || !cam) return false;
    ar.setTint(color('mid')).setAlpha(alpha);
    if (cam.scrollsHorizontally && wy >= cam.visibleTop && wy <= cam.visibleBottom) {
      const right = wx > cam.visibleRight;
      const dist = right ? wx - cam.visibleRight : cam.visibleLeft - wx;
      ar.setFrame(`edge_boss/down_${dist < 3 ? 3 : dist < 7 ? 2 : 1}`).setAngle(right ? -90 : 90).setVisible(true)
        .setPosition(right ? LOGICAL_WIDTH - ARROW_MARGIN : ARROW_MARGIN,
          Math.round(Phaser.Math.Clamp(wy * TILE - this.cameraTop(), HUD_TOP_PX + ARROW_MARGIN, LOGICAL_HEIGHT - deckBottomPx() - ARROW_MARGIN)));
      return true;
    }
    const above = wy < cam.visibleTop;
    const edge = above ? cam.visibleTop - wy : wy - cam.visibleBottom;
    const sx = this.offsetX() + wx * TILE - this.cameraLeft();
    ar.setFrame(`edge_boss/down_${edge < 3 ? 3 : edge < 7 ? 2 : 1}`).setAngle(above ? 180 : 0).setVisible(true)
      .setPosition(Math.round(Phaser.Math.Clamp(sx, ARROW_MARGIN, LOGICAL_WIDTH - ARROW_MARGIN)), above ? HUD_TOP_PX + ARROW_MARGIN : LOGICAL_HEIGHT - deckBottomPx() - ARROW_MARGIN);
    return true;
  }

  sync(dt: number, overlayOn: boolean): void {
    this.t += dt;
    if (this.slowLeft > 0) this.slowLeft = Math.max(0, this.slowLeft - dt);
    this.zoomStep(dt);
    if (this.caption) {
      this.captionLeft -= dt;
      const p = this.playerPos();
      this.caption.setVisible(this.captionLeft > 0 && !overlayOn);
      if (this.captionLeft > 0) placeText(this.caption, p.x, p.y - 38, 0.5, 1); // 기존 머리 위 표식·반응 문구(약 −24px) 위
    }
    const sim = this.sim, rt = sim.localTension, def = sim.content.localTension;
    let n = 0;
    // ④ 숨는 곳·고리·확인 상사
    if (rt && def?.hide) {
      const hv = rt.hideView, cv = rt.checkView;
      const p = this.playerPos();
      this.ring?.clear();
      if (hv && def.hide.ui.timerRing && !overlayOn && this.ring) {
        const k = Math.min(1, hv.sec / Math.max(0.1, hv.maxSec));
        const warn = hv.sec >= def.hide.stuffyWarnSec;
        const a0 = -Math.PI / 2;
        this.ring.lineStyle(2, color('light'), 0.7).beginPath().arc(Math.round(p.x), Math.round(p.y) - 10, 9, a0, a0 + Math.PI * 2 * (1 - k), false).strokePath();
        this.ring.lineStyle(2, color(warn ? 'point' : 'cool'), 0.9).beginPath().arc(Math.round(p.x), Math.round(p.y) - 10, 9, a0 + Math.PI * 2 * (1 - k), a0 + Math.PI * 2, false).strokePath();
      }
      const showQ = !!cv && (cv.stage === 'tell' || cv.stage === 'wait') && !overlayOn && sim.floor.isOnScreen(cv.npc);
      if (this.qMark) {
        this.qMark.setVisible(showQ);
        if (showQ && cv) placeText(this.qMark, this.offsetX() + cv.npc.x * TILE, cv.npc.y * TILE - 26, 0.5, 1);
      }
      // 화면 밖 확인 상사: 가장자리 화살표(맥동) + 걷는 동안 발소리
      const off = rt.checkArrow();
      if (off && !overlayOn) {
        const on = Math.floor(this.t * PULSE_HZ * 2) % 2 === 0;
        if (this.placeArrow(n, off.x, off.y, on ? 1 : 0.6)) n++;
        this.checkFootAt -= dt;
        if (cv?.moving && this.checkFootAt <= 0 && audio.knows(CHECK_FOOT_SFX)) {
          const w = sim.floor.map.width;
          audio.sfx(CHECK_FOOT_SFX, Math.min(def.fairness.maxSfxVolume, CHECK_FOOT_VOL), Phaser.Math.Clamp((off.x / Math.max(1, w)) * 2 - 1, -1, 1) * 0.8);
          this.checkFootAt = FOOT_GAP_SEC;
        }
      }
    }
    if (rt && def && !overlayOn && (sim.phase === 'leave')) {
      const cam = sim.floor.camera;
      // ① 회색 화살표
      for (const a of rt.arrows()) {
        if (n >= this.arrows.length) break;
        if (cam && !cam.isOnScreen(a.y, a.x) && this.placeArrow(n, a.x, a.y, 1)) n++;
      }
      // ② 부르는 사람이 화면 밖: 맥동 화살표
      const wv = rt.waitView;
      if (wv && (wv.stage === 'tell' || wv.stage === 'decide') && !sim.floor.isOnScreen(wv.npc) && n < this.arrows.length) {
        const on = Math.floor(this.t * PULSE_HZ * 2) % 2 === 0;
        if (this.placeArrow(n, wv.npc.x, wv.npc.y, on ? 1 : 0.45)) n++;
      }
      // ① 발소리(예고 중): 좌우 패닝 = 입구 x 기준
      const ot = def.overtimeReturn;
      if (ot && this.footLeft > 0) {
        this.footLeft -= dt;
        this.footAt -= dt;
        const first = rt.arrows().find((a) => a.npc === null);
        if (this.footAt <= 0 && first && audio.knows(ot.footSfx)) {
          const w = sim.floor.map.width;
          audio.sfx(ot.footSfx, ot.footVolume, ot.footPan ? Phaser.Math.Clamp((first.x / Math.max(1, w)) * 2 - 1, -1, 1) * 0.8 : 0);
          this.footAt = FOOT_GAP_SEC;
        }
      }
    } else this.footLeft = 0;
    for (let k = n; k < this.arrows.length; k++) this.arrows[k]!.setVisible(false);
  }

  destroy(): void {
    if (this.zoomAge >= 0) { this.scene.cameras.main.setZoom(1); this.scene.cameras.main.setOrigin(0.5, 0.5); }
    this.joinUi();
    for (const g of this.hideGlints) g.destroy();
    this.hideGlints = [];
    this.ring?.destroy(); this.ring = null;
    this.qMark?.destroy(); this.qMark = null;
    this.caption?.destroy();
    for (const a of this.arrows) a.destroy();
    this.arrows = [];
  }
}
