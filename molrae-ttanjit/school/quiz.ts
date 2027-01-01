/**
 * 급식실 문: 게이트 대신 급식 선생님이 퀴즈를 냄.
 * - 첫 문제 = 수업 때 칠판에 적힌 내용. 틀리면 정답을 보여 주고 1.5초 뒤 넌센스 문제
 * - 들켰을 때 한 번: 그 시간 선생님이 칠판 내용을 물음(chance). 맞히면 봐줌, 틀리거나 8초가 지나면 들킨 채로 끝
 * - 필기를 40% 넘게 하면 오답 하나가 지워져 있음
 */
import Phaser from 'phaser';
import { deckBottomPx, HUD_BOTTOM_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { FUN, today, type Quiz } from '../content/quizData';
import type { DaySim } from '../core';
import { audio } from '../audio/audio';
import { FaceWindow } from '../render/faceWindow';
import { color } from '../render/palette';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';

const D = 10200, X = 5, W = LOGICAL_WIDTH - 10, QH = 34, BH = 29, GAP = 3, PENALTY = 1.5, NOTE = 0.4, NICE = 0.7, LIMIT = 8;
export const TEACHER = 'hr_f';

export class GateQuiz {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly tag: UIText;
  private readonly q: UIText;
  private readonly opts: UIText[];
  private readonly faces: FaceWindow[];
  private get face(): FaceWindow { return this.faces[this.ch ? 1 : 0]!; }
  private left = 0;
  private ch: ((ok: boolean) => void) | null = null;
  private known = false;
  private cur: Quiz | null = null;
  private order = [0, 1, 2];
  private struck = -1;
  private picked = -1;
  private wait = 0;
  private asked: Quiz[] = [];
  tries = 0;
  constructor(scene: Phaser.Scene, private readonly sim: DaySim) {
    const mk = (role: 'body' | 'label', d = 1): UIText => addPixelText(scene, 0, 0, '', { role, color: 0xffffff, align: 'center' }).setScrollFactor(0).setDepth(D + d).setVisible(false);
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(D);
    this.tag = mk('label'); this.q = mk('body'); this.opts = [mk('body'), mk('body'), mk('body')];
    setWrap(this.q, W - 12);
    this.faces = [TEACHER, today.w.skin].map((k) => new FaceWindow(scene, k, 0, X + 32, this.top - 2));
    this.show(false);
  }
  private get top(): number { return LOGICAL_HEIGHT - (deckBottomPx() - HUD_BOTTOM_PX) - 8 - QH - (BH + GAP) * 3; }
  private row(i: number): number { return this.top + QH + GAP + i * (BH + GAP); }
  /** 들킨 뒤 봐주기 문제가 떠 있음 */
  get chancing(): boolean { return !!this.ch; }
  get open(): boolean { return !!this.ch || this.sim.phase === 'leave' && this.sim.leaveStage === 'gate'; }
  /** 정답 자리(시험용) */
  get answer(): number { return this.cur && !this.wait ? this.order.indexOf(0) : -1; }

  /** 봐주기 문제. 결과를 돌려줌 */
  chance(): Promise<boolean> {
    return new Promise((res) => {
      this.cur = null; this.left = LIMIT;
      this.ch = (ok) => { this.show(false); this.ch = null; this.cur = null; this.picked = -1; this.wait = 0; this.tries = 0; this.known = true; res(ok); };
    });
  }
  private ask(): void {
    const pool = FUN.filter((x) => !this.asked.includes(x));
    const c = this.ch || (this.tries === 0 && !this.known) ? today.quiz : (pool.length ? pool : FUN)[Math.floor(Math.random() * (pool.length || FUN.length))]!;
    this.cur = c; this.asked.push(c); this.picked = -1; this.wait = 0;
    this.order = [0, 1, 2].map((v) => ({ v, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.v);
    this.struck = !this.ch && this.sim.work >= NOTE ? this.order.indexOf(1 + Math.floor(Math.random() * 2)) : -1;
    setPixelText(this.tag, this.ch ? '맞히면 한 번 봐준다!' : (c.board ? '칠판에서 본 문제!' : '넌센스!') + (this.struck >= 0 ? ' 필기 덕에 하나 지움' : '')); setPixelText(this.q, c.q);
    this.opts.forEach((t, i) => setPixelText(t, c.a[this.order[i]!]!));
  }
  private show(on: boolean): void { for (const o of [this.g, this.tag, this.q, ...this.opts]) o.setVisible(on); if (!on) for (const f of this.faces) f.update('calm', 'calm', false, false); }

  /** 문제가 떠 있으면 화면의 모든 톡을 받음 */
  tap(x: number, y: number): boolean {
    if (!this.open || !this.cur) return false;
    if (this.wait > 0 || x < X || x > X + W) return true;
    const i = [0, 1, 2].findIndex((k) => y >= this.row(k) - 1 && y <= this.row(k) + BH + 1);
    if (i < 0 || i === this.struck) return true;
    this.picked = i; this.tries++;
    const ok = this.order[i] === 0;
    this.wait = ok ? NICE : PENALTY;
    audio.sfx(ok ? 'sfx_mission_complete' : 'sfx_gate_beep');
    return true;
  }

  update(dt: number, clear: boolean): void {
    const on = clear && this.open;
    if (!on) { if (this.g.visible) this.show(false); return; }
    if (!this.cur) this.ask();
    if (this.wait > 0 && (this.wait -= dt) <= 0) {
      this.wait = 0;
      if (this.ch) { this.ch(this.order[this.picked] === 0); return; }
      if (this.order[this.picked] === 0) { this.show(false); this.sim.quizPass(); return; }
      this.ask();
    }
    if (this.ch && !this.wait && (this.left -= dt) <= 0) { audio.sfx('sfx_gate_beep'); this.ch(false); return; }
    this.show(true);
    const ok = this.picked >= 0 && this.order[this.picked] === 0, bad = this.picked >= 0 && !ok, g = this.g.clear(), y = this.top;
    this.face.update(ok ? 'calm' : bad || this.ch ? 'stern' : 'suspect', ok ? 'safe' : 'calm', true, false);
    const box = (yy: number, h: number, fill: number, edge: number): void => { g.fillStyle(edge, 1).fillRect(X + 1, yy, W - 2, h).fillRect(X, yy + 1, W, h - 2).fillStyle(fill, 1).fillRect(X + 1, yy + 1, W - 2, h - 2); };
    box(y, QH, 0xffffff, color('outline'));
    if (this.picked >= 0) setPixelText(this.tag, this.ch ? (ok ? '좋아, 이번만이다!' : '수업 안 들었구나?') : ok ? '정답! 맛있게 먹어~' : '땡! 한 문제 더~');
    this.tag.setTint(ok ? color('green_sh') : color('point')); placeText(this.tag, LOGICAL_WIDTH / 2, y + 9, 0.5, 0.5);
    this.q.setTint(color('outline')); placeText(this.q, LOGICAL_WIDTH / 2, y + 23, 0.5, 0.5);
    this.opts.forEach((t, i) => {
      const yy = this.row(i), right = this.picked >= 0 && this.order[i] === 0, wrong = i === this.picked && !right, off = i === this.struck;
      box(yy, BH, right ? 0xbff0c4 : wrong ? 0xffd0ca : off ? 0xdfe4f0 : 0xffffff, off ? 0xaab2c8 : color('outline'));
      if (!off) g.fillStyle(0x8b93b5, 1).fillRect(X + 1, yy + BH - 3, W - 2, 2);
      t.setTint(off ? color('mid') : color('outline')); placeText(t, LOGICAL_WIDTH / 2, yy + BH / 2 - 1, 0.5, 0.5);
      if (off) g.fillStyle(color('mid'), 1).fillRect(LOGICAL_WIDTH / 2 - t.displayWidth / 2 - 4, yy + BH / 2 - 1, t.displayWidth + 8, 1);
    });
    if (this.ch && !this.wait) g.fillStyle(color('point'), 1).fillRect(X + 1, y + QH - 3, Math.round((W - 2) * (this.left / LIMIT)), 2);
    // 벌칙 시간이 줄어드는 막대
    if (bad) g.fillStyle(color('point'), 1).fillRect(X + 1, y + QH - 3, Math.round((W - 2) * (this.wait / PENALTY)), 2);
  }
}
