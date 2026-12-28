/**
 * T-353(REQ-047) 스테이지 진행 막대 그리기(타이틀·인트로·결과 보드·HUD 공용). 계산은 meta/stageBar(순수).
 * - 지난 칸 = 진하게(shirt), 오늘 칸 = point2, 남은 칸 = light. 위험색(point 빨강) 안 씀(D-025)
 * - 직급 경계 1px 눈금(outline). 새 그림 없음: 머리 = 플레이어 idle_down 위쪽, 경계 아이콘 = ranks.look.prop 그림의 실제 칠한 부분만 잘라 씀
 */
import Phaser from 'phaser';
import { cellX, type StageBarModel } from '../meta/stageBar';
import { LOGICAL_WIDTH } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { evoNow, evoTexture } from '../render/evoSprite';
import { REF_CHAR_H } from '../render/charMetrics';
import { addPixelText, placeText, setWrap, textBox, type UIText } from './pixelText';

/** 결과 패널 글자 안에서 진행 막대가 들어갈 자리 줄(goalRow의 GOAL_ROW와 다른 값) */
export const STAGE_ROW = '   ';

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

/** 키 큰 그림 머리 마커에서 정수리 쪽에 남기는 줄 수 */
const HAIR_PX = 3;

/** 아틀라스에 있는 첫 프레임(없으면 undefined) */
const firstFrame = (scene: Phaser.Scene, ...fs: string[]): string | undefined => {
  const tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
  return fs.find((f) => tex?.has(f));
};

type Box = { x: number; y: number; w: number; h: number };
/** 프레임 안 실제 칠한 영역(알파 > 0). 한 번 계산해 캐시. 읽을 수 없으면 프레임 전체 */
const bboxCache = new Map<string, Box>();
function frameBBox(scene: Phaser.Scene, frame: string, tk = ATLAS_KEY): Box {
  const hit = bboxCache.get(tk + frame);
  if (hit) return hit;
  const tex = scene.textures.get(tk), f = tex.get(frame), W = f.width, H = f.height;
  let out: Box = { x: 0, y: 0, w: W, h: H };
  try {
    const cx = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(tex.getSourceImage() as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, W, H);
    const d = cx.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let i = 0; i < W * H; i++) if (d[i * 4 + 3]) { const x = i % W, y = (i - x) / W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
    if (x1 >= 0) out = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch { /* 읽기 실패 = 프레임 전체 */ }
  bboxCache.set(tk + frame, out);
  return out;
}

/** 잘라 낸 그림(칠한 부분만, 최대 maxH px 높이, topOnly = 위쪽부터)을 가운데 아래 (cx, bottom)에 */
function addCropped(scene: Phaser.Scene, frame: string, cx: number, bottom: number, maxH: number, depth: number, topOnly = false): Phaser.GameObjects.Image {
  const bb = frameBBox(scene, frame), h = Math.min(bb.h, maxH), y = topOnly ? bb.y : bb.y + bb.h - h;
  return scene.add.image(Math.round(cx - bb.w / 2) - bb.x, Math.round(bottom - h) - y, ATLAS_KEY, frame).setOrigin(0, 0).setScrollFactor(0).setDepth(depth).setCrop(bb.x, y, bb.w, h);
}

/**
 * 오늘 칸 위 플레이어 머리(idle_down 위쪽 headPx줄). key/idle_down → player/idle_down.
 * 키 큰 그림(20×26)은 정수리 3줄(삐침머리 아래 둥근 윤곽) + 눈·턱 줄을 이어 붙여 같은 높이로(위 글자 줄에 안 겹치고 눈이 보임, BUG-078)
 */
export function addHeadMarker(scene: Phaser.Scene, key: string, cx: number, bottom: number, headPx = 9, depth = 0): void {
  // T-429 진화가 켜지면 지금 외형(합친 그림)의 머리
  const evo = evoNow(), sheet = scene.textures.get(ATLAS_KEY);
  // T-460 막대용 작은 얼굴(지금 머리 모양). 없으면 예전처럼 몸 그림에서 잘라 냄
  const mini = [`mini/${key}_h${evo?.look.hair ?? 0}`, `mini/${key}`, 'mini/player_m'].find((k) => sheet.has(k));
  if (mini) { scene.add.image(Math.round(cx), bottom, ATLAS_KEY, mini).setOrigin(0.5, 1).setScrollFactor(0).setDepth(depth); return; }
  const et = evo ? evoTexture(scene, key, evo.def, evo.look, 'idle_down', false) : null, tk = et ?? ATLAS_KEY;
  const fr = et ? '__BASE' : firstFrame(scene, `${key}/idle_down`, 'player/idle_down');
  if (!fr) return;
  const h = scene.textures.get(tk).get(fr).height;
  if (h <= REF_CHAR_H) { addCropped(scene, fr, cx, bottom, headPx, depth, true); return; }
  const bb = frameBBox(scene, fr, tk), x = Math.round(cx - bb.w / 2) - bb.x, crown = h - 22, chin = h - 12, face = headPx - HAIR_PX;
  for (const [from, rows, at] of [[crown, HAIR_PX, bottom - headPx], [chin - face, face, bottom - face]] as const) {
    scene.add.image(x, at - from, tk, fr).setOrigin(0, 0).setScrollFactor(0).setDepth(depth).setCrop(bb.x, from, bb.w, rows);
  }
}

/** 직급 경계 아이콘(다음 직급 소품 ranks.look.prop, 8px 높이까지) */
export function addMilestoneIcons(scene: Phaser.Scene, x: number, w: number, bottom: number, m: StageBarModel, props: Readonly<Record<string, string>>, depth = 0): void {
  if (!m.endless) for (const s of m.segs) {
    const p = props[s.id], fr = s.from > 1 && p ? firstFrame(scene, `${p}_down`, p) : undefined;
    if (fr) addCropped(scene, fr, cellX(x, w, m.total, s.from), bottom, 8, depth);
  }
}

/** 플레이어 외형(m|f|null) → 그림 키 */
export function playerKeyOf(scene: Phaser.Scene, variant: string | null | undefined): string {
  return variant && firstFrame(scene, `player_${variant}/idle_down`) ? `player_${variant}` : 'player';
}

/** T-367 결과 패널의 STAGE_ROW 자리에 작은 진행 막대 + 'n/64'. done = 채운 칸 수. 엔드리스면 호출하지 않음 */
export function stageRowInPanel(s: Phaser.Scene, t: UIText, lines: readonly string[], m: StageBarModel, done: number, depth: number): Phaser.GameObjects.GameObject[] {
  const k = lines.indexOf(STAGE_ROW);
  if (k < 0) return [];
  const probe = addPixelText(s, 0, 0, [...lines.slice(0, k), '가'].join('\n'), { role: 'label', align: 'center', lineSpacing: t instanceof Phaser.GameObjects.BitmapText ? t.lineSpacing : 3 });
  setWrap(probe, (t instanceof Phaser.GameObjects.BitmapText ? t.maxWidth : 0) || 144);
  const cy = textBox(t).y + textBox(probe).h - 4;
  probe.destroy();
  const num = addPixelText(s, 0, 0, `${done}/${m.total}`, { role: 'label', color: color('dark') }).setScrollFactor(0).setDepth(depth);
  const BW = 80, H = 4, GAP = 5, x = Math.round((LOGICAL_WIDTH - BW - GAP - textBox(num).w) / 2);
  const g = s.add.graphics().setScrollFactor(0).setDepth(depth);
  drawStageBar(g, x, Math.round(cy - H / 2), BW, H, m, done, { frame: true });
  placeText(num, x + BW + GAP, cy, 0, 0.5);
  return [g, num];
}
