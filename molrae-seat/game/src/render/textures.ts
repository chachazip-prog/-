import type Phaser from 'phaser';
import { BOSS_HEIGHTS, H, HORIZON, LAYERS, W, layerWidth } from './layout';

/**
 * 자리표시 도트 그림(S-T-002). 아트 산출물이 오기 전까지 캔버스 2D로 직접 찍는다(외부 에셋 없음).
 * 모든 좌표는 정수, 안티앨리어싱 없는 fillRect만 사용.
 */
export const PAL = {
  ceiling: '#f2eee6', ceilLight: '#fffbe6', wall: '#e6dfd0', wallShade: '#d3cbb9', floor: '#9c98ad', floorLine: '#8a869c',
  sky1: '#f7c98f', sky2: '#f2a774', sky3: '#c9a3c2', frame: '#6b6f80',
  deskTop: '#c99f6b', deskEdge: '#e0bb88', deskShadow: '#8a6640',
  monFrame: '#3b3e4c', monScreen: '#d5ebf5', monLine: '#7d9db5',
  part: '#8ea4b8', partDark: '#71879c', partRail: '#cdd3dc',
  skin: '#f0c9a0', skin2: '#d9a77c', hair: '#3b2e28', hair2: '#6b4a32', shirt: '#fbfbf7', tie: '#b5534f', pants: '#3b4058', shoe: '#22232b',
  ink: '#2a2a35', mug: '#e86f5c', key: '#d9dce3', keyDark: '#a9aebb', bag: '#5f7f63', bagDark: '#465f4a',
};

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d 없음');
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}
function r(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 레이어 캔버스: 월드 x(패널 좌표) → 캔버스 x = wx + W*f */
function layer(f: number): [HTMLCanvasElement, Ctx, (wx: number) => number] {
  const [c, ctx] = canvas(layerWidth(f), H);
  const off = Math.round(W * f);
  return [c, ctx, (wx) => wx + off];
}

function drawFar(): HTMLCanvasElement {
  const f = LAYERS.far;
  const [c, ctx, X] = layer(f);
  const w = c.width;
  r(ctx, PAL.ceiling, 0, 0, w, 62);
  r(ctx, PAL.wall, 0, 62, w, HORIZON - 62 + 10);
  r(ctx, PAL.wallShade, 0, 62, w, 3);
  r(ctx, PAL.floor, 0, HORIZON + 10, w, H);
  // 천장 조명 줄
  for (let i = -3; i < 8; i++) r(ctx, PAL.ceilLight, X(i * 60 + 10), 20 + (i % 2) * 6, 36, 4);
  // 정면 창문(저녁 하늘: 퇴근 직전)
  const wx = X(18), ww = 144;
  r(ctx, PAL.frame, wx - 2, 72, ww + 4, 46);
  const sky = [PAL.sky3, PAL.sky2, PAL.sky1];
  for (let i = 0; i < 3; i++) r(ctx, sky[i]!, wx, 74 + i * 14, ww, 14);
  for (let i = 1; i < 4; i++) r(ctx, PAL.frame, wx + i * 36, 74, 2, 42);
  // 먼 빌딩 실루엣
  for (let i = 0; i < 9; i++) r(ctx, '#a08aa8', wx + i * 16 + 2, 100 - ((i * 7) % 13), 10, 16 + ((i * 7) % 13));
  // 왼쪽: 통로 끝(문)
  r(ctx, PAL.wallShade, X(-112), 84, 44, 66);
  r(ctx, '#8c7b6a', X(-104), 98, 28, 52);
  r(ctx, '#7fd18b', X(-100), 90, 20, 5); // 비상구 표시(문자 없음)
  // 오른쪽: 먼 파티션 줄
  for (let i = 0; i < 4; i++) r(ctx, PAL.partDark, X(196 + i * 40), 118, 34, 32);
  return c;
}

function drawMid(): HTMLCanvasElement {
  const f = LAYERS.mid;
  const [c, ctx, X] = layer(f);
  // --- 왼쪽 패널: 통로 바닥(원근 사다리꼴, 행 단위) ---
  const vx = -90, top = HORIZON + 10;
  for (let y = top; y < H; y++) {
    const t = (y - top) / (H - top);
    const half = 6 + 100 * t, cx = vx + 70 * t;
    r(ctx, PAL.floor, X(cx - half), y, half * 2, 1);
  }
  // 바닥 타일 선(원근 간격)
  for (let k = 1; k < 9; k++) {
    const z = k * 0.9, t = 1 - 1 / (1 + z * 0.55);
    const y = Math.round(top + (H - top) * t);
    const half = 6 + 100 * t, cx = vx + 70 * t;
    r(ctx, PAL.floorLine, X(cx - half), y, half * 2, 1);
  }
  // 통로 왼쪽 책상 줄(멀수록 작게)
  for (let k = 0; k < 5; k++) {
    const t = 0.1 + k * 0.2, s = t;
    const x = X(vx - 14 - 100 * t), y = top + (H - top) * t;
    r(ctx, PAL.part, x - 40 * s, y - 50 * s - 6, 40 * s + 6, 50 * s + 6);
    r(ctx, PAL.partRail, x - 40 * s, y - 50 * s - 8, 40 * s + 6, 2);
  }
  // --- 정면 패널: 내 칸막이(뒤)·모니터 ---
  r(ctx, PAL.part, X(-6), 96, 192, 140);
  r(ctx, PAL.partRail, X(-6), 92, 192, 4);
  r(ctx, PAL.partDark, X(-6), 96, 3, 140);
  // 메모지
  r(ctx, '#f6e27a', X(14), 110, 14, 14); r(ctx, '#f7a6b8', X(150), 116, 12, 12);
  // 모니터
  r(ctx, PAL.monFrame, X(40), 74, 100, 74);
  r(ctx, PAL.monScreen, X(45), 79, 90, 60);
  r(ctx, PAL.monFrame, X(84), 148, 12, 16);
  r(ctx, PAL.monFrame, X(70), 162, 40, 5);
  // --- 오른쪽 패널: 옆 칸막이 너머 동료 + 내 짐 선반 ---
  // 동료 머리(칸막이 너머)
  r(ctx, PAL.hair2, X(262), 70, 26, 12); r(ctx, PAL.skin2, X(264), 80, 22, 18); r(ctx, PAL.ink, X(268), 86, 3, 3); r(ctx, PAL.ink, X(279), 86, 3, 3);
  r(ctx, '#bfe3ff', X(300), 84, 40, 14); // 동료 모니터 빛
  r(ctx, PAL.part, X(186), 96, 180, 150);
  r(ctx, PAL.partRail, X(186), 92, 180, 4);
  r(ctx, PAL.partDark, X(186), 96, 4, 150);
  // 짐 선반
  r(ctx, PAL.deskShadow, X(250), 196, 110, 6);
  return c;
}

function drawNear(): HTMLCanvasElement {
  const f = LAYERS.near;
  const [c, ctx, X] = layer(f);
  const w = c.width;
  // 책상 상판(정면~오른쪽)
  const x0 = X(-14);
  r(ctx, PAL.deskEdge, x0, 228, w - x0, 4);
  r(ctx, PAL.deskTop, x0, 232, w - x0, 70);
  r(ctx, PAL.deskShadow, x0, 302, w - x0, 18);
  // 키보드·마우스·머그
  r(ctx, PAL.keyDark, X(46), 250, 88, 22); r(ctx, PAL.key, X(48), 252, 84, 18);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 10; j++) r(ctx, PAL.keyDark, X(51 + j * 8), 254 + i * 5, 6, 1);
  r(ctx, PAL.key, X(144), 256, 10, 14);
  r(ctx, PAL.mug, X(10), 238, 14, 16); r(ctx, PAL.mug, X(24), 242, 4, 8);
  // 왼쪽: 의자 팔걸이
  r(ctx, '#4a4e5e', X(-58), 286, 26, 34); r(ctx, '#5c6173', X(-60), 282, 30, 6);
  return c;
}

/** 상사(정면 바라봄) 높이 h 단계별 */
function drawBoss(h: number): HTMLCanvasElement {
  const w = Math.max(6, Math.round(h * 0.42));
  const [c, ctx] = canvas(w, h);
  const u = h / 100;
  const cx = w / 2;
  const hw = 9 * u, bw = 19 * u;
  r(ctx, PAL.hair, cx - hw - u, 0, hw * 2 + 2 * u, 7 * u);
  r(ctx, PAL.skin, cx - hw, 5 * u, hw * 2, 15 * u);
  if (h >= 30) { r(ctx, PAL.ink, cx - 5 * u, 11 * u, Math.max(1, 2 * u), Math.max(1, 2 * u)); r(ctx, PAL.ink, cx + 3 * u, 11 * u, Math.max(1, 2 * u), Math.max(1, 2 * u)); }
  if (h >= 60) r(ctx, PAL.ink, cx - 6 * u, 10 * u, 12 * u, 1); // 안경테
  r(ctx, PAL.shirt, cx - bw, 21 * u, bw * 2, 37 * u);
  r(ctx, PAL.tie, cx - 1.5 * u, 22 * u, 3 * u, 22 * u);
  r(ctx, PAL.shirt, cx - bw - 1, 23 * u, 5 * u, 30 * u); r(ctx, PAL.shirt, cx + bw - 4 * u, 23 * u, 5 * u, 30 * u);
  r(ctx, PAL.skin, cx - bw - 1, 52 * u, 5 * u, 5 * u); r(ctx, PAL.skin, cx + bw - 4 * u, 52 * u, 5 * u, 5 * u);
  r(ctx, PAL.pants, cx - bw + 2 * u, 58 * u, bw * 2 - 4 * u, 38 * u);
  r(ctx, PAL.wallShade, cx - 1, 68 * u, 2, 28 * u);
  r(ctx, PAL.shoe, cx - bw + u, 95 * u, bw * 2 - 2 * u, 5 * u);
  return c;
}

export const TEX = { far: 'L_far', mid: 'L_mid', near: 'L_near', boss: (h: number) => `boss_${h}` } as const;

export function buildTextures(scene: Phaser.Scene): void {
  const t = scene.textures;
  if (t.exists(TEX.far)) return;
  t.addCanvas(TEX.far, drawFar());
  t.addCanvas(TEX.mid, drawMid());
  t.addCanvas(TEX.near, drawNear());
  for (const h of BOSS_HEIGHTS) t.addCanvas(TEX.boss(h), drawBoss(h));
}
