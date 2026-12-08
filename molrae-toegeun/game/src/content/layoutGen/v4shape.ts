/**
 * T-214 v5 2단계 ⑤ 사무실 형태(design/v5-spec.md §2-1). v3 생성기가 만든 세로 층(폭 11)을 형태별로 다시 배치한다.
 * - tall: 그대로(기존 맵 해시 불변)
 * - wide: 세로 층을 이음 행에서 둘로 잘라 나란히(왼쪽 = 팀 쪽, 오른쪽 = 로비 쪽). 사이 벽에 옆문 2~3개 → 22폭, 좌우 스크롤
 * - U_atrium: wide와 같은 배치, 사이 벽을 난간(railChar, 통행 불가·시선 통과)으로 바꾸고 위·아래 옆문만 → ㄷ자 + 중정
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
export function applyShape(L: V3Layout, shape: ShapeId, legend: Readonly<Record<string, LegendEntry>>, cfg: ShapesCfg, wallChar: string): { layout: V3Layout; sideDoors: number } | null {
  if (shape === 'tall') return { layout: L, sideDoors: 0 };
  const H = L.rows.length, W = L.rows[0]!.length;
  if (L.seams.length < 3) return null;
  const rnd = seededSeq(`${L.seed}|shape|${shape}`);
  // 자를 이음 행: 첫 이음(게이트 홀 아래, V10③)은 남기고, 높이 비율에 가장 가까운 것
  const want = H * (shape === 'L' ? 0.4 : 0.5);
  const cut = L.seams.slice(1).reduce((b, s) => (Math.abs(s.y - want) < Math.abs(b.y - want) ? s : b), L.seams[1]!);
  const ys = cut.y;
  let W2: number, ax: number, ay: number, bx: number, by: number, H2: number;
  const extra: { y: number; row: string; x0: number }[] = [];
  if (shape === 'L') {
    const sh = cfg.lShift;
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
    if (cands.length < 2) return null;
    let pick: number[];
    if (shape === 'U_atrium') {
      // ㄷ자: 맨 위 쪽 하나 + 맨 아래 쪽 하나(사이 = 중정 난간)
      pick = [cands[0]!, cands[cands.length - 1]!];
      if (pick[1]! - pick[0]! < 6) return null;
      for (let y = pick[0]! + 1; y < pick[1]!; y++) {
        const r = canvas[y]!;
        // 양쪽이 모두 벽인 사이 벽만 난간으로(이음 행·구석 벽은 그대로). 한쪽이라도 안쪽이 바닥이어야 의미 있음
        if (!walkCh(legend, r[W - 1]) && !walkCh(legend, r[W]) && (walkCh(legend, r[W - 2]) || walkCh(legend, r[W + 1]))) { r[W - 1] = cfg.railChar; r[W] = cfg.railChar; }
      }
    } else {
      const n = Math.min(cands.length, cfg.sideDoors[0] + Math.floor(rnd() * (cfg.sideDoors[1] - cfg.sideDoors[0] + 1)));
      const order = cands.map((y) => ({ y, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.y);
      pick = [];
      for (const y of order) { if (pick.length >= n) break; if (pick.every((p) => Math.abs(p - y) >= 4)) pick.push(y); }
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
 * V16(형태): ㄷ자는 자리 → 게이트 사이 '난간 옆(8방향 이웃)을 지나지 않는' 우회로가 1개 이상(억울 방지).
 * wide는 옆문 2개 이상(applyShape가 보장). 반환: 실패 사유(없으면 null)
 */
export function validateShape(L: V3Layout, shape: ShapeId, legend: Readonly<Record<string, LegendEntry>>, cfg: ShapesCfg): string | null {
  if (shape !== 'U_atrium') return null;
  const seat = L.spots['player_seat']?.tile, gate = L.spots['gate_use']?.tile;
  if (!seat || !gate) return 'V16 자리·게이트 없음';
  const H = L.rows.length, W = L.rows[0]!.length;
  const nearRail = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (L.rows[y + dy]?.[x + dx] === cfg.railChar) return true;
    return false;
  };
  const seen = new Uint8Array(W * H);
  const q: number[] = [seat.y * W + seat.x];
  seen[q[0]!] = 1;
  while (q.length) {
    const i = q.shift()!;
    const x = i % W, y = (i - x) / W;
    if (x === gate.x && y === gate.y) return null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (seen[j] || !walkCh(legend, L.rows[ny]![nx]) || (nearRail(nx, ny) && !(nx === gate.x && ny === gate.y))) continue;
      seen[j] = 1; q.push(j);
    }
  }
  return 'V16 난간 노출 없는 퇴근 우회로 없음';
}
