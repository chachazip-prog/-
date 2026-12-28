/**
 * T-466(D-301) 분노 폭발 연출 모음(12종). 한 번 본 연출은 나머지를 다 볼 때까지 다시 안 나오게 섞어서 뽑음(기기에 저장).
 * 표시 전용. 새 연출 추가 = SCENES에 한 줄 + strings.ko.json 'boom.<id>'. 효과 줄이기: 흔들림·번쩍임 없이 마지막 자세로 멈춤
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT as SH, LOGICAL_WIDTH as SW } from '../config/display';
import { getPlatform, type StorageAdapter } from '../platform';
import { BigHead, type Mood } from '../render/bigHead';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { reduceFxNow } from '../state/fxSettings';
import { getStrings } from '../content';
import { addPixelText, placeText, type UIText } from '../ui/pixelText';

const D = 12000, CX = SW / 2, TAU = Math.PI * 2;
const RED = 0xd81e4a, ORANGE = 0xff5a3c, NIGHT = 0x201c3c, YELLOW = 0xffd23e;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 살짝 넘쳤다 돌아오는 등장 */
const pop = (p: number): number => { const q = clamp(p) - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; };

/** 인물 하나(발 기준 좌표). 큰 머리·표정·만화 기호까지 게임과 같은 그림 */
class Actor {
  private readonly sp: Phaser.GameObjects.Sprite;
  private readonly head: BigHead;
  constructor(s: Phaser.Scene, private readonly key: string, d: number, hair: number) {
    this.sp = s.add.sprite(0, 0, ATLAS_KEY, `${key}/idle_down`).setScrollFactor(0).setDepth(D + d);
    this.head = new BigHead(s, this.sp, hair);
  }
  set(x: number, y: number, k: number, mood: Mood = 'found', pose = 'idle_down'): void {
    const f = `${this.key}/${pose}`;
    if (this.sp.frame.name !== f && this.sp.texture.has(f)) this.sp.setFrame(f);
    this.sp.setPosition(Math.round(x), Math.round(y)).setScale(Math.max(0.01, k)).setVisible(k > 0.05);
    this.head.setMood(mood);
  }
  destroy(): void { this.sp.destroy(); }
}

class Stage {
  readonly bg: Phaser.GameObjects.Graphics;
  readonly fg: Phaser.GameObjects.Graphics;
  private readonly objs: { destroy(): void }[] = [];
  constructor(readonly s: Phaser.Scene, readonly bossKey: string, readonly meKey: string, private readonly hair: number) {
    this.bg = this.keep(s.add.graphics().setScrollFactor(0).setDepth(D));
    this.fg = this.keep(s.add.graphics().setScrollFactor(0).setDepth(D + 40));
  }
  private keep<T extends { destroy(): void }>(o: T): T { this.objs.push(o); return o; }
  actor(d = 10, key = this.bossKey): Actor { return this.keep(new Actor(this.s, key, d, key === this.meKey ? this.hair : 0)); }
  img(f: string, k: number, d = 5): Phaser.GameObjects.Image {
    const ok = this.s.textures.get(ATLAS_KEY).has(f);
    return this.keep(this.s.add.image(-99, -99, ATLAS_KEY, ok ? f : 'icon_unknown').setOrigin(0.5).setScale(k).setScrollFactor(0).setDepth(D + d).setAlpha(ok ? 1 : 0));
  }
  text(t: string, x: number, y: number, tint = 0xffffff, scale = 2, d = 50): UIText {
    const put = (dx: number, dy: number, c: number, dd: number): UIText => {
      const o = this.keep(addPixelText(this.s, 0, 0, t, { role: 'body', scale, color: c, align: 'center' }));
      o.setScrollFactor(0).setDepth(D + d + dd);
      placeText(o, x + dx, y + dy, 0.5, 0.5);
      return o;
    };
    // 큰 글자는 획이 가늘어 짙은 테두리 + 한 줄 굵게
    if (scale > 1) { for (const [dx, dy] of [[-2, 0], [3, 0], [0, -2], [0, 3], [-2, -2], [3, 3], [-2, 3], [3, -2]] as const) put(dx, dy, tint === 0xffffff ? NIGHT : 0xffffff, -1); put(1, 0, tint, 0); }
    return put(0, 0, tint, 0);
  }
  fill(c: number): Phaser.GameObjects.Graphics { return this.bg.fillStyle(c, 1).fillRect(0, 0, SW, SH); }
  rays(c: number, cy: number, turn: number, n = 12): void {
    this.bg.fillStyle(c, 1);
    for (let i = 0; i < n; i++) { const a = turn + (i / n) * TAU, b = a + Math.PI / n; this.bg.fillTriangle(CX, cy, CX + Math.cos(a) * 300, cy + Math.sin(a) * 300, CX + Math.cos(b) * 300, cy + Math.sin(b) * 300); }
  }
  destroy(): void { for (const o of this.objs) o.destroy(); }
}

type Tick = (t: number) => void;
interface BoomScene { readonly id: string; readonly sfx: readonly string[]; /** 글자 색 */ readonly ink?: number; readonly textY?: number; make(st: Stage): Tick }

export const SCENES: readonly BoomScene[] = [
  { id: 'burst', sfx: ['sfx_caught', 'sfx_hey'], make: (st) => { // 햇살처럼 터지는 정면 얼굴
    const a = st.actor();
    return (t) => { st.fill(RED); st.rays(ORANGE, 170, t * 0.7); a.set(CX, 262, 5 * pop(t / 0.25)); };
  } },
  { id: 'close', sfx: ['sfx_gasp', 'sfx_heartbeat'], textY: 286, make: (st) => { // 얼굴이 화면 가득
    const a = st.actor();
    return (t) => { const k = 3 + 7 * clamp((t - 0.35) / 0.3); st.fill(NIGHT).fillStyle(0x3b3a5e, 1).fillCircle(CX, 150, 40 + k * 8); a.set(CX, 150 + 17 * k, k, t < 0.35 ? 'look' : 'found'); };
  } },
  { id: 'volcano', sfx: ['sfx_suspicion_loop', 'sfx_caught'], make: (st) => { // 부글부글 끓다가 머리 위로 분출
    const a = st.actor();
    return (t) => {
      const up = clamp((t - 0.55) / 0.2), g = st.fill(up ? 0x8a1c3c : 0x5a2348), y = 300;
      g.fillStyle(0x3a1c34, 1).fillTriangle(-30, SH, CX, 190, SW + 30, SH);
      a.set(CX + (up ? 0 : Math.round(Math.sin(t * 50) * 2)), y, 4 + (up ? 0.5 : t * 0.9), up ? 'found' : 'tense');
      st.fg.clear();
      if (up) for (let i = 0; i < 46; i++) {
        const q = ((t - 0.55) * 0.95 + (i * 0.618) % 1) % 1, dir = ((i * 0.377) % 1) * 2 - 1, x = CX + dir * 95 * q, yy = 172 - Math.sin(q * Math.PI * 0.8) * 135 * up + q * q * 90, r = i % 3 ? 7 : 12;
        st.fg.fillStyle(i % 3 === 0 ? YELLOW : i % 3 === 1 ? ORANGE : 0xffa83e, 1).fillRect(Math.round(x - r / 2), Math.round(yy), r, r);
      }
    };
  } },
  { id: 'chair', sfx: ['sfx_chair_creak', 'sfx_hey'], make: (st) => { // 조명 아래 빈 의자를 만져 보는 상사
    const c = st.img('furn/chair_high', 4, 6), a = st.actor();
    return (t) => {
      st.fill(NIGHT).fillStyle(0x4a4776, 1).fillTriangle(56, 0, 0, 262, 118, 262).fillEllipse(58, 262, 118, 26).fillStyle(0xfff0a8, 0.28).fillTriangle(56, 0, 14, 262, 102, 262);
      c.setPosition(58, 226 + (t > 0.7 ? 0 : 0));
      const p = clamp(t / 0.6);
      a.set(214 - 84 * p, 258, 3.6, p < 1 ? 'suspect' : 'found', p < 1 ? `walk_left_${Math.floor(t * 9) % 4}` : 'idle_down');
    };
  } },
  { id: 'crowd', sfx: ['sfx_pop', 'sfx_hey', 'sfx_caught'], textY: 46, make: (st) => { // 사방에서 튀어나오는 상사들
    const P = [[36, 158], [144, 162], [90, 190], [30, 238], [150, 242], [62, 302], [122, 304]] as const, A = P.map((_, i) => st.actor(6 + i * 3));
    return (t) => { st.fill(0x3f6fd9); st.rays(0x5a8bf0, 180, -t * 0.4, 9); A.forEach((a, i) => { const q = t - i * 0.13; a.set(P[i]![0], P[i]![1], q < 0 ? 0 : 2.6 * pop(q / 0.18), i % 2 ? 'look' : 'found'); }); };
  } },
  { id: 'chase', sfx: ['sfx_footsteps_crescendo', 'sfx_hey'], make: (st) => { // 도망가는 나, 쫓아오는 상사
    const me = st.actor(8, st.meKey), a = st.actor();
    return (t) => {
      const g = st.fill(0xffd98a).fillStyle(0xffb85c, 1).fillRect(0, 252, SW, 68).fillStyle(0xffffff, 0.85);
      for (let i = 0; i < 14; i++) { const x = SW - ((t * (420 + (i % 4) * 90) + i * 53) % (SW + 70)); g.fillRect(Math.round(x), 100 + i * 14, 26 + (i % 3) * 14, 2); }
      const s = Math.floor(t * 14) % 4, hop = Math.abs(Math.sin(t * 22)) * 5;
      me.set(138 + Math.sin(t * 5) * 6, 256 - hop, 2.6, 'panic', `walk_right_${s}`);
      a.set(-40 + 96 * clamp(t / 0.55), 262 - hop, 4.4, 'found', `walk_right_${s}`);
    };
  } },
  { id: 'phone', sfx: ['sfx_gate_beep', 'sfx_hey'], make: (st) => { // 울리는 전화 사이의 상사
    const a = st.actor(), P = [[28, 120], [152, 128], [24, 226], [156, 232]] as const, C = P.map(() => st.img('emo/call_0', 4, 20));
    return (t) => {
      const g = st.fill(0x1f8a8c), z = Math.floor(t * 16) % 2 ? 2 : -2;
      P.forEach(([x, y], i) => { for (let r = 0; r < 3; r++) { const q = (t * 1.3 + r / 3 + i * 0.2) % 1; g.lineStyle(2, 0xffffff, 0.8 * (1 - q)).strokeCircle(x, y, 10 + q * 34); } C[i]!.setPosition(x + z, y).setAngle(z * 5); });
      a.set(CX, 276, 4.6 * pop(t / 0.25));
    };
  } },
  { id: 'paper', sfx: ['sfx_papers_drop', 'sfx_caught'], ink: 0x201c3c, make: (st) => { // 서류가 눈처럼 쏟아짐
    const a = st.actor(), n = 22, P = Array.from({ length: n }, (_, i) => st.img('cine/prop/paper_stack', 1.6 + (i % 3) * 0.5, i % 2 ? 4 : 30));
    return (t) => {
      st.fill(0xdfe9fb).fillStyle(0xc3d3f0, 1).fillRect(0, 262, SW, 58);
      P.forEach((p, i) => p.setPosition(((i * 47) % SW) + Math.sin(t * 5 + i) * 9, ((i * 71) % 330) + t * (130 + (i % 4) * 40) - 170).setAngle(Math.sin(t * 6 + i) * 35));
      a.set(CX, 286, 4.8 * pop(t / 0.25));
    };
  } },
  { id: 'storm', sfx: ['sfx_suspicion_loop', 'sfx_caught'], make: (st) => { // 먹구름과 번개
    const a = st.actor();
    return (t) => {
      const g = st.fill(0x2c2a52), hit = t > 0.4;
      if (hit) g.fillStyle(0x6a66b0, 0.55 * clamp(1.6 - t)).fillRect(0, 0, SW, SH);
      g.fillStyle(0x4d4a80, 1);
      for (let i = 0; i < 9; i++) g.fillCircle(i * 24 - 6 + Math.round(t * 8), 104 + (i % 3) * 8, 24);
      st.fg.clear();
      if (hit) for (const [x, d] of [[34, 0], [146, 0.35]] as const) if (t > 0.4 + d) {
        const p = [[x + 10, 116], [x - 6, 156], [x + 8, 156], [x - 12, 214]] as const;
        for (const [w, c] of [[9, 0x201c3c], [5, YELLOW]] as const) { st.fg.lineStyle(w, c, 1); for (let i = 0; i < 3; i++) st.fg.lineBetween(p[i]![0], p[i]![1], p[i + 1]![0], p[i + 1]![1]); }
      }
      a.set(CX, 292, 4.4, hit ? 'found' : 'stern');
    };
  } },
  { id: 'rocket', sfx: ['sfx_breath_hold', 'sfx_caught'], make: (st) => { // 화를 못 이겨 하늘로 발사
    const a = st.actor();
    return (t) => {
      const go = clamp((t - 0.45) / 1.25), y = 292 - go * go * 40 - go * 60, g = st.fill(go > 0.02 ? 0x2b2a5e : 0x5a6fd0);
      g.fillStyle(0xffffff, 1);
      for (let i = 0; i < 26; i++) g.fillRect((i * 61) % SW, Math.round(((i * 83) % SH + go * 520 * (1 + (i % 3) * 0.4)) % SH), i % 4 ? 2 : 3, go > 0.02 ? 8 + go * 22 : 2);
      if (go > 0) for (let i = 0; i < 3; i++) { const h = [66, 44, 24][i]! + Math.sin(t * 40 + i) * 7, w = [22, 14, 7][i]!; g.fillStyle([ORANGE, 0xffa83e, 0xfff0a8][i]!, 1).fillTriangle(CX - w, y - 6, CX + w, y - 6, CX, y + h); }
      a.set(CX + (go > 0 && go < 0.5 ? Math.round(Math.sin(t * 60) * 2) : 0), y, 4.2, go > 0 ? 'found' : 'tense');
    };
  } },
  { id: 'spin', sfx: ['sfx_look_swish', 'sfx_hey'], make: (st) => { // 팽이처럼 돌며 두리번
    const a = st.actor(), O = ['idle_down', 'idle_left', 'idle_up', 'idle_right'];
    return (t) => {
      const g = st.fill(0x7a4bd9), stop = t > 1.25;
      for (let i = 0; i < 6; i++) { const w = 60 + i * 20, y = 280 - i * 30, o = Math.sin(t * 9 + i) * 8; g.lineStyle(5, i % 2 ? 0xa37cf0 : 0xd9c8ff, 0.9).strokeEllipse(CX + o, y, w, 20); }
      a.set(CX, 272, 4.4, stop ? 'found' : 'look', stop ? O[0] : O[Math.floor(t * 13) % 4]);
    };
  } },
  { id: 'poster', sfx: ['sfx_stamp', 'sfx_hey'], textY: 40, make: (st) => { // 사람을 찾습니다
    const me = st.actor(12, st.meKey), a = st.actor(24), cap = st.text(getStrings().t('boom.poster_note'), CX, 196, 0x5a3a24, 1, 20);
    return (t) => {
      const g = st.fill(0x9a6a44).fillStyle(0x86583a, 1), k = clamp(t / 0.2), h = 142 * k;
      for (let y = 20; y < SH; y += 40) g.fillRect(0, y, SW, 3);
      g.fillStyle(0x3a2418, 0.35).fillRect(34, 72, 120, h).fillStyle(0xfff0cc, 1).fillRect(30, 68, 120, h).fillStyle(0xe2c890, 1).fillRect(38, 76, 104, Math.max(0, h - 40)).fillStyle(color('point'), 1).fillRect(CX - 4, 64, 8, 8);
      cap.setVisible(k >= 1);
      me.set(CX, 170, k < 1 ? 0 : 3.2, 'panic');
      const p = clamp((t - 0.4) / 0.35);
      a.set(-40 + 82 * p, 312, 3.4, p < 1 ? 'suspect' : 'found', p < 1 ? `walk_right_${Math.floor(t * 9) % 4}` : 'idle_down');
    };
  } },
];

/** 다 볼 때까지 겹치지 않게: 본 것 목록 저장, 다 보면 마지막 하나만 남기고 비움 */
const KEY = 'mt.boom.v1';
let seen: string[] = [];
export async function loadBooms(s: StorageAdapter): Promise<void> {
  try { const v: unknown = JSON.parse((await s.getItem(KEY)) ?? '[]'); seen = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { seen = []; }
}
export function pickBoom(ids: readonly string[], was: readonly string[], rnd: () => number): { id: string; seen: string[] } {
  let left = ids.filter((i) => !was.includes(i)), base = [...was];
  if (!left.length) { base = was.slice(-1); left = ids.filter((i) => !base.includes(i)); }
  const id = left[Math.floor(rnd() * left.length)] ?? ids[0]!;
  return { id, seen: [...base, id] };
}

export class BoomFx {
  private st: Stage | null = null;
  private tick: Tick = () => undefined;
  private t = 0;
  constructor(private readonly s: Phaser.Scene, private readonly bossKey: string, private readonly meKey: string, private readonly hair = 0) {}

  /** 연출 시작. 돌려주는 값 = 낼 소리 */
  start(force?: string): readonly string[] {
    this.end();
    const r = pickBoom(SCENES.map((x) => x.id), seen, Math.random), d = SCENES.find((x) => x.id === (force ?? r.id)) ?? SCENES[0]!;
    if (!force) { seen = r.seen; void getPlatform().storage.setItem(KEY, JSON.stringify(seen)).catch(() => null); }
    this.st = new Stage(this.s, this.bossKey, this.meKey, this.hair);
    this.tick = d.make(this.st);
    this.st.text(getStrings().t(`boom.${d.id}`), CX, d.textY ?? 56, d.ink ?? 0xffffff);
    this.t = 0;
    this.update(0);
    return d.sfx;
  }
  update(dt: number): void {
    if (!this.st) return;
    this.t += dt;
    this.st.bg.clear();
    this.tick(reduceFxNow() ? 1.4 : this.t);
  }
  end(): void { this.st?.destroy(); this.st = null; }
}
