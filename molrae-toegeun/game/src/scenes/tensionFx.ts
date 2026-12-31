import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DayEvent, DaySim, PatrolNpc } from '../core';
import { findPath } from '../core/pathfinding';
import { tileOf } from '../core/grid';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, topLinePx } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { spriteLift } from '../render/charMetrics';

/**
 * T-228 긴장 요소 연출(design/tension-spec.md). 판정은 DaySim, 여기는 그리기·소리만(새 그림 0).
 * - §1 고자질: 벌떡 '!' + sfx_gasp, 보고 지점까지 점선 경로·남은 거리 바
 * - §2 찍힘: 팀장 머리 위 ui/suspect, HUD '찍힘' 배지, 진입·풀림 한 줄
 * - §3 엘리베이터: 출발 카운트다운(경고 구간 깜빡임 ≤ 3Hz), 탐·놓침 소리·문구
 * - §4 심장(의심 단계 bpm, 전조 소리 중 건너뜀) + 비네트 맥동(소리 꺼도 보임), 화면 밖 위협 발소리(거리 볼륨·좌우 패닝)
 * [임시] 문구 키가 없으면 개발 대체 문구(기획 문구·컴플라이언스 검수 대기)
 */
const SNITCH_TELL_MARK_SEC = 0.6;
const FOOT_GAP_SEC = 0.5;
const FOOT_RECALC_SEC = 0.2;
const VIGNETTE_SEC = 0.3;
const HEART_VOL: readonly [number, number] = [0.35, 0.5];

export class TensionFx {
  private g: Phaser.GameObjects.Graphics;
  private ui: Phaser.GameObjects.Graphics;
  private badge: UIText | null = null;
  private countdown: UIText | null = null;
  private countdownOn = false;
  private leadIcon: Phaser.GameObjects.Image | null = null;
  private snitchMark: { npc: string; left: number; img: Phaser.GameObjects.Image } | null = null;
  private t = 0;
  private beatAt = 0;
  private pulse = 0;
  private footAt = 0;
  private footCalcAt = -1;
  private foot: { vol: number; pan: number; idx: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: () => number,
    private readonly cameraLeft: () => number, private readonly toast: (text: string, sec?: number) => void,
    /** T-307(BUG-064): 상단 안내 상자 바닥(화면 px, 없으면 null). 떠 있으면 찍힘 배지·카운트다운 띠를 그 아래로 */
    private readonly hintBottom: () => number | null = () => null) {
    this.g = scene.add.graphics().setDepth(4.5);
    this.ui = scene.add.graphics().setScrollFactor(0).setDepth(11500); // 안내 상자보다 위, 오버레이(12000)보다 아래
  }

  /** 상단 한 줄 표시(찍힘 배지·카운트다운 띠) 세로 중심: 평소 HUD 바로 아래, 안내 상자가 떠 있으면 그 아래(상자 테두리 4px + 여백) */
  private topRowY(): number {
    const base = topLinePx() + 10;
    const hb = this.hintBottom();
    return hb !== null && hb + 10 > base ? Math.ceil(hb) + 10 : base;
  }

  /** T-351: 상단 줄(찍힘 배지·카운트다운 띠)이 떠 있으면 그 아랫변(화면 px), 없으면 null. 머리 위 코멘트가 피해 감 */
  topRowBottomPx(): number | null {
    let b: number | null = null;
    // 카운트다운은 깜빡여도(보임 꺼짐) 자리를 계속 잡는다(코멘트가 들썩이지 않게)
    for (const [o, on] of [[this.badge, !!this.badge?.visible], [this.countdown, this.countdownOn]] as const) if (o && on) b = Math.max(b ?? 0, o.getBounds().bottom + 2);
    return b;
  }

  private line(key: string | null | undefined, fallback: string, vars: Record<string, string | number> = {}): string {
    const str = getStrings();
    return key && str.has(key) ? str.t(key, { name: str.t('ui.player_default_name'), ...vars }) : fallback;
  }

  onDayEvent(e: DayEvent): void {
    const f = this.sim.content.fun;
    if (!f) return;
    if (e.type === 'tattle' && e.stage === 'tell') {
      sfx('sfx_gasp');
      this.snitchMark?.img.destroy();
      this.snitchMark = { npc: e.npc, left: SNITCH_TELL_MARK_SEC, img: this.scene.add.image(0, 0, ATLAS_KEY, 'ui/alert').setOrigin(0.5, 1).setDepth(5000 + 5) };
    } else if (e.type === 'marked' && f.marked) {
      if (e.stage === 'enter') { sfx(f.marked.sfxEnter); this.toast(this.line(f.marked.enterLineKey, '팀장님이 나를 눈여겨보기 시작했다…'), 1.4); }
      else this.toast(this.line(f.marked.leaveLineKey, '휴, 관심이 좀 식었다'), 1.2);
    } else if (e.type === 'rush' && f.elevatorRush) {
      const er = f.elevatorRush;
      if (e.stage === 'caught') { sfx(er.caughtSfx, 'sfx_elevator_ding'); this.toast(this.line(er.caughtLineKey, '탔다!'), 1.0); }
      else if (e.stage === 'missed') this.toast('엘리베이터를 놓쳤다…', 1.2);
      else if (e.stage === 'leadTell') sfx(er.leadTellSfx, 'sfx_footsteps_1');
      else if (e.stage === 'lead') this.toast(this.line(er.missedLineKey, '"같이 내려가요~"'), 1.6);
    }
  }

  sync(dt: number, overlayOn: boolean, npcSprite: (npc: PatrolNpc) => Phaser.GameObjects.Sprite | undefined): void {
    this.t += dt;
    const sim = this.sim, f = sim.content.fun, floor = sim.floor;
    const g = this.g, ui = this.ui;
    g.clear(); ui.clear();
    if (!f) return;
    const playing = (sim.phase === 'day' || sim.phase === 'leave') && !overlayOn;
    const ox = this.offsetX();
    // §1 고자질
    if (this.snitchMark) {
      const m = this.snitchMark;
      m.left -= dt;
      const npc = floor.findNpc((n) => n.def.id === m.npc);
      const sp = npc ? npcSprite(npc) : undefined;
      if (m.left <= 0 || !sp) { m.img.destroy(); this.snitchMark = null; }
      else m.img.setPosition(sp.x, sp.y - 21 - spriteLift(sp)).setVisible(Math.floor(this.t / 0.1) % 2 === 0);
    }
    const tv = f.tattle ? sim.tattleView : null;
    if (tv && playing) {
      const npc = floor.findNpc((n) => n.def.id === tv.npc);
      const sp = npc ? npcSprite(npc) : undefined;
      if (npc && f.tattle!.showPath) {
        const path = findPath(floor.map, tileOf(npc.pos), tv.goal) ?? [];
        g.fillStyle(color('point'), 0.85);
        path.forEach((p, i) => { if (i % 2 === (Math.floor(this.t / 0.15) % 2)) g.fillRect(ox + p.x * TILE + 7, p.y * TILE + 7, 2, 2); });
      }
      if (sp && f.tattle!.remainingBar) {
        const w = 16, k = Math.max(0, Math.min(1, tv.left / tv.total));
        g.fillStyle(color('dark'), 0.8).fillRect(Math.round(sp.x) - w / 2, Math.round(sp.y) - 26 - spriteLift(sp), w, 3);
        g.fillStyle(color('point'), 1).fillRect(Math.round(sp.x) - w / 2, Math.round(sp.y) - 26 - spriteLift(sp), Math.round(w * k), 3);
      }
    }
    // §2 찍힘
    const mk = f.marked && sim.markedOn && playing;
    if (mk) {
      if (!this.badge) {
        this.badge = addPixelText(this.scene, 0, 0, this.line(f.marked!.hudBadgeKey, '찍힘'), { role: 'label', color: color('white') }).setScrollFactor(0).setDepth(11501);
      }
      placeText(this.badge, 6, this.topRowY(), 0, 0.5);
      const b = this.badge.getBounds();
      ui.fillStyle(color('point'), 0.9).fillRect(Math.floor(b.left) - 3, Math.floor(b.top) - 2, Math.ceil(b.width) + 6, Math.ceil(b.height) + 4);
      this.badge.setVisible(true);
      const lead = floor.findNpc((n) => n.def.actorId === 'team_lead');
      const sp = lead ? npcSprite(lead) : undefined;
      if (sp && sp.visible && this.scene.textures.get(ATLAS_KEY).has(f.marked!.leadIcon)) {
        if (!this.leadIcon) this.leadIcon = this.scene.add.image(0, 0, ATLAS_KEY, f.marked!.leadIcon).setOrigin(0.5, 1).setDepth(5000 + 4);
        // 기존 머리 위 표식(전조 '!')과 겹치지 않게 그 위에
        this.leadIcon.setVisible(true).setPosition(sp.x, sp.y - 33 - spriteLift(sp)).setAlpha(0.85);
      } else this.leadIcon?.setVisible(false);
    } else { this.badge?.setVisible(false); this.leadIcon?.setVisible(false); }
    // §3 엘리베이터 카운트다운
    const er = f.elevatorRush;
    const left = er ? sim.elevatorRushLeft : null;
    if (er && left !== null && playing) {
      const n = Math.max(0, Math.ceil(left));
      const txt = left > 0 ? this.line(er.countdownKey, `엘리베이터 ${n}초`, { sec: n, n }) : '엘리베이터 출발…';
      if (!this.countdown) this.countdown = addPixelText(this.scene, 0, 0, txt, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(11501);
      else setPixelText(this.countdown, txt);
      placeText(this.countdown, LOGICAL_WIDTH / 2, this.topRowY(), 0.5, 0.5);
      const warn = left < er.warnUnderSec;
      const on = !warn || Math.floor(this.t * er.blinkHz * 2) % 2 === 0;
      const b = this.countdown.getBounds();
      ui.fillStyle(warn ? color('point2') : color('white'), 1).fillRect(Math.floor(b.left) - 3, Math.floor(b.top) - 2, Math.ceil(b.width) + 6, Math.ceil(b.height) + 4)
        .lineStyle(1, color('dark'), 1).strokeRect(Math.floor(b.left) - 3, Math.floor(b.top) - 2, Math.ceil(b.width) + 6, Math.ceil(b.height) + 4);
      this.countdown.setVisible(on);
      this.countdownOn = true;
      if (!on) ui.clear();
    } else { this.countdown?.setVisible(false); this.countdownOn = false; }
    // §4 심장 + 비네트
    const ta = f.tensionAudio;
    if (ta?.heartbeat && playing) {
      const hb = ta.heartbeat, v = floor.suspicion.value;
      let st = [...hb.stages].reverse().find((s) => v >= s.min) ?? null;
      if (!st && hb.alsoWhenMarked && sim.markedOn) st = hb.stages[0] ?? null;
      if (st) {
        if (this.t >= this.beatAt) {
          this.beatAt = this.t + 60 / st.bpm;
          // 전조 소리 구간(화면 안 인물이 전조 중)에는 소리를 건너뜀(비네트는 그대로)
          const tellOn = floor.npcs.some((n) => n.mode === 'tell' && floor.isOnScreen(n));
          if (!tellOn) sfx2(['sfx_heartbeat', hb.sfx], Math.min(HEART_VOL[1], Math.max(HEART_VOL[0], st.volume)));
          this.pulse = VIGNETTE_SEC;
        }
      } else this.beatAt = this.t;
      if (this.pulse > 0) {
        this.pulse = Math.max(0, this.pulse - dt);
        const a = 0.35 * (this.pulse / VIGNETTE_SEC);
        const e = 5, top = HUD_TOP_PX, bot = LOGICAL_HEIGHT;
        ui.fillStyle(color('point'), a).fillRect(0, top, LOGICAL_WIDTH, e).fillRect(0, bot - e, LOGICAL_WIDTH, e).fillRect(0, top, e, bot - top).fillRect(LOGICAL_WIDTH - e, top, e, bot - top);
      }
    }
    // §4 발소리: 화면 밖 위협원 중 가장 가까운 경로 거리 → 볼륨 단계·좌우 패닝
    if (ta?.footsteps && playing) {
      const fs = ta.footsteps;
      if (this.t >= this.footCalcAt) {
        this.footCalcAt = this.t + FOOT_RECALC_SEC;
        this.foot = null;
        let best = Infinity;
        const pt = floor.player.tile;
        for (const n of floor.npcs) {
          const src = n.def.role === 'walker' ? 'walker' : n.def.actorId ?? '';
          if (!fs.sources.includes(src) || (fs.offscreenOnly && floor.isOnScreen(n)) || n.def.habit === 'quiet') continue;
          if (!fs.stages.includes(floor.threatOfNpc(n))) continue;
          const path = findPath(floor.map, tileOf(n.pos), pt);
          const d = path ? path.length - 1 : Infinity;
          if (d >= best) continue;
          let vol = 0, idx = 0;
          fs.volumeByPathTiles.forEach(([tiles, vv], i) => { if (d <= tiles) { vol = vv; idx = i; } });
          if (vol <= 0) continue;
          best = d;
          const camL = this.cameraLeft() / TILE;
          const dx = n.x - (camL + LOGICAL_WIDTH / TILE / 2);
          this.foot = { vol, pan: fs.pan ? Math.max(-0.8, Math.min(0.8, dx / 8)) : 0, idx };
        }
      }
      if (this.foot && this.t >= this.footAt) {
        this.footAt = this.t + FOOT_GAP_SEC;
        const k = fs.sfx[Math.min(fs.sfx.length - 1, this.foot.idx)] ?? fs.sfx[0];
        if (k && audio.knows(k)) audio.sfx(k, this.foot.vol, this.foot.pan);
      }
    }
  }

  destroy(): void {
    this.g.destroy(); this.ui.destroy();
    this.badge?.destroy(); this.countdown?.destroy(); this.leadIcon?.destroy(); this.snitchMark?.img.destroy();
  }
}

function sfx(...keys: (string | null | undefined)[]): void {
  const k = keys.find((x): x is string => !!x && audio.knows(x));
  if (k) audio.sfx(k);
}

function sfx2(keys: readonly string[], vol: number): void {
  const k = keys.find((x) => audio.knows(x));
  if (k) audio.sfx(k, vol);
}
