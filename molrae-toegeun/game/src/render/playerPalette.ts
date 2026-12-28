/**
 * 플레이어 옷 색 바꾸기(T-225에서 분리, T-429): 아틀라스에서 플레이어 프레임 안의 팔레트 역할 색만 바꿔 다시 올림(남녀 같은 규칙, 새 그림 0B).
 */
import Phaser from 'phaser';
import { PAL } from './palette';
import { ATLAS_KEY } from './sprites';

let pristine: CanvasRenderingContext2D | null = null;
let work: HTMLCanvasElement | null = null;
let applied = '';

const rgb = (n: number): [number, number, number] => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

/** 아틀라스 원본(처음 바꾸기 전) 픽셀. 다른 직급에는 늘 원본에서 다시 바꿈 */
export function pristineAtlas(scene: Phaser.Scene): CanvasRenderingContext2D | null {
  if (pristine) return pristine;
  try {
    const src = scene.textures.get(ATLAS_KEY).source[0];
    if (!src) return null;
    const img = src.image as HTMLImageElement | HTMLCanvasElement;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0);
    return pristine = g;
  } catch { return null; }
}

/** 옷의 밝은 면 = 옷 색에 따뜻한 빛 24%(art/tools/polish.py cloth_hl과 같은 계산) */
const clothHl = (c: readonly [number, number, number]): [number, number, number] => {
  const f = (a: number, b: number): number => Math.min(255, Math.round((a + (b - a) * 0.24) / 8) * 8);
  return [f(c[0], 255), f(c[1], 240), f(c[2], 200)];
};

/** 역할 색 → 바꿀 색(제자리). 반환: 바뀐 픽셀이 있는가 */
export function recolor(d: Uint8ClampedArray, palette: Readonly<Record<string, string>>): boolean {
  const map = new Map<number, [number, number, number]>();
  for (const [role, hex] of Object.entries(palette)) {
    const from = PAL[role];
    if (from === undefined) continue;
    const to = rgb(parseInt(hex.slice(1), 16)), hl = clothHl(rgb(from));
    map.set(from, to);
    // T-465 옷의 밝은 면도 새 옷 색 기준으로
    if (role === 'shirt' || role === 'dark') map.set((hl[0] << 16) | (hl[1] << 8) | hl[2], clothHl(to));
  }
  let changed = false;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const to = map.get((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    if (to) { d[i] = to[0]; d[i + 1] = to[1]; d[i + 2] = to[2]; changed = true; }
  }
  return changed;
}

/** 플레이어 프레임 옷 색 바꾸기. 반환: 바꿨는가(지원 안 되는 환경이면 false, 그림 그대로) */
export function applyPlayerPalette(scene: Phaser.Scene, playerKey: string, palette: Readonly<Record<string, string>> | null): boolean {
  const sig = palette && Object.keys(palette).length ? `${playerKey}|${JSON.stringify(palette)}` : '';
  if (sig === applied) return true;
  try {
    const tex = scene.textures.get(ATLAS_KEY);
    const src = tex.source[0], orig = pristineAtlas(scene);
    if (!src || !orig) return false;
    if (!work) {
      work = document.createElement('canvas');
      work.width = orig.canvas.width; work.height = orig.canvas.height;
      src.image = work;
      src.isCanvas = true;
    }
    const ctx = work.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, work.width, work.height);
    ctx.drawImage(orig.canvas, 0, 0);
    if (sig) for (const name of tex.getFrameNames()) {
      if (!name.startsWith(`${playerKey}/`)) continue;
      const f = tex.get(name);
      if (f.cutWidth <= 0 || f.cutHeight <= 0) continue;
      // 원본에서 읽음: 여러 이름이 같은 칸을 함께 써도 두 번 바뀌지 않음
      const id = orig.getImageData(f.cutX, f.cutY, f.cutWidth, f.cutHeight);
      if (recolor(id.data, palette!)) ctx.putImageData(id, f.cutX, f.cutY);
    }
    src.update();
    applied = sig;
    return true;
  } catch {
    return false;
  }
}
