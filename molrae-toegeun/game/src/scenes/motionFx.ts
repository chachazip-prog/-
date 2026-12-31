/**
 * T-467(D-302) 큰 몸짓: 동료 리액션·딴짓과 내 캐릭터 동작을 원래 그림 위에 얹음(점프·늘어남·기울임·팔·표정).
 * 표시 전용: 발 위치·판정·시야는 그대로. 시선이 있는 상사는 건드리지 않음(전조를 헷갈리지 않게). 효과 줄이기를 켜면 쉼
 * 새 몸짓 = MOVES에 한 줄. 좌표는 발 기준 px(위가 −), 팔은 어깨에서 손까지 도트로 그림
 */
import Phaser from 'phaser';
import type { DaySim, DayEvent } from '../core/day/daySim';
import { danger } from '../core/day/hideDanger';
import type { PatrolNpc } from '../core';
import type { FaceOverlay } from '../render/faceOverlay';
import type { Mood } from '../render/bigHead';
import { ATLAS_KEY } from '../render/sprites';
import { reduceFxNow } from '../state/fxSettings';

type P2 = readonly [number, number];
interface Pose { dx?: number; dy?: number; sx?: number; sy?: number; /** 도 */ rot?: number; frame?: string; mood?: Mood; l?: P2; r?: P2; sign?: string; spray?: number }
interface Move { readonly sec: number; at(p: number, t: number): Pose }

const S = Math.sin, PI = Math.PI;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
/** 0→1→0 (앞뒤 여유 e) */
const env = (p: number, e = 0.18): number => c01(Math.min(p, 1 - p) / e);
/** n번 통통 */
const hops = (p: number, n: number, h: number): number => -Math.abs(S(p * PI * n)) * h;
/** 뛰어오를 때 길쭉, 닿을 때 납작 */
const squash = (p: number, n: number, k: number): { sx: number; sy: number } => { const a = Math.abs(S(p * PI * n)); return { sx: 1 + k * (0.5 - a), sy: 1 - k * (0.5 - a) }; };
const TURN = ['idle_down', 'idle_left', 'idle_up', 'idle_right'] as const;

export const MOVES = {
  // ── 동료 리액션 ──
  cheer: { sec: 1.7, at: (p, t) => ({ dy: hops(p, 3, 13), ...squash(p, 3, 0.35), frame: 'idle_down', mood: 'happy', l: [-17, -29 + S(t * 22) * 4], r: [17, -29 - S(t * 22) * 4] }) },
  gasp: { sec: 1.2, at: (p) => { const j = c01(1 - p / 0.35); return { dy: -S(c01(p / 0.35) * PI) * 15, sx: 1 - 0.2 * j, sy: 1 + 0.3 * j, frame: 'idle_down', mood: 'panic', l: [-9, -13], r: [9, -13] }; } },
  laugh: { sec: 1.9, at: (p, t) => ({ rot: S(t * 9) * 15 * env(p), dy: -Math.abs(S(t * 18)) * 4, sx: 1.08, sy: 1 + S(t * 18) * 0.08, frame: 'idle_down', mood: 'happy', l: [-3, -5], r: [3, -5] }) },
  shush: { sec: 1.6, at: (p, t) => ({ dy: 2 * env(p), sx: 1.1, sy: 0.9, rot: S(t * 5) * 4, frame: 'idle_down', mood: 'poker', sign: 'hush', l: [-12, -6 + S(t * 14) * 4], r: [1, -11] }) },
  hurry: { sec: 1.8, at: (p, t) => ({ dy: hops(p, 5, 7), rot: S(t * 12) * 7, frame: 'idle_down', mood: 'tense', l: [-18, -20 + S(t * 20) * 9], r: [18, -20 + S(t * 20) * 9] }) },
  facepalm: { sec: 1.6, at: (p, t) => ({ rot: -10 * env(p), sy: 1 - 0.1 * env(p), dx: S(t * 7) * 1.5, frame: 'idle_down', mood: 'relief', r: [1, -17], l: [-7, -4] }) },
  clap: { sec: 1.6, at: (p, t) => { const o = Math.abs(S(t * 16)) * 8; return { dy: -Math.abs(S(t * 16)) * 4, frame: 'idle_down', mood: 'happy', l: [-1 - o, -9], r: [1 + o, -9], sx: 1.05, sy: 1.05 - 0.05 * p }; } },
  duck: { sec: 1.5, at: (p, t) => ({ sy: 1 - 0.38 * env(p, 0.12), sx: 1 + 0.22 * env(p, 0.12), dx: S(t * 40) * 0.8, frame: 'idle_down', mood: 'panic', l: [-8, -25], r: [8, -25] }) },
  thumbs: { sec: 1.5, at: (p, t) => ({ dy: hops(p, 2, 5), rot: 8 * env(p), frame: 'idle_down', mood: 'happy', r: [17 + S(t * 10), -17 - 6 * env(p)], l: [-6, -4] }) },
  // ── 동료 딴짓 ──
  stretch: { sec: 2.2, at: (p) => { const e = env(p, 0.35); return { sy: 1 + 0.24 * e, sx: 1 - 0.1 * e, rot: S(p * PI * 2) * 9, frame: 'idle_down', mood: 'sleepy', l: [-15 + 3 * e, -12 - 23 * e], r: [15 - 3 * e, -12 - 23 * e] }; } },
  doze: { sec: 3, at: (p, t) => p < 0.7 ? { rot: 34 * c01(p / 0.7) + S(t * 4) * 3, sy: 0.94, frame: 'idle_down', mood: 'sleepy' }
    : { dy: -S(c01((p - 0.7) / 0.14) * PI) * 14, sy: 1.12, frame: p < 0.86 ? 'idle_down' : p < 0.93 ? 'idle_left' : 'idle_right', mood: 'panic', l: [-17, -18], r: [17, -18] } },
  sneeze: { sec: 1.7, at: (p) => p < 0.55 ? { rot: -16 * c01(p / 0.5), sy: 1 + 0.2 * c01(p / 0.5), frame: 'idle_down', mood: 'tense' }
    : { rot: 24 * c01(1 - (p - 0.55) / 0.4), dy: 3, sx: 1.2, sy: 0.8 + 0.2 * c01((p - 0.6) / 0.3), frame: 'idle_down', mood: 'panic', spray: c01((p - 0.55) / 0.3), l: [-5, -11], r: [5, -11] } },
  dance: { sec: 3.2, at: (_p, t) => { const s = S(t * 7); return { rot: s * 16, dx: s * 4, dy: -Math.abs(S(t * 14)) * 4, frame: 'idle_down', mood: 'happy', l: [-17, -17 - s * 12], r: [17, -17 + s * 12] }; } },
  spin: { sec: 1.6, at: (p) => ({ frame: TURN[Math.floor(p * p * -12 + p * 24) % 4]!, mood: 'happy', dy: -S(p * PI) * 6, l: [-13, -10], r: [13, -10] }) },
  sip: { sec: 2, at: (p) => { const e = env(p, 0.3); return { rot: -14 * e, sy: 1 + 0.06 * e, frame: 'idle_down', mood: 'yum', r: [5 - 3 * e, -5 - 7 * e], l: [-5, -5], sign: 'cup' }; } },
  // ── 나: 성공 ──
  pump: { sec: 1.1, at: (p, t) => ({ dy: hops(p, 2, 14), ...squash(p, 2, 0.4), frame: 'idle_down', mood: 'happy', r: [13, -33 - S(t * 20) * 3], l: [-7, -5] }) },
  twirl: { sec: 1.1, at: (p) => ({ dy: -S(p * PI) * 13, frame: TURN[Math.floor(p * 10) % 4]!, mood: 'happy', l: [-17, -15], r: [17, -15] }) },
  dab: { sec: 1.2, at: (p) => { const e = env(p, 0.14); return { rot: -18 * e, dy: -3 * e, frame: 'idle_down', mood: 'smug', l: [-20, -26], r: [-5, -14] }; } },
  shimmy: { sec: 1.3, at: (_p, t) => ({ dx: S(t * 26) * 3, rot: S(t * 13) * 13, frame: 'idle_down', mood: 'smug', l: [-11, -9 + S(t * 26) * 4], r: [11, -9 - S(t * 26) * 4] }) },
  banzai: { sec: 1.2, at: (p) => ({ dy: hops(p, 1, 20), ...squash(p, 1, 0.45), frame: 'idle_down', mood: 'happy', l: [-16, -32], r: [16, -32] }) },
  // ── 나: 위기 ──
  startle: { sec: 0.5, at: (p) => ({ dy: -S(p * PI) * 11, sx: 0.86, sy: 1.22, mood: 'panic', l: [-18, -22], r: [18, -22] }) },
  phew: { sec: 1.3, at: (p, t) => ({ sy: 1 - 0.14 * env(p) + S(t * 6) * 0.03, sx: 1 + 0.1 * env(p), rot: 8 * env(p), frame: 'idle_down', mood: 'relief', r: [6 - 10 * c01(p * 1.4), -20] }) },
  dizzy: { sec: 1.5, at: (p, t) => ({ rot: S(t * 8) * 22 * (1 - p), dx: S(t * 8 + 1) * 4 * (1 - p), sy: 0.9, frame: 'idle_down', mood: 'panic', l: [-13, -8 + S(t * 11) * 5], r: [13, -8 - S(t * 11) * 5] }) },
  plop: { sec: 0.42, at: (p) => p < 0.45 ? { dy: -S(p / 0.45 * PI) * 9, sy: 1.12 } : { sy: 0.7 + 0.3 * c01((p - 0.45) / 0.5), sx: 1.24 - 0.24 * c01((p - 0.45) / 0.5) } },
  dive: { sec: 0.45, at: (p) => p < 0.3 ? { dy: -S(p / 0.3 * PI) * 7, sy: 1.15 } : { sy: 0.6 + 0.4 * c01((p - 0.3) / 0.6) + S(p * 20) * 0.05, sx: 1.3 - 0.3 * c01((p - 0.3) / 0.6) } },
  // ── 나: 숨어 있을 때·자리에서 딴청 ──
  peek: { sec: 1.6, at: (p) => { const e = env(p, 0.2); return { sy: 1 + 0.2 * e, rot: S(p * PI * 2) * 13, dx: S(p * PI * 2) * 3 }; } },
  lookout: { sec: 1.4, at: (p) => ({ frame: p < 0.45 ? 'idle_left' : p < 0.9 ? 'idle_right' : 'idle_up', mood: 'poker', sy: 1.06, dy: -2 * env(p) }) },
  type: { sec: 1.6, at: (_p, t) => ({ dy: -Math.abs(S(t * 24)) * 2, rot: S(t * 12) * 3, l: [-9, -6 + S(t * 30) * 3], r: [9, -6 - S(t * 30) * 3] }) },
  chairspin: { sec: 1.4, at: (p) => ({ frame: TURN[(2 + Math.floor(p * 8)) % 4]!, mood: 'happy', l: [-12, -10], r: [12, -10] }) },
} satisfies Record<string, Move>;
export type MoveId = keyof typeof MOVES;

const GAGS: readonly MoveId[] = ['stretch', 'doze', 'sneeze', 'dance', 'spin', 'sip'];
const WINS: readonly MoveId[] = ['pump', 'twirl', 'dab', 'shimmy', 'banzai'];
const SEAT: readonly MoveId[] = ['type', 'stretch', 'lookout', 'type', 'chairspin'];
/** 가는 길마다 다른 걸음걸이 */
const GAITS = ['stroll', 'march', 'strut', 'bouncy'] as const;
type Gait = (typeof GAITS)[number] | 'sneak' | 'dash' | 'skip' | 'carry';

export function gaitPose(g: Gait, t: number): Pose {
  const w = S(t * 14), a = Math.abs(w);
  switch (g) {
    case 'sneak': return { dy: -Math.abs(S(t * 9)) * 3, sy: 0.86, sx: 1.08, rot: S(t * 9) * 6, l: [-9, -12 - S(t * 9) * 4], r: [9, -12 + S(t * 9) * 4] };
    case 'dash': return { dy: -a * 4, sy: 0.96 + a * 0.12, rot: 14, l: [-14, -10 + w * 4], r: [-11, -14 - w * 4] };
    case 'skip': return { dy: -Math.abs(S(t * 7)) * 9, sy: 0.94 + Math.abs(S(t * 7)) * 0.14, rot: S(t * 7) * 7, l: [-12, -14 - S(t * 7) * 10], r: [12, -14 + S(t * 7) * 10], mood: 'happy' };
    case 'carry': return { rot: S(t * 6) * 6, dy: -a * 1.5 };
    case 'march': return { dy: -a * 3, rot: 0, l: [-9, -9 - w * 9], r: [9, -9 + w * 9] };
    case 'strut': return { dy: -a * 2, rot: S(t * 7) * 9 - 3, sy: 1.04, l: [-10, -6], r: [10, -6] };
    case 'bouncy': return { dy: -a * 5, sy: 0.92 + a * 0.16, sx: 1.06 - a * 0.1 };
    default: return { dy: -a * 2, rot: w * 4, l: [-8, -7 - w * 3], r: [8, -7 + w * 3] };
  }
}

/** 시선을 읽어야 하는 인물은 제외 */
const BOSS = /^(senior|teamlead|exec|ceo|hr|guard)/;

/** 겹치지 않게 돌려 뽑기 */
function drawer<T>(all: readonly T[]): () => T {
  let bag: T[] = [], last: T | null = null;
  return () => {
    if (!bag.length) bag = [...all].sort(() => Math.random() - 0.5);
    if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop()!);
    return (last = bag.pop()!);
  };
}

/** 한 인물의 지금 몸짓 */
class Doll {
  id: MoveId | null = null;
  wait = 0;
  age = 0;
  cool = 0;
  private g: Phaser.GameObjects.Graphics;
  private readonly front: Phaser.GameObjects.Graphics;
  private readonly back: Phaser.GameObjects.Graphics;
  private sleeve = -1;
  private touched = false;
  constructor(private readonly s: Phaser.Scene, readonly sp: Phaser.GameObjects.Sprite, private readonly key: string) { this.g = this.front = s.add.graphics(); this.back = s.add.graphics(); }

  play(id: MoveId, delay = 0): void { this.id = id; this.wait = delay; this.age = 0; }
  stop(): void { this.id = null; }
  /** 이번 프레임의 자세. 끝나면 null */
  step(dt: number, t: number): Pose | null {
    this.cool = Math.max(0, this.cool - dt);
    if (!this.id) return null;
    if ((this.wait -= dt) > 0) return null;
    const m: Move = MOVES[this.id];
    this.age += dt;
    if (this.age >= m.sec) { this.id = null; return null; }
    return m.at(this.age / m.sec, t);
  }

  /** 그림에 얹기. 반환 = 지금 몸짓 중 */
  apply(q: Pose | null, face: FaceOverlay | null, big: number, sign = true): boolean {
    const sp = this.sp;
    this.front.clear(); this.back.clear();
    face?.force(q?.mood ?? null);
    if (!q || !sp.visible) {
      if (this.touched) { sp.setScale(1).setRotation(0); if (sign) face?.setSign(null); this.touched = false; }
      return false;
    }
    this.touched = true;
    if (q.frame) { const f = `${this.key}/${q.frame}`; if (sp.texture.has(f)) { sp.anims.stop(); sp.setFrame(f); } }
    const sx = (q.sx ?? 1) * big, sy = (q.sy ?? 1) * big, a = Phaser.Math.DegToRad(q.rot ?? 0);
    sp.setPosition(sp.x + (q.dx ?? 0) * big, sp.y + (q.dy ?? 0) * big).setScale(sx, sy).setRotation(a);
    if (sign) face?.setSign(q.sign ?? null);
    this.front.setDepth(sp.depth + 0.4); this.back.setDepth(sp.depth + 0.15); // 얼굴 앞의 손 / 머리(+0.21) 뒤로 들어 올린 팔
    const C = Math.cos(a), Z = Math.sin(a), at = (x: number, y: number): P2 => [sp.x + x * sx * C - y * sy * Z, sp.y + x * sx * Z + y * sy * C];
    for (const [h, side] of [[q.l, -1], [q.r, 1]] as const) if (h) { this.g = Math.abs(h[0]) <= 9 || h[1] > -12 ? this.front : this.back; this.arm(at(side * 5, -9), at(h[0], h[1])); }
    this.g = this.front;
    if (q.spray) { this.g.fillStyle(0xffffff, 1 - q.spray * 0.7); for (let i = 0; i < 9; i++) { const [x, y] = at(4 + q.spray * (8 + (i % 4) * 5), -12 + (i - 4) * 1.6 * (0.4 + q.spray)); this.g.fillRect(Math.round(x), Math.round(y), 2, 2); } }
    return true;
  }

  private arm(a: P2, b: P2): void {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))), g = this.g, dot = (x: number, y: number, r: number): void => { g.fillRect(Math.round(x) - r, Math.round(y) - r, r * 2, r * 2); };
    if (this.sleeve < 0) this.sleeve = this.cloth();
    g.fillStyle(0x201c3c, 1);
    for (let i = 0; i <= n; i++) dot(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 2);
    dot(b[0], b[1], 3);
    g.fillStyle(this.sleeve, 1);
    for (let i = 0; i <= n; i++) dot(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 1);
    g.fillStyle(0xffc896, 1);
    dot(b[0], b[1], 2);
  }

  /** 소매 색 = 몸통 그림에서 가장 많은 옷 색 */
  private cloth(): number {
    const f = `${this.key}/idle_down`, n = new Map<number, number>();
    for (let y = 16; y < 20; y++) for (let x = 5; x < 15; x++) {
      const p = this.s.textures.getPixel(x, y, ATLAS_KEY, f);
      if (!p || p.alpha < 200 || p.red + p.green + p.blue < 200 || (p.red > 225 && p.green > 225) || (p.red > 230 && p.green > 150 && p.blue < 170 && p.blue > 100)) continue;
      const c = (p.red << 16) | (p.green << 8) | p.blue;
      n.set(c, (n.get(c) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0x3f8fd9;
  }
  destroy(): void { this.front.destroy(); this.back.destroy(); }
}

export interface MotionView { readonly sprite: Phaser.GameObjects.Sprite; readonly face: FaceOverlay | null; readonly base: string; bgIdle?: { next: number } }

export class MotionFx {
  private readonly me: Doll;
  private readonly pals = new Map<PatrolNpc, Doll>();
  private readonly gag = drawer(GAGS);
  private readonly win = drawer(WINS);
  private readonly seat = drawer(SEAT);
  private readonly gait = drawer(GAITS);
  private walk: Gait = 'stroll';
  private readonly dust: { x: number; y: number; age: number }[] = [];
  private readonly dg: Phaser.GameObjects.Graphics;
  private was = { mode: '', seat: true, risk: false, seen: false, hid: false };
  private nextGag = 3;
  private nextMine = 4;
  private dustLeft = 0;

  constructor(s: Phaser.Scene, private readonly sim: DaySim, player: Phaser.GameObjects.Sprite, playerKey: string, private readonly face: FaceOverlay | null,
    private readonly views: ReadonlyMap<PatrolNpc, MotionView>, private readonly onScreen: (x: number, y: number) => boolean) {
    this.me = new Doll(s, player, playerKey);
    this.dg = s.add.graphics();
    this.s = s;
  }
  private readonly s: Phaser.Scene;

  /** 몸짓을 할 수 있는 동료: 시선이 없고, 서거나 앉아 있고, 화면에 보임 */
  private crew(): [PatrolNpc, MotionView, number][] {
    const p = this.sim.floor.player, out: [PatrolNpc, MotionView, number][] = [];
    for (const n of this.sim.floor.npcs) {
      const v = this.views.get(n);
      if (v && !BOSS.test(v.base) && n.def.gazeMultiplier <= 0 && n.mode !== 'walk' && n.mode !== 'spawn' && n.mode !== 'tell' && n.mode !== 'talk' && v.sprite.visible && this.onScreen(n.x, n.y)) out.push([n, v, Math.hypot(n.x - p.x, n.y - p.y)]);
    }
    return out.sort((a, b) => a[2] - b[2]);
  }
  private doll(n: PatrolNpc, v: MotionView): Doll {
    let d = this.pals.get(n);
    if (!d) { d = new Doll(this.s, v.sprite, v.base); this.pals.set(n, d); }
    return d;
  }
  /** 가까운 동료부터 파도처럼. max명까지 */
  react(ids: readonly MoveId[], max = 9, force = false): void {
    if (reduceFxNow()) return;
    this.crew().slice(0, max).forEach(([n, v, dist], i) => {
      const d = this.doll(n, v);
      if (!force && d.cool > 0) return;
      d.play(ids[(i + Math.floor(Math.random() * ids.length)) % ids.length]!, Math.min(0.5, dist * 0.06));
      d.cool = 3;
    });
  }
  mine(id: MoveId): void { if (!reduceFxNow()) { this.me.play(id); this.nextMine = 4 + Math.random() * 3; } }

  onEvent(e: DayEvent): void {
    switch (e.type) {
      case 'missionDone': this.mine(this.win()); this.react(['cheer', 'clap', 'thumbs', 'dance'], 4, true); break;
      case 'missionFail': case 'interrupt': this.mine('dizzy'); this.react(['facepalm', 'laugh'], 2); break;
      case 'safe': case 'closeCall': this.react(['thumbs', 'laugh', 'facepalm'], 2); break;
      case 'backPass': this.react(['gasp', 'laugh'], 2); break;
      case 'rage': if (e.stage === 'warn') this.react(['hurry'], 3, true); else if (e.stage === 'back') { this.mine('dizzy'); this.react(['laugh', 'duck', 'facepalm', 'gasp'], 5, true); } break;
      case 'leaveStage': if (e.stage === 'walk') this.react(['cheer', 'thumbs', 'clap', 'dance'], 5, true); break;
      case 'result': if (e.result.outcome === 'caught') this.react(['gasp', 'duck', 'facepalm'], 9, true); break;
      default:
    }
  }

  /** syncView 끝에서. quiet = 창·연출이 떠 있음 */
  update(dt: number, t: number, quiet: boolean): void {
    const { sim, was } = this, f = sim.floor, p = f.player, still = reduceFxNow(), live = !quiet && (sim.phase === 'day' || sim.phase === 'leave') && sim.boomLeft <= 0;
    // ── 동료 ──
    const risk = danger(sim), hid = sim.onCoverSpot && f.playerStill && !sim.playerAtSeat, seen = f.npcs.some((n) => n.gazeMultiplier > 0 && f.npcSees(n));
    if (live && !still) {
      if ((this.nextGag -= dt) <= 0) {
        const c = this.crew().filter(([n]) => !this.pals.get(n)?.id);
        if (c.length && !risk) { const [n, v] = c[Math.floor(Math.random() * c.length)]!; const d = this.doll(n, v); d.play(this.gag()); d.cool = 1; }
        this.nextGag = risk ? 1 : 3.5 + Math.random() * 3.5;
      }
      // 위험한 순간: 옆자리 동료가 먼저 알려 줌
      if (risk && !was.risk && !sim.playerAtSeat) this.react(hid ? ['shush', 'duck'] : ['hurry', 'gasp'], 1);
    }
    for (const [n, d] of this.pals) {
      const v = this.views.get(n);
      if (!v || !f.npcs.includes(n)) { d.destroy(); this.pals.delete(n); continue; }
      const off = still || sim.frozen || n.mode === 'walk' || n.mode === 'talk', had = d.id !== null;
      if (off) d.stop();
      d.apply(off ? null : d.step(dt, t), v.face, 1.18);
      if (had && !d.id && v.bgIdle) v.bgIdle.next = 0; // 원래 하던 일로
    }
    // ── 나 ──
    if (sim.phase === 'ended' || still) { this.me.stop(); this.me.apply(null, sim.phase === 'ended' ? null : this.face, 1, false); this.face?.force(null); this.drawDust(dt); return; }
    const moving = p.mode === 'moving', seat = sim.playerAtSeat && f.playerStill, busy = !!sim.activity || p.mode === 'talked';
    if (live) {
      if (moving && was.mode !== 'moving') { this.walk = this.gait(); this.me.stop(); this.nextMine = 2.5; }
      if (seat && !was.seat) this.mine('plop');
      if (hid && !was.hid) this.mine('dive');
      if (seen && !was.seen && !hid && (!seat || busy)) this.mine('startle');
      if (hid && was.risk && !risk) this.mine('phew');
      if (busy || (risk && !hid)) this.nextMine = Math.max(this.nextMine, 2);
      if (!moving && !busy && (this.nextMine -= dt) <= 0 && !this.me.id) { if (seat && !risk) this.mine(this.seat()); else if (hid) this.mine('peek'); else this.nextMine = 2; }
    }
    this.was = { mode: p.mode, seat, risk, seen, hid };
    let q = this.me.step(dt, t);
    if (!q && moving) {
      const mad = sim.rage >= (sim.content.hideRule?.rage?.warnAt ?? 9), g: Gait = sim.carryProp() ? 'carry' : risk ? 'sneak' : mad ? 'dash' : sim.phase === 'leave' ? 'skip' : this.walk;
      q = gaitPose(g, t);
      const dir = Math.cos(p.facing);
      if (Math.abs(dir) < 0.5 || dir < 0) q = { ...q, rot: (q.rot ?? 0) * (dir < -0.5 ? -1 : 0.4) };
      if ((g === 'dash' || g === 'skip') && (this.dustLeft -= dt) <= 0) { this.dust.push({ x: this.me.sp.x, y: this.me.sp.y, age: 0 }); this.dustLeft = 0.09; }
    } else if (!q && hid && risk) q = { dx: S(t * 46) * 0.9, sy: 0.95 }; // 들킬까 덜덜
    else if (!q && sim.activity) q = { sy: 1 + S(t * 7) * 0.05, sx: 1 - S(t * 7) * 0.03 };
    // 소품을 들고 있거나 숨은 동안에는 팔을 그리지 않음(소품이 가려짐)
    if (q && (hid || sim.carryProp())) { const { l: _l, r: _r, frame, ...rest } = q; q = frame && !hid ? { ...rest, frame } : rest; }
    this.me.apply(q, this.face, 1, false);
    this.drawDust(dt);
  }

  private drawDust(dt: number): void {
    const g = this.dg.clear().setDepth(this.me.sp.depth - 0.5);
    for (const d of this.dust) { d.age += dt; const k = d.age / 0.45, r = Math.round(2 + k * 3); g.fillStyle(0xffffff, 0.8 * c01(1 - k)).fillRect(Math.round(d.x - r - k * 4), Math.round(d.y - r), r, r).fillRect(Math.round(d.x + k * 4), Math.round(d.y - r + 1), r, r); }
    while (this.dust[0] && this.dust[0].age > 0.45) this.dust.shift();
  }
}
