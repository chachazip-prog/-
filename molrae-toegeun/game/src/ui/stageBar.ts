/**
 * T-353(REQ-047) 스테이지 진행 막대 그리기(타이틀·인트로·결과 보드·HUD 공용). 계산은 meta/stageBar(순수).
 * - 지난 칸 = 진하게(shirt), 오늘 칸 = point2, 남은 칸 = light. 위험색(point 빨강) 안 씀(D-025)
 * - 직급 경계 1px 눈금(outline). 새 그림 없음: 머리 = 플레이어 idle_down 위쪽, 경계 아이콘 = ranks.look.prop 그림의 실제 칠한 부분만 잘라 씀
 */
import Phaser from 'phaser';
import { cellX, type StageBarModel } from '../meta/stageBar';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';

export interface BarOpts {
  /** 오늘 칸 강조(지난 칸 수 < 오늘일 때만) */
  readonly today?: boolean;
  /** 테두리(큰 막대) */
  readonly frame?: boolean;
}

/**
 * 막대 그리기. done = 채운 일수(소수 허용, 결과 연출 n−1 → n). 엔드리스면 아무것도 안 그림
 */
export function drawStageBar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, m: StageBarModel, done: number, o: BarOpts = {}): void {
  if (m.endless || w <= 0 || h <= 0) return;
  const T = m.total;
  g.fillStyle(color('light'), 1).fillRect(x, y, w, h);
  const fx = x + Math.round(w * Math.max(0, Math.min(T, done)) / T);
  if (fx > x) g.fillStyle(color('shirt'), 1).fillRect(x, y, fx - x, h);
  if (o.today && done < m.day && m.day <= T) {
    const a = Math.max(fx, cellX(x, w, T, m.day)), b = Math.max(a + 1, cellX(x, w, T, m.day + 1));
    g.fillStyle(color('point2'), 1).fillRect(a, y, b - a, h);
  }
  for (const s of m.segs) if (s.from > 1) g.fillStyle(color('outline'), 1).fillRect(cellX(x, w, T, s.from), y, 1, h);
  if (o.frame) g.lineStyle(1, color('mid'), 1).strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
}

/** 프레임 안 실제 칠한 영역(알파 > 0). 한 번 계산해 캐시. 읽을 수 없으면 프레임 전체 */
const bboxCache = new Map<string, { x: number; y: number; w: number; h: number }>();
export function frameBBox(scene: Phaser.Scene, frame: string): { x: number; y: number; w: number; h: number } | null {
  const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
  if (!tex?.has(frame)) return null;
  const hit = bboxCache.get(frame);
  if (hit) return hit;
  const f = tex.get(frame);
  let out = { x: 0, y: 0, w: f.width, h: f.height };
  try {
    const src = tex.getSourceImage() as CanvasImageSource;
    const cv = document.createElement('canvas');
    cv.width = f.width; cv.height = f.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    if (cx) {
      cx.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.width, f.height);
      const d = cx.getImageData(0, 0, f.width, f.height).data;
      let x0 = f.width, y0 = f.height, x1 = -1, y1 = -1;
      for (let yy = 0; yy < f.height; yy++) for (let xx = 0; xx < f.width; xx++) if (d[(yy * f.width + xx) * 4 + 3]! > 0) {
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
      if (x1 >= 0) out = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
  } catch { /* 읽기 실패 = 프레임 전체 */ }
  bboxCache.set(frame, out);
  return out;
}

/** 잘라 낸 그림(칠한 부분만, 최대 maxH px 높이)을 가운데 아래 (cx, bottom)에. 없으면 null */
export function addCropped(scene: Phaser.Scene, frame: string, cx: number, bottom: number, maxH = 99, depth = 0, topOnly = false): Phaser.GameObjects.Image | null {
  const bb = frameBBox(scene, frame);
  if (!bb) return null;
  const h = Math.min(bb.h, maxH);
  const y = topOnly ? bb.y : bb.y + bb.h - h;
  const img = scene.add.image(0, 0, ATLAS_KEY, frame).setOrigin(0, 0).setScrollFactor(0).setDepth(depth);
  img.setCrop(bb.x, y, bb.w, h);
  img.setPosition(Math.round(cx - bb.w / 2) - bb.x, Math.round(bottom - h) - y);
  return img;
}

/** 오늘 칸 위 플레이어 머리(idle_down 위쪽 headPx줄). key/idle_down → player/idle_down */
export function addHeadMarker(scene: Phaser.Scene, key: string, cx: number, bottom: number, headPx = 9, depth = 0): Phaser.GameObjects.Image | null {
  const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
  const fr = [`${key}/idle_down`, 'player/idle_down'].find((f) => tex?.has(f));
  return fr ? addCropped(scene, fr, cx, bottom, headPx, depth, true) : null;
}

/** 직급 경계 아이콘(다음 직급 소품). 반환 = 만든 그림들 */
export function addMilestoneIcons(scene: Phaser.Scene, x: number, w: number, bottom: number, m: StageBarModel, props: Readonly<Record<string, string>>, depth = 0): Phaser.GameObjects.Image[] {
  const out: Phaser.GameObjects.Image[] = [];
  if (m.endless) return out;
  const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
  for (const s of m.segs) {
    if (s.from <= 1) continue;
    const p = props[s.id];
    const fr = p ? [`${p}_down`, p].find((f) => tex?.has(f)) : undefined;
    const img = fr ? addCropped(scene, fr, cellX(x, w, m.total, s.from), bottom, 8, depth) : null;
    if (img) out.push(img);
  }
  return out;
}

/** 플레이어 외형(m|f|null) → 그림 키 */
export function playerKeyOf(scene: Phaser.Scene, variant: string | null | undefined): string {
  const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
  return variant && tex?.has(`player_${variant}/idle_down`) ? `player_${variant}` : 'player';
}
