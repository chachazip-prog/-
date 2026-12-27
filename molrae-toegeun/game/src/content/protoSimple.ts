/**
 * T-445 '쉬운 판' 시험판(?proto=simple, 1~5일차). 오너 피드백 "시간은 짧고 할 건 많고 맵이 너무 크다"의 답안.
 * - 수작업 맵에서 임원실·옆 팀 구역(7~21행)을 잘라 47행 → 32행. 스팟·구역·순찰·경로 좌표를 같은 만큼 당김
 * - T-446: 할 일 2~3개가 하나씩 차례로 열리고 다 끝나면 시계가 빨리 돎(앉아서 기다리지 않음). 선배 박자는 불규칙 → 3일 속임수 → 4일부터 돌아다님
 * - T-447: 멈춰도 안전하지 않음(hideRule). 초록 칸·내 자리에서만 안전. 선배는 1일부터 시야를 켠 채 통로를 돎 → 지나가는 때를 보고 움직임
 * - 말걸기·재료 줍기·부가 재미·긴장 요소 끔(스침·등 뒤로 지나가기는 켬)
 * 원본 표는 바꾸지 않는다. 출시 빌드에는 이 모듈이 없음(main.ts의 DEBUG_QUERY 분기에서만 부름).
 */
import type { DaySim } from '../core';
import { protoHooks } from '../core/day/protoHooks';
import { hasLineOfSight as lineOfSight } from '../core/vision';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;

const MAP = 'office_floor_1';
const CUT_FROM = 7, CUT_TO = 22; // [from, to) 행을 뺌
const DAYS = 5, QUOTA = 0.12;
interface Boss { readonly idle: readonly [number, number]; readonly look: readonly [number, number]; readonly speed: number; readonly tour: number; /** 시선에 걸렸을 때 초당 의심 */ readonly rate: number; readonly fake?: number; readonly double?: number }
/** 일차 → 내용을 가져올 수작업 날, 할 일(차례대로 열림), 제목, 근무(마감) 초, 선배 움직임(tour = 순찰 길 번호) */
const PLAN: Readonly<Record<number, { readonly from: number; readonly todo: readonly string[]; readonly title: string; readonly sec: number; readonly boss: Boss }>> = {
  1: { from: 1, todo: ['coffee', 'snack'], title: 'day.1.title', sec: 70, boss: { idle: [2.5, 4], look: [1, 1.4], speed: 1.5, tour: 0, rate: 0.8 } },
  2: { from: 2, todo: ['coffee', 'restroom'], title: 'day.2.title', sec: 80, boss: { idle: [1.2, 2.6], look: [1, 1.6], speed: 1.6, tour: 0, rate: 1 } },
  3: { from: 3, todo: ['shopping', 'coffee', 'restroom'], title: 'day.3.title', sec: 90, boss: { idle: [1.5, 3.5], look: [1, 1.6], speed: 1.7, tour: 1, rate: 1.1, fake: 0.2 } },
  4: { from: 4, todo: ['nap', 'snack', 'coffee'], title: 'day.4.title', sec: 95, boss: { idle: [0.8, 2], look: [1, 1.8], speed: 1.8, tour: 1, rate: 1.2, fake: 0.2 } },
  5: { from: 5, todo: ['coffee', 'nap', 'restroom'], title: 'day.5.title', sec: 100, boss: { idle: [1.2, 2.8], look: [1, 1.8], speed: 1.9, tour: 2, rate: 1, fake: 0.2, double: 0.2 } },
};
const SEAT: O = { x: 5, y: 15, waitSec: 0, useActorIdle: true, lookChance: 1, lookDirs: ['down'], facing: 'up' };
const at = (x: number, y: number, waitSec: number, ...lookDirs: string[]): O => ({ x, y, waitSec, lookChance: lookDirs.length ? 1 : 0, ...(lookDirs.length ? { lookDirs } : {}) });
/** 선배 순찰 길(잘린 맵 좌표): 0 = 가운데 통로 왕복, 1 = 탕비실 앞까지, 2 = 팀 자리를 크게 한 바퀴 */
const TOURS: readonly (readonly O[])[] = [
  [SEAT, at(5, 19, 0.5, 'left', 'right'), at(5, 22, 0.5, 'left', 'right'), at(5, 24, 0.5, 'down'), at(5, 19, 0.3)],
  [SEAT, at(5, 19, 0.5, 'left', 'right'), at(5, 22, 0.4, 'right', 'left'), at(5, 26, 0.6, 'down', 'left')],
  [SEAT, at(5, 22, 0.5, 'left', 'right'), at(5, 26, 0.8, 'down'), at(9, 24, 0.4), at(9, 16, 0.5, 'left'), at(5, 13, 0.4, 'up')],
];
/** 숨을 자리(초록 칸): 칸막이·화분·냉장고 옆 */
const HIDE: readonly (readonly [number, number, string])[] = [[1, 18, 'partition'], [9, 18, 'partition'], [1, 21, 'partition'], [9, 21, 'partition'], [2, 22, 'partition'], [8, 22, 'partition'], [1, 28, 'counter'], [8, 28, 'plant'], [2, 6, 'plant'], [8, 6, 'plant']];
const FUN_OFF = ['sneakLeave', 'combo', 'excuse', 'tattle', 'marked', 'elevatorRush', 'journal', 'rumor', 'fridayLead', 'challenge'];
const TENSION_OFF = ['overtimeReturn', 'waitCall', 'hide', 'noiseGauge', 'elevatorBoss', 'powerSave'];

/** 잘린 구역이면 null, 아래쪽이면 당긴 y */
const yOf = (y: number): number | null => (y < CUT_FROM ? y : y < CUT_TO ? null : y - (CUT_TO - CUT_FROM));
const pt = (p: readonly number[]): number[] | null => { const y = yOf(p[1]!); return y === null ? null : [p[0]!, y]; };
const off = (src: unknown, keys: readonly string[]): O => {
  const n: O = { ...(src as O) };
  for (const k of keys) if (n[k] && typeof n[k] === 'object') n[k] = { ...n[k], enabled: false };
  return n;
};

/** '숨 참는 중'은 멈추면 안전하다는 뜻으로 읽혀 바꿈 */
const withCaption = (g: O): O => JSON.parse(JSON.stringify(g).replace('"tension.graze.caption"', '"tension.graze.caption_hide"')) as O;

function smallMap(m: O): O {
  const spots: O = {}, routeNodes: O = {};
  for (const [k, v] of Object.entries(m['spots'] as O)) { const t = pt(v.tile); if (t) spots[k] = { ...v, tile: t }; }
  for (const [k, v] of Object.entries(m['routeNodes'] as O)) { const t = Array.isArray(v) ? pt(v as number[]) : null; if (t) routeNodes[k] = t; }
  const rows = (m['rows'] as string[]).filter((_, y) => yOf(y) !== null);
  return {
    ...m, rows, heightTiles: rows.length, pixelSize: [176, rows.length * 16], spots, routeNodes,
    playerStart: { x: m['playerStart'].x, y: yOf(m['playerStart'].y) },
    zones: (m['zones'] as O[]).flatMap((z) => { const y = yOf(z['rect'][1]); return y === null ? [] : [{ ...z, rect: [z['rect'][0], y, z['rect'][2], z['rect'][3]] }]; }),
    coverSpots: HIDE.map(([x, y, by]) => ({ tile: [x, y], by, hidesFrom: 'aisle' })),
    playerRoutes: (m['playerRoutes'] as O[]).map((r) => ({ ...r, via: (r['via'] as number[][]).map(pt).filter(Boolean) })),
    chokepoints: (m['chokepoints'] as O[]).map((c) => ({ ...c, tiles: (c['tiles'] as number[][]).map(pt).filter(Boolean) })).filter((c) => c.tiles.length),
  };
}

export function protoSimpleTables(t: T, day: number): T | null {
  const plan = PLAN[day];
  if (!plan) return null;
  const b = plan.boss, rules = t['rules'] as O, bosses = t['bosses'] as O;
  const maps = t['maps'] as O, pat = t['patrols'] as O, days = t['days'] as O, layout = t['layout'] as O;
  return {
    ...t,
    maps: { ...maps, maps: (maps['maps'] as O[]).map((m) => (m['id'] === MAP ? smallMap(m) : m)) },
    patrols: { ...pat, patrols: (pat['patrols'] as O[]).map((p) => (p['id'] === 'p_senior_seat' ? { ...p, kind: 'loop', waypoints: TOURS[b.tour]! } : { ...p, waypoints: (p['waypoints'] as O[]).flatMap((w) => { const y = yOf(w['y']); return y === null ? [] : [{ ...w, y }]; }) })).filter((p) => p.waypoints.length) },
    days: {
      ...days,
      authoredDays: (days['authoredDays'] as O[]).map((d) => (d['day'] <= DAYS ? { ...d, dayInterrupts: [], leaveInterrupts: [] } : d)),
      pacing: {
        ...days['pacing'],
        dayPhaseSec: { ...days['pacing'].dayPhaseSec, knots: [[1, plan.sec], [64, plan.sec]] },
        ao: { ...days['pacing'].ao, [day]: { f: plan.from, q: QUOTA, rq: plan.todo.length, t: plan.title, m: plan.todo.map((id, i) => [id, 2 + i]), g: [2.5, 3] } },
      },
    },
    layout: { ...layout, authoredMapDays: DAYS, genderFacilities: { ...layout['genderFacilities'], enabled: false } },
    rules: { ...rules, chain: { gapSec: 0.8, rush: 14 }, hideRule: { stillPerSec: b.rate }, suspicion: { ...rules['suspicion'], movingPerSec: b.rate, decayPerSec: 0.05 } },
    bosses: { ...bosses, bosses: (bosses['bosses'] as O[]).map((x) => (x['id'] !== 'senior' ? x : { ...x, sim: {
      ...x['sim'], gazeMultiplier: 1, speedTilesPerSec: b.speed, coneActiveIn: ['walk', 'look'], idleSecRange: b.idle, lookSecRange: b.look, fake: { ...x['sim'].fake, chance: b.fake ?? 0, capChance: b.fake ?? 0 }, doubleLook: { ...x['sim'].doubleLook, chance: b.double ?? 0, capChance: b.double ?? 0 },
    } })) },
    npcs: { ...(t['npcs'] as O), background: [], npcs: ((t['npcs'] as O)['npcs'] as O[]).map((x) => (x['id'] === 'security_guard' ? { ...x, sim: { ...x['sim'], gazeMultiplier: 0.3 } } : x)) },
    fun: off(t['fun'], FUN_OFF), tension: { ...off(t['tension'], TENSION_OFF), graze: withCaption((t['tension'] as O)['graze']) }, craft: { ...(t['craft'] as O), enabled: false },
  };
}

/** 지금 숨어야 하나: 돌아보는 중·보는 중이거나, 시야를 켠 채 내 쪽으로 걸어오는 상사가 6.5칸 안(벽에 가리지 않음) */
export function danger(sim: DaySim): boolean {
  const f = sim.floor, p = f.player.pos;
  return f.npcs.some((n) => {
    if (n.gazeMultiplier <= 0) return false;
    const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy);
    if (f.npcSees(n)) return true;
    if (d > 6.5 || !lineOfSight(f.map, n.pos, p)) return false;
    const to = (a: number) => (Math.cos(a) * dx + Math.sin(a) * dy) / Math.max(0.01, d);
    if (n.mode === 'tell') return d <= n.cone.range + 1;
    return n.mode === 'walk' && n.coneActive && to(n.facing) > 0.6;
  });
}

export function enableProtoSimple(): void { protoHooks.dayTables = protoSimpleTables; }
