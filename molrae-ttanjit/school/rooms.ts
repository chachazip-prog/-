/** 매점과 방송실 꾸밈(판정 없음): 매점 사장님과 진열대, 방송실 기계·스피커·방송부 친구 */
import type Phaser from 'phaser';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';
import { addPixelText, placeText } from '../ui/pixelText';

export function drawRooms(s: Phaser.Scene, ox: number): void {
  const O = color('outline'), at = (tx: number, ty: number): [number, number] => [ox + tx * TILE, ty * TILE];
  const who = (k: string, mood: string, tx: number, ty: number): void => {
    const [x, y] = at(tx + 0.5, ty + 1);
    s.add.image(x, y, ATLAS_KEY, `${k}/idle_down`).setOrigin(0.5, 1).setDepth(y - 1);
    s.add.image(x, y - 10, ATLAS_KEY, `head/${k}_front`).setOrigin(0.5, 1).setDepth(y - 0.5);
    s.add.image(x, y - 10, ATLAS_KEY, mood).setOrigin(0.5, 1).setDepth(y - 0.4);
  };
  const sign = (t: string, tx: number, y: number, bg: number): void => {
    const [x] = at(tx, 0), l = addPixelText(s, 0, 0, t, { role: 'label', color: 0xffffff }).setDepth(y + 20); placeText(l, x, y, 0.5, 0.5);
    s.add.rectangle(x, y, l.displayWidth + 8, 12, bg).setStrokeStyle(1, O).setDepth(y + 19);
  };
  // 방송실(x1~6, y8~11)
  const f = s.add.graphics().setDepth(-948), [rx, ry] = at(1, 8);
  f.fillStyle(0x6a5a86, 1).fillRect(rx, ry, 6 * TILE, 4 * TILE).fillStyle(0x7a6a98, 1);
  for (let i = 0; i < 24; i++) f.fillRect(rx + ((i * 29) % 94), ry + ((i * 17) % 62), 2, 1);
  const c = s.add.graphics().setDepth(9 * TILE + 1), [cx, cy] = at(2, 8);
  c.fillStyle(O, 1).fillRect(cx, cy + 1, 48, 16).fillStyle(0xaeb9d3, 1).fillRect(cx + 1, cy + 2, 46, 8).fillStyle(0x7b809e, 1).fillRect(cx + 1, cy + 11, 46, 5);
  for (let i = 0; i < 8; i++) c.fillStyle(O, 1).fillRect(cx + 4 + i * 4, cy + 3, 1, 6).fillStyle([0xff2e55, 0xffd21f, 0x58b368][i % 3]!, 1).fillRect(cx + 3 + i * 4, cy + 4 + ((i * 5) % 4), 3, 2);
  c.fillStyle(O, 1).fillRect(cx + 40, cy - 6, 2, 10).fillRect(cx + 37, cy - 11, 8, 7).fillStyle(0xe3e9f5, 1).fillRect(cx + 38, cy - 10, 6, 5);
  for (const tx of [1, 6]) {
    const [x, y] = at(tx, 8), b = s.add.graphics().setDepth(y + TILE);
    b.fillStyle(O, 1).fillRect(x + 2, y - 8, 12, 23).fillStyle(0x4a4870, 1).fillRect(x + 3, y - 7, 10, 21).fillStyle(0xe3e9f5, 1).fillCircle(x + 8, y - 2, 3).fillCircle(x + 8, y + 7, 4).fillStyle(O, 1).fillCircle(x + 8, y - 2, 1).fillCircle(x + 8, y + 7, 2);
  }
  sign('방송실', 3, 7 * TILE + 5, 0xff2e55);
  who('bg_buddy_f', 'mood/happy', 5, 10);
  // 매점(y26~): 사장님 앞 진열대
  who('helper_m', 'mood/calm', 2, 26);
  const k = s.add.graphics().setDepth(28 * TILE + 1), [kx, ky] = at(1, 27);
  k.fillStyle(O, 1).fillRect(kx, ky, 32, 16).fillStyle(0xe8b468, 1).fillRect(kx + 1, ky + 1, 30, 6).fillStyle(0xc8863c, 1).fillRect(kx + 1, ky + 8, 30, 7);
  [0xd98a3d, 0xff9db0, 0xffd21f, 0xffffff, 0x58b368, 0xff5c3a].forEach((q, i) => k.fillStyle(O, 1).fillRect(kx + 2 + i * 5, ky, 4, 6).fillStyle(q, 1).fillRect(kx + 3 + i * 5, ky + 1, 2, 4));
  sign('매점', 4.6, 26 * TILE - 7, 0x2f9bff);
}
