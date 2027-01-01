/**
 * 급식실까지 다다닥 달리기. 누를수록 힘이 차고 빨라짐(안 누르면 걷는 빠르기).
 * 젖은 바닥: 노란 표지판 앞에서 버튼이 바뀜 → 밟고 있는 동안 누르면 미끄덩(0.9초 멈춤), 표지판부터는 손을 떼도 힘이 줄지 않고 그대로 지나감
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { deckBottomPx, HUD_BOTTOM_PX, HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { today } from '../content/quizData';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import { TILE } from '../render/tilemap';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';

const D = 10150, X = 5, W = LOGICAL_WIDTH - 10, H = 38;
const GAIN = 0.17, FADE = 1, SLOW = 0.85, FAST = 0.95, SLIP = 0.9, WARN = 3.2;

export class Mash {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly text: UIText;
  private readonly oops: UIText;
  private e = 0;
  private press = 0;
  private stun = 0;
  private retry = 0;
  private go = false;
  private clock = 0;
  private idle = 0;
  private safe = 0;
  /** 매점에서 사 온 빵 힘: 덜 지침 */
  private get bread(): boolean { return this.sim.finished('coffee'); }
  taps = 0;
  slips = 0;
  constructor(scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: number) {
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(D).setVisible(false);
    this.fx = scene.add.graphics().setDepth(4990);
    this.text = addPixelText(scene, 0, 0, '', { role: 'body', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(D + 1).setVisible(false);
    this.oops = addPixelText(scene, 0, 0, '미끄덩!', { role: 'body', color: color('point') }).setDepth(5002).setVisible(false);
    // 젖은 바닥과 표지판(수업 중에도 보임 = 미리 알 수 있음)
    const w = scene.add.graphics().setDepth(-945);
    for (const [y, n] of today.w.wet) {
      const px = offsetX + 8 * TILE, py = y * TILE, h = n * TILE;
      w.fillStyle(0x8fd0f0, 1).fillRect(px + 3, py, 2 * TILE - 6, h).fillRect(px + 1, py + 4, 2 * TILE - 2, h - 9);
      w.fillStyle(0xc9ecff, 1).fillRect(px + 7, py + 4, 9, 2).fillRect(px + 18, py + 11, 7, 2).fillRect(px + 5, py + h - 8, 6, 2);
      const s = scene.add.graphics().setDepth((y + n) * TILE + 6), sx = px + 2 * TILE - 9, sy = py + h - 4;
      s.fillStyle(color('outline'), 1).fillTriangle(sx - 6, sy + 10, sx + 7, sy + 10, sx + 0.5, sy - 7).fillStyle(0xffd21f, 1).fillTriangle(sx - 4, sy + 9, sx + 5, sy + 9, sx + 0.5, sy - 4).fillStyle(color('outline'), 1).fillRect(sx, sy, 1, 4).fillRect(sx, sy + 6, 1, 1);
    }
  }
  /** 종 칠 때 자리 밖이면 책 덮으러 자리까지도 달림 */
  private get home(): boolean { return this.sim.leaveStage === 'pack' && !this.sim.playerAtSeat; }
  get on(): boolean { return this.sim.phase === 'leave' && (this.sim.leaveStage === 'walk' || this.home); }
  /** 0 = 마른 바닥, 1 = 곧 젖은 바닥, 2 = 밟는 중 */
  get wet(): 0 | 1 | 2 {
    const p = this.sim.floor.player;
    if (p.x < 7.5) return 0;
    let r: 0 | 1 | 2 = 0;
    for (const [y, n] of today.w.wet) { if (p.y >= y && p.y < y + n) return 2; if (p.y >= y + n && p.y < y + n + WARN) r = 1; }
    return r;
  }
  /** 달리는 동안 위쪽 줄을 뺀 화면 전체가 버튼 */
  tap(_x: number, y: number): boolean {
    if (!this.on || y < HUD_TOP_PX) return false;
    this.go = true; this.press = 0.07; this.taps++;
    if (this.stun > 0) return true;
    if (this.wet === 2 && this.safe > 0) return true; // 한 웅덩이에 한 번만
    if (this.wet === 2) { this.safe = SLIP + 1.4; this.stun = SLIP; this.e = 0; this.slips++; audio.sfx('sfx_gate_beep'); return true; }
    this.e = Math.min(1, this.e + GAIN);
    audio.sfx('sfx_tap', 0.35 + this.e * 0.4);
    return true;
  }
  update(dt: number, clear: boolean): void {
    const on = clear && this.on, f = this.sim.floor, g = this.g.clear().setVisible(on), fx = this.fx.clear();
    this.text.setVisible(on); this.oops.setVisible(on && this.stun > 0);
    if (!on) { if (this.go && !this.on) { this.go = false; f.playerSpeedMul = 1; } return; }
    if (!this.go && (this.idle += dt) > 1.2) this.go = true; // 안 눌러도 걷기는 함
    this.clock += dt; this.press -= dt; this.safe -= dt; this.stun = Math.max(0, this.stun - dt);
    const w = this.wet, p = f.player;
    if (!w) this.e = Math.max(0, this.e - FADE * (this.bread ? 0.78 : 1) * dt);
    f.playerSpeedMul = this.stun > 0 ? 0.02 : SLOW + FAST * this.e;
    if (this.go && p.mode !== 'moving' && (this.retry -= dt) <= 0) { this.retry = 0.25; this.sim.tapChip('leave'); }
    const px = this.offsetX + p.x * TILE, py = p.y * TILE + 7;
    if (this.stun > 0) { placeText(this.oops, px, py - 44, 0.5, 0.5); fx.fillStyle(0x8fd0f0, 1); for (let i = 0; i < 6; i++) fx.fillRect(Math.round(px + Math.cos(i * 1.05) * (7 + (SLIP - this.stun) * 16)), Math.round(py - 4 + Math.sin(i * 1.05) * 6 - Math.sin(this.stun * 3) * 6), 2, 2); }
    else if (this.e > 0.25) { // 뒤로 날리는 먼지와 속도선
      fx.fillStyle(0xffffff, 0.9);
      for (let i = 0; i < 3 + this.e * 5; i++) { const k = (this.clock * 3 + i * 0.37) % 1; fx.fillRect(Math.round(px - 7 + ((i * 5) % 15)), Math.round(py + k * 14), k < 0.5 ? 2 : 1, this.e > 0.7 ? 4 : 2); }
    }
    // 큰 버튼 + 힘 막대
    const y = LOGICAL_HEIGHT - (deckBottomPx() - HUD_BOTTOM_PX) - H - 3, dn = this.press > 0 ? 2 : 0, beat = Math.floor(this.clock * 6) % 2 === 0;
    const face = this.stun > 0 ? 0xdfe4f0 : w ? 0xffd21f : beat ? 0xfff0a8 : 0xfff8d8;
    g.fillStyle(color('outline'), 1).fillRect(X + 1, y, W - 2, H).fillRect(X, y + 1, W, H - 2).fillStyle(w ? 0xc89a10 : 0x8b93b5, 1).fillRect(X + 1, y + H - 5, W - 2, 4);
    g.fillStyle(face, 1).fillRect(X + 1, y + 1 + dn, W - 2, H - 6);
    g.fillStyle(0xc3cade, 1).fillRect(X + 8, y + 26 + dn, W - 16, 4).fillStyle(this.e > 0.7 ? color('point') : color('green_sh'), 1).fillRect(X + 8, y + 26 + dn, Math.round((W - 16) * this.e), 4);
    setPixelText(this.text, this.stun > 0 ? '으악!' : w ? '젖은 바닥! 손 떼!' : this.home ? '책 덮으러 자리로!' : this.taps ? (this.bread ? '빵 힘으로 다다다!' : '다다다다다!') : '다다다 눌러서 달려!');
    placeText(this.text, LOGICAL_WIDTH / 2, y + 14 + dn, 0.5, 0.5);
  }
}
