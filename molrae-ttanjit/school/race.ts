/**
 * 학교편 시험판 화면 꾸밈(판정 무관).
 * - 수업 중: 앉아 있는 반 친구들, 담임이 등을 돌린 동안 칠판에 오늘의 문제(급식실 퀴즈)가 적힘
 * - 4교시 종: 친구들이 뒷문·복도로 급식실까지 달림 + 지금 등수
 */
import Phaser from 'phaser';
import type { DaySim } from '../core';
import { LOGICAL_WIDTH } from '../config/display';
import { TILE } from '../render/tilemap';
import { color } from '../render/palette';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { ATLAS_KEY } from '../render/sprites';
import { today } from '../content/quizData';
import { GateQuiz, TEACHER } from './quiz';

const CLASS_Y = 13; // 교실 첫 줄(칠판은 바로 위 줄)
/** 급식실 문에 닿는 시각(종 친 뒤 초). 앞 6명 = 우리 반, 뒤 3명 = 아래쪽 복도에서 오는 옆 반 */
const ARRIVE = [13.8, 15, 16.2, 17.4, 18.6, 19.8, 14.6, 18, 20.8] as const;
const FROM: readonly (readonly [number, number])[] = [[5, 10], [3, 10], [1, 7], [5, 4], [3, 4], [1, 4]];
const WHO = ['bg_a_m', 'bg_b_f', 'bg_c_m', 'bg_a_f', 'bg_buddy_m', 'bg_b_m', 'bg_c_f', 'bg_buddy_f', 'bg_a_m'] as const;
const RUN = 5.2; // 칸/초
const ASK = 1; // 퀴즈에 답하는 시간(초)
const KEY = 'school.best';
type P = readonly [number, number];
interface Runner { s: Phaser.GameObjects.Sprite; h: Phaser.GameObjects.Image; at: number; k: string; path: P[]; len: number }

export class LunchRace {
  private t = -1;
  private shown = 0;
  private done = 0;
  private clock = 0;
  private chalk = 0;
  private readonly note: UIText;
  readonly quiz: GateQuiz;
  private readonly ink: Phaser.GameObjects.Graphics;
  private readonly runners: Runner[];
  private readonly text: UIText;
  private readonly box: Phaser.GameObjects.Rectangle;
  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: number) {
    this.box = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 1).setStrokeStyle(1, color('outline')).setScrollFactor(0).setDepth(9989).setVisible(false);
    this.text = addPixelText(scene, 0, 0, '', { role: 'body', color: color('point') }).setScrollFactor(0).setDepth(9990).setVisible(false);
    this.ink = scene.add.graphics().setDepth(-940);
    this.note = addPixelText(scene, 0, 0, '', { role: 'label', color: 0xffffff }).setDepth(-939);
    this.quiz = new GateQuiz(scene, sim);
    // 급식실 문 옆에 선 급식 선생님(판정 없음)
    const gx = offsetX + 6.35 * TILE + TILE / 2, gy = 5.7 * TILE;
    scene.add.image(gx, gy, ATLAS_KEY, `${TEACHER}/idle_down`).setOrigin(0.5, 1).setDepth(gy);
    scene.add.image(gx, gy - 10, ATLAS_KEY, `head/${TEACHER}_front`).setOrigin(0.5, 1).setDepth(gy + 0.5);
    scene.add.image(gx, gy - 10, ATLAS_KEY, 'mood/calm').setOrigin(0.5, 1).setDepth(gy + 0.6);
    this.runners = ARRIVE.map((at, i) => {
      const k = WHO[i]!, seat = FROM[i], side = i % 2 ? 0.35 : -0.35;
      const lineX = i % 2 ? 3.4 - (i >> 1) * 0.5 : 6.6 + (i >> 1) * 0.5;
      const hall: P[] = [[8.5 + side, 5.6], [5 + side * 0.6, 5.6], [5 + side * 0.6, 4], [lineX, 2.7]];
      const path: P[] = seat ? [[seat[0], CLASS_Y + seat[1]], [seat[0] + 1, CLASS_Y + seat[1]], [seat[0] + 1, CLASS_Y + 11], [8.5 + side, CLASS_Y + 11], ...hall] : [[8.5 + side, 29], ...hall];
      const s = scene.add.sprite(-99, -99, ATLAS_KEY, `${k}/idle_up`).setOrigin(0.5, 1).setVisible(false);
      const h = scene.add.image(-99, -99, ATLAS_KEY, `head/${k}_back`).setOrigin(0.5, 1).setVisible(false);
      const r: Runner = { s, h, at, k, path, len: path.slice(1).reduce((n, q, j) => n + Math.hypot(q[0] - path[j]![0], q[1] - path[j]![1]), 0) };
      if (seat) this.place(r, path[0]!, false, i);
      return r;
    });
  }
  private place(r: Runner, p: P, run: boolean, i: number, dir = 'up'): void {
    const x = this.offsetX + p[0] * TILE + TILE / 2, y = (p[1] + 1) * TILE;
    // 앉아 있을 때는 가끔 고개만 까딱
    const bob = run ? Math.floor(this.clock * 9 + i) % 2 : (Math.floor(this.clock * 1.3 + i * 1.7) % 5 === 0 ? 1 : 0);
    const side = dir !== 'up';
    r.s.setPosition(x, y - (run ? 0 : 2)).setDepth(y).setVisible(true);
    r.h.setPosition(x, r.s.y - 10 - bob).setDepth(y + 0.5).setVisible(!side);
    const key = `${r.k}/walk_${dir}`;
    if (!run) { r.s.anims.stop(); r.s.setFrame(`${r.k}/idle_up`); } else if (r.s.anims.currentAnim?.key !== key || !r.s.anims.isPlaying) r.s.play({ key, repeat: -1, frameRate: 16 });
  }
  private along(r: Runner, d: number): { p: P; dir: string } {
    for (let i = 1; i < r.path.length; i++) {
      const a = r.path[i - 1]!, b = r.path[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d <= l || i === r.path.length - 1) {
        const k = Math.min(1, l ? d / l : 1), dx = b[0] - a[0], dy = b[1] - a[1];
        return { p: [a[0] + dx * k, a[1] + dy * k], dir: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up' };
      }
      d -= l;
    }
    return { p: r.path[r.path.length - 1]!, dir: 'up' };
  }
  private rankAt(sec: number): number { return 1 + ARRIVE.filter((a) => a < sec).length; }
  get result(): { rank: number; sec: number; best: number } | null {
    if (!this.done) return null;
    const rank = this.rankAt(this.done);
    let best = rank;
    try { best = Math.min(rank, Number(localStorage.getItem(KEY)) || 99); localStorage.setItem(KEY, String(best)); } catch { /* 저장 불가 */ }
    return { rank, sec: this.done, best };
  }
  /** 담임이 칠판을 보고 서 있는 동안 오늘의 문제를 한 글자씩 적고, 다 쓰면 밑줄을 그음 */
  private write(dt: number): void {
    const boss = this.sim.floor.npcs.find((n) => n.def.actorId === 'senior' || n.def.actorId === 'team_lead');
    if (!boss || boss.mode !== 'wait' || Math.sin(boss.facing) > -0.5) return;
    const line = today.quiz.board ?? '', was = Math.floor(this.chalk);
    this.chalk += dt * 2.6;
    const n = Math.floor(this.chalk), x = this.offsetX + 6.85 * TILE, y = (CLASS_Y - 1) * TILE + 6;
    if (n === was) return;
    setPixelText(this.note, line.slice(0, n)); placeText(this.note, x, y, 1, 0.5);
    const k = Math.min(1, (n - line.length) / 6);
    this.ink.clear();
    if (k > 0) this.ink.fillStyle(0xffe27a, 1).fillRect(Math.round(x - this.note.displayWidth), y + 5, Math.round(this.note.displayWidth * k), 1);
  }
  update(dt: number, clear: boolean): void {
    this.quiz.update(dt, clear);
    if (this.sim.phase === 'leave' && this.t < 0) { this.t = 0; this.bell(); this.classOver(); }
    this.text.setVisible(clear && this.t >= 0 && !this.done); this.box.setVisible(this.text.visible);
    if (!clear) return;
    this.clock += dt;
    if (this.t < 0) { this.write(dt); this.runners.forEach((r, i) => { if (FROM[i]) this.place(r, r.path[0]!, false, i); }); return; }
    this.t += dt;
    const st = this.sim.leaveStage;
    if (!this.done && (st === 'lobby' || st === 'elevator' || st === 'done')) this.done = this.t;
    const rank = this.rankAt(this.t);
    if (rank !== this.shown) { this.shown = rank; setPixelText(this.text, `지금 ${rank}등`); placeText(this.text, LOGICAL_WIDTH / 2, 34, 0.5, 0.5); fitPanel(this.box, this.text, 5, 2); }
    this.runners.forEach((r, i) => {
      // at = 문 칸에 닿는 때. 마지막 구간(줄 서기)은 그 뒤
      const a = r.path[r.path.length - 2]!, b = r.path[r.path.length - 1]!, tail = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // 친구들도 문 앞에서 잠깐 멈춰 답을 말하고 들어감
      const u = this.t - r.at, d = r.len - tail + (u > 0 ? u : Math.min(0, u + ASK)) * RUN;
      if (d <= 0) { if (FROM[i]) this.place(r, r.path[0]!, false, i); return; }
      if (d >= r.len) { this.place(r, b, false, i); return; }
      const q = this.along(r, d);
      this.place(r, q.p, true, i, q.dir);
    });
  }
  /** 종이 치면 수업 끝: 선생님들이 더는 잡지 않음(시선·돌아보기 끔) */
  private classOver(): void {
    for (const n of this.sim.floor.npcs) {
      const d = n.def;
      (n as unknown as { def: typeof d }).def = { ...d, coneOff: true, gazeMultiplier: 0, waypoints: d.waypoints.map((w) => ({ ...w, lookChance: 0, ...(d.actorId === 'senior' ? { facing: 'down' as const } : {}) })) };
    }
  }
  /** 학교 종(딩동댕동, 웨스트민스터 종 음형) */
  private bell(): void {
    if (this.scene.sound.mute) return;
    try {
      const C = new AudioContext(), T = C.currentTime + 0.05;
      [659, 523, 587, 392, 392, 587, 659, 523].forEach((f, i) => {
        for (const [m, v] of [[1, 0.13], [2.01, 0.04]] as const) {
          const o = C.createOscillator(), g = C.createGain(), a = T + i * 0.36;
          o.frequency.value = f * m; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.01); g.gain.exponentialRampToValueAtTime(0.001, a + 1);
          o.connect(g).connect(C.destination); o.start(a); o.stop(a + 1.05);
        }
      });
      setTimeout(() => void C.close(), 5000);
    } catch { /* 소리 없이 진행 */ }
  }
}
