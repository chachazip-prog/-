/**
 * T-441(REQ-054·D-277) 첫 번째 재도전 시험판 ?proto=retry — 씬 쪽(실패 화면, 리듬 안내, 손맛 1단계). 출시 빌드에는 등록되지 않아 이 모듈이 빠진다.
 * - R1 바로 다시: 컷인 0.8초 → 실패 화면(이어하기 합침) → [바로 다시] = 저장 1회 → 새 판(지도 1.0초). 사양 design/replay-spec.md §1
 * - R2 다른 팀장: 리듬 이름·한 줄(지도 설명 줄 → HUD 아래 칩 4초). 규칙은 content/protoRetry.ts
 * - 손맛(rules-polish-spec.md §4, 1단계만): #1 간발의 차로 앉음 #2 내 자리 창 #4 들킬 뻔 #7 재킷 흘러내림 #10 되감기.
 *   모두 표시·소리·진동만(판정·판 시간 불변). '화면 효과 줄이기'면 움직임 없이 그림 한 장과 글자만
 */
import Phaser from 'phaser';
import type { AdFlow } from '../ads/adFlow';
import { audio } from '../audio/audio';
import { LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { applyAssist, applyRhythm, protoRetryDef, rhythmFor, type RetryDef, type RhythmDef } from '../content/protoRetry';
import type { PrologueDef } from '../content/prologue';
import type { DayEvent, DaySim, PatrolNpc } from '../core';
import { findPath } from '../core/pathfinding';
import { protoHooks } from '../core/day/protoHooks';
import type { DayContent } from '../core/day/types';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';
import { spriteLift } from '../render/charMetrics';
import { beginCaughtRun, endCaughtRun } from '../state/caughtRun';
import { reduceFxNow, vibrate } from '../state/fxSettings';
import { loadProgress } from '../state/progress';
import { removeAdsEntitled } from '../state/services';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import type { SeatProtoFx } from './seatProtoFx';

export type FailTarget = 'quick' | 'replay' | 'next' | 'select';

export interface RetryHost {
  readonly scene: Phaser.Scene;
  readonly sim: DaySim;
  readonly day: number;
  readonly offsetX: number;
  readonly playerKey: string;
  readonly player: Phaser.GameObjects.Sprite;
  readonly seatFx: SeatProtoFx | null;
  /** 내 자리 의자(furn/chair). 없으면 null */
  readonly chair: Phaser.GameObjects.Image | null;
  readonly ads: AdFlow;
  readonly rewarded: () => boolean;
  /** 몸을 다른 그림으로 바꾸는 동안 얼굴 겹침 숨김 */
  hideFace(): void;
  topY(): number | null;
  // ── 실패 화면 ──
  open(): void;
  ready(): void;
  own(o: Phaser.GameObjects.GameObject): void;
  button(b: UiButton, act: () => void): void;
  continueAd(free: boolean): void;
  detail(): void;
  finish(target: FailTarget, adOk: boolean): void;
}

/** 오버레이 깊이(GameScene OV)·지도 프롤로그 위 */
const OV = 12000, OVER_MAP = 12510, HEAD = 5007;
const SIT_FPS = 10;
const SIT_SEQ = [0, 0, -1, 1, 1, 1, 1, 1, -1] as const; // -1 = idle_up(실제 플레이어)
const sfx = (k: string, v = 0.4, rate = 1) => { if (audio.knows(k)) audio.sfx(k, v, 0, rate); };
/** 시험 측정용 콘솔 기록(미리보기 빌드에만 있음) */
const mark = (what: string) => console.info(`[retry] ${what} ${Math.round(performance.now())}`);

type Obj = Phaser.GameObjects.GameObject & { setVisible(v: boolean): unknown };

export class RetryProto {
  private rh: { j: number; r: RhythmDef } | null = null;
  private k = 0;
  private assistOn = false;
  private h: RetryHost | null = null;
  private readonly rd = reduceFxNow();
  private t = 0;
  /** 결과 화면(자세히)으로 넘어갔으면 실패 화면을 다시 띄우지 않음 */
  private closed = false;
  private settled = false;
  private why: 'seat' | 'gaze' | 'excuse' | null = null;
  private seenBy = '';
  private lastSusp = 0;
  private started = false;

  constructor(private readonly def: RetryDef, private readonly day: number, readonly quick: boolean) {}

  /** 판 내용 바꾸기: 리듬 → 보조 → 컷인·시작 시간. k = 이번 도전 횟수 */
  content(c0: DayContent, k: number): DayContent {
    this.k = k;
    const d = this.def, rh = rhythmFor(d, c0, k);
    this.rh = rh;
    let c = rh ? applyRhythm(c0, d, rh.j, rh.r) : c0;
    const n = beginCaughtRun(this.day);
    this.assistOn = d.assist !== null && n >= d.assist.threshold;
    if (this.assistOn) c = applyAssist(c, d.assist!.mul);
    mark(`round day=${this.day} k=${k} rhythm=${rh?.r.id ?? '-'} seed=${c.seed} caughtRun=${n} assist=${this.assistOn ? 1 : 0}`);
    return { ...c, caughtCutinSec: d.cutinSec, ...(this.quick ? { introSec: d.introAfterSec } : {}) };
  }

  /** 바로 다시 = 다시 하기용 지도를 조금 더 짧게 */
  prologue(p: PrologueDef): PrologueDef { return this.quick ? { ...p, sec: { ...p.sec, retry: { ...p.sec.retry, all: this.def.mapAllSec } } } : p; }

  /** 지도 설명 줄(첫 도전에는 없음) */
  get note(): string {
    if (!this.rh || this.k <= 0) return '';
    const s = getStrings(), id = this.rh.r.id;
    return id === 'usual' ? s.t('proto.retry.r_usual_line') : `${s.t(`proto.retry.r_${id}`)}: ${s.t(`proto.retry.r_${id}_line`)}`;
  }
  get sub(): string { return this.assistOn && this.def.assist!.showHint ? getStrings().t('proto.retry.assist') : ''; }

  attach(h: RetryHost): void {
    this.h = h;
    if (h.seatFx) h.seatFx.feel = true;
    if (this.quick) this.startRewind();
  }

  // ── 이벤트 ──

  /** true = 기존 긴장 연출(스침)을 띄우지 않음(#4가 대신함) */
  onEvent(e: DayEvent): boolean {
    const h = this.h;
    if (!h) return false;
    if (e.type === 'phase' && e.phase === 'day') { this.onDay(); return false; }
    if (e.type === 'graze') { this.near(e.dist <= 0.34 ? 2 : e.dist <= 0.67 ? 1 : 0); return true; }
    if (e.type === 'safe') { this.lastSafeAt = this.t; this.endNear(); return false; }
    if (e.type === 'excuse') { if (e.stage === 'wrong') this.why = 'excuse'; return false; }
    if (e.type === 'continued') { this.why = null; this.lastSusp = h.sim.suspicion; return false; }
    if (e.type === 'result') { this.endSit(); this.closeWindow(); this.endNear(); this.chip?.forEach((o) => o.destroy()); this.chip = null; return false; }
    if (e.type !== 'seat') return false;
    switch (e.stage) {
      case 'stand': this.openWindow(e.npc); break;
      case 'caught': this.why = 'seat'; this.lastSusp = h.sim.suspicion; this.windowCaught(); break;
      case 'safe': {
        this.closeWindow();
        const ago = this.t - this.satAt;
        if (ago <= this.def.feel.nearSitSec + 1e-6) {
          if (!this.sit) this.nearSit(false);
          this.showNearText(getStrings().t('proto.retry.near', { n: Math.max(0.1, ago).toFixed(1) }));
        }
        break;
      }
      case 'low':
        sfx('sfx_heartbeat', 0.5);
        vibrate('tickWeak');
        break;
      case 'recall': case 'cancel': case 'seated': this.closeWindow(); break;
      default: break;
    }
    return false;
  }

  private onDay(): void {
    if (this.started) return;
    this.started = true;
    mark('play');
    if (!this.rh || this.k <= 0) return;
    // 리듬 칩 4초(터치 막지 않음)
    const s = this.h!.scene, str = getStrings();
    const bg = s.add.rectangle(6, 28, 100, 14, 0xffffff, 0.94).setOrigin(0, 0).setScrollFactor(0).setDepth(9000).setStrokeStyle(1, color('dark'));
    const tx = addPixelText(s, 0, 0, str.t('proto.retry.chip', { name: str.t(`proto.retry.r_${this.rh.r.id}`) }), { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9001);
    this.placeChip(bg, tx);
    this.chip = [bg, tx] as const; this.chipLeft = this.def.rhythm.chipSec;
  }
  private chip: readonly [Phaser.GameObjects.Rectangle, UIText] | null = null;
  /** 기본 (6, 28). 안내 상자가 떠 있으면 그 아래로 */
  private placeChip(bg: Phaser.GameObjects.Rectangle, tx: UIText): void {
    const y = Math.max(28, Math.ceil(this.h!.topY() ?? 0) + 3);
    bg.setY(y); placeText(tx, 56, y + 7, 0.5, 0.5);
  }
  private chipLeft = 0;

  // ── 매 프레임(씬 syncView 뒤) ──

  private satAt = -1e9;
  private wasAtSeat = true;
  private lastX = 0;
  private dir = 1;

  /** 막대 10% 이하에서 자리를 비움 = 긴장 표정(#7) */
  get tense(): boolean {
    const v = this.h?.sim.seatProto?.view;
    return !!v && this.h!.sim.phase === 'day' && v.away && v.ratio <= this.def.feel.nearBarRatio;
  }

  update(dt: number): void {
    const h = this.h;
    if (!h) return;
    this.t += dt;
    this.stepRewind(dt);
    const sim = h.sim, sus = sim.suspicion;
    if (sus > this.lastSusp + 1e-9 && sim.floor.gazeNow > 0 && sim.phase !== 'ended') { this.why = 'gaze'; this.seenBy = this.watcherName(); }
    this.lastSusp = sus;
    if (this.chip) this.placeChip(...this.chip);
    if (this.chip && (this.chipLeft -= dt) <= 0) { this.chip.forEach((o) => o.destroy()); this.chip = null; }
    const dx = h.player.x - this.lastX;
    if (Math.abs(dx) >= 1) this.dir = dx > 0 ? 1 : -1;
    this.lastX = h.player.x;
    this.stepSeat();
    this.stepSit(dt);
    this.stepWindow(dt);
    this.stepNear(dt);
    if (this.nearText && (this.nearTextLeft -= dt) <= 0) { this.nearText.forEach((o) => o.destroy()); this.nearText = null; }
  }

  // ── #7 재킷 흘러내림 ──

  private slip: Phaser.GameObjects.Image | null = null;
  private stepSeat(): void {
    const h = this.h!, sp = h.sim.seatProto;
    if (!sp) return;
    const v = sp.view, day = h.sim.phase === 'day', at = !v.away;
    // 앉는 순간
    if (day && at && !this.wasAtSeat) {
      this.satAt = this.t;
      const eta = v.check?.stage === 'walk' ? this.eta(v.check.npc) : Infinity;
      // 자리에 닿아도 막대는 1초 앉아야 차므로 지금 값 = 자리를 비운 동안 남은 값
      if (eta <= this.def.feel.nearSitSec || v.ratio <= this.def.feel.nearBarRatio) this.nearSit(eta === Infinity);
    }
    this.wasAtSeat = at;
    const low = day && v.away && v.low;
    if (!low) { this.slip?.setVisible(false); h.chair?.setVisible(true); return; }
    const seat = h.sim.content.playerSeat, bottom = (seat.y + 1) * TILE;
    this.slip ??= h.scene.add.image(h.offsetX + seat.x * TILE + TILE / 2, bottom, ATLAS_KEY, 'ui/jacket_slip_0').setOrigin(0.5, 1).setDepth(bottom);
    this.slip.setFrame(`ui/jacket_slip_${v.ratio <= 0.1 ? 2 : v.ratio <= 0.2 ? 1 : 0}`).setVisible(true);
    h.chair?.setVisible(false);
    h.seatFx?.hideJacket();
  }

  /** 팀장이 내 자리 옆 칸에 닿을 때까지(초, 표시용) */
  private eta(n: PatrolNpc): number {
    const w = n.def.waypoints[1];
    if (!w) return Infinity;
    const p = findPath(this.h!.sim.floor.map, { x: Math.floor(n.x), y: Math.floor(n.y) }, { x: w.x, y: w.y });
    if (!p) return Infinity;
    const nx = p[0];
    // 첫 칸은 지금 위치에서 칸 가운데까지 실제 거리
    return (nx ? p.length - 1 + Math.hypot(nx.x + 0.5 - n.x, nx.y + 0.5 - n.y) : Math.hypot(w.x + 0.5 - n.x, w.y + 0.5 - n.y)) / n.def.speedTilesPerSec;
  }

  // ── #1 간발의 차로 앉음 ──

  private sit: { t: number; sp: Phaser.GameObjects.Sprite; papers: Phaser.GameObjects.Rectangle[]; dir: number } | null = null;
  private sitFull = 0;
  private nearSit(safeSound: boolean): void {
    const h = this.h!;
    this.endSit(); this.endNear();
    sfx('sfx_chair_slide', 0.4);
    if (safeSound) sfx('sfx_safe', 0.4);
    vibrate('softMedium');
    if (++this.sitFull > this.def.feel.fullPerRound) { this.showNearText(getStrings().t('proto.retry.safe')); return; }
    const seat = h.sim.content.playerSeat, x = h.offsetX + seat.x * TILE + TILE / 2, y = (seat.y + 1) * TILE;
    const sp = h.scene.add.sprite(x, y, ATLAS_KEY, `${h.playerKey}/near_sit_${this.rd ? 1 : 0}`).setOrigin(0.5, 1).setDepth(y + 0.02).setFlipX(this.dir < 0);
    const papers = this.rd ? [] : [0, 1].map(() => h.scene.add.rectangle(x, y - 16, 4, 5, 0xffffff).setStrokeStyle(1, color('dark')).setDepth(HEAD - 2));
    this.sit = { t: 0, sp, papers, dir: this.dir };
    this.stepSit(0);
  }
  private stepSit(dt: number): void {
    const s = this.sit, h = this.h!;
    if (!s) return;
    s.t += dt;
    const i = Math.floor(s.t * SIT_FPS + 1e-6);
    if (i >= SIT_SEQ.length || !h.sim.playerAtSeat || h.sim.floor.player.mode === 'moving' && s.t > 0.3) { this.endSit(); return; }
    const f = this.rd ? 1 : SIT_SEQ[i]!;
    const own = f >= 0;
    s.sp.setVisible(own);
    if (own) {
      s.sp.setFrame(`${h.playerKey}/near_sit_${f}`).setX(h.offsetX + h.sim.content.playerSeat.x * TILE + TILE / 2 - (this.rd ? 0 : Math.round(2 * Math.max(0, 1 - s.t / 0.2)) * s.dir));
      h.chair?.setVisible(false);
      h.player.setVisible(false);
      h.hideFace();
    }
    // 서류 두 장: 책상에서 떠올랐다가 떨어짐
    s.papers.forEach((p, n) => {
      const k = Math.min(1, s.t / 0.8), sd = n === 0 ? -1 : 1;
      p.setPosition(Math.round(s.sp.x + sd * (4 + 12 * k)), Math.round(s.sp.y - 20 - 14 * Math.sin(Math.PI * Math.min(1, k * 1.15)))).setVisible(k < 1);
    });
  }
  private endSit(): void { if (!this.sit) return; this.sit.sp.destroy(); this.sit.papers.forEach((p) => p.destroy()); this.sit = null; }

  /** 시계 아래 작은 글자 0.9초("0.4초 전!") */
  private nearText: Phaser.GameObjects.GameObject[] | null = null;
  private nearTextLeft = 0;
  private showNearText(text: string): void {
    this.nearText?.forEach((o) => o.destroy());
    const s = this.h!.scene;
    const bg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setScrollFactor(0).setDepth(9002).setStrokeStyle(1, color('green_sh'));
    const t = addPixelText(s, 0, 0, text, { role: 'label', color: color('green_sh') }).setScrollFactor(0).setDepth(9003);
    placeText(t, 9, Math.max(50, (this.h!.topY() ?? 0) + 8), 0, 0.5);
    fitPanel(bg, t, 3, 2);
    this.nearText = [bg, t]; this.nearTextLeft = 0.9;
  }

  // ── #2 내 자리 창 ──

  private win: { objs: Obj[]; bg: Phaser.GameObjects.Rectangle; chair: Phaser.GameObjects.Image; jacket: Phaser.GameObjects.Image; lift: Phaser.GameObjects.Image; lead: Phaser.GameObjects.Sprite; key: string; npc: PatrolNpc; peek: number; y: number } | null = null;
  private seatOnScreen(): boolean {
    const f = this.h!.sim.floor.camera, y = this.h!.sim.content.playerSeat.y;
    return !f || (y >= f.visibleTop && y + 1 <= f.visibleBottom);
  }
  private openWindow(npcId: string | undefined): void {
    const h = this.h!, sim = h.sim;
    const npc = npcId ? sim.floor.findNpc((n) => n.def.id === npcId) : undefined;
    this.closeWindow();
    if (!npc || sim.playerAtSeat || this.seatOnScreen()) return;
    const [x, y0, w, hh] = this.def.feel.windowRect, s = h.scene, y = Math.max(y0, Math.ceil((h.topY() ?? 0) + 3), this.chip ? this.chip[0].y + 17 : 0);
    const tex = s.textures.get(ATLAS_KEY);
    const skin = sim.content.skins?.byActor['team_lead'] ?? 'teamlead_m', key = tex.has(`${skin}/peek_seat_0`) ? skin : 'teamlead_m';
    const D = 9010;
    const bg = s.add.rectangle(x, y, w, hh, 0xffffff, 1).setOrigin(0, 0).setStrokeStyle(1, color('point2'));
    const floor = s.add.rectangle(x + 1, y + 1 + 24, w - 2, hh - 2 - 24, color('light'), 1).setOrigin(0, 0);
    // 안쪽 46×32 기준: 의자 x 11, 팀장 x 28, 바닥 y 30
    const chair = s.add.image(x + 12, y + 31, ATLAS_KEY, 'furn/chair').setOrigin(0.5, 1);
    const jacket = s.add.image(x + 12, y + 31, ATLAS_KEY, 'ui/jacket_on_chair_0').setOrigin(0.5, 1);
    const lift = s.add.image(x + 12, y + 31, ATLAS_KEY, 'ui/jacket_on_chair_0').setOrigin(0.5, 1).setCrop(0, 0, 16, 11).setVisible(false);
    const lead = s.add.sprite(x + 29, y + 31, ATLAS_KEY, `${key}/idle_left`).setOrigin(0.5, 1).setVisible(false);
    const objs = [bg, floor, chair, jacket, lift, lead];
    objs.forEach((o, i) => { o.setScrollFactor(0).setDepth(D + i * 0.1); });
    this.win = { objs, bg, chair, jacket, lift, lead, key, npc, peek: -1, y };
  }
  private windowCaught(): void {
    const W = this.win;
    if (W) { W.peek = 0; if (this.rd) W.lead.setOrigin(0.642857, 1).setFrame(`${W.key}/peek_seat_1`).setX(W.bg.x + 29).setVisible(true); }
    sfx('sfx_jacket_lift', 0.4);
    this.h!.scene.time.delayedCall(150, () => sfx('sfx_gasp', 0.4));
    vibrate('basicWeak');
  }
  private stepWindow(dt: number): void {
    const W = this.win, h = this.h!;
    if (!W) return;
    if (W.peek < 0) {
      if (h.sim.playerAtSeat || this.seatOnScreen() || h.sim.phase !== 'day') { this.closeWindow(); return; }
      // 닿기 0.6초 전부터 창 오른쪽에서 걸어 들어옴(효과 줄이기 = 닿을 때 한 장만)
      const e = this.eta(W.npc);
      if (!this.rd && e <= 0.6) {
        if (!W.lead.visible) { W.lead.setVisible(true); const a = `${W.key}/walk_left`; if (h.scene.anims.exists(a)) W.lead.play(a); }
        W.lead.setX(W.bg.x + 29 + Math.round(9 * Math.min(1, e / 0.6)));
      }
      return;
    }
    W.peek += dt;
    if (!this.rd) {
      const i = Math.floor(W.peek * 10);
      const f = i < 1 ? 'idle_left' : i < 5 ? 'peek_seat_0' : 'peek_seat_1';
      if (W.lead.anims.isPlaying) W.lead.stop();
      W.lead.setVisible(true).setFrame(`${W.key}/${f}`).setOrigin(f === 'idle_left' ? 0.5 : 0.642857, 1).setX(W.bg.x + 29);
      // 재킷 들추기: 0~10행만 위로
      const up = i >= 1 ? 3 : 0;
      W.jacket.setVisible(up === 0); W.lift.setVisible(up > 0).setY(W.y + 31 - up);
    }
    if (W.peek >= 1.2) this.closeWindow();
  }
  private closeWindow(): void { this.win?.objs.forEach((o) => o.destroy()); this.win = null; }

  /** 판 중 톡. 'seat' = 내 자리로 이동(내 자리 창) */
  tap(x: number, y: number): 'seat' | null {
    const b = this.win?.bg;
    return b && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height ? 'seat' : null;
  }

  // ── #4 들킬 뻔함 ──

  private nr: { t: number; drop: Phaser.GameObjects.Image; bg: Phaser.GameObjects.Rectangle; text: UIText; full: boolean } | null = null;
  private nearN = 0;
  private lastSafeAt = -1e9;
  private lastNearAt = -1e9;
  /** 안도(의심 0.6 이상에서 벗어남): 기존 글자 대신 #4 */
  onRelief(peak: number): boolean { this.near(peak >= 0.9 ? 2 : peak >= 0.75 ? 1 : 0); return true; }
  /** step 0~2 = 가까울수록 음이 높음 */
  private near(step: 0 | 1 | 2): void {
    const h = this.h!;
    // 겹치면 순위가 높은 것(#1·#2)만, 기존 '세이프!' 도장 직후도 생략
    if (this.sit || this.win || this.nr || this.t - this.lastSafeAt < 1.5 || this.t - this.lastNearAt < 1.5) return;
    this.lastNearAt = this.t;
    sfx('sfx_safe', 0.4, [1, 1.12, 1.26][step]);
    vibrate('tickMedium');
    const s = h.scene, full = ++this.nearN <= this.def.feel.fullPerRound;
    const drop = s.add.image(0, 0, ATLAS_KEY, 'fx/sweat/drop_0').setOrigin(0.5, 1).setDepth(HEAD);
    const bg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setDepth(HEAD - 1).setStrokeStyle(1, color('green_sh'));
    const text = addPixelText(s, 0, 0, getStrings().t('proto.retry.safe'), { role: 'label', color: color('green_sh') }).setDepth(HEAD);
    this.nr = { t: 0, drop, bg, text, full };
    this.stepNear(0);
  }
  private stepNear(dt: number): void {
    const n = this.nr;
    if (!n) return;
    n.t += dt;
    if (n.t >= (n.full ? 0.5 : 0.35)) { this.endNear(); return; }
    const p = this.h!.player, top = p.y - 21 - spriteLift(p);
    n.drop.setPosition(Math.round(p.x) + 9, Math.round(top) + 6);
    if (!this.rd && n.full) n.drop.setFrame(`fx/sweat/drop_${Math.min(2, Math.floor(n.t * 6))}`);
    placeText(n.text, p.x, Math.max(this.h!.scene.cameras.main.scrollY + Math.max(32, (this.h!.topY() ?? 0) + 8), top - 14), 0.5, 1);
    fitPanel(n.bg, n.text, 3, 2);
  }
  private endNear(): void { const n = this.nr; if (!n) return; n.drop.destroy(); n.bg.destroy(); n.text.destroy(); this.nr = null; }

  // ── #10 되감기(지도 위 0.4초) ──

  private rw: { t: number; face: Phaser.GameObjects.Image; hand: Phaser.GameObjects.Graphics; me: Phaser.GameObjects.Image } | null = null;
  private startRewind(): void {
    const s = this.h!.scene, x = LOGICAL_WIDTH / 2, y = 300;
    const face = s.add.image(x - 12, y - 12, ATLAS_KEY, 'tile/wall_clock').setScrollFactor(0).setDepth(OVER_MAP);
    const hand = s.add.graphics().setScrollFactor(0).setDepth(OVER_MAP + 1);
    const me = s.add.image(x + 12, y, ATLAS_KEY, `${this.h!.playerKey}/stretch_0`).setOrigin(0.5, 1).setScrollFactor(0).setDepth(OVER_MAP);
    this.rw = { t: 0, face, hand, me };
    this.stepRewind(0);
  }
  private stepRewind(dt: number): void {
    const r = this.rw;
    if (!r) return;
    r.t += dt;
    if (r.t >= 0.4 || this.started) { r.face.destroy(); r.hand.destroy(); r.me.destroy(); this.rw = null; return; }
    if (this.rd) return;
    const a = -Math.PI / 2 - (r.t / 0.4) * Math.PI * 4;
    r.hand.clear().lineStyle(1, color('outline'), 1)
      .lineBetween(r.face.x, r.face.y, r.face.x + Math.cos(a) * 5, r.face.y + Math.sin(a) * 5)
      .lineBetween(r.face.x, r.face.y, r.face.x + Math.cos(a / 4) * 3, r.face.y + Math.sin(a / 4) * 3);
    r.me.setFrame(`${this.h!.playerKey}/stretch_${r.t < 0.15 ? 0 : 1}`);
  }

  // ── R1 실패 화면 ──

  /** 이 결과를 실패 화면으로 보여 줄 것인가(★1 이하, [자세히] 전) */
  wantsFail(): boolean { const r = this.h?.sim.result; return !!r && r.stars <= 1 && !this.closed; }

  /** 판이 확정됨(이어하기 포기 포함): 연속 들킴 집계 한 번 */
  settle(): void {
    const r = this.h?.sim.result;
    if (!r || this.settled) return;
    this.settled = true;
    endCaughtRun(this.day, r.outcome === 'caught');
  }

  /** 지금 나를 보는 사람 이름(여럿이면 가장 센 시선). 이름이 없는 동료면 '' */
  private watcherName(): string {
    const f = this.h!.sim.floor;
    let b: PatrolNpc | null = null;
    f.npcs.forEach((n, i) => { if (f.seeing[i] && (!b || n.gazeMultiplier > b.gazeMultiplier)) b = n; });
    const d = (b as PatrolNpc | null)?.def, nk = d?.actorId ? this.h!.sim.content.actors[d.actorId]?.nameKey : undefined, s = getStrings();
    return nk && s.has(nk) ? s.t(nk) : d && /[가-힣]/.test(d.name) ? d.name : '';
  }

  private whyText(): string {
    const h = this.h!, r = h.sim.result!, s = getStrings();
    if (r.outcome === 'caught') {
      if (this.why === 'seat') return s.t('proto.retry.why_seat');
      if (this.why === 'excuse') return s.t('proto.retry.why_excuse');
      if (this.why === 'gaze' && this.seenBy) return s.t('proto.retry.why_gaze', { name: this.seenBy });
      const nk = r.caughtBy ? h.sim.content.actors[r.caughtBy]?.nameKey : undefined;
      return nk && s.has(nk) ? s.t('proto.retry.why_gaze', { name: s.t(nk) }) : s.t('proto.retry.why_gaze_any');
    }
    if (r.missionsDone < r.missionsRequired) return s.t('proto.retry.why_missions', { n: r.missionsRequired - r.missionsDone });
    if (r.work < r.quota && !h.sim.content.protoSeat?.ignoreQuota) return s.t('proto.retry.why_quota', { n: Math.max(1, Math.round((r.quota - r.work) * 100)) });
    return s.t('proto.retry.why_late');
  }

  /** free = 광고 제거 권리자의 바로 이어하기 */
  async showFail(can: boolean, free: boolean): Promise<void> {
    const h = this.h!, r = h.sim.result!, s = getStrings(), sc = h.scene;
    h.open();
    const prog = await loadProgress(getPlatform().storage);
    if (!sc.scene.isActive() || h.sim.result !== r) return;
    const text = (t: string, y: number, col: number, role: 'body' | 'label' = 'label') => {
      const o = addPixelText(sc, 0, 0, t, { role, color: col, align: 'center' }).setScrollFactor(0).setDepth(OV + 1);
      placeText(o, LOGICAL_WIDTH / 2, y, 0.5, 0.5); h.own(o);
      return o;
    };
    const rect = (x: number, y: number, w: number, hh: number) => { const o = sc.add.rectangle(x, y, w, hh, 0xffffff, 0.97).setOrigin(0, 0).setScrollFactor(0).setDepth(OV).setStrokeStyle(1, color('dark')); h.own(o); return o; };
    rect(10, 150, 160, 162);
    text(s.t(r.titleKey), 160, color('outline'), 'body');
    text(this.whyText(), 174, color('dark'));
    const best = prog.bestRankedSlack[String(this.day)] ?? 0, cur = r.slackPoints;
    const gap = cur < best ? s.t('proto.retry.gap', { n: best - cur }) : cur > 0 && !r.continued ? s.t('proto.retry.best') : '';
    const mr = r.more?.lost ? s.t(r.more.points > 0 ? 'proto.more.lost' : 'proto.more.lost0', { n: r.more.points }) : '';
    if (mr || gap) text(mr || gap, 188, color('outline'));
    // 잡은 사람의 한마디: 컷인에서 못 다 읽은 말을 패널 위에 이어서
    const react = r.reactionKey ? s.t(r.reactionKey, { name: s.t('ui.player_default_name') }, Math.floor(r.timeSec)) : '';
    if (react) {
      const bg = rect(0, 0, 1, 1), t = text('', 140, color('outline'));
      setWrap(t, LOGICAL_WIDTH - 40); setPixelText(t, react); placeText(t, LOGICAL_WIDTH / 2, 142, 0.5, 1);
      fitPanel(bg, t, 5, 3);
    }
    let adOk = false, gone = false;
    const go = (target: FailTarget) => { gone = true; if (target === 'quick') { mark('press'); sfx('sfx_rewind', 0.3); } this.closed = true; this.settle(); h.finish(target, adOk && (target === 'quick' || target === 'replay')); };
    const btn = (x: number, y: number, w: number, hh: number, label: string, act: () => void) => h.button(new UiButton(sc, x, y, w, hh, label, { depth: OV + 2, style: 'normal', role: 'label' }), act);
    btn(18, 210, 144, 30, s.t('proto.retry.again'), () => go('quick'));
    if (can) btn(18, 244, 144, 30, s.t(free ? 'continue.free' : h.ads.placement('continue')?.labelKey ?? 'ad.continue'), () => { gone = true; h.continueAd(free); });
    else if (r.stars >= 1) btn(18, 244, 144, 30, s.t('ui.next_day'), () => go('next'));
    btn(18, 278, 44, 26, s.t('proto.retry.prep'), () => go('replay'));
    const V = v4(), open = r.stars >= 1 ? Math.max(prog.unlockedDay, this.day + 1) : prog.unlockedDay;
    if (V.flags.stages && open > V.stages.selectUnlockAfterDay) btn(68, 278, 44, 26, s.t('proto.retry.select'), () => go('select'));
    btn(118, 278, 44, 26, s.t('proto.retry.detail'), () => { gone = true; this.closed = true; this.settle(); h.detail(); });
    h.ready();
    mark(`fail outcome=${r.outcome} stars=${r.stars} why=${this.why ?? '-'} by=${r.caughtBy ?? this.seenBy}`);
    // §4-3: 지금 조건을 계산하고 미리 불러옴. 불러온 뒤에만 예고를 띄우고, 예고가 없으면 눌러도 광고 없음
    const ok = await h.ads.prepareInterstitial(h.rewarded(), await removeAdsEntitled(), r.timeSec);
    if (!ok || gone || !sc.scene.isActive() || h.sim.result !== r) return;
    text(s.t('proto.retry.ad_notice'), 201, color('point'));
    adOk = true;
  }

  destroy(): void { this.endSit(); this.endNear(); this.closeWindow(); this.h = null; }
}

/** 시험판 등록(main.ts ?proto=retry 분기에서만) */
export function enableRetryProto(): void {
  protoHooks.retry = ((day: number, quick: boolean): RetryProto | null => {
    const d = protoRetryDef(getDataTables());
    return d ? new RetryProto(d, day, quick) : null;
  }) as unknown as (...a: never[]) => unknown;
}
