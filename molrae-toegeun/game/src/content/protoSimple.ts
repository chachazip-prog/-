/**
 * T-445 '쉬운 판' 시험판(?proto=simple, 1~5일차). 오너 피드백 "시간은 짧고 할 건 많고 맵이 너무 크다"의 답안.
 * - 수작업 맵에서 임원실·옆 팀 구역(7~21행)을 잘라 47행 → 32행. 스팟·구역·순찰·경로 좌표를 같은 만큼 당김
 * - 하루에 할 일 1개(매일 새 것 하나), 근무 40초, 말걸기·재료 줍기·부가 재미·긴장 요소 끔
 * 원본 표는 바꾸지 않는다. 출시 빌드에는 이 모듈이 없음(main.ts의 DEBUG_QUERY 분기에서만 부름).
 */
import { protoHooks } from '../core/day/protoHooks';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;

const MAP = 'office_floor_1';
const CUT_FROM = 7, CUT_TO = 22; // [from, to) 행을 뺌
const DAYS = 5, DAY_SEC = 40, QUOTA = 0.15;
/** 일차 → [내용을 가져올 수작업 날, 할 일, 제목] */
const PLAN: Readonly<Record<number, readonly [number, string, string]>> = {
  1: [1, 'coffee', 'day.1.title'], 2: [3, 'snack', 'day.3.title'], 3: [2, 'restroom', 'day.2.title'], 4: [4, 'nap', 'day.4.title'], 5: [5, 'shopping', 'day.5.title'],
};
const FUN_OFF = ['sneakLeave', 'combo', 'backPass', 'excuse', 'tattle', 'marked', 'elevatorRush', 'journal', 'rumor', 'fridayLead', 'challenge'];
const TENSION_OFF = ['overtimeReturn', 'waitCall', 'graze', 'hide', 'noiseGauge', 'elevatorBoss', 'powerSave'];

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
  const maps = t['maps'] as O, pat = t['patrols'] as O, days = t['days'] as O, layout = t['layout'] as O;
  return {
    ...t,
    maps: { ...maps, maps: (maps['maps'] as O[]).map((m) => (m['id'] === MAP ? smallMap(m) : m)) },
    patrols: { ...pat, patrols: (pat['patrols'] as O[]).map((p) => ({ ...p, waypoints: (p['waypoints'] as O[]).flatMap((w) => { const y = yOf(w['y']); return y === null ? [] : [{ ...w, y }]; }) })).filter((p) => p.waypoints.length) },
    days: {
      ...days,
      authoredDays: (days['authoredDays'] as O[]).map((d) => (d['day'] <= DAYS ? { ...d, dayInterrupts: [], leaveInterrupts: [] } : d)),
      pacing: {
        ...days['pacing'],
        dayPhaseSec: { ...days['pacing'].dayPhaseSec, knots: [[1, DAY_SEC], [64, DAY_SEC]] },
        ao: { ...days['pacing'].ao, [day]: { f: plan[0], q: QUOTA, rq: 1, t: plan[2], m: [[plan[1], 3]], g: [2.5, 3] } },
      },
    },
    layout: { ...layout, authoredMapDays: DAYS, genderFacilities: { ...layout['genderFacilities'], enabled: false } },
    npcs: { ...(t['npcs'] as O), background: [] },
    fun: off(t['fun'], FUN_OFF), tension: off(t['tension'], TENSION_OFF), craft: { ...(t['craft'] as O), enabled: false },
  };
}

export function enableProtoSimple(): void { protoHooks.dayTables = protoSimpleTables; }
