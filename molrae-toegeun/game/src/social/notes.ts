/**
 * T-242 사무실 쪽지 — 순수 함수(층 검사·후보 고르기·표시 고르기). 렌더링·판정과 무관.
 * 서버는 층을 모르므로 장소 조건·금지 칸은 붙이는 쪽과 보는 쪽 클라이언트가 각자 자기 층에서 다시 검사한다.
 */
import type { NotePhrase, PlaceRule, SocialConfig } from './config';

type NotesCfg = SocialConfig['notes'];

/** 쪽지 판정에 필요한 층 정보(GridMap + 구역 사각형 + 시작 칸) */
export interface NoteFloor {
  readonly width: number;
  readonly height: number;
  readonly kinds: readonly string[];
  readonly walkable: Uint8Array;
  readonly cover: Uint8Array;
  /** 칸별 범례 구역(legend zone) */
  readonly zones: readonly (string | null)[];
  /** 구역 사각형 [x, y, w, h] */
  readonly rects: readonly { readonly id: string; readonly rect: readonly [number, number, number, number] }[];
  readonly start: { readonly x: number; readonly y: number };
  /** BUG-049: 시설(화장실·탈의실) 출입문 칸. 없으면 시설 문 반경 제외를 하지 않음 */
  readonly facilityDoors?: readonly { readonly x: number; readonly y: number }[];
}

export interface ServerNote { readonly id: number; readonly x: number; readonly y: number; readonly phrase: string; readonly helpful: number; readonly ageSec: number }

const N8: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const N4: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const inB = (f: NoteFloor, x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.width && y < f.height;

/** 칸이 속한 구역 id 전부(범례 구역 + 사각형 구역) */
export function zonesAt(f: NoteFloor, x: number, y: number): string[] {
  const out: string[] = [];
  const z = f.zones[y * f.width + x];
  if (z) out.push(z);
  for (const r of f.rects) if (x >= r.rect[0] && y >= r.rect[1] && x < r.rect[0] + r.rect[2] && y < r.rect[1] + r.rect[3]) out.push(r.id);
  return out;
}

/** 구역 계열: restroom_a·restroom_stall → restroom, locker_a → locker(= locker_room) */
const family = (z: string): string => z.replace(/_(a|b|c|d|stall)$/, '');
function zoneForbidden(forbidden: readonly string[], z: string): boolean {
  const fz = family(z);
  return forbidden.some((f) => f === z || f === fz || f.replace(/_room$/, '') === fz);
}

/** 쪽지를 붙일 수 없는 칸(통행 불가·금지 구역·금지 칸 종류·시작 칸 근처) */
export function spotForbidden(cfg: NotesCfg, f: NoteFloor, x: number, y: number): boolean {
  if (!inB(f, x, y)) return true;
  const i = y * f.width + x;
  if (!f.walkable[i]) return true;
  if (cfg.forbiddenKinds.includes(f.kinds[i] ?? '')) return true;
  if (zonesAt(f, x, y).some((z) => zoneForbidden(cfg.forbiddenZones, z))) return true;
  // BUG-049: 시설 문 반경 facilityDoorExclude칸(체비셰프) 안은 쪽지 금지(성별 시설 연상 방지, D-087)
  const r = cfg.facilityDoorExclude;
  if (r >= 0 && f.facilityDoors?.some((d) => Math.max(Math.abs(x - d.x), Math.abs(y - d.y)) <= r)) return true;
  return Math.max(Math.abs(x - f.start.x), Math.abs(y - f.start.y)) <= cfg.minFromStart;
}

/** 걸어서 within칸 안에 조건을 만족하는 칸이 있는가(BFS, 통행 칸만 지나감. 목표는 이웃한 벽·가구여도 됨) */
function bfsNear(f: NoteFloor, x: number, y: number, within: number, hit: (x: number, y: number) => boolean): boolean {
  const seen = new Set<number>([y * f.width + x]);
  let frontier: [number, number][] = [[x, y]];
  for (let d = 0; d <= within; d++) {
    const next: [number, number][] = [];
    for (const [cx, cy] of frontier) {
      if (hit(cx, cy)) return true;
      for (const [dx, dy] of N4) {
        const nx = cx + dx, ny = cy + dy;
        if (!inB(f, nx, ny)) continue;
        if (d < within && hit(nx, ny)) return true;
        const k = ny * f.width + nx;
        if (seen.has(k) || !f.walkable[k]) continue;
        seen.add(k);
        next.push([nx, ny]);
      }
    }
    frontier = next;
  }
  return false;
}

export function placeOk(f: NoteFloor, x: number, y: number, rule: PlaceRule): boolean {
  if (rule === 'any') return true;
  const kindAt = (ax: number, ay: number) => (inB(f, ax, ay) ? f.kinds[ay * f.width + ax] : undefined);
  if ('nearZone' in rule) return bfsNear(f, x, y, rule.withinTiles, (ax, ay) => zonesAt(f, ax, ay).includes(rule.nearZone));
  if ('nearTileKind' in rule) return bfsNear(f, x, y, rule.withinTiles, (ax, ay) => kindAt(ax, ay) === rule.nearTileKind);
  if ('adjacentTileFlag' in rule) return N8.some(([dx, dy]) => inB(f, x + dx, y + dy) && f.cover[(y + dy) * f.width + x + dx] === 1);
  return kindAt(x, y) === rule.adjacentTileKind || N8.some(([dx, dy]) => kindAt(x + dx, y + dy) === rule.adjacentTileKind);
}

/** 그 칸에서 고를 수 있는 문구(금지 칸이면 빈 목록) */
export function phrasesFor(cfg: NotesCfg, f: NoteFloor, x: number, y: number): NotePhrase[] {
  if (spotForbidden(cfg, f, x, y)) return [];
  return cfg.phrases.filter((p) => placeOk(f, x, y, p.place));
}

/** 이번 판 지나간 칸 → 붙일 수 있는 칸 목록과 미리 표시할 후보(머문 표본 많은 순, 최대 candidateMax) */
export function noteSpots(cfg: NotesCfg, f: NoteFloor, visited: ReadonlyMap<number, number>): { allowed: number[]; candidates: number[] } {
  const allowed: number[] = [];
  for (const k of visited.keys()) if (!spotForbidden(cfg, f, k % f.width, Math.floor(k / f.width))) allowed.push(k);
  const candidates = allowed.slice().sort((a, b) => (visited.get(b)! - visited.get(a)!) || a - b).slice(0, cfg.candidateMax);
  return { allowed, candidates };
}

/**
 * 받은 쪽지 중 이 층에 보여 줄 것: 문구·장소 조건을 내 층에서 다시 검사해 안 맞으면 숨김 →
 * 도움 많은 topHelpful장 + newestMaxAgeHours 안 새 쪽지 newest장, 서로 minSpacing칸 이상, 최대 maxPerFloor장
 */
export function pickNotes(cfg: NotesCfg, f: NoteFloor, list: readonly ServerNote[]): ServerNote[] {
  const valid = list.filter((n) => {
    if (!Number.isInteger(n.x) || !Number.isInteger(n.y)) return false;
    const p = cfg.phrases.find((q) => q.id === n.phrase);
    return !!p && !spotForbidden(cfg, f, n.x, n.y) && placeOk(f, n.x, n.y, p.place);
  });
  const out: ServerNote[] = [];
  const spaced = (n: ServerNote) => out.every((o) => Math.hypot(o.x - n.x, o.y - n.y) >= cfg.minSpacing);
  const take = (cands: readonly ServerNote[], k: number) => {
    let got = 0;
    for (const n of cands) {
      if (got >= k || out.length >= cfg.maxPerFloor) break;
      if (out.includes(n) || !spaced(n)) continue;
      out.push(n); got++;
    }
  };
  take(valid.slice().sort((a, b) => b.helpful - a.helpful || a.ageSec - b.ageSec || a.id - b.id), cfg.topHelpful);
  take(valid.filter((n) => n.ageSec <= cfg.newestMaxAgeHours * 3600).sort((a, b) => a.ageSec - b.ageSec || a.id - b.id), cfg.newest);
  return out;
}

/** 서버 응답 검사(모양이 다르면 버림) */
export function parseNotes(v: unknown): ServerNote[] {
  const rows = v && typeof v === 'object' && Array.isArray((v as { notes?: unknown }).notes) ? (v as { notes: unknown[] }).notes : [];
  const out: ServerNote[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const ok = (k: string) => typeof o[k] === 'number' && Number.isFinite(o[k] as number);
    if (ok('id') && ok('x') && ok('y') && ok('helpful') && ok('ageSec') && typeof o['phrase'] === 'string') {
      out.push({ id: o['id'] as number, x: o['x'] as number, y: o['y'] as number, phrase: o['phrase'], helpful: o['helpful'] as number, ageSec: o['ageSec'] as number });
    }
  }
  return out.slice(0, 24);
}
