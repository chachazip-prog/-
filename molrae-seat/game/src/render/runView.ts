import type Phaser from 'phaser';
import type { RunSim } from '../core/run';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { H, W } from './layout';

/** 소실점(gdd §7-3) */
const VX = 90, VY = 110;
/** 앞쪽 rel(m)의 원근 배율 */
const S = (rel: number): number => 3 / (Math.max(0, rel) + 3);
const floorY = (rel: number): number => VY + (H - VY) * S(rel);

/**
 * 퇴근 레일 질주 렌더(1인칭 통로). 매 프레임 Graphics로 다시 그린다(사각형 수십 개).
 * 흔들림·번쩍임 없음, 머리 흔들림(보행 바운스) 없음(멀미 방지).
 */
export class RunView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly marks: UIText[] = [];
  private readonly info: UIText;
  private readonly hint: UIText;
  private paper = 0;
  private readonly all: Phaser.GameObjects.GameObject[] = [];

  constructor(scene: Phaser.Scene, watchers: number) {
    this.g = scene.add.graphics(); this.all.push(this.g);
    for (let i = 0; i < watchers; i++) { const t = addPixelText(scene, 0, 0, '', { role: 'body', color: 0x8a4b1f }); this.marks.push(t); this.all.push(t); }
    this.info = addPixelText(scene, 3, 4, '', { role: 'num', color: 0x2a2a35 }); this.all.push(this.info);
    this.hint = addPixelText(scene, 0, 0, '누르고 있으면 멈춤', { role: 'label', color: 0xffffff }); this.all.push(this.hint);
    placeText(this.hint, W / 2, H - 14, 0.5, 0.5);
  }

  setVisible(v: boolean): void { for (const o of this.all) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(v); }

  render(r: RunSim, dt: number): void {
    const g = this.g;
    g.clear();
    // 하늘·천장·바닥
    g.fillStyle(0xf2eee6, 1); g.fillRect(0, 0, W, VY);
    g.fillStyle(0x9c98ad, 1); g.fillRect(0, VY, W, H - VY);
    // 천장 조명 줄(원근)
    for (let m = Math.floor(r.pos / 4) * 4; m < r.pos + 60; m += 4) {
      const rel = m - r.pos; if (rel <= 0.2) continue;
      const s = S(rel), y = Math.round(VY - (VY - 4) * s);
      g.fillStyle(0xfffbe6, 1); g.fillRect(Math.round(VX - 20 * s), y, Math.max(1, Math.round(40 * s)), Math.max(1, Math.round(4 * s)));
    }
    // 바닥 줄무늬(속도감)
    for (let m = Math.floor(r.pos / 3) * 3; m < r.pos + 60; m += 3) {
      const rel = m - r.pos; if (rel <= 0) continue;
      g.fillStyle(0x8a869c, 1); g.fillRect(0, Math.round(floorY(rel)), W, Math.max(1, Math.round(2 * S(rel))));
    }
    // 엘리베이터(레일 끝)
    const relE = r.p.length - r.pos;
    {
      const s = S(relE), fy = floorY(relE);
      const w = Math.round(64 * s), h = Math.round(110 * s);
      g.fillStyle(0x6b6f80, 1); g.fillRect(VX - Math.round(w / 2) - 2, Math.round(fy - h) - 2, w + 4, h + 2);
      g.fillStyle(0xcfd4dc, 1); g.fillRect(VX - Math.round(w / 2), Math.round(fy - h), w, h);
      g.fillStyle(0x6b6f80, 1); g.fillRect(VX, Math.round(fy - h), 1, h);
      g.fillStyle(0xf6e27a, 1); g.fillRect(VX - 2, Math.round(fy - h) - Math.max(3, Math.round(10 * s)), 4, Math.max(2, Math.round(4 * s)));
    }
    // 양옆 칸막이(멀리서 가까이 순서로 덧그림)
    for (let m = Math.ceil((r.pos + 60) / 5) * 5; m >= Math.floor(r.pos / 5) * 5; m -= 5) {
      const rel = m - r.pos; if (rel <= 0.3 || m > r.p.length - 2) continue;
      const s = S(rel), fy = floorY(rel), ph = Math.round(48 * s), pw = Math.max(2, Math.round(46 * s));
      for (const side of [-1, 1]) {
        const x = side < 0 ? Math.round(VX - 50 * s - pw) : Math.round(VX + 50 * s);
        g.fillStyle(0x8ea4b8, 1); g.fillRect(x, Math.round(fy - ph), pw, ph);
        g.fillStyle(0xcdd3dc, 1); g.fillRect(x, Math.round(fy - ph), pw, Math.max(1, Math.round(3 * s)));
      }
    }
    // 감시 동료 + 위험 구간(바닥에 옅은 띠)
    const order = [...r.watchers].sort((a, b) => b.pos - a.pos);
    for (const w of order) {
      const rel = w.pos - r.pos;
      const t = this.marks[w.id]!;
      if (rel <= 0.3 || rel > 60) { t.setVisible(false); continue; }
      const s = S(rel), fy = floorY(rel);
      if (w.state === 'look') {
        const y0 = Math.round(floorY(rel)), y1 = Math.round(floorY(Math.max(0, rel - r.p.sightRange)));
        g.fillStyle(0xf6e27a, 0.35); g.fillRect(0, y0, W, Math.max(1, y1 - y0));
      }
      const cx = Math.round(VX + w.side * 62 * s), hs = Math.max(2, Math.round(16 * s));
      const headY = Math.round(fy - 58 * s);
      g.fillStyle(0x6f86b0, 1); g.fillRect(cx - hs, headY + hs, hs * 2, Math.round(12 * s));
      const facing = w.state === 'look' ? 1 : w.state === 'warn' ? 0.5 : 0;
      g.fillStyle(0x3b2e28, 1); g.fillRect(cx - Math.round(hs / 2), headY, hs, hs);
      if (facing > 0) {
        g.fillStyle(0xf0c9a0, 1);
        const fw = Math.round(hs * facing);
        g.fillRect(w.side < 0 ? cx + Math.round(hs / 2) - fw : cx - Math.round(hs / 2), headY + Math.round(hs * 0.25), fw, Math.round(hs * 0.75));
      }
      setPixelText(t, w.state === 'look' ? '!' : w.state === 'warn' ? '?' : '');
      t.setVisible(w.state === 'look' || w.state === 'warn');
      placeText(t, cx, headY - 3, 0.5, 1);
    }
    // 멈춤 = 서류 보는 척(손에 든 서류가 아래에서 올라옴, 0.1초 이징)
    this.paper += ((r.hidden ? 1 : 0) - this.paper) * Math.min(1, dt / 0.06);
    if (this.paper > 0.02) {
      const py = Math.round(H - 120 * this.paper);
      g.fillStyle(0xf0c9a0, 1); g.fillRect(30, py + 60, 14, 30); g.fillRect(136, py + 60, 14, 30);
      g.fillStyle(0xfbfbf7, 1); g.fillRect(36, py, 108, 90);
      g.fillStyle(0xbcc3cf, 1); for (let i = 0; i < 8; i++) g.fillRect(44, py + 10 + i * 9, 60 + ((i * 29) % 30), 2);
    }
    // HUD: 진행·남은 시간·의심
    g.fillStyle(0xf2eee6, 1); g.fillRect(0, 0, W, 18);
    g.fillStyle(0xc8c2b4, 1); g.fillRect(40, 7, 80, 4);
    g.fillStyle(0x4a6fa5, 1); g.fillRect(40, 7, Math.round(80 * (r.pos / r.p.length)), 4);
    g.fillStyle(0xc8c2b4, 1); g.fillRect(130, 7, 44, 4);
    g.fillStyle(0xb5534f, 1); g.fillRect(130, 7, Math.round(44 * (r.suspicion / 100)), 4);
    setPixelText(this.info, `${Math.max(0, r.p.timeLimitSec - r.t).toFixed(1)}`);
    g.fillStyle(0x2a2a35, 0.6); g.fillRect(0, H - 26, W, 26);
  }
}
