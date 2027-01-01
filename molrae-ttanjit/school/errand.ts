/**
 * 수업 중 심부름 두 가지(카드 화면). 끝나면 sim.errand.done → 자리로 돌아와 앉으면 완료.
 * - 매점 다녀오기: 친구들 주문을 잠깐 보여 주고, 6가지 중에서 기억해 고름 → 달리기에서 덜 지침(빵 힘)
 * - 방송실 신청곡: 흘러오는 음표가 동그라미에 올 때 톡 → 종이 치면 그 곡이 나와 친구들이 춤추느라 늦게 출발
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { deckBottomPx, HUD_BOTTOM_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { today } from '../content/quizData';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { CANCAN, tone } from './tune';

const D = 10200, X = 5, W = LOGICAL_WIDTH - 10, H = 132;
const SHOW = [1.8, 2.2, 2.6], AGAIN = 1.1, END = 0.7;
const GOODS = ['단팥빵', '딸기우유', '초코바', '삼각김밥', '젤리', '핫도그'] as const;
const SPEED = [66, 76, 86], STEP = 46, HIT = 12, RING = 34;

type G = Phaser.GameObjects.Graphics;
/** 16×16 물건 그림 */
function goods(g: G, i: number, x: number, y: number): void {
  const O = color('outline'), r = (c: number, a: number, b: number, w: number, h: number): void => { g.fillStyle(c, 1).fillRect(x + a, y + b, w, h); };
  if (i === 0) { r(O, 1, 4, 14, 10); r(O, 3, 2, 10, 13); r(0xd98a3d, 2, 5, 12, 7); r(0xe8a85a, 4, 3, 8, 3); r(0x8a5528, 6, 6, 4, 2); r(0xfff0c8, 4, 4, 2, 1); }
  else if (i === 1) { r(O, 3, 3, 10, 13); r(O, 5, 0, 6, 4); r(0xffffff, 6, 1, 4, 2); r(0xff9db0, 4, 4, 8, 11); r(0xffffff, 4, 8, 8, 4); r(0xff2e55, 7, 9, 2, 2); }
  else if (i === 2) { r(O, 1, 4, 14, 8); r(0x8a4a2a, 2, 5, 12, 6); r(0xff5c3a, 2, 5, 7, 6); r(0xffd21f, 3, 7, 5, 2); r(0x5a2d18, 11, 5, 1, 6); }
  else if (i === 3) { for (let k = 0; k < 13; k++) r(O, 8 - Math.ceil(k / 2) - 1, 2 + k, 2 * Math.ceil(k / 2) + 2, 1); for (let k = 2; k < 12; k++) r(0xffffff, 8 - Math.ceil(k / 2), 2 + k, 2 * Math.ceil(k / 2), 1); r(0x1f5a44, 5, 9, 6, 5); }
  else if (i === 4) { [[2, 7, 0xff5c8a], [9, 7, 0x58b368], [5, 2, 0xffd21f]].forEach(([a, b, c]) => { r(O, a!, b!, 6, 7); r(c!, a! + 1, b! + 1, 4, 5); r(0xffffff, a! + 1, b! + 1, 1, 2); }); }
  else { r(O, 1, 5, 14, 7); r(O, 0, 6, 16, 4); r(0xe8b468, 2, 6, 12, 5); r(0xc8401f, 1, 7, 14, 2); r(0xffd21f, 3, 7, 2, 1); r(0xffd21f, 7, 7, 2, 1); r(0xffd21f, 11, 7, 2, 1); }
}

export class Errand {
  private readonly g: G;
  private readonly tag: UIText;
  private readonly head: UIText;
  private readonly names: UIText[];
  private id: string | null = null;
  private clock = 0;
  private timer = 0;
  private stage: 'show' | 'pick' | 'play' | 'end' = 'show';
  private order: number[] = [];
  private got = 0;
  private bad = -1;
  private notes: { x: number; hit: number }[] = [];
  private played = 0;
  private flash = 0;
  wrong = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim) {
    const mk = (role: 'body' | 'label'): UIText => addPixelText(scene, 0, 0, '', { role, color: 0xffffff, align: 'center' }).setScrollFactor(0).setDepth(D + 1).setVisible(false);
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(D);
    this.tag = mk('label'); this.head = mk('body'); this.names = GOODS.map(() => mk('label'));
  }
  private get top(): number { return LOGICAL_HEIGHT - (deckBottomPx() - HUD_BOTTOM_PX) - 6 - H; }
  get open(): boolean { return !!this.sim.errand && !this.sim.errand.done && this.sim.phase === 'day'; }
  /** 시험용: 지금 눌러야 할 자리(없으면 null) */
  get answer(): { x: number; y: number } | null {
    if (!this.open || !this.id) return null;
    if (this.stage === 'pick') { const c = this.cell(this.order[this.got]!); return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; }
    return this.stage === 'play' && this.notes.some((n) => !n.hit && Math.abs(n.x - RING) < HIT * 0.7) ? { x: 90, y: this.top + 80 } : null;
  }
  private cell(i: number): { x: number; y: number; w: number; h: number } { const w = (W - 8) / 3; return { x: X + 2 + (i % 3) * (w + 2), y: this.top + 40 + (i > 2 ? 46 : 0), w, h: 44 }; }
  private begin(id: string): void {
    this.id = id; this.got = 0; this.bad = -1; this.played = 0;
    const d = today.stage;
    if (id === 'coffee') {
      this.order = GOODS.map((_, v) => ({ v, r: Math.random() })).sort((a, b) => a.r - b.r).slice(0, 2 + Math.min(2, d)).map((x) => x.v);
      this.stage = 'show'; this.timer = SHOW[d] ?? 2;
    } else { this.stage = 'play'; this.notes = Array.from({ length: 5 + d }, (_, i) => ({ x: 150 + i * STEP, hit: 0 })); }
  }
  tap(x: number, y: number): boolean {
    if (!this.open || !this.id) return false;
    if (this.stage === 'pick') {
      const i = GOODS.findIndex((_, k) => { const c = this.cell(k); return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h; });
      if (i < 0 || this.order.indexOf(i) >= 0 && this.order.indexOf(i) < this.got) return true;
      // 순서는 상관없음: 주문에 있으면 맞음
      const at = this.order.indexOf(i);
      if (at >= 0) { this.order.splice(at, 1); this.order.splice(this.got++, 0, i); audio.sfx('sfx_pop'); if (this.got === this.order.length) { this.stage = 'end'; this.timer = END; audio.sfx('sfx_mission_complete'); } }
      else { this.bad = i; this.wrong++; this.stage = 'show'; this.timer = AGAIN; audio.sfx('sfx_gate_beep'); }
    } else if (this.stage === 'play') {
      const n = this.notes.find((q) => !q.hit && Math.abs(q.x - RING) <= HIT);
      if (n) { n.hit = 1; this.flash = 0.18; tone(this.scene, CANCAN[this.played++ % CANCAN.length]![0], 0.35, 0.16); if (this.notes.every((q) => q.hit)) { this.stage = 'end'; this.timer = END + 0.2; audio.sfx('sfx_mission_complete'); } }
      else this.wrong++;
    }
    return true;
  }
  update(dt: number, clear: boolean): void {
    const on = clear && this.open;
    if (!this.sim.errand) this.id = null;
    for (const o of [this.g, this.tag, this.head]) o.setVisible(on);
    for (const n of this.names) n.setVisible(on && this.id === 'coffee');
    if (!on) return;
    const id = this.sim.errand!.id;
    if (this.id !== id) this.begin(id);
    this.clock += dt; this.flash -= dt;
    if (this.timer > 0 && (this.timer -= dt) <= 0) {
      if (this.stage === 'end') { this.sim.errand!.done = true; return; }
      if (this.stage === 'show') { this.stage = 'pick'; this.bad = -1; }
    }
    const g = this.g.clear(), y = this.top, O = color('outline'), cx = LOGICAL_WIDTH / 2;
    g.fillStyle(O, 1).fillRect(X - 1, y - 1, W + 2, H + 2).fillStyle(0xfff8e6, 1).fillRect(X, y, W, H);
    if (id === 'coffee') this.shop(g, y, cx); else this.studio(g, y, cx, dt);
  }
  private say(tag: string, head: string, y: number, cx: number, good = false): void {
    setPixelText(this.tag, tag); this.tag.setTint(good ? color('green_sh') : color('point')); placeText(this.tag, cx, y + 11, 0.5, 0.5);
    setPixelText(this.head, head); this.head.setTint(color('outline')); placeText(this.head, cx, y + 27, 0.5, 0.5);
  }
  private shop(g: G, y: number, cx: number): void {
    const s = this.stage, n = this.order.length, O = color('outline');
    if (s === 'show') this.say(this.bad >= 0 ? '앗, 그건 안 시켰어!' : '친구들 주문', '잘 외워 둬!', y, cx);
    else if (s === 'pick') this.say('친구들이 뭘 시켰지?', `${this.got} / ${n}개 골랐다`, y, cx);
    else this.say('전부 맞았다!', '얼른 자리로!', y, cx, true);
    GOODS.forEach((t, i) => {
      const c = this.cell(i), at = this.order.indexOf(i), want = at >= 0, mine = want && at < this.got, lit = s === 'show' ? want : mine, dim = s === 'show' && !want;
      g.fillStyle(dim ? 0xaab2c8 : O, 1).fillRect(c.x + 1, c.y, c.w - 2, c.h).fillRect(c.x, c.y + 1, c.w, c.h - 2).fillStyle(i === this.bad ? 0xffd0ca : lit ? (s === 'show' ? 0xfff0a8 : 0xbff0c4) : dim ? 0xe3e9f5 : 0xffffff, 1).fillRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2);
      const hop = s === 'show' && want ? Math.round(Math.abs(Math.sin(this.clock * 7 + i)) * 2) : 0;
      if (!dim || i === this.bad) goods(g, i, Math.round(c.x + c.w / 2 - 8), c.y + 6 - hop + 2);
      const tx = this.names[i]!; setPixelText(tx, t); tx.setTint(dim ? color('mid') : O); placeText(tx, c.x + c.w / 2, c.y + 35, 0.5, 0.5);
    });
    if (s === 'show') g.fillStyle(color('point'), 1).fillRect(X, y + H - 2, Math.round(W * Math.min(1, this.timer / (this.bad >= 0 ? AGAIN : SHOW[today.stage] ?? 2))), 2);
  }
  private studio(g: G, y: number, cx: number, dt: number): void {
    const O = color('outline'), ly = y + 80, left = this.notes.filter((n) => !n.hit).length, all = this.notes.length, v = SPEED[today.stage] ?? 76;
    if (this.stage === 'end') this.say('신청곡 예약 완료!', '얼른 자리로!', y, cx, true); else this.say('방송실 신청곡', '음표가 동그라미에 오면 톡!', y, cx);
    g.fillStyle(O, 1).fillRect(X + 4, ly - 22, W - 8, 44).fillStyle(0x3b3a5e, 1).fillRect(X + 5, ly - 21, W - 10, 42).fillStyle(0x6a6a96, 1);
    for (let i = -2; i <= 2; i++) g.fillRect(X + 5, ly + i * 7, W - 10, 1);
    const near = this.notes.some((n) => !n.hit && Math.abs(n.x - RING) <= HIT);
    g.lineStyle(3, near || this.flash > 0 ? 0xffd21f : 0xffffff, 1).strokeCircle(X + RING, ly, this.flash > 0 ? 16 : 13);
    for (const n of this.notes) {
      if (n.hit) continue;
      if (this.stage === 'play') n.x -= v * dt;
      // 놓친 음표는 맨 뒤로 다시 흘러옴
      if (n.x < RING - HIT - 8) n.x = Math.max(RING + 90, Math.max(...this.notes.filter((q) => !q.hit).map((q) => q.x)) + STEP);
      if (n.x > W - 14) continue;
      const nx = Math.round(X + n.x);
      g.fillStyle(0xffffff, 1).fillRect(nx - 5, ly + 1, 8, 6).fillRect(nx + 1, ly - 11, 2, 14).fillRect(nx + 1, ly - 11, 7, 3).fillStyle(color('point'), 1).fillRect(nx - 4, ly + 2, 6, 4);
    }
    for (let i = 0; i < all; i++) g.fillStyle(O, 1).fillRect(cx - all * 5 + i * 10, y + 112, 8, 8).fillStyle(i < all - left ? 0xffd21f : 0xdfe4f0, 1).fillRect(cx - all * 5 + i * 10 + 1, y + 113, 6, 6);
  }
}
