/**
 * 시선 콘 판정 (순수 TS). 거리·각도 + 그리드 레이캐스트(DDA, Amanatides–Woo)로 엄폐물 가림 처리.
 * 각도 규약: 라디안, 0 = +x(오른쪽), π/2 = +y(화면 아래). 좌표는 타일 단위 연속 좌표.
 * 렌더링(콘 다각형)과 판정이 같은 rayDistance를 써서 "보이는 콘 = 실제 판정"을 보장한다.
 */
import { blocksSight, type GridMap, type Vec } from './grid';

/** 정적 차단 + T-302 움직이는 차단(③ 동료 칸) */
function blocked(map: GridMap, x: number, y: number): boolean {
  if (blocksSight(map, x, y)) return true;
  const d = map.dyn;
  return !!d && d.block >= 0 && d.block === y * map.width + x;
}

export interface ConeDef {
  /** 시야 거리(타일) */
  readonly range: number;
  /** 콘 반각(도). 전체 시야각 = 2 × halfAngleDeg */
  readonly halfAngleDeg: number;
}

export type Dir = 'up' | 'down' | 'left' | 'right';

export const DIR_ANGLE: Readonly<Record<Dir, number>> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

/** 두 각의 차이 절댓값 [0, π] */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d < -Math.PI) d += Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  return Math.abs(d);
}

/** 각도를 (-π, π]로 정규화 */
export function normAngle(a: number): number {
  let d = a % (Math.PI * 2);
  if (d <= -Math.PI) d += Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  return d;
}

/**
 * (ox, oy)에서 단위벡터 (dx, dy) 방향으로 시야 차단 타일 경계까지의 거리. maxDist에서 자른다.
 * 출발 타일 자체는 검사하지 않는다. 정확히 모서리를 지날 때 양옆 두 타일이 모두 막혀 있으면 막힘(대각 틈 투시 방지).
 */
export function rayDistance(map: GridMap, ox: number, oy: number, dx: number, dy: number, maxDist: number): number {
  let tx = Math.floor(ox), ty = Math.floor(oy);
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = sx !== 0 ? 1 / Math.abs(dx) : Infinity;
  const tDeltaY = sy !== 0 ? 1 / Math.abs(dy) : Infinity;
  let tMaxX = sx > 0 ? (tx + 1 - ox) * tDeltaX : sx < 0 ? (ox - tx) * tDeltaX : Infinity;
  let tMaxY = sy > 0 ? (ty + 1 - oy) * tDeltaY : sy < 0 ? (oy - ty) * tDeltaY : Infinity;
  const EPS = 1e-9;
  for (let guard = 0; guard < 4096; guard++) {
    if (Math.abs(tMaxX - tMaxY) < EPS) {
      const t = tMaxX;
      if (t > maxDist) return maxDist;
      if (blocked(map, tx + sx, ty) && blocked(map, tx, ty + sy)) return t;
      tx += sx; ty += sy;
      tMaxX += tDeltaX; tMaxY += tDeltaY;
      if (blocked(map, tx, ty)) return t;
    } else if (tMaxX < tMaxY) {
      const t = tMaxX;
      if (t > maxDist) return maxDist;
      tx += sx; tMaxX += tDeltaX;
      if (blocked(map, tx, ty)) return t;
    } else {
      const t = tMaxY;
      if (t > maxDist) return maxDist;
      ty += sy; tMaxY += tDeltaY;
      if (blocked(map, tx, ty)) return t;
    }
  }
  return maxDist;
}

/** from → to 사이에 시야 차단 타일이 없는가 */
export function hasLineOfSight(map: GridMap, from: Vec, to: Vec): boolean {
  const ddx = to.x - from.x, ddy = to.y - from.y;
  const dist = Math.hypot(ddx, ddy);
  if (dist < 1e-9) return true;
  return rayDistance(map, from.x, from.y, ddx / dist, ddy / dist, dist) >= dist - 1e-9;
}

/** 거리·각도만 본 콘 포함 여부 (가림 무시) */
export function inCone(origin: Vec, facing: number, cone: ConeDef, target: Vec): boolean {
  const ddx = target.x - origin.x, ddy = target.y - origin.y;
  const dist = Math.hypot(ddx, ddy);
  if (dist > cone.range) return false;
  if (dist < 1e-9) return true;
  return angleDiff(Math.atan2(ddy, ddx), facing) <= (cone.halfAngleDeg * Math.PI) / 180 + 1e-9;
}

/** T-302 ④ 어두운 칸에서 줄어든 콘 거리(range가 이미 darkMin 이하면 그대로) */
export function darkRange(map: GridMap, range: number): number {
  const d = map.dyn;
  if (!d || !d.dark) return range;
  return range <= d.darkMin ? range : Math.max(d.darkMin, range - d.darkCut);
}

/** 어두움 표본 간격(칸). 판정·그리기가 같은 함수를 써서 '보이는 콘 = 판정' */
const DARK_STEP = 0.125;

/**
 * T-302 ④ 광선 (ox,oy)+(dx,dy)·s를 길이 d까지 볼 때, 줄어든 거리 R' 너머에서 처음 어두운 칸에 닿는 거리(없으면 d).
 * 어둠이 없으면 d 그대로(기존과 같음)
 */
export function darkClip(map: GridMap, ox: number, oy: number, dx: number, dy: number, d: number, range: number): number {
  const dyn = map.dyn;
  if (!dyn || !dyn.dark) return d;
  const r = darkRange(map, range);
  if (d <= r + 1e-9) return d;
  const W = map.width, H = map.height, dk = dyn.dark;
  for (let s = r; s <= d + 1e-9; s += DARK_STEP) {
    const tx = Math.floor(ox + dx * s), ty = Math.floor(oy + dy * s);
    if (tx >= 0 && ty >= 0 && tx < W && ty < H && dk[ty * W + tx] === 1) return s;
  }
  return d;
}

/** 최종 시선 판정: 콘 안 + 가림 없음(+ T-302 어두운 칸 거리 감소) */
export function canSee(map: GridMap, origin: Vec, facing: number, cone: ConeDef, target: Vec): boolean {
  if (!(inCone(origin, facing, cone, target) && hasLineOfSight(map, origin, target))) return false;
  if (!map.dyn?.dark) return true;
  const ddx = target.x - origin.x, ddy = target.y - origin.y;
  const dist = Math.hypot(ddx, ddy);
  if (dist < 1e-9) return true;
  return darkClip(map, origin.x, origin.y, ddx / dist, ddy / dist, dist, cone.range) >= dist - 1e-9;
}

/** 그리기 다각형 균일 광선 최대 간격(라디안, 1°) */
const POLY_MAX_STEP = Math.PI / 180;
/** 모서리 광선 좌우 간격(라디안) */
const CORNER_EPS = 1e-5;
/** 콘 가장자리 각을 아주 조금 바깥으로(경계 위 점이 그림 밖으로 떨어지지 않게) */
const EDGE_EPS = 1e-7;
/** 꼭짓점을 뒤로 물리는 거리(칸) */
const APEX_BACK = 0.01;
/** 호 바깥 여유(칸, 1픽셀 미만): 범위 끝 정확히 위 점이 경계에 걸리지 않게 */
const ARC_PAD = 0.002;

/**
 * 렌더링용 콘 다각형: [origin, 광선 끝점들...]. 엄폐물에서 광선이 잘린다.
 * T-304(BUG-066): 판정(canSee)으로 보이는 곳이 그림 밖으로 빠지지 않게(그림 ⊇ 판정)
 *  - 광선 간격 ≤ 1°(rays는 최소 개수), 범위 안 시야 차단 칸·③ 움직이는 가림 칸·⑧ 어두운 칸의 네 모서리 방향에 좌우 광선 추가
 *    → 이웃 광선이 서로 다른 벽에 닿아 생기던 '광선 사이 쐐기'가 없어짐(이웃 광선 사이 경계 = 한 직선 벽면)
 *  - 끝까지 닿은 광선은 반지름 / cos(간격/2)로 밀어 현(弦)이 호 바깥에 있게 함
 *  - ⑧ 어둠으로 잘린 광선은 표본 간격(DARK_STEP)만큼 여유(벽까지)
 * 판정 함수는 그대로라 그림이 판정보다 아주 조금(1픽셀 미만) 넓을 수는 있어도 판정으로 보이는데 그림 밖인 경우는 없게 한다.
 */
export function conePolygon(map: GridMap, origin: Vec, facing: number, cone: ConeDef, rays: number): Vec[] {
  const half = (cone.halfAngleDeg * Math.PI) / 180 + EDGE_EPS;
  const span = 2 * half;
  const n = Math.max(2, rays, Math.ceil(span / POLY_MAX_STEP) + 1);
  const step = span / (n - 1);
  const rel: number[] = [];
  for (let i = 0; i < n; i++) rel.push(step * i);
  // 모서리 광선: 범위 안 차단·가림·어두운 칸의 네 꼭짓점
  const R = cone.range;
  const dyn = map.dyn;
  const x0 = Math.max(0, Math.floor(origin.x - R - 1)), x1 = Math.min(map.width - 1, Math.floor(origin.x + R + 1));
  const y0 = Math.max(0, Math.floor(origin.y - R - 1)), y1 = Math.min(map.height - 1, Math.floor(origin.y + R + 1));
  const W = map.width;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const i = ty * W + tx;
    if (!(map.sight[i] === 1 || (dyn && (dyn.block === i || (dyn.dark && dyn.dark[i] === 1))))) continue;
    for (const [cx, cy] of [[tx, ty], [tx + 1, ty], [tx, ty + 1], [tx + 1, ty + 1]] as const) {
      const ddx = cx - origin.x, ddy = cy - origin.y;
      if (Math.hypot(ddx, ddy) > R + 1e-6) continue;
      const r0 = normAngle(Math.atan2(ddy, ddx) - facing) + half;
      for (const r of [r0 - CORNER_EPS, r0, r0 + CORNER_EPS]) if (r > 0 && r < span) rel.push(r);
    }
  }
  rel.sort((a, b) => a - b);
  const grow = 1 / Math.cos(step / 2);
  // 꼭짓점을 주인 위치보다 아주 조금 뒤로(주인과 겹친 점·바로 앞 점이 다각형 경계에 걸리지 않게, 1픽셀 미만)
  const pts: Vec[] = [{ x: origin.x - Math.cos(facing) * APEX_BACK, y: origin.y - Math.sin(facing) * APEX_BACK }];
  let last = -1;
  for (const r of rel) {
    if (r - last < 1e-9) continue;
    last = r;
    const a = facing - half + r;
    const dx = Math.cos(a), dy = Math.sin(a);
    const rd = rayDistance(map, origin.x, origin.y, dx, dy, R);
    const dc = darkClip(map, origin.x, origin.y, dx, dy, rd, R);
    const d = dc < rd - 1e-9 ? Math.min(rd, dc + DARK_STEP) : rd >= R - 1e-9 ? R * grow + ARC_PAD : rd;
    pts.push({ x: origin.x + dx * d, y: origin.y + dy * d });
  }
  return pts;
}
