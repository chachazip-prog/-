/**
 * T-376(REQ-049, D-243·D-245) 주섬주섬: 재료 줍기·조합. 렌더링 무관 순수 TS(QA 헤드리스 시뮬 가능).
 * 사양 design/item-craft-spec.md, 데이터 game/data/craft.json. 확률 없음:
 * - 재료 종류·수량 = 일차 표(content/craftRules.ts가 고름), 위치 = 시드 'craft:{day-{day}-craft#a{k}}' RNG(판 RNG와 다른 스트림)
 * - 조합은 100% 성공·결과 고정. 판 안에서만 유효(저장·이월 없음)
 * 꺼진 판(content.craft 없음)은 이 모듈이 아예 만들어지지 않는다 → 판 동작·RNG·결과 바이트 불변.
 */
import { isWalkable, type GridMap, type Tile } from '../grid';
import { distanceField, findPath, type BlockedFn } from '../pathfinding';
import { createRng } from '../rng';
import { DIR_ANGLE, canSee, type ConeDef, type Dir } from '../vision';

export type CraftFxType = 'work_add' | 'unlock_next' | 'susp_sub' | 'tell_add' | 'grace' | 'score';
export type CraftCls = 'A' | 'B';
/** 효과 분류(가방 칸 점 색·모양): 미션 단축 / 눈치 피하기 / 점수 */
export type CraftGroup = 'mission' | 'safe' | 'score';

export interface CraftFx {
  readonly t: CraftFxType;
  readonly v: number;
  /** unlock_next: 잠긴 미션이 없을 때 업무 가산 */
  readonly alt: number;
  /** 지속형 길이(초), 0 = 즉시 */
  readonly sec: number;
  /** 제외 액터(대표님) */
  readonly ex: readonly string[];
  readonly perReq: number;
  readonly cap: number;
  readonly once: boolean;
}

export interface CraftRecipe {
  readonly id: string;
  readonly in: readonly [string, string];
  readonly fx: CraftFx;
}

export interface CraftPlaceRules {
  readonly clsA: readonly [number, number];
  readonly clsB: readonly [number, number];
  readonly minFromSeat: number;
  readonly minGap: number;
  readonly pairGap: number;
  readonly deskGap: number;
  readonly tries: number;
  readonly noCone: readonly string[];
  readonly noTiles: readonly string[];
  /** 'other_cls' = 등급 후보가 모자라면 다른 등급에서 */
  readonly fallback: string;
  /** T-420(BUG-101) 관찰 일지 전용: 모든 후보 층에서 우회를 자리↔미션 + 자리↔게이트 경로 최소값으로 판정(게이트 최단 경로 위 칸은 0칸 = B 아님). 주섬주섬은 없음(동작 불변) */
  readonly withGate?: boolean;
}

/** 그날 주섬주섬 정의(buildDay가 데이터에서 만듦). 없으면 기능 꺼짐 */
export interface CraftDayDef {
  readonly day: number;
  /** tut = 5일 튜토리얼 고정 배치, seed = 시드 배치 */
  readonly mode: 'tut' | 'seed';
  readonly kit: readonly string[];
  readonly slots: readonly CraftCls[];
  readonly bag: number;
  readonly cycle: number;
  /** 'day-{day}-craft#a{k}' */
  readonly seedFormat: string;
  readonly tutPathIdx: readonly number[];
  readonly recipes: readonly CraftRecipe[];
  readonly place: CraftPlaceRules;
  readonly fullToastGapSec: number;
  readonly endWarnSec: number;
  /** 가방 입력을 받지 않는 상태 */
  readonly blocked: readonly string[];
  /** 효과별로 막는 상태(susp_sub: ceo_visit) */
  readonly blockedFx: Readonly<Partial<Record<CraftFxType, readonly string[]>>>;
  /** 첫 시드 배치 날(인트로 '재료 위치는 판마다 달라요' 한 줄) */
  readonly noticeDay: number;
}

export function craftGroupOf(t: CraftFxType): CraftGroup {
  return t === 'work_add' || t === 'unlock_next' ? 'mission' : t === 'score' ? 'score' : 'safe';
}

/** 시드 문자열: 일차 + 도전 횟수 mod cycle. race는 '{race seed}-craft#a0' */
export function craftSeed(def: CraftDayDef, k: number, raceSeed?: string): string {
  if (raceSeed) return `${raceSeed}-craft#a0`;
  const kk = ((Math.floor(k) % def.cycle) + def.cycle) % def.cycle;
  return def.seedFormat.replace('{day}', String(def.day)).replace('{k}', String(kk));
}

// ── 배치 ──────────────────────────────────────────────

/** 시선 금지 칸을 만드는 감시자(앉은 상사의 돌아보기, 걷는 사람의 멈춰 둘러보기) */
export interface CraftWatcher {
  readonly tile: Tile;
  readonly cone: ConeDef;
  readonly dirs: readonly Dir[];
  /** 이 감시자 둘레 금지(체비셰프 거리). 앉은 상사 책상 deskGap, 멈추는 칸 ±1 */
  readonly ring: number;
  readonly kind: 'seated_look' | 'stop_look';
}

export interface CraftPlaceInput {
  readonly map: GridMap;
  readonly seat: Tile;
  /** 핵심 경로 끝점 = 자리가 아닌 각 미션 시작 칸(T-385: 게이트·엘리베이터 경로 제외). 자리→끝점 */
  readonly ends: readonly Tile[];
  /** 미션 끝점이 하나도 없을 때만 쓰는 예비 끝점(게이트). 정상 일차에서는 쓰지 않음 */
  readonly spareEnds?: readonly Tile[];
  /** 통행 불가(다른 사람 의자) */
  readonly blocked: BlockedFn;
  /** 금지 칸(noTiles 반영 결과, 1 = 금지) */
  readonly forbidTiles: Uint8Array;
  readonly watchers: readonly CraftWatcher[];
  /** 튜토리얼: 자리 → 첫 미션 사용 칸 */
  readonly tutGoal: Tile | null;
}

export interface CraftPlaced { readonly id: string; readonly x: number; readonly y: number; readonly cls: CraftCls | 'T'; readonly det: number }
export interface CraftPlacement {
  readonly mats: CraftPlaced[];
  readonly fallbacks: { id: string; want: CraftCls | 'T'; got: string }[];
  /** QA·디버그: 금지 칸·우회 칸수(-1 = 도달 불가)·재료별 후보 층(refs)·자리 거리 상한(reach). JSON 비교에서 빠지게 열거 불가 */
  readonly debug?: { readonly forbid: Uint8Array; readonly det: Int32Array; readonly refs?: readonly CraftRef[]; readonly reach?: number };
}

/** 금지 칸 전체(타일 + 감시 콘 + 감시자 둘레). 1 = 금지 */
export function craftForbidden(def: CraftDayDef, inp: CraftPlaceInput): Uint8Array {
  const { map } = inp;
  const W = map.width, out = new Uint8Array(W * map.height);
  out.set(inp.forbidTiles);
  const noCone = new Set(def.place.noCone);
  for (const w of inp.watchers) {
    for (let dy = -w.ring; dy <= w.ring; dy++) for (let dx = -w.ring; dx <= w.ring; dx++) {
      const x = w.tile.x + dx, y = w.tile.y + dy;
      if (x >= 0 && y >= 0 && x < W && y < map.height) out[y * W + x] = 1;
    }
    if (!noCone.has(w.kind)) continue;
    const o = { x: w.tile.x + 0.5, y: w.tile.y + 0.5 };
    const r = Math.ceil(w.cone.range) + 1;
    for (let y = Math.max(0, w.tile.y - r); y <= Math.min(map.height - 1, w.tile.y + r); y++) {
      for (let x = Math.max(0, w.tile.x - r); x <= Math.min(W - 1, w.tile.x + r); x++) {
        const i = y * W + x;
        if (out[i] || !map.walkable[i]) continue;
        const t = { x: x + 0.5, y: y + 0.5 };
        for (const d of w.dirs) if (canSee(map, o, DIR_ANGLE[d], w.cone, t)) { out[i] = 1; break; }
      }
    }
  }
  return out;
}

/**
 * T-385(BUG-083) 자리 기준 걷기 거리 상한 여유: 후보 칸은 d(자리, 칸) ≤ (그날 미션 시작 칸 중 가장 먼 걷기 거리) + 이 값.
 * 우회 B 상한(4칸)과 같게 둠. 미션 경로 기준 우회만 쓰면 자동으로 지켜지는 안전장치
 */
export const CRAFT_SEAT_REACH_PAD = 4;
/**
 * 재료 하나를 놓을 후보 층(순서대로, 앞 층이 비거나 간격 조건으로 못 고르면 다음 층). 등급은 그대로라 폴백으로 치지 않음.
 * - mission: 자리→미션 경로 기준 우회 + 상한(최원 미션 + 4)
 * - gate: 미션 경로로는 등급이 안 맞고 게이트 경로까지 넣으면 맞는 칸, 같은 상한
 * - gate+8: 같은 조건, 상한 여유 8칸
 * - gate_nocap: 상한 없음(T-376 동작). 폴백 0을 지키기 위한 마지막 안전장치
 */
export type CraftRef = 'mission' | 'gate' | 'gate+8' | 'gate_nocap';
const CRAFT_LAYERS: readonly (readonly [CraftRef, number, boolean])[] = [
  ['mission', CRAFT_SEAT_REACH_PAD, false], ['gate', CRAFT_SEAT_REACH_PAD, true], ['gate+8', 8, true], ['gate_nocap', Infinity, true],
];

const man = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * §3 배치. 후보 = 자리에서 도달 가능 + 경로 minFromSeat칸 이상 + 금지 아님 + 우회 칸수가 등급 범위 안.
 * 키트 순서대로 slots 등급에서 (y, x) 정렬 후보를 시드 RNG 인덱스로 비복원 추출, 간격 조건(minGap·pairGap) 확인(최대 tries회).
 * 모자라면 다른 등급(fallback 기록). 결정적: 같은 입력·시드 → 같은 결과
 */
export function placeCraft(def: CraftDayDef, inp: CraftPlaceInput, seed: string): CraftPlacement {
  const { map } = inp;
  const W = map.width, N = W * map.height;
  const forbid = craftForbidden(def, inp);
  const fromSeat = distanceField(map, inp.seat, inp.blocked);
  const fallbacks: CraftPlacement['fallbacks'] = [];

  if (def.mode === 'tut') {
    // 5일 튜토리얼: 자리 → 첫 미션 사용 칸 최단 경로의 n번째 칸(금지 칸이면 경로상 다음 칸). 시드 무관.
    // T-384: 반드시 지나는 길이라 시선 콘·감시자 둘레 금지는 빼고 고정 타일 금지(forbidTiles)만 적용
    const path = inp.tutGoal ? findPath(map, inp.seat, inp.tutGoal, inp.blocked) ?? [] : [];
    const mats: CraftPlaced[] = [];
    let last = -1;
    def.kit.forEach((id, k) => {
      let i = Math.max(last + 1, (def.tutPathIdx[k] ?? (k + 1) * 3) - 1);
      while (i < path.length && inp.forbidTiles[path[i]!.y * W + path[i]!.x]) i++;
      let t = path[i];
      if (t) last = i;
      else {
        // 경로 끝까지 타일 금지(안전장치): 원래 칸(path[n−1])에서 가장 가까운 허용 칸(BFS, 같은 거리면 y·x 순). 폴백 기록
        const want = path[Math.min(path.length - 1, Math.max(0, (def.tutPathIdx[k] ?? (k + 1) * 3) - 1))];
        t = want ? nearestAllowed(map, want, (x, y) => {
          const j = y * W + x;
          return !inp.forbidTiles[j] && !inp.blocked(x, y) && fromSeat[j]! >= def.place.minFromSeat && mats.every((m) => man(m, { x, y }) >= def.place.minGap);
        }) ?? undefined : undefined;
        fallbacks.push({ id, want: 'T', got: t ? 'near' : 'none' });
        if (!t) return;
      }
      mats.push({ id, x: t.x, y: t.y, cls: 'T', det: 0 });
    });
    return withDebug({ mats, fallbacks }, inp.forbidTiles, new Int32Array(N).fill(-1));
  }

  // T-385(BUG-083): 우회 기준 = 자리→각 미션 시작 칸 최단 경로(게이트·엘리베이터 경로 제외, 자리 미션은 경로가 없어 뺌).
  // 재료마다 CRAFT_LAYERS 순서로 후보 층을 넓힘(미션 경로 → 게이트 경로 추가·상한 유지 → 상한 완화). 자리 미션만 있는 날은 게이트 경로가 기준
  const endsOf = (ts: readonly Tile[]) => ts.map((e) => ({ f: distanceField(map, e, inp.blocked), d: fromSeat[e.y * W + e.x]! })).filter((e) => e.d > 0);
  const missionEnds = endsOf(inp.ends);
  const spareEnds = endsOf(inp.spareEnds ?? []);
  const base = missionEnds.length > 0 ? missionEnds : spareEnds;
  const far = base.reduce((m, e) => Math.max(m, e.d), 0);
  const detOf = (ends: readonly { f: Int32Array; d: number }[]) => {
    const out = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) {
      const ds = fromSeat[i]!;
      if (ds < 0 || !map.walkable[i]) continue;
      let best = Infinity;
      for (const e of ends) { const de = e.f[i]!; if (de >= 0) best = Math.min(best, ds + de - e.d); }
      if (best !== Infinity) out[i] = best;
    }
    return out;
  };
  const detM = detOf(base);
  const detG = missionEnds.length > 0 && spareEnds.length > 0 ? detOf([...missionEnds, ...spareEnds]) : detM;
  const withGate = def.place.withGate === true;
  const inCls = (d: number, cls: CraftCls) => d >= 0 && (cls === 'A' ? d >= def.place.clsA[0] && d <= def.place.clsA[1] : d >= def.place.clsB[0] && d <= def.place.clsB[1]);
  // 층별·등급별 후보((y, x) 정렬). 한 칸은 처음 들어가는 층에만
  const layers = CRAFT_LAYERS.map(([ref, pad, gate]) => ({ ref, gate, reach: far + pad, pool: { A: [] as Tile[], B: [] as Tile[] } }));
  for (let y = 0; y < map.height; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (forbid[i] || fromSeat[i]! < def.place.minFromSeat || !isWalkable(map, x, y) || inp.blocked(x, y)) continue;
    for (const cls of ['A', 'B'] as const) {
      const L = layers.find((l) => fromSeat[i]! <= l.reach && inCls(l.gate || withGate ? detG[i]! : detM[i]!, cls));
      if (!L) continue;
      L.pool[cls].push({ x, y });
    }
  }
  const rng = createRng(`craft:${seed}`);
  const mats: CraftPlaced[] = [];
  const refs: CraftRef[] = [];
  const partner = (a: string, b: string) => def.recipes.some((r) => (r.in[0] === a && r.in[1] === b) || (r.in[0] === b && r.in[1] === a));
  const fits = (id: string, t: Tile) => mats.every((m) => man(m, t) >= (partner(m.id, id) ? Math.max(def.place.pairGap, def.place.minGap) : def.place.minGap));
  const take = (cls: CraftCls, id: string): { t: Tile; L: (typeof layers)[number] } | null => {
    for (const L of layers) {
      const p = L.pool[cls];
      for (let n = 0; n < def.place.tries && p.length > 0; n++) {
        const k = rng.int(0, p.length - 1);
        const t = p.splice(k, 1)[0]!;
        if (fits(id, t)) return { t, L };
      }
    }
    return null;
  };
  def.kit.forEach((id, k) => {
    const want = def.slots[k] ?? 'A';
    let r = take(want, id);
    let got: CraftCls = want;
    if (!r && def.place.fallback === 'other_cls') { got = want === 'A' ? 'B' : 'A'; r = take(got, id); }
    if (!r) { fallbacks.push({ id, want, got: 'none' }); return; }
    if (got !== want) fallbacks.push({ id, want, got });
    const i = r.t.y * W + r.t.x;
    refs.push(missionEnds.length === 0 ? 'gate' : r.L.ref);
    mats.push({ id, x: r.t.x, y: r.t.y, cls: got, det: r.L.gate || withGate ? detG[i]! : detM[i]! });
  });
  // debug.det = 미션 경로 기준 우회 칸수(자리 미션만 있는 날은 게이트 경로 기준)
  const out = withDebug({ mats, fallbacks }, forbid, detM);
  Object.defineProperty(out.debug!, 'refs', { value: refs, enumerable: false });
  Object.defineProperty(out.debug!, 'reach', { value: far + CRAFT_SEAT_REACH_PAD, enumerable: false });
  return out;
}

function nearestAllowed(map: GridMap, from: Tile, ok: (x: number, y: number) => boolean): Tile | null {
  const W = map.width, seen = new Uint8Array(W * map.height);
  let ring: Tile[] = [from];
  seen[from.y * W + from.x] = 1;
  while (ring.length > 0) {
    const hit = ring.filter((t) => ok(t.x, t.y)).sort((a, b) => a.y - b.y || a.x - b.x)[0];
    if (hit) return hit;
    const next: Tile[] = [];
    for (const t of ring) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = t.x + dx, y = t.y + dy;
      if (!isWalkable(map, x, y) || seen[y * W + x]) continue;
      seen[y * W + x] = 1; next.push({ x, y });
    }
    ring = next;
  }
  return null;
}

function withDebug(p: CraftPlacement, forbid: Uint8Array, det: Int32Array): CraftPlacement {
  Object.defineProperty(p, 'debug', { value: { forbid, det }, enumerable: false });
  return p;
}

// ── 판 진행 ───────────────────────────────────────────

export type BagSlot = { readonly k: 'mat'; readonly id: string } | { readonly k: 'item'; readonly id: string; left: number; total: number; active: boolean } | null;

export type CraftEvent =
  | { t: number; type: 'craftPlace'; seed: string; k: number; mats: readonly CraftPlaced[] }
  | { t: number; type: 'craftFallback'; id: string; want: string; got: string }
  | { t: number; type: 'craftPick'; id: string; x: number; y: number; slot: number }
  | { t: number; type: 'craftFull'; id: string }
  | { t: number; type: 'craftMake'; recipe: string; slot: number; first: boolean }
  | { t: number; type: 'craftUse'; recipe: string; fx: CraftFxType; value: number }
  | { t: number; type: 'craftEnd'; recipe: string }
  | { t: number; type: 'craftBlocked'; reason: string };

/** 효과 적용 대상(DaySim이 구현) */
export interface CraftHost {
  now(): number;
  addWork(v: number): void;
  /** 잠긴 다음 미션 즉시 열기. 열었으면 true */
  unlockNext(): boolean;
  subSuspicion(v: number): void;
  /** 직접 점수(배율 없음) */
  addScore(n: number): void;
  /** 필수 미션 수(칼퇴 결재판) */
  readonly requiredMissions: number;
  /** 지금 가방 입력을 막는 상태(def.blocked 이름 중 하나) 또는 null */
  blockedState(): string | null;
  /** 효과별 막는 상태(ceo_visit 등)가 지금 켜져 있는가 */
  stateOn(name: string): boolean;
}

export type TapResult =
  | { kind: 'make'; recipe: string; slot: number }
  | { kind: 'choose'; slot: number; options: readonly string[] }
  | { kind: 'use'; recipe: string }
  | { kind: 'blocked'; reason: string }
  | { kind: 'none' };

export interface CraftSnapshot {
  readonly seed: string;
  readonly k: number;
  readonly floor: readonly { id: string; x: number; y: number }[];
  readonly bag: readonly BagSlot[];
  readonly reportUsed: boolean;
  readonly made: readonly string[];
  readonly lastFullAt: number;
}

export class CraftRun {
  readonly def: CraftDayDef;
  readonly seed: string;
  readonly k: number;
  readonly placement: CraftPlacement;
  /** 바닥에 남은 재료 */
  floorMats: { id: string; x: number; y: number }[];
  bag: BagSlot[];
  /** 칼퇴 결재판(score once)을 이미 씀 — 이어하기로 다시 열리지 않음(D-245) */
  reportUsed = false;
  /** 한 번이라도 만든 레시피(첫 완성 설명 1회) */
  readonly made = new Set<string>();
  /** QA용 전체 기록(판정 무관) */
  readonly log: CraftEvent[] = [];
  /** 이번 판 직접 점수 합(결과 화면 한 줄) */
  scoreGot = 0;
  private queue: CraftEvent[] = [];
  private lastFullAt = -Infinity;

  constructor(def: CraftDayDef, placement: CraftPlacement, seed: string, k: number, private readonly host: CraftHost) {
    this.def = def; this.placement = placement; this.seed = seed; this.k = k;
    this.floorMats = placement.mats.map((m) => ({ id: m.id, x: m.x, y: m.y }));
    this.bag = Array.from({ length: def.bag }, () => null);
    this.emit({ t: host.now(), type: 'craftPlace', seed, k, mats: placement.mats });
    for (const f of placement.fallbacks) this.emit({ t: host.now(), type: 'craftFallback', ...f });
  }

  private emit(e: CraftEvent): void { this.log.push(e); this.queue.push(e); }
  drain(): CraftEvent[] { const q = this.queue; this.queue = []; return q; }

  recipe(id: string): CraftRecipe | undefined { return this.def.recipes.find((r) => r.id === id); }

  /** 매 고정 스텝: 발밑 줍기(live일 때만) + 지속 효과 시간 */
  step(dt: number, player: Tile, live: boolean): void {
    const now = this.host.now();
    if (live) {
      const i = this.floorMats.findIndex((m) => m.x === player.x && m.y === player.y);
      if (i >= 0) {
        const slot = this.bag.indexOf(null);
        const m = this.floorMats[i]!;
        if (slot >= 0) {
          this.floorMats.splice(i, 1);
          this.bag[slot] = { k: 'mat', id: m.id };
          this.emit({ t: now, type: 'craftPick', id: m.id, x: m.x, y: m.y, slot });
        } else if (now - this.lastFullAt >= this.def.fullToastGapSec - 1e-9) {
          this.lastFullAt = now;
          this.emit({ t: now, type: 'craftFull', id: m.id });
        }
      }
    }
    this.bag.forEach((s, i) => {
      if (!s || s.k !== 'item' || !s.active) return;
      s.left -= dt;
      if (s.left <= 1e-9) { this.bag[i] = null; this.emit({ t: now, type: 'craftEnd', recipe: s.id }); }
    });
  }

  /** 지금 조합 가능한 칸(깜빡임) */
  makeable(): Set<number> {
    const out = new Set<number>();
    this.bag.forEach((s, i) => { if (s?.k === 'mat' && this.optionsFor(i).length > 0) out.add(i); });
    return out;
  }

  /** i 칸 재료로 만들 수 있는 레시피(짝 칸 포함, 레시피 순서) */
  optionsFor(i: number): { recipe: string; partner: number }[] {
    const s = this.bag[i];
    if (!s || s.k !== 'mat') return [];
    const out: { recipe: string; partner: number }[] = [];
    for (const r of this.def.recipes) {
      const at = r.in.indexOf(s.id);
      if (at < 0) continue;
      const need = r.in[1 - at]!;
      const j = this.bag.findIndex((b, jj) => jj !== i && b?.k === 'mat' && b.id === need);
      if (j >= 0) out.push({ recipe: r.id, partner: j });
    }
    return out;
  }

  /** 가방 칸 톡(조합 0초·사용 즉시, 일시정지 없음) */
  tap(i: number): TapResult {
    const s = this.bag[i];
    if (!s) return { kind: 'none' };
    const b = this.host.blockedState();
    if (b) { this.emit({ t: this.host.now(), type: 'craftBlocked', reason: b }); return { kind: 'blocked', reason: b }; }
    if (s.k === 'mat') {
      const opts = this.optionsFor(i);
      if (opts.length === 0) return { kind: 'none' };
      if (opts.length === 1) return this.make(i, opts[0]!.recipe);
      return { kind: 'choose', slot: i, options: opts.map((o) => o.recipe) };
    }
    if (s.active) return { kind: 'none' };
    return this.use(i);
  }

  /** 레시피 확정(띠에서 고름). 결과는 누른 칸에, 짝 칸은 빔 */
  make(i: number, recipeId: string): TapResult {
    const o = this.optionsFor(i).find((x) => x.recipe === recipeId);
    const r = this.recipe(recipeId);
    if (!o || !r) return { kind: 'none' };
    const b = this.host.blockedState();
    if (b) { this.emit({ t: this.host.now(), type: 'craftBlocked', reason: b }); return { kind: 'blocked', reason: b }; }
    this.bag[o.partner] = null;
    this.bag[i] = { k: 'item', id: r.id, left: r.fx.sec, total: r.fx.sec, active: false };
    const first = !this.made.has(r.id);
    this.made.add(r.id);
    this.emit({ t: this.host.now(), type: 'craftMake', recipe: r.id, slot: i, first });
    return { kind: 'make', recipe: r.id, slot: i };
  }

  private use(i: number): TapResult {
    const s = this.bag[i];
    if (!s || s.k !== 'item') return { kind: 'none' };
    const r = this.recipe(s.id);
    if (!r) return { kind: 'none' };
    const now = this.host.now();
    for (const st of this.def.blockedFx[r.fx.t] ?? []) {
      if (this.host.stateOn(st)) { this.emit({ t: now, type: 'craftBlocked', reason: st }); return { kind: 'blocked', reason: st }; }
    }
    const fx = r.fx;
    let value = fx.v;
    switch (fx.t) {
      case 'work_add': this.host.addWork(fx.v); break;
      case 'unlock_next': if (!this.host.unlockNext()) { value = fx.alt; if (fx.alt > 0) this.host.addWork(fx.alt); } else value = 0; break;
      case 'susp_sub': this.host.subSuspicion(fx.v); break;
      case 'tell_add': case 'grace': break;
      case 'score': {
        if (fx.once && this.reportUsed) { this.emit({ t: now, type: 'craftBlocked', reason: 'once' }); return { kind: 'blocked', reason: 'once' }; }
        value = Math.min(fx.perReq * this.host.requiredMissions, fx.cap);
        this.reportUsed = true;
        this.scoreGot += value;
        this.host.addScore(value);
        break;
      }
    }
    if (fx.sec > 0 && (fx.t === 'tell_add' || fx.t === 'grace')) { s.active = true; s.left = fx.sec; s.total = fx.sec; }
    else this.bag[i] = null;
    this.emit({ t: now, type: 'craftUse', recipe: r.id, fx: fx.t, value });
    return { kind: 'use', recipe: r.id };
  }

  private activeFx(t: CraftFxType): CraftRecipe | null {
    for (const s of this.bag) if (s?.k === 'item' && s.active) { const r = this.recipe(s.id); if (r?.fx.t === t) return r; }
    return null;
  }

  /** 백미러 메모: 이 액터의 돌아보기 전조 가산(초). 꺼져 있거나 제외 액터면 0 */
  tellAdd(actorId: string | undefined): number {
    const r = this.activeFx('tell_add');
    if (!r || (actorId && r.fx.ex.includes(actorId))) return 0;
    return r.fx.v;
  }

  /** 바쁜 척 클립보드: 지금 입력 유예(초). 없으면 null. 제외 액터가 보고 있으면 호출 측이 null로 */
  grace(): { v: number; ex: readonly string[] } | null {
    const r = this.activeFx('grace');
    return r ? { v: r.fx.v, ex: r.fx.ex } : null;
  }

  /** 이어하기 스냅샷(가방·바닥·남은 효과 시간·결재판 사용 여부). 판당 1회가 이어하기로 다시 열리지 않음 */
  snapshot(): CraftSnapshot {
    return {
      seed: this.seed, k: this.k,
      floor: this.floorMats.map((m) => ({ ...m })),
      bag: this.bag.map((s) => (s ? { ...s } : null)),
      reportUsed: this.reportUsed, made: [...this.made], lastFullAt: this.lastFullAt,
    };
  }

  restore(s: CraftSnapshot): void {
    this.floorMats = s.floor.map((m) => ({ ...m }));
    this.bag = s.bag.map((b) => (b ? { ...b } : null));
    while (this.bag.length < this.def.bag) this.bag.push(null);
    this.reportUsed = s.reportUsed;
    this.made.clear(); for (const m of s.made) this.made.add(m);
    this.lastFullAt = s.lastFullAt;
  }
}
