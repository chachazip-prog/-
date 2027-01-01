/**
 * 요일별 교실 꾸밈(판정 무관). 음악 = 피아노와 음표(돌아보기 전에 소리가 멈춤), 과학 = 불 끈 교실과 손전등
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { today } from '../content/quizData';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import { TILE } from '../render/tilemap';

const Y0 = 12; // 칠판 줄
/** 베토벤 '환희의 송가'(저작권 없음) */
const TUNE = [659, 659, 698, 784, 784, 698, 659, 587, 523, 523, 587, 659, 659, 587, 587, 0];

export class ClassLook {
  private readonly dark: Phaser.GameObjects.Graphics;
  private readonly fx: Phaser.GameObjects.Graphics;
  private ctx: AudioContext | null = null;
  private beat = 0;
  private note = 0;
  private clock = 0;
  private ducked = false;
  private bell = false;
  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: number) {
    this.dark = scene.add.graphics().setDepth(4000);
    this.fx = scene.add.graphics().setDepth(4001);
    if (today.w.kind === 'piano') {
      const g = scene.add.graphics().setDepth((Y0 + 1) * TILE - 2), x = offsetX + TILE - 6, y = Y0 * TILE - 3, O = color('outline');
      g.fillStyle(O, 1).fillRect(x, y, 32, 21).fillStyle(0x8a5528, 1).fillRect(x + 1, y + 1, 30, 19).fillStyle(0xc8863c, 1).fillRect(x + 1, y + 1, 30, 3).fillStyle(0xffffff, 1).fillRect(x + 10, y + 5, 12, 6);
      g.fillStyle(O, 1).fillRect(x, y + 13, 32, 6).fillStyle(0xffffff, 1).fillRect(x + 2, y + 14, 28, 4).fillStyle(O, 1);
      for (let i = 0; i < 7; i++) g.fillRect(x + 5 + i * 4, y + 14, 1, 4).fillRect(x + 4 + i * 4, y + 14, 2, 2);
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { void this.ctx?.close(); this.ctx = null; if (this.ducked) audio.unduckMain('class', 0.1); });
  }
  update(dt: number, on: boolean): void {
    const k = today.w.kind, fx = this.fx.clear();
    if (k === 'chalk') return;
    this.clock += dt;
    const boss = this.sim.floor.npcs.find((n) => n.def.actorId === 'senior' || n.def.actorId === 'team_lead');
    if (k === 'piano') {
      const play = on && !!boss && boss.mode === 'wait';
      if (on !== this.ducked) { this.ducked = on; if (on) audio.duckMain('class', 0, 0.2); else audio.unduckMain('class', 0.2); }
      if (!play) return;
      if ((this.beat -= dt) <= 0) { this.beat = 0.3; this.piano(TUNE[this.note++ % TUNE.length]!); }
      const x = this.offsetX + 1.5 * TILE, y = Y0 * TILE - 6;
      for (let i = 0; i < 3; i++) {
        const u = (this.clock * 0.6 + i / 3) % 1, nx = Math.round(x - 10 + i * 11 + Math.sin(u * 6 + i) * 3), ny = Math.round(y - u * 20);
        fx.fillStyle(i % 2 ? color('point') : color('outline'), 1 - u * 0.5).fillRect(nx, ny, 4, 3).fillRect(nx + 3, ny - 7, 1, 8).fillRect(nx + 3, ny - 7, 4, 2);
      }
      return;
    }
    const d = this.dark.clear();
    if (this.sim.phase === 'leave') this.bell = true;
    if (this.bell) return; // 종 치면 불 켜짐
    const x = this.offsetX + TILE, y = Y0 * TILE, w = 6 * TILE, h = 13 * TILE;
    d.fillStyle(0x101034, 0.5).fillRect(x, y + TILE, w, h - TILE);
    // 영상 화면 빛
    d.fillStyle(0xbfe4ff, 0.1 + 0.03 * Math.sin(this.clock * 5)).fillTriangle(x + 20, y + 14, x + w - 12, y + 14, x + w / 2, y + h * 0.75);
    if (!boss) return;
    const bx = this.offsetX + boss.x * TILE, by = boss.y * TILE - 2, lit = boss.mode === 'look', warn = boss.mode === 'tell';
    if (warn && Math.floor(this.clock * 12) % 2) fx.fillStyle(0xffe27a, 1).fillRect(Math.round(bx) - 2, Math.round(by) - 2, 5, 5);
    if (!lit) return;
    const a = (today.w.half * Math.PI) / 180, L = Math.min(11.6 * TILE, y + h - by), q = Math.tan(a) * L, l = Math.max(x, bx - q), r = Math.min(x + w, bx + q);
    fx.fillStyle(0xfff3b0, 0.42).beginPath(); fx.moveTo(bx - 2, by); fx.lineTo(bx + 2, by);
    const edge = (sx: number): void => { const t = (Math.abs(sx - bx)) / q; fx.lineTo(sx, by + L * t); };
    if (r < bx + q) edge(r); fx.lineTo(r, by + L); fx.lineTo(l, by + L); if (l > bx - q) edge(l);
    fx.closePath(); fx.fillPath();
  }
  private piano(f: number): void {
    if (!f || this.scene.sound.mute) return;
    try {
      const C = (this.ctx ??= new AudioContext()), T = C.currentTime + 0.01;
      for (const [m, v] of [[1, 0.1], [2, 0.03], [0.5, 0.04]] as const) {
        const o = C.createOscillator(), g = C.createGain();
        o.type = 'triangle'; o.frequency.value = f * m; g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(v, T + 0.008); g.gain.exponentialRampToValueAtTime(0.001, T + 0.5);
        o.connect(g).connect(C.destination); o.start(T); o.stop(T + 0.55);
      }
    } catch { /* 소리 없이 진행 */ }
  }
}
