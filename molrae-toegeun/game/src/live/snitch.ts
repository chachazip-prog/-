/**
 * T-282(REQ-040 5단계, D-206·D-207) ③친구 고자질 동료 — 순수 함수(렌더링·통신 없음, QA 헤드리스 재사용). 지연 청크.
 * 데이터: game/data/live.json `friendSnitch`(기획 소유). 사양: design/server-tension-spec.md §4.
 *
 * 친구 경로를 그대로 재생하지 않는다. 친구가 dwellMinSec(1초) 이상 머문 칸만 뽑아 불공정 칸을 걸러 내고(§4-3),
 * 고자질 동료가 자기 속도(npcs.snitch.sim.speedTilesPerSec)·자기 길찾기로 들르는 순찰(route)을 만든다.
 * - 근무 구간 처음 noStopFirstSec(5초)는 자리, 퇴근 returnToSeatBeforeLeaveSec(4초) 전 자리 도착, 자리 비움 합 ≤ maxAwayFrac × 근무 구간.
 * - 들르는 곳마다 stopSecRange(2~6초) 머묾. 콘은 look에서만(coneActiveIn 그대로), 걷는 중·자리 대기 중에는 콘 없음.
 * - 들를 곳이 minValidStops(2) 미만이면 null → 기본 자리 동료(호출 측이 live.snitch.fallback 한 줄).
 * - 결정적: 같은 층·같은 경로 → 같은 순찰(난수 없음). 발견·전조·추격·무마·하루 횟수는 DaySim 기존 규칙 그대로.
 */
import type { DayContent } from '../core/day/types';
import { SNITCH_FRIEND_PATROL } from '../core/day/daySim';
import { buildGridMap, type GridMap } from '../core/grid';
import { distanceField, findPath } from '../core/pathfinding';
import type { NpcDef, WaypointDef } from '../core/patrol';
import type { SocialConfig } from '../social/config';
import { decodeTrack, fromBase64 } from '../social/ghostPath';

type O = Record<string, unknown>;
type Rec = SocialConfig['ghost']['rec'];
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);

export interface SnitchConfig {
  readonly minDay: number;
  readonly dwellMinSec: number;
  readonly maxStops: number;
  readonly stopSec: readonly [number, number];
  readonly returnBeforeLeaveSec: number;
  readonly noStopFirstSec: number;
  readonly maxAwayFrac: number;
  readonly forbiddenZones: readonly string[];
  readonly minFromPlayerSeat: number;
  readonly minFromLeadSeat: number;
  readonly noChoke: boolean;
  readonly chokeMargin: number;
  readonly doorExclude: number;
  readonly minValidStops: number;
  /** BUG-054: 걸러진 칸을 옮길 최대 걸음 수(0 = 옮기지 않음). 데이터 키 filters.snapMaxTiles(없으면 4, 🔧 추측 기본값) */
  readonly snapMaxTiles: number;
  readonly speed: number;
}

export function snitchConfig(tables: Readonly<Record<string, unknown>>): SnitchConfig {
  const F = obj(obj(tables['live'])['friendSnitch']), r = obj(F['route']), f = obj(F['filters']);
  const npcs = obj(tables['npcs'])['npcs'];
  const sn = Array.isArray(npcs) ? obj(npcs.find((n) => obj(n)['id'] === 'snitch')) : {};
  const ss = Array.isArray(r['stopSecRange']) ? r['stopSecRange'] : [];
  return {
    minDay: num(F['minDay'], 8),
    dwellMinSec: num(r['dwellMinSec'], 1),
    maxStops: Math.max(0, Math.floor(num(r['maxStops'], 6))),
    stopSec: [num(ss[0], 2), Math.max(num(ss[0], 2), num(ss[1], 6))],
    returnBeforeLeaveSec: num(r['returnToSeatBeforeLeaveSec'], 4),
    noStopFirstSec: num(r['noStopFirstSec'], 5),
    maxAwayFrac: Math.min(1, num(r['maxAwayFrac'], 0.5)),
    forbiddenZones: Array.isArray(f['forbiddenZones']) ? f['forbiddenZones'].filter((x): x is string => typeof x === 'string') : ['restroom', 'locker_room', 'fitness', 'exec_office', 'lobby', 'gate', 'exit'],
    minFromPlayerSeat: num(f['minTilesFromPlayerSeat'], 3),
    minFromLeadSeat: num(f['minTilesFromLeadSeat'], 2),
    noChoke: f['noChokeTile'] !== false,
    chokeMargin: Math.floor(num(f['chokeMarginTiles'], 1)),
    doorExclude: num(f['facilityDoorExcludeTiles'], 2),
    minValidStops: Math.max(1, Math.floor(num(f['minValidStops'], 2))),
    snapMaxTiles: Math.floor(num(f['snapMaxTiles'], 4)),
    speed: Math.max(0.1, num(obj(sn['sim'])['speedTilesPerSec'], 1.5)),
  };
}

/** 친구가 머문 칸(1초 이상). t = 그 칸에 도착한 판 시간(초, 근무 구간 시작 기준 = 기록 시작), sec = 머문 시간 */
export interface Dwell { readonly x: number; readonly y: number; readonly t: number; readonly sec: number }

export function dwellsOf(rec: Rec, path: string, minSec: number): Dwell[] {
  const bin = fromBase64(path);
  const tr = bin ? decodeTrack(rec, bin) : null;
  if (!tr) return [];
  const out: Dwell[] = [];
  const n = tr.xs.length;
  let i = 0;
  while (i < n) {
    const x = Math.floor(tr.xs[i]!), y = Math.floor(tr.ys[i]!);
    let j = i + 1;
    while (j < n && Math.floor(tr.xs[j]!) === x && Math.floor(tr.ys[j]!) === y) j++;
    const sec = (j - i) * tr.sampleSec;
    if (sec + 1e-9 >= minSec) out.push({ x, y, t: i * tr.sampleSec, sec });
    i = j;
  }
  return out;
}

export type SnitchReject = 'wall' | 'near_seat' | 'near_lead' | 'zone' | 'door' | 'choke' | 'unreachable' | 'dup';

/** 판정에 쓰는 층 정보(DayContent에서 한 번 계산) */
export interface SnitchFloor {
  readonly map: GridMap;
  readonly seat: { readonly x: number; readonly y: number };
  readonly snitchSeat: { readonly x: number; readonly y: number } | null;
  readonly leadSeats: readonly { readonly x: number; readonly y: number }[];
  readonly zoneOf: (x: number, y: number) => readonly string[];
  readonly doors: readonly { readonly x: number; readonly y: number }[];
  readonly exitIdx: readonly number[];
}

function collectDoors(v: unknown, out: { x: number; y: number }[], depth = 0): void {
  if (depth > 5 || !v || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) collectDoors(x, out, depth + 1); return; }
  const o = v as O;
  for (const [k, x] of Object.entries(o)) {
    const d = obj(x);
    if (/door/i.test(k) && Number.isInteger(d['x']) && Number.isInteger(d['y'])) out.push({ x: d['x'] as number, y: d['y'] as number });
    else collectDoors(x, out, depth + 1);
  }
}

export function snitchFloorOf(c: DayContent): SnitchFloor {
  const lv = c.floor.level;
  const map = buildGridMap(lv.rows, lv.legend);
  const sn = lv.npcs.find((n) => n.actorId === 'snitch' && n.seated)?.waypoints[0];
  const leadSeats = lv.npcs.filter((n) => n.actorId === 'team_lead' && n.seated).map((n) => ({ x: n.waypoints[0]!.x, y: n.waypoints[0]!.y }));
  const doors: { x: number; y: number }[] = [];
  collectDoors(c.facility, doors);
  for (let i = 0; i < map.kinds.length; i++) if (map.kinds[i] === 'door_screened') doors.push({ x: i % map.width, y: Math.floor(i / map.width) });
  const exitIdx: number[] = [];
  for (let i = 0; i < map.zones.length; i++) if (map.zones[i] === lv.exitZone && map.walkable[i] === 1) exitIdx.push(i);
  const zoneOf = (x: number, y: number): string[] => {
    const out: string[] = [];
    const g = map.zones[y * map.width + x];
    if (g) out.push(g);
    for (const z of c.zones) if (x >= z.rect[0] && y >= z.rect[1] && x < z.rect[0] + z.rect[2] && y < z.rect[1] + z.rect[3]) out.push(z.id);
    if (g === lv.exitZone) out.push('exit');
    return out;
  };
  return { map, seat: c.playerSeat, snitchSeat: sn ? { x: sn.x, y: sn.y } : null, leadSeats, zoneOf, doors, exitIdx };
}

/** 계획 여유(초): 고정 스텝 경계에서 도착·출발이 한 틱 늦는 몫 */
const STEP_SLACK = 0.05;
/** 당김 반경 배율(R0, R0×2/3) */
const RS = [1, 2 / 3];

const zoneBanned = (cfg: SnitchConfig, ids: readonly string[]): boolean =>
  ids.some((id) => cfg.forbiddenZones.some((f) => id === f || id.startsWith(`${f}_`)));

/** 자리→출구 길이 이 칸(들)을 막으면 끊기는가 */
function cutsExit(f: SnitchFloor, blocked: ReadonlySet<number>): boolean {
  const w = f.map.width;
  const df = distanceField(f.map, f.seat, (x, y) => blocked.has(y * w + x));
  return !f.exitIdx.some((i) => df[i]! >= 0);
}

/**
 * 들를 곳 걸러내기(§4-3). 자리·팀장 자리 거리는 걸어서 잰 칸 수, 시설 문은 체비쇼프 거리.
 * 출구 봉쇄: 그 칸 또는 이웃(chokeMargin) 칸 하나를 막으면 자리→출구 길이 끊기면 제외.
 * BUG-054: 걸린 칸은 버리지 않고 snapMaxTiles 걸음 안에서 가장 가까운 허용 칸(같은 판정 통과)으로 옮김(BFS, 방향 순서 고정 = 결정적).
 * 옮길 곳이 없으면 버림, 원래 칸이 이미 들를 곳이면 dup. rejected = 처음 걸린 사유(옮겨도 셈)
 */
export function filterStops(cfg: SnitchConfig, f: SnitchFloor, dwells: readonly Dwell[]): { ok: Dwell[]; rejected: Partial<Record<SnitchReject, number>>; check: (x: number, y: number) => SnitchReject | null } {
  const w = f.map.width, h = f.map.height;
  const fromSeat = distanceField(f.map, f.seat);
  const fromLeads = f.leadSeats.map((s) => distanceField(f.map, s));
  const fromSn = f.snitchSeat ? distanceField(f.map, f.snitchSeat) : null;
  const rejected: Partial<Record<SnitchReject, number>> = {};
  const rej = (r: SnitchReject) => { rejected[r] = (rejected[r] ?? 0) + 1; };
  const chokeMemo = new Map<number, boolean>();
  const isChoke = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= h || f.map.walkable[y * w + x] !== 1) return false;
    const k = y * w + x;
    let v = chokeMemo.get(k);
    if (v === undefined) { v = cutsExit(f, new Set([k])); chokeMemo.set(k, v); }
    return v;
  };
  const verdict = new Map<number, SnitchReject | null>();
  const check = (x: number, y: number): SnitchReject | null => {
    const i = y * w + x;
    if (x < 0 || y < 0 || x >= w || y >= h || f.map.walkable[i] !== 1) return 'wall';
    const memo = verdict.get(i);
    if (memo !== undefined) return memo;
    let r: SnitchReject | null = null;
    if (fromSeat[i]! < 0 || (fromSn && fromSn[i]! < 0)) r = 'unreachable';
    else if (fromSeat[i]! <= cfg.minFromPlayerSeat) r = 'near_seat';
    else if (fromLeads.some((df) => df[i]! >= 0 && df[i]! <= cfg.minFromLeadSeat)) r = 'near_lead';
    else if (zoneBanned(cfg, f.zoneOf(x, y))) r = 'zone';
    else if (f.doors.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= cfg.doorExclude)) r = 'door';
    else if (cfg.noChoke) {
      for (let dy = -cfg.chokeMargin; dy <= cfg.chokeMargin && !r; dy++) for (let dx = -cfg.chokeMargin; dx <= cfg.chokeMargin; dx++) if (isChoke(x + dx, y + dy)) { r = 'choke'; break; }
    }
    verdict.set(i, r);
    return r;
  };
  const seen = new Set<number>();
  const ok: Dwell[] = [];
  /** (x,y)에서 걸어서 가장 가까운 허용 칸(이미 들를 곳은 건너뜀)(snapMaxTiles 걸음 안). 없으면 null */
  const snap = (x: number, y: number): { x: number; y: number } | null => {
    if (cfg.snapMaxTiles <= 0) return null;
    const s = y * w + x, dist = new Map<number, number>([[s, 0]]), q = [s];
    for (let k = 0; k < q.length; k++) {
      const c = q[k]!, cx = c % w, cy = (c - cx) / w, d = dist.get(c)!;
      if (d > 0 && !seen.has(c) && check(cx, cy) === null) return { x: cx, y: cy };
      if (d >= cfg.snapMaxTiles) continue;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy, n = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || f.map.walkable[n] !== 1 || dist.has(n)) continue;
        dist.set(n, d + 1); q.push(n);
      }
    }
    return null;
  };
  for (const d of dwells) {
    let at: { x: number; y: number } = d;
    const r = check(d.x, d.y);
    if (r) {
      rej(r);
      const m = snap(d.x, d.y);
      if (!m) continue;
      at = m;
    }
    const i = at.y * w + at.x;
    if (seen.has(i)) { rej('dup'); continue; }
    seen.add(i);
    ok.push(at === d ? d : { ...d, x: at.x, y: at.y });
  }
  return { ok, rejected, check };
}

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

export interface SnitchRoute {
  /** 친구 고자질 동료 순찰(없으면 기본 자리 동료 = fallback) */
  readonly def: NpcDef | null;
  readonly stops: readonly Dwell[];
  readonly rejected: Partial<Record<SnitchReject, number>>;
  /** 자리 비움 합(초, 상한 기준 계산) */
  readonly awaySec: number;
}

const hi = (r: readonly [number, number] | undefined, d: number): number => (r ? Math.max(r[0], r[1]) : d);

/**
 * 순찰 만들기. 시간표(판 시간 기준): 자리 대기 → (들른 곳 도착 → 둘러보기 → 머묾) × k → 자리 복귀 → 기본 자리 동료(thenPatrol).
 * 출발은 max(noStopFirstSec, 친구 도착 시각 − 이동 시간). 친구가 들른 순서대로 넣되 퇴근 4초 전 복귀·자리 비움 상한을 넘기는 곳은 건너뜀.
 */
export function snitchRouteFor(cfg: SnitchConfig, rec: Rec, c: DayContent, path: string): SnitchRoute {
  const base = c.floor.level.npcs.find((n) => n.actorId === 'snitch' && n.seated);
  const f = snitchFloorOf(c);
  const { ok, rejected, check } = filterStops(cfg, f, dwellsOf(rec, path, cfg.dwellMinSec));
  const none = (stops: Dwell[] = []): SnitchRoute => ({ def: null, stops, rejected, awaySec: 0 });
  if (!base || !f.snitchSeat) return none();
  const home = f.snitchSeat;
  const travel = (a: { x: number; y: number }, b: { x: number; y: number }): number => {
    const p = findPath(f.map, a, b);
    // findPath는 출발 칸을 빼고 도착 칸을 넣어 반환 → 길이 = 걸음 수(BUG-056: 예전 -1은 구간마다 1칸 과소). 한 스텝 여유
    return p ? p.length / cfg.speed + STEP_SLACK : Infinity;
  };
  // BUG-056: 둘러보기 길이는 범위 최댓값(전조 + 시선 + 복귀)으로 잡아 상한 검사. 두 번 보기는 친구 순찰에서 끔(def.doubleLook 없음)
  const lookSec = hi(base.tellSecRange, base.stopLookTellSec ?? base.tellSec) + hi(base.lookSecRange, base.lookSec) + (base.returnSec ?? 0.3) + STEP_SLACK;
  const deadline = c.dayPhaseSec - cfg.returnBeforeLeaveSec;
  // BUG-054: 칼퇴한 친구는 근무 구간 내내 자리라 들른 곳 대부분이 퇴근 구간(deadline 뒤)에 있음.
  // 시각을 버리지 않고 근무 구간 [noStopFirstSec, deadline)으로 비례 압축(순서·간격 비율 유지). 🔧 '같은 시각' → '같은 순서' 완화(PM 확인)
  const late = ok.filter((d) => d.t + 1e-9 >= cfg.noStopFirstSec);
  const tMax = late.reduce((m, d) => Math.max(m, d.t), 0);
  const k = tMax >= deadline && tMax > cfg.noStopFirstSec ? (deadline - cfg.noStopFirstSec) / (tMax - cfg.noStopFirstSec) * 0.999 : 1;
  const cand = late.map((d) => (k === 1 ? d : { ...d, t: cfg.noStopFirstSec + (d.t - cfg.noStopFirstSec) * k })).filter((d) => d.t < deadline);
  /** 고른 곳들로 시간표를 짜 봄. 복귀가 늦거나 자리 비움이 길면 null */
  const plan = (use: readonly Dwell[], short = false): { wps: WaypointDef[]; away: number } | null => {
    if (use.length === 0) return null;
    const t0 = travel(home, use[0]!);
    if (!Number.isFinite(t0)) return null;
    const dep = Math.max(cfg.noStopFirstSec, use[0]!.t - t0);
    let t = dep + t0;
    const wps: WaypointDef[] = [{ x: home.x, y: home.y, waitSec: dep, lookChance: 0, coneOff: true }];
    for (let i = 0; i < use.length; i++) {
      const d = use[i]!;
      // 곳당 머묾 = 둘러보기(상한) + 대기. 대기는 상한 stopSec[1]을 넘지 않게(둘러보기가 이미 길면 최소 0.1초)
      // short: 자리 비움 상한에 맞추려고 모든 곳을 최소 머묾(stopSec[0])으로
      const stay = short ? cfg.stopSec[0] : Math.min(cfg.stopSec[1], Math.max(cfg.stopSec[0], d.sec));
      const wait = Math.max(0.1, stay - lookSec);
      if (lookSec + wait > cfg.stopSec[1] + 1e-9) return null;
      wps.push({ x: d.x, y: d.y, waitSec: wait, lookChance: 1 });
      t += lookSec + wait;
      const tt = travel(d, use[i + 1] ?? home);
      if (!Number.isFinite(tt)) return null;
      t += tt;
    }
    const away = t - dep;
    if (t > deadline + 1e-9 || away > cfg.maxAwayFrac * c.dayPhaseSec + 1e-9) return null;
    wps.push({ x: home.x, y: home.y, waitSec: 0, lookChance: 0 });
    return { wps, away };
  };
  // 친구가 들른 순서대로 하나씩 넣어 보고, 시간표가 안 맞는 곳은 건너뜀(결정적)
  const greedy = (from: readonly Dwell[], short: boolean): Dwell[] => {
    let use: Dwell[] = [];
    for (const d of from) {
      if (use.length >= cfg.maxStops) break;
      if (plan([...use, d], short)) use = [...use, d];
    }
    return use;
  };
  // BUG-054: 멀어서 자리 비움 상한에 못 넣는 곳은 자리→그곳 최단 경로 위 R걸음 안의 허용 칸으로 당김(같은 방향, 필터 그대로)
  const pull = (R: number): Dwell[] => {
    const used = new Set<number>(), out: Dwell[] = [], W = f.map.width;
    for (const d of cand) {
      const p = findPath(f.map, home, d);
      let at: { x: number; y: number } | null = p ? d : null;
      if (p && p.length > R) { at = null; for (let j = R - 1; j >= 0 && !at; j--) { const q = p[j]!; if (!used.has(q.y * W + q.x) && check(q.x, q.y) === null) at = q; } }
      if (!at || used.has(at.y * W + at.x)) continue;
      used.add(at.y * W + at.x);
      out.push(at === d ? d : { ...d, x: at.x, y: at.y });
    }
    return out;
  };
  // 당김 반경: 최소 머묾 minValidStops곳 + 같은 길 왕복이 자리 비움 상한 안에 드는 걸음 수(R0), 안 되면 더 가깝게
  const R0 = Math.max(1, Math.floor((cfg.maxAwayFrac * c.dayPhaseSec - cfg.minValidStops * (lookSec + 0.1)) * cfg.speed / 2));
  // 시도 순서: R0 안(더 먼 곳만 당김)·원래 머묾 → 같은 곳·최소 머묾(stopSec[0]) → R0×2/3로 반복. R0 밖 곳은 2곳 시간표에 원래 못 들어감
  let short = false, use: Dwell[] = [];
  for (const R of RS.map((m) => Math.max(1, Math.floor(R0 * m)))) {
    if (use.length >= cfg.minValidStops) break;
    const from = pull(R);
    for (const sh of [false, true]) { use = greedy(from, sh); short = sh; if (use.length >= cfg.minValidStops) break; }
  }
  const p = use.length >= cfg.minValidStops ? plan(use, short) : null;
  if (p) {
    const { doubleLook: _dl, ...b } = base;
    const def: NpcDef = {
      ...b, patrolId: SNITCH_FRIEND_PATROL, seated: false, loop: false, despawnAtEnd: false, thenPatrol: base.patrolId ?? 'p_snitch_seat',
      speedTilesPerSec: cfg.speed, glanceBackChancePerTile: 0, coneActiveIn: base.coneActiveIn ?? ['look'], waypoints: p.wps,
    };
    return { def, stops: use, rejected, awaySec: p.away };
  }
  return none(use);
}

export { withSnitchRoute } from '../core/day/daySim';
