/**
 * T-445 '쉬운 판' 시험판(?proto=simple, 1~5일차). 오너 피드백 "시간은 짧고 할 건 많고 맵이 너무 크다"의 답안.
 * - 수작업 맵에서 임원실·옆 팀 구역(7~21행)을 잘라 47행 → 32행. 스팟·구역·순찰·경로 좌표를 같은 만큼 당김
 * - T-446: 할 일 2~3개가 하나씩 차례로 열리고 다 끝나면 시계가 빨리 돎(앉아서 기다리지 않음). 선배 박자는 불규칙 → 3일 속임수 → 4일부터 돌아다님
 * - 말걸기·재료 줍기·부가 재미·긴장 요소 끔(스침·등 뒤로 지나가기는 켬)
 * 원본 표는 바꾸지 않는다. 출시 빌드에는 이 모듈이 없음(main.ts의 DEBUG_QUERY 분기에서만 부름).
 */
import { protoHooks } from '../core/day/protoHooks';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;

const MAP = 'office_floor_1';
const CUT_FROM = 7, CUT_TO = 22; // [from, to) 행을 뺌
const DAYS = 5, QUOTA = 0.12;
interface Boss { readonly idle: readonly [number, number]; readonly look: readonly [number, number]; readonly fake?: number; readonly double?: number; readonly walk?: boolean; readonly gaze?: number }
/** 일차 → 내용을 가져올 수작업 날, 할 일(차례대로 열림), 제목, 근무(마감) 초, 선배 움직임 */
const PLAN: Readonly<Record<number, { readonly from: number; readonly todo: readonly string[]; readonly title: string; readonly sec: number; readonly boss: Boss }>> = {
  1: { from: 1, todo: ['coffee', 'snack'], title: 'day.1.title', sec: 50, boss: { idle: [2.2, 3.6], look: [1, 1.4] } },
  2: { from: 3, todo: ['shopping', 'coffee', 'snack'], title: 'day.3.title', sec: 60, boss: { idle: [1.5, 3.8], look: [1, 1.8], gaze: 0.8 } },
  3: { from: 2, todo: ['snack', 'restroom', 'shopping'], title: 'day.2.title', sec: 65, boss: { idle: [1.4, 3.4], look: [1, 1.8], fake: 0.25, gaze: 0.75 } },
  4: { from: 4, todo: ['shopping', 'nap', 'coffee'], title: 'day.4.title', sec: 70, boss: { idle: [1, 2.2], look: [1.2, 1.9], fake: 0.2, gaze: 1, walk: true } },
  5: { from: 5, todo: ['shopping', 'restroom', 'coffee'], title: 'day.5.title', sec: 70, boss: { idle: [1.2, 2.6], look: [1, 1.8], fake: 0.2, double: 0.25, gaze: 1, walk: true } },
};
/** 4·5일차: 선배가 일어나 팀 자리를 한 바퀴(잘린 맵 좌표) */
const WALK: readonly O[] = [
  { x: 5, y: 15, waitSec: 0, useActorIdle: true, lookChance: 1, lookDirs: ['down'], facing: 'up' }, { x: 5, y: 15, waitSec: 0, useActorIdle: true, lookChance: 1, lookDirs: ['down'], facing: 'up' },
  { x: 5, y: 19, waitSec: 0.8, lookChance: 1, lookDirs: ['left', 'right'] }, { x: 5, y: 24, waitSec: 0.8, lookChance: 1, lookDirs: ['down', 'up'] },
  { x: 9, y: 22, waitSec: 0.5, lookChance: 0.6, lookDirs: ['left'] }, { x: 9, y: 13, waitSec: 0.5, lookChance: 0.6, lookDirs: ['left', 'down'] },
];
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

function smallMap(m: O): O {
  const spots: O = {}, routeNodes: O = {};
  for (const [k, v] of Object.entries(m['spots'] as O)) { const t = pt(v.tile); if (t) spots[k] = { ...v, tile: t }; }
  for (const [k, v] of Object.entries(m['routeNodes'] as O)) { const t = Array.isArray(v) ? pt(v as number[]) : null; if (t) routeNodes[k] = t; }
  const rows = (m['rows'] as string[]).filter((_, y) => yOf(y) !== null);
  return {
    ...m, rows, heightTiles: rows.length, pixelSize: [176, rows.length * 16], spots, routeNodes,
    playerStart: { x: m['playerStart'].x, y: yOf(m['playerStart'].y) },
    zones: (m['zones'] as O[]).flatMap((z) => { const y = yOf(z['rect'][1]); return y === null ? [] : [{ ...z, rect: [z['rect'][0], y, z['rect'][2], z['rect'][3]] }]; }),
    coverSpots: (m['coverSpots'] as O[]).flatMap((c) => { const t = pt(c['tile']); return t ? [{ ...c, tile: t }] : []; }),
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
    patrols: { ...pat, patrols: (pat['patrols'] as O[]).map((p) => (b.walk && p['id'] === 'p_senior_seat' ? { ...p, kind: 'loop', waypoints: WALK } : { ...p, waypoints: (p['waypoints'] as O[]).flatMap((w) => { const y = yOf(w['y']); return y === null ? [] : [{ ...w, y }]; }) })).filter((p) => p.waypoints.length) },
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
    rules: { ...rules, chain: { gapSec: 0.8, rush: 14 } },
    bosses: { ...bosses, bosses: (bosses['bosses'] as O[]).map((x) => (x['id'] !== 'senior' ? x : { ...x, sim: {
      ...x['sim'], gazeMultiplier: b.gaze ?? x['sim'].gazeMultiplier, idleSecRange: b.idle, lookSecRange: b.look, fake: { ...x['sim'].fake, chance: b.fake ?? 0, capChance: b.fake ?? 0 }, doubleLook: { ...x['sim'].doubleLook, chance: b.double ?? 0, capChance: b.double ?? 0 },
    } })) },
    npcs: { ...(t['npcs'] as O), background: [] },
    fun: off(t['fun'], FUN_OFF), tension: off(t['tension'], TENSION_OFF), craft: { ...(t['craft'] as O), enabled: false },
  };
}

export function enableProtoSimple(): void { protoHooks.dayTables = protoSimpleTables; }
