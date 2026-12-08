/**
 * T-214 v5 2단계 ⑤ 사무실 형태(design/v5-spec.md §2-1). v3 생성기가 만든 세로 층(폭 11)을 형태별로 다시 배치한다.
 * - tall: 그대로(기존 맵 해시 불변)
 * - wide: 세로 층을 이음 행에서 둘로 잘라 나란히(왼쪽 = 팀 쪽, 오른쪽 = 로비 쪽). 사이 벽에 옆문 2~3개 → 22폭, 좌우 스크롤
 * - U_atrium: wide와 같은 배치, 아래쪽 옆문만 열고 그 위 사이 벽 전체를 난간(railChar, 통행 불가·시선 통과)으로 → U(ㄷ)자 + 중정
 * - L: 위쪽 블록(로비 포함)과 아래 블록을 오른쪽으로 5칸 밀고 가로 복도로 이음 → 16폭, 모퉁이 하나
 * - stair: generateV3가 모듈 그룹(데이터)을 끼움(여기서는 처리 없음)
 * [근사·추측] 사양의 ㄱ자(16×36~46, 날개 7폭)·ㄷ자(16폭) 치수는 모듈이 11폭 고정이라 위 방식으로 근사. 새 모듈(7폭) 데이터가 생기면 교체.
 * 판 RNG와 무관: 옆문 위치는 레이아웃 시드 해시로 정함.
 */
import type { LegendEntry, Tile } from '../../core/grid';
import type { V3Layout, V3Seam } from './v3gen';
import { seededSeq } from '../../core/day/v5';

export type ShapeId = 'tall' | 'L' | 'U_atrium' | 'wide';

export interface ShapeCatalogEntry {
  readonly fromDay: number;
  /** 직급 id → 그 직급 날 중 비율(0~1) */
  readonly shareByRank: Readonly<Record<string, number>>;
}

export interface ShapesCfg {
  readonly fromDay: number;
  readonly maxNonTallShare: number;
  readonly noRepeatDays: boolean;
  readonly catalog: Readonly<Partial<Record<Exclude<ShapeId, 'tall'>, ShapeCatalogEntry>>>;
  readonly railChar: string;
  readonly floorChar: string;
  readonly sideDoors: readonly [number, number];
  readonly lShift: number;
  /** V16: 자리 → 게이트 최소 난간 노출 칸 수 상한(0 = 노출 없는 우회로 필수) */
  readonly maxRailExposedTiles: number;
  /** T-221 생성 1회당 시험할 형태 배치 변형 수(자르는 높이·정렬·옆문·L 밀기). 거리 사전 검사로 걸러 값쌈. 기본 48 */
  readonly shapeVariants: number;
  /** T-221 형태 회전에 쓰는 생성 시도 상한(넘으면 같은 시드 층을 다시 만들지 않고 tall로). 기본 10 */
  readonly shapeMaxAttempts: number;
  readonly seed: string;
  /** 계단 통로 모듈 그룹·하루 확률(없으면 끼우지 않음) */
  readonly stair: { readonly group: string; readonly fromDay: number; readonly chance: number } | null;
}

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);

/** layout.shapes(없거나 enabled !== true면 null = 기존 생성 그대로) */
export function parseShapes(layout: O): ShapesCfg | null {
  const b = obj(layout['shapes']);
  if (b['enabled'] !== true) return null;
  const catalog: Partial<Record<Exclude<ShapeId, 'tall'>, ShapeCatalogEntry>> = {};
  for (const id of ['L', 'U_atrium', 'wide'] as const) {
    const e = obj(obj(b['catalog'])[id]);
    if (Object.keys(e).length === 0 || e['enabled'] === false) continue;
    const share: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj(e['shareByRank']))) if (typeof v === 'number') share[k] = Math.max(0, Math.min(1, v));
    catalog[id] = { fromDay: num(e['fromDay'], 8), shareByRank: share };
  }
  const st = obj(b['stair']);
  const sd = Array.isArray(b['sideDoors']) ? b['sideDoors'] : [2, 3];
  return {
    fromDay: num(b['fromDay'], 8),
    maxNonTallShare: Math.max(0, Math.min(1, num(b['maxNonTallShare'], 0.5))),
    noRepeatDays: b['noRepeatDays'] !== false,
    catalog,
    railChar: str(b['railChar'], 'g'),
    floorChar: str(b['floorChar'], '.'),
    sideDoors: [Math.max(1, num(sd[0], 2)), Math.max(1, num(sd[1], 3))],
    lShift: Math.max(2, Math.floor(num(b['lShiftTiles'], 5))),
    maxRailExposedTiles: Math.max(0, Math.floor(num(b['maxRailExposedTiles'], 4))),
    shapeVariants: Math.max(1, Math.min(64, Math.floor(num(b['shapeVariants'], 48)))),
    shapeMaxAttempts: Math.max(1, Math.floor(num(b['shapeMaxAttempts'], 10))),
    seed: str(b['seed'], 'day-{day}-shape'),
    stair: st['enabled'] === true && typeof st['group'] === 'string'
      ? { group: st['group'], fromDay: num(st['fromDay'], 16), chance: Math.max(0, Math.min(1, num(st['chance'], 0.5))) } : null,
  };
}

/** 그날 형태 원래 추첨(이틀 연속 규칙 적용 전) */
function rawShape(cfg: ShapesCfg, day: number, rankId: string): ShapeId {
  if (day < cfg.fromDay) return 'tall';
  const ents = (Object.entries(cfg.catalog) as [Exclude<ShapeId, 'tall'>, ShapeCatalogEntry][])
    .filter(([, e]) => day >= e.fromDay).map(([id, e]) => [id, e.shareByRank[rankId] ?? 0] as const).filter(([, p]) => p > 0);
  const sum = ents.reduce((s, [, p]) => s + p, 0);
  if (sum <= 0) return 'tall';
  const k = Math.min(1, cfg.maxNonTallShare / sum);
  let r = seededSeq(cfg.seed.replace('{day}', String(day)))();
  for (const [id, p] of ents) { if (r < p * k) return id; r -= p * k; }
  return 'tall';
}

/** 그날 형태(결정적). 같은 형태 이틀 연속 금지(어제 원래 추첨과 같으면 tall) */
export function shapeForDay(cfg: ShapesCfg, day: number, rankId: string, prevRankId: string): ShapeId {
  const s = rawShape(cfg, day, rankId);
  if (s !== 'tall' && cfg.noRepeatDays && rawShape(cfg, day - 1, prevRankId) === s) return 'tall';
  return s;
}

/** 오늘 계단 통로 모듈을 끼울지(결정적) */
export function stairToday(cfg: ShapesCfg, day: number): boolean {
  if (!cfg.stair || day < cfg.stair.fromDay) return false;
  return seededSeq(`${cfg.seed.replace('{day}', String(day))}|stair`)() < cfg.stair.chance;
}

const walkCh = (legend: Readonly<Record<string, LegendEntry>>, ch: string | undefined) => !!ch && !!legend[ch]?.walkable;

/**
 * 형태 적용. 실패(자를 이음 행 없음·옆문 자리 없음)면 null → 생성기가 다음 시도로.
 * wallChar = seam.wallChar
 */
export function applyShape(L: V3Layout, shape: ShapeId, legend: Readonly<Record<string, LegendEntry>>, cfg: ShapesCfg, wallChar: string, variant = 0): { layout: V3Layout; sideDoors: number } | null {
  if (shape === 'tall') return { layout: L, sideDoors: 0 };
  const H = L.rows.length, W = L.rows[0]!.length;
  if (L.seams.length < 3) return null;
  const rnd = seededSeq(`${L.seed}|shape|${shape}|${variant}`);
  // 자를 이음 행: 첫 이음(게이트 홀 아래, V10③)은 남기고, 높이 비율에 가장 가까운 것
  // 자르는 높이·아래 블록 정렬은 시도마다 달리 해 거리 예산(V03)에 맞는 배치를 찾음
  const want = H * (shape === 'L' ? 0.35 + rnd() * 0.15 : shape === 'U_atrium' ? 0.45 + rnd() * 0.15 : 0.4 + rnd() * 0.2);
  const alignBottom = rnd() < 0.5;
  const cut = L.seams.slice(1).reduce((b, s) => (Math.abs(s.y - want) < Math.abs(b.y - want) ? s : b), L.seams[1]!);
  const ys = cut.y;
  let W2: number, ax: number, ay: number, bx: number, by: number, H2: number;
  const extra: { y: number; row: string; x0: number }[] = [];
  if (shape === 'L') {
    // 변형마다 미는 칸 수를 lShift−1 ~ lShift+1로 바꿔 거리 예산에 맞춤
    const sh = Math.max(2, cfg.lShift + (variant % 3) - 1);
    W2 = W + sh; ax = 0; ay = 0; bx = sh;
    // A 아래: 원래 이음 행(그대로, y = ys) → 가로 복도(ys + 1) → B 위 이음(ys + 2, 같은 열을 sh만큼 밀어 엶) → B
    by = ys + 3;
    H2 = by + (H - ys - 1);
    extra.push({ y: ys, row: L.rows[ys]!, x0: 0 });
    extra.push({ y: ys + 1, row: wallChar + cfg.floorChar.repeat(W2 - 2) + wallChar, x0: 0 });
    const top: string[] = Array.from({ length: W }, () => wallChar);
    for (const x of cut.open) top[x] = L.rows[ys]![x]!;
    extra.push({ y: ys + 2, row: top.join(''), x0: sh });
  } else {
    // 왼쪽 = 아래 블록(팀 쪽, 맨 위 벽 1행), 오른쪽 = 위 블록(로비·게이트, 아래 벽 1행)
    W2 = W * 2; ax = W; ay = 0; bx = 0; by = 1;
    H2 = Math.max(ys + 1, by + (H - ys - 1));
    // wide: 팀 쪽(왼쪽)을 아래에 붙이고 옆문은 아래 절반에만 → 자리 → 옆문 → 로비(위) 게이트로 거리 예산(V03 31~43) 유지
    // wide: 팀 쪽 아래 붙임(옆문 아래 절반). U: 시도마다 위/아래 붙임을 바꿔 거리 예산에 맞는 배치를 찾음
    if (shape === 'wide' || alignBottom) by = H2 - (H - ys - 1);
  }
  const canvas: string[][] = Array.from({ length: H2 }, () => Array.from({ length: W2 }, () => wallChar));
  for (let y = 0; y < ys; y++) for (let x = 0; x < W; x++) canvas[y + ay]![x + ax] = L.rows[y]![x]!;
  for (let y = ys + 1; y < H; y++) for (let x = 0; x < W; x++) canvas[y - ys - 1 + by]![x + bx] = L.rows[y]![x]!;
  for (const e of extra) for (let i = 0; i < e.row.length; i++) canvas[e.y]![e.x0 + i] = e.row[i]!;
  let doors = 0;
  if (shape !== 'L') {
    // 사이 벽(열 W-1 = 왼쪽 블록 오른쪽 벽, 열 W = 오른쪽 블록 왼쪽 벽) 옆문 후보: 양쪽 안쪽 칸이 바닥
    const cands: number[] = [];
    for (let y = 1; y < H2 - 1; y++) {
      const r = canvas[y]!;
      if (walkCh(legend, r[W - 2]) && walkCh(legend, r[W + 1]) && !walkCh(legend, r[W - 1]) && !walkCh(legend, r[W])) cands.push(y);
    }
    if (shape === 'wide') { const lo = Math.floor(H2 * (0.6 + rnd() * 0.15)); for (let i = cands.length - 1; i >= 0; i--) if (cands[i]! < lo) cands.splice(i, 1); }
    if (cands.length < 2) return null;
    let pick: number[];
    if (shape === 'U_atrium') {
      // ㄷ(U)자: 아래 연결 띠에만 옆문(가장 아래 후보 1~2개), 그 위 사이 벽 전체 = 중정 난간 → 자리(왼쪽 날개) → 아래 → 오른쪽 날개 → 로비 게이트
      // 연결 높이는 시도마다 55~85% 사이(그 아래 사이 벽은 그대로 벽)
      const aim = H2 * (0.55 + rnd() * 0.3);
      const bottom = cands.reduce((b, y) => (Math.abs(y - aim) < Math.abs(b - aim) ? y : b), cands[0]!);
      // 연결 띠 옆문 2개(간격 3~6) → 우회로(V04) 확보. 변형마다 간격을 바꿈
      const gap = 3 + (variant % 4);
      pick = [bottom, ...cands.filter((y) => y < bottom && bottom - y >= 3 && bottom - y <= gap).slice(-1)];
      const top = 1;
      for (let y = top; y < Math.min(...pick); y++) {
        const r = canvas[y]!;
        if (!walkCh(legend, r[W - 1]) && !walkCh(legend, r[W]) && (walkCh(legend, r[W - 2]) || walkCh(legend, r[W + 1]))) { r[W - 1] = cfg.railChar; r[W] = cfg.railChar; }
      }
      if (!canvas.some((r) => r[W - 1] === cfg.railChar)) return null;
    } else {
      // 변형 절반은 옆문 1개 더(우회로 V04 확보)
      const n = Math.min(cands.length, cfg.sideDoors[0] + Math.floor(rnd() * (cfg.sideDoors[1] - cfg.sideDoors[0] + 1)) + (variant % 2));
      const order = cands.map((y) => ({ y, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.y);
      pick = [];
      for (const y of order) { if (pick.length >= n) break; if (pick.every((p) => Math.abs(p - y) >= 3)) pick.push(y); }
      if (pick.length < 2) return null;
    }
    for (const y of pick) { canvas[y]![W - 1] = cfg.floorChar; canvas[y]![W] = cfg.floorChar; }
    doors = pick.length;
  }
  const map = (t: Tile): Tile | null => {
    if (t.y < ys) return { x: t.x + ax, y: t.y + ay };
    if (t.y > ys) return { x: t.x + bx, y: t.y - ys - 1 + by };
    return shape === 'L' ? { x: t.x, y: t.y } : null;
  };
  const spots: V3Layout['spots'] = {};
  for (const [k, s] of Object.entries(L.spots)) {
    const t = map(s.tile);
    if (!t) return null;
    const md = s.memoDesk ? map(s.memoDesk) : null;
    spots[k] = { ...s, tile: t, ...(md ? { memoDesk: md } : {}) };
  }
  const nodes: V3Layout['nodes'] = {};
  for (const [k, t0] of Object.entries(L.nodes)) { const t = map(t0); if (t) nodes[k] = t; }
  const zones = L.zones.map((z) => {
    const t = map({ x: z.rect[0], y: z.rect[1] }) ?? { x: z.rect[0] + bx, y: by };
    return { ...z, rect: [t.x, t.y, z.rect[2], z.rect[3]] as [number, number, number, number] };
  });
  const chokepoints = L.chokepoints.map((c) => ({ ...c, tiles: c.tiles.map(map).filter((t): t is Tile => !!t) }));
  const placed = L.placed.map((p) => ({ ...p, y: (map({ x: 0, y: p.y }) ?? { y: p.y }).y }));
  const seams: V3Seam[] = [];
  for (const s of L.seams) {
    if (s.y === ys && shape !== 'L') continue;
    const t = map({ x: 0, y: s.y });
    if (!t) continue;
    seams.push({ y: t.y, open: s.open.map((x) => x + t.x) });
  }
  if (shape === 'L') seams.push({ y: ys + 2, open: cut.open.map((x) => x + bx) });
  seams.sort((a, b) => a.y - b.y);
  return {
    layout: { ...L, rows: canvas.map((r) => r.join('')), spots, nodes, zones, chokepoints, placed, seams },
    sideDoors: doors,
  };
}

/**
 * V16(형태): ㄷ자는 자리 → 게이트 사이 '난간과 가로로 맞닿은 칸을 지나지 않는' 우회로가 1개 이상(억울 방지).
 * wide는 옆문 2개 이상(applyShape가 보장). 반환: 실패 사유(없으면 null)
 */
export function validateShape(L: V3Layout, shape: ShapeId, legend: Readonly<Record<string, LegendEntry>>, cfg: ShapesCfg): string | null {
  if (shape !== 'U_atrium') return null;
  const seat = L.spots['player_seat']?.tile, gate = L.spots['gate_use']?.tile;
  if (!seat || !gate) return 'V16 자리·게이트 없음';
  const H = L.rows.length, W = L.rows[0]!.length;
  const nearRail = (x: number, y: number) => {
    // 난간 건너편에서 보이는 칸 = 난간과 가로로 맞닿은 칸(옆문 칸은 난간이 위·아래라 제외)
    return L.rows[y]?.[x - 1] === cfg.railChar || L.rows[y]?.[x + 1] === cfg.railChar;
  };
  // 0-1 BFS: 난간에 노출된 칸을 지날 때마다 비용 1. 최소 노출 칸 수 ≤ maxRailExposedTiles면 통과
  const cost = new Int32Array(W * H).fill(1 << 30);
  const dq: number[] = [seat.y * W + seat.x];
  cost[dq[0]!] = 0;
  let head = 0;
  const front: number[] = [];
  while (head < dq.length || front.length) {
    const i = front.length ? front.pop()! : dq[head++]!;
    const x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || !walkCh(legend, L.rows[ny]![nx])) continue;
      const j = ny * W + nx, w = nearRail(nx, ny) ? 1 : 0;
      if (cost[i]! + w < cost[j]!) { cost[j] = cost[i]! + w; if (w === 0) front.push(j); else dq.push(j); }
    }
  }
  const c = cost[gate.y * W + gate.x]!;
  if (c <= cfg.maxRailExposedTiles) return null;
  if (c >= 1 << 30) return 'V16 퇴근 경로 없음';
  return `V16 난간 노출 최소 ${c}칸 > ${cfg.maxRailExposedTiles}`;
}
