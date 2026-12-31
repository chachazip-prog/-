/**
 * T-450(D-291 C안) 바닥 그림자·창가 햇살(표시 전용, 판정 무관). 바닥 그림에 한 번 구워 넣어 매 프레임 비용이 없다.
 * - 벽 밑·가구 아래와 오른쪽에 옅은 그림자, 창문(tile/wall_window) 아래 바닥에 옅은 햇살(경비 손전등 콘과 헷갈리지 않게 흰 기운)
 */
import type Phaser from 'phaser';
import { TILE } from './tilemap';

const INK = 0x2a2140, SUN = 0xfff6dc;

interface FloorMap { readonly width: number; readonly height: number; readonly walkable: ArrayLike<unknown> }

export function bakeFloorLight(scene: Phaser.Scene, rt: Phaser.GameObjects.RenderTexture, map: FloorMap, ground: readonly string[]): void {
  const W = map.width, H = map.height;
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.walkable[y * W + x];
  const wall = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || /\/(wall_|elev_|freight_)/.test(ground[y * W + x] ?? '');
  const g = scene.add.graphics().setVisible(false); // 배포용 엔진에는 make.graphics가 없음
  const box = (a: number, x: number, y: number, w: number, h: number) => g.fillStyle(INK, a).fillRect(x, y, w, h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!open(x, y)) continue;
    const X = x * TILE, Y = y * TILE;
    if (wall(x, y - 1)) { box(0.16, X, Y, TILE, 3); box(0.08, X, Y + 3, TILE, 3); }
    else if (!open(x, y - 1)) { box(0.18, X + 1, Y, TILE, 2); box(0.09, X + 2, Y + 2, TILE - 1, 2); }
    if (wall(x - 1, y)) box(0.1, X, Y, 3, TILE);
    else if (!open(x - 1, y)) box(0.12, X, Y + 3, 3, TILE - 3);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (ground[y * W + x] !== 'tile/wall_window') continue;
    // 창 두 짝: 바닥이 이어지는 칸까지만(최대 2칸) 왼쪽으로 비스듬히
    let n = 0;
    while (n < 2 && open(x, y + 1 + n) && (n === 0 || open(x - 1, y + 1 + n))) n++;
    for (let r = 0; r < n * TILE; r++) {
      const s = Math.floor(r / 3);
      g.fillStyle(SUN, 0.34 * (1 - r / (2.4 * TILE)));
      for (const o of [2, 9]) { const l = Math.max(x * TILE + o - s, open(x - 1, y + 1) ? 0 : x * TILE); const e = x * TILE + o + 6 - s; if (e > l) g.fillRect(l, (y + 1) * TILE + r, e - l, 1); }
    }
  }
  // T-460 천장 조명: 5×7칸마다 두 겹의 옅은 빛 웅덩이(도트 계단, 걸을 수 있는 칸에만)
  for (let ty = 4; ty < H; ty += 7) for (let tx = 3 + ((ty - 4) / 7 % 2) * 3; tx < W; tx += 6) {
    const cx = tx * TILE + 8, cy = ty * TILE + 8;
    for (const [rx, ry] of [[40, 26], [26, 16]] as const) for (let dy = -ry; dy < ry; dy += 2) {
      const half = Math.round(rx * Math.sqrt(1 - ((dy + 1) / ry) ** 2) / 2) * 2, Y = cy + dy;
      for (let X = cx - half; X < cx + half;) {
        const col = Math.floor(X / TILE), e = Math.min(cx + half, (col + 1) * TILE);
        if (open(col, Math.floor(Y / TILE))) g.fillStyle(SUN, 0.16).fillRect(X, Y, e - X, 2);
        X = e;
      }
    }
  }
  g.setVisible(true);
  rt.draw(g, 0, 0);
  g.destroy();
}
