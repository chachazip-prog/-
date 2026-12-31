/** 학교편 시험판: 4교시 종이 치면 친구들이 급식실로 달림. 화면 표시와 등수만(판정 무관) */
import Phaser from 'phaser';
import type { DaySim } from '../core';
import { LOGICAL_WIDTH } from '../config/display';
import { TILE } from '../render/tilemap';
import { color } from '../render/palette';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { ATLAS_KEY } from '../render/sprites';

/** 친구들이 급식실 문에 닿는 시각(종 친 뒤 초) */
const ARRIVE = [8.6, 9.6, 10.6, 11.6, 12.8, 14.2, 15.8, 17.6, 19.6] as const;
const WHO = ['bg_a_m', 'bg_b_f', 'bg_c_m', 'bg_a_f', 'bg_buddy_m', 'bg_b_m', 'bg_c_f', 'bg_buddy_f', 'bg_a_m'] as const;
const KEY = 'school.best';

export class LunchRace {
  private t = -1;
  private shown = 0;
  private done = 0;
  private runners: { s: Phaser.GameObjects.Sprite; h: Phaser.GameObjects.Image; at: number; x: number; k: string }[] = [];
  private readonly text: UIText;
  private readonly box: Phaser.GameObjects.Rectangle;
  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: number) {
    this.box = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 1).setStrokeStyle(1, color('outline')).setScrollFactor(0).setDepth(9989).setVisible(false);
    this.text = addPixelText(scene, 0, 0, '', { role: 'body', color: color('point') }).setScrollFactor(0).setDepth(9990).setVisible(false);
  }
  /** 지금 도착하면 몇 등 */
  private rankAt(sec: number): number { return 1 + ARRIVE.filter((a) => a < sec).length; }
  get result(): { rank: number; sec: number; best: number } | null {
    if (!this.done) return null;
    const rank = this.rankAt(this.done);
    let best = rank;
    try { best = Math.min(rank, Number(localStorage.getItem(KEY)) || 99); localStorage.setItem(KEY, String(best)); } catch { /* 저장 불가 */ }
    return { rank, sec: this.done, best };
  }
  update(dt: number, clear: boolean): void {
    if (this.sim.phase === 'leave' && this.t < 0) this.start();
    this.text.setVisible(clear && this.t >= 0 && !this.done); this.box.setVisible(this.text.visible);
    if (this.t < 0 || !clear) return;
    this.t += dt;
    const st = this.sim.leaveStage;
    if (!this.done && (st === 'lobby' || st === 'elevator' || st === 'done')) this.done = this.t;
    const r = this.rankAt(this.t);
    if (r !== this.shown) { this.shown = r; setPixelText(this.text, `지금 ${r}등`); placeText(this.text, LOGICAL_WIDTH / 2, 34, 0.5, 0.5); fitPanel(this.box, this.text, 5, 2); }
    const y0 = 28.6, gateY = 4.5;
    this.runners.forEach((q, i) => {
      const lead = 5.2, k = (this.t - (q.at - lead)) / lead;
      if (k < 0) return;
      q.s.setVisible(true); q.h.setVisible(true);
      const lineY = 2.7, lineX = i % 2 ? 3.4 - (i >> 1) * 0.5 : 6.6 + (i >> 1) * 0.5;
      const over = this.t - q.at;
      const x = over <= 0 ? q.x : q.x + (lineX - q.x) * Math.min(1, over / 0.7), y = over <= 0 ? y0 + (gateY - y0) * k : Math.max(lineY, gateY - over * 3);
      q.s.setPosition(this.offsetX + x * TILE + TILE / 2, (y + 1) * TILE).setDepth((y + 1) * TILE);
      q.h.setPosition(q.s.x, q.s.y - 10 - (over < 0 ? Math.floor(this.t * 9 + i) % 2 : 0)).setDepth(q.s.depth + 0.5);
      if (over > 0.8 && q.s.anims.isPlaying) { q.s.anims.stop(); q.s.setFrame(`${q.k}/idle_up`); }
    });
  }
  private start(): void {
    this.t = 0;
    this.bell();
    this.runners = ARRIVE.map((at, i) => {
      const k = WHO[i]!, s = this.scene.add.sprite(-99, -99, ATLAS_KEY, `${k}/idle_up`).setOrigin(0.5, 1).setVisible(false);
      s.play({ key: `${k}/walk_up`, repeat: -1, frameRate: 16 });
      const h = this.scene.add.image(-99, -99, ATLAS_KEY, `head/${k}_back`).setOrigin(0.5, 1).setVisible(false);
      return { s, h, at, k, x: 5 + (i % 2 ? 0.3 : -0.3) };
    });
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
