import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DayEvent, DaySim } from '../core';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY, spriteKeyFor } from '../render/sprites';
import { TILE } from '../render/tilemap';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';

/**
 * T-288 로컬 긴장 ①② 연출(design/local-tension-spec.md §1·§2). 판정은 DaySim(core/day/localTension.ts), 여기는 그리기·소리만. 새 그림 0.
 * - ① 예고·화면 밖 복귀자 = 회색 가장자리 화살표(기존 edge_boss 프레임에 회색 칠, 걷는 동료와 같은 방식) + 발소리(볼륨 데이터, 좌우 패닝)
 * - ② 부르는 사람이 화면 밖이면 그쪽 가장자리 화살표 맥동 + 부름 문구 토스트, sfx_hey
 * - ③ 스침(T-293): 표시 시간 0.6배 슬로(판정은 고정 스텝 그대로) + 줌 1.06(플레이어 기준, '동작 줄이기'면 끔) + 숨소리 페이드 인 + 머리 위 캡션
 *   T-295: 줌은 월드만. 줌 동안 UI 카메라(스크롤·줌 없음)를 하나 더 두고 화면 고정 객체(scrollFactor 0 = HUD·조작대·화살표)는 그 카메라로만 그림 → HUD 불변
 * - ④ 숨는 곳(T-295): 바닥 반짝임(fx/cover_glint 재사용) + 숨은 동안 플레이어 둘레 남은 시간 고리 + 확인 상사 '?'·전조음(sfx_senior_hmm)·들여다보기 전조음(sfx_footstep_stop),
 *   화면 밖 확인 상사 = 가장자리 화살표 + 발소리
 * T-302 2차 4종(기본 끔, 새 그림 0)
 * - ⑤ 소음 게이지: 의심 게이지 아래 2px 발자국 막대(경고 구간 2Hz 맥동) + 경고 중 걸으면 내 발소리(기존 발소리 ×warnFootVolumeMul)·듣는 상사 전조음
 * - ⑥ 엘리베이터 상사: 예고 동안 플레이어 위(문 창 너머) 검게 칠한 상사 그림 + 딩동, 문이 열리면 원래 그림. '계단'은 행동 버튼(DaySim.actionState)
 * - ⑦ 같이 퇴근: 말 걸기 예고 '…'(동료 머리 위). 가림은 판정과 같은 map.dyn으로 콘이 잘려 그려짐(GameScene conePolygon)
 * - ⑧ 절전: 어두운 구역 바닥 덮개(바닥 위·콘·인물·가구 아래 깊이 = 상사·콘은 원래 밝기), 1초 페이드(깜빡임 없음), 센서등 딸깍
 * 이 객체는 content.localTension이 있는 판에서만 만들어진다(꺼진 판 = 생성 안 함).
 */
const ARROW_MARGIN = 9;
const FOOT_GAP_SEC = 0.5;
const PULSE_HZ = 3; // 깜빡임 ≤ 3Hz(번쩍임 금지)
const ARROW_POOL = 4;
/** ④ 화면 밖 확인 상사 발소리(에셋 이름, [임시] 데이터에 키 없음 → 기존 발소리 재사용) */
const CHECK_FOOT_SFX = 'sfx_footsteps_1';
const CHECK_FOOT_VOL = 0.3;
/** ⑤ 경고 중 내 발소리(에셋·간격·기본 볼륨, [임시] 데이터에 키 없음 → 기존 발소리 재사용, 볼륨 = 기본 × warnFootVolumeMul) */
const MY_FOOT_SFX = 'sfx_footsteps_2';
const MY_FOOT_GAP_SEC = 0.35;
const MY_FOOT_BASE_VOL = 0.2;
/** ⑤ 막대 위치(HUD 의심 게이지 BAR_X와 같은 x, 의심·업무 막대 사이) */
const NOISE_BAR = { x: 52, y: 11, w: 60, h: 2 } as const;
/** ⑤ 막대 깊이: HUD 바탕(ui/hud.ts DEPTH 10000) 위, HUD 글자(10001~) 아래 */
const NOISE_DEPTH = 10000.5;
/** ⑧ 덮개 깊이: 바닥(−1000)·엄폐 표시(−950)·그림자(−900) 위, 시선 콘(−800)·인물·가구(y 정렬) 아래 */
const POWER_DEPTH = -850;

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
  /** T-304(BUG-064): 캡션 바탕(인물 그림 위에서도 읽히게, 토스트와 같은 흰 상자) */
  private captionBg: Phaser.GameObjects.Rectangle | null = null;
  private captionLeft = 0;
  private readonly reduceMotion: boolean;
  // ③ 줌 동안 UI 카메라(HUD 불변)
  private uiCam: Phaser.Cameras.Scene2D.Camera | null = null;
  // ④ 숨는 곳
  private hideGlints: Phaser.GameObjects.Sprite[] = [];
  private ring: Phaser.GameObjects.Graphics | null = null;
  private qMark: UIText | null = null;
  private checkFootAt = 0;
  // T-302 ⑤⑥⑦⑧
  private noiseBar: Phaser.GameObjects.Graphics | null = null;
  private myFootAt = 0;
  private powerG: Phaser.GameObjects.Graphics | null = null;
  private powerLv: number[] = [];
  private elevSprite: Phaser.GameObjects.Sprite | null = null;
  private dots: UIText | null = null;
  private dotsLeft = 0;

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
    const lt = sim.content.localTension;
    if (lt?.noiseGauge) this.noiseBar = scene.add.graphics().setScrollFactor(0).setDepth(NOISE_DEPTH);
    if (lt?.powerSave) { this.powerG = scene.add.graphics().setDepth(POWER_DEPTH); this.powerLv = lt.powerSave.zones.map(() => 0); }
    if (lt?.elevatorBoss) {
      const a = lt.elevatorBoss.actor, info = sim.content.actors[a];
      const has = (f: string) => scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has(f);
      const base = spriteKeyFor(a, info?.spriteKey, info?.spriteVariant, has);
      this.elevSprite = scene.add.sprite(0, 0, ATLAS_KEY, has(`${base}/idle_down`) ? `${base}/idle_down` : undefined).setOrigin(0.5, 1).setDepth(7990).setVisible(false);
    }
    if (lt?.coWalk) this.dots = addPixelText(scene, 0, 0, '…', { role: 'body', color: color('outline') }).setDepth(8001).setVisible(false);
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
    } else if (e.type === 'noise' && e.stage === 'hear' && lt.noiseGauge) {
      const n = lt.noiseGauge;
      if (n.tellSfx && audio.knows(n.tellSfx)) audio.sfxFade(n.tellSfx, Math.min(lt.fairness.maxSfxVolume, 0.45), lt.fairness.minSfxFadeInSec);
    } else if (e.type === 'elevBoss' && e.stage === 'tell' && lt.elevatorBoss) {
      const eb = lt.elevatorBoss;
      if (eb.tellSfx && audio.knows(eb.tellSfx)) audio.sfxFade(eb.tellSfx, Math.min(lt.fairness.maxSfxVolume, 0.45), lt.fairness.minSfxFadeInSec);
    } else if (e.type === 'power' && e.stage === 'sensorOn' && lt.powerSave) {
      const ps = lt.powerSave;
      if (ps.sensorSfx && audio.knows(ps.sensorSfx)) audio.sfxFade(ps.sensorSfx, Math.min(lt.fairness.maxSfxVolume, 0.4), lt.fairness.minSfxFadeInSec);
    } else if (e.type === 'coWalk' && e.stage === 'chatWarn' && lt.coWalk) {
      this.dotsLeft = lt.coWalk.chatWarnSec;
    } else if (e.type === 'graze' && lt.graze) {
      const g = lt.graze;
      this.slowLeft = g.slowMoSec;
      if (!(g.respectReduceMotion && this.reduceMotion) && g.zoomScale > 1) this.zoomAge = 0;
      // 숨소리: sfx_breath_hold가 매니페스트에 있으면 그것(사양 §3 '생기면 교체'), 없으면 데이터 sfx
      const sfx = audio.knows('sfx_breath_hold') ? 'sfx_breath_hold' : g.breathSfx;
      audio.sfxFade(sfx, g.breathVolume, g.breathFadeInSec);
      // 무음 짝(visualCues.alwaysOn): 머리 위 캡션
      if (g.captionKey && str.has(g.captionKey)) {
        if (!this.caption) {
          this.captionBg = this.scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setDepth(7999).setVisible(false);
          this.caption = addPixelText(this.scene, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(8000);
        }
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
      if (this.captionBg) { this.captionBg.setVisible(this.caption.visible); if (this.caption.visible) fitPanel(this.captionBg, this.caption, 3, 2); }
    }
    const sim = this.sim, rt = sim.localTension, def = sim.content.localTension;
    let n = 0;
    if (rt && def) this.sync2(dt, overlayOn);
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

  /** T-302 ⑤⑥⑦⑧ 그리기 */
  private sync2(dt: number, overlayOn: boolean): void {
    const sim = this.sim, rt = sim.localTension!, def = sim.content.localTension!;
    // ⑤ 소음 막대
    const nl = rt.noiseLevel;
    if (this.noiseBar) {
      const g = this.noiseBar;
      g.clear();
      if (nl !== null && !overlayOn && (sim.phase === 'day' || sim.phase === 'leave')) {
        const warn = rt.noiseWarn;
        const on = !warn || Math.floor(this.t * 2 * 2) % 2 === 0; // 2Hz 맥동
        g.fillStyle(color('light'), 1).fillRect(NOISE_BAR.x, NOISE_BAR.y, NOISE_BAR.w, NOISE_BAR.h);
        g.fillStyle(color(warn ? 'point' : 'mid'), on ? 1 : 0.45).fillRect(NOISE_BAR.x, NOISE_BAR.y, Math.round(NOISE_BAR.w * nl), NOISE_BAR.h);
        // 경고 중 걸으면 내 발소리를 키움(멈추면 걸리지 않는다는 신호)
        this.myFootAt -= dt;
        if (warn && sim.floor.player.mode === 'moving' && this.myFootAt <= 0 && audio.knows(MY_FOOT_SFX)) {
          audio.sfx(MY_FOOT_SFX, Math.min(def.fairness.maxSfxVolume, MY_FOOT_BASE_VOL * (def.noiseGauge?.warnFootVolumeMul ?? 1)));
          this.myFootAt = MY_FOOT_GAP_SEC;
        }
      }
    }
    // ⑧ 절전 덮개(바닥만, 1초 페이드)
    const ps = def.powerSave, pv = rt.powerView;
    if (this.powerG && ps) {
      const g = this.powerG;
      g.clear();
      for (let z = 0; z < ps.zones.length; z++) {
        const target = pv && (pv.sensorLeft[z] ?? 0) <= 0 ? 1 : 0;
        const lv = this.powerLv[z] ?? 0, step = dt / Math.max(0.1, ps.fadeSec);
        const next = lv + Phaser.Math.Clamp(target - lv, -step, step);
        this.powerLv[z] = next;
        if (next <= 0.001) continue;
        g.fillStyle(color('outline'), ps.dimAlpha * next);
        for (const t of ps.zones[z]!.tiles) g.fillRect(this.offsetX() + t.x * TILE, t.y * TILE, TILE, TILE);
      }
    }
    // ⑥ 엘리베이터 상사: 예고 = 문 창 너머 검은 그림, 위장·동승 = 원래 그림, 계단 = 없음
    const ev = rt.elevView;
    if (this.elevSprite) {
      const p = this.playerPos();
      const show = !!ev && ev.stage !== 'stairs' && !overlayOn;
      this.elevSprite.setVisible(show);
      if (show && ev) {
        this.elevSprite.setPosition(Math.round(p.x), Math.round(p.y) - TILE);
        if (ev.stage === 'tell') this.elevSprite.setTintFill(color('outline')).setAlpha(Math.min(0.85, 0.3 + ev.age / Math.max(0.1, ev.tellSec)));
        else this.elevSprite.clearTint().setAlpha(1);
      }
    }
    // ⑦ 말 걸기 예고 '…'
    if (this.dots) {
      if (this.dotsLeft > 0) this.dotsLeft -= dt;
      const cv = rt.coWalkView;
      const show = !!cv && this.dotsLeft > 0 && !overlayOn && sim.floor.isOnScreen(cv.npc);
      this.dots.setVisible(show);
      if (show && cv) placeText(this.dots, this.offsetX() + cv.npc.x * TILE, cv.npc.y * TILE - 26, 0.5, 1);
    }
  }

  /** BUG-064: 말풍선 겹침 정리용(GameScene). 지금 보이는 캡션 */
  get captionText(): UIText | null { return this.caption && this.caption.visible ? this.caption : null; }
  get captionPanel(): Phaser.GameObjects.Rectangle | null { return this.captionBg; }

  destroy(): void {
    this.noiseBar?.destroy(); this.noiseBar = null;
    this.powerG?.destroy(); this.powerG = null;
    this.elevSprite?.destroy(); this.elevSprite = null;
    this.dots?.destroy(); this.dots = null;
    if (this.zoomAge >= 0) { this.scene.cameras.main.setZoom(1); this.scene.cameras.main.setOrigin(0.5, 0.5); }
    this.joinUi();
    for (const g of this.hideGlints) g.destroy();
    this.hideGlints = [];
    this.ring?.destroy(); this.ring = null;
    this.qMark?.destroy(); this.qMark = null;
    this.caption?.destroy();
    this.captionBg?.destroy();
    for (const a of this.arrows) a.destroy();
    this.arrows = [];
  }
}
