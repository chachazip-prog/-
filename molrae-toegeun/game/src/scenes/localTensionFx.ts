import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DayEvent, DaySim } from '../core';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';

/**
 * T-288 로컬 긴장 ①② 연출(design/local-tension-spec.md §1·§2). 판정은 DaySim(core/day/localTension.ts), 여기는 그리기·소리만. 새 그림 0.
 * - ① 예고·화면 밖 복귀자 = 회색 가장자리 화살표(기존 edge_boss 프레임에 회색 칠, 걷는 동료와 같은 방식) + 발소리(볼륨 데이터, 좌우 패닝)
 * - ② 부르는 사람이 화면 밖이면 그쪽 가장자리 화살표 맥동 + 부름 문구 토스트, sfx_hey
 * 이 객체는 content.localTension이 있는 판에서만 만들어진다(꺼진 판 = 생성 안 함).
 */
const ARROW_MARGIN = 9;
const FOOT_GAP_SEC = 0.5;
const PULSE_HZ = 3; // 깜빡임 ≤ 3Hz(번쩍임 금지)
const ARROW_POOL = 4;

/** 복귀자 외형(배경 동료 그림 재사용, 회차마다 남녀 번갈아 = D-088) */
export const RETURNEE_SPRITES: readonly string[] = ['bg_b_f', 'bg_c_m', 'bg_a_f', 'bg_b_m'];

export class LocalTensionFx {
  private arrows: Phaser.GameObjects.Image[] = [];
  private t = 0;
  private footAt = 0;
  private footLeft = 0;

  constructor(scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: () => number,
    private readonly cameraLeft: () => number, private readonly cameraTop: () => number, private readonly toast: (text: string, sec?: number) => void) {
    for (let i = 0; i < ARROW_POOL; i++) this.arrows.push(scene.add.image(0, 0, ATLAS_KEY, 'edge_boss/down_2').setScrollFactor(0).setDepth(9000).setVisible(false));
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
      if (e.offscreen && w.callKey && str.has(w.callKey)) this.toast(str.t(w.callKey), w.tellSec + w.decideSec);
    }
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
    const sim = this.sim, rt = sim.localTension, def = sim.content.localTension;
    let n = 0;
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
    for (const a of this.arrows) a.destroy();
    this.arrows = [];
  }
}
