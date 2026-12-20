/**
 * T-353(REQ-047, D-237) 판 길이 곡선(days.pacing). 렌더링 무관 순수 TS, 결정적(RNG 없음).
 * - 꺼져 있으면(기본) 어떤 값도 바꾸지 않음: dayPlan·generateDay가 지금 경로 그대로.
 * - 켜져 있으면 ① 생성 날 근무 길이 = 곡선 값(rank.dayPhaseSec 대신) ② 수작업 날 = authoredOverrides[일차] 얕은 덮어쓰기.
 * 사양 design/stage-progress-pacing-spec.md §3·§4·§8.
 */
type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;

const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

let forced: boolean | null = null;
/** 개발·QA 강제(?pacing=1|0, 헤드리스 시뮬). null = 데이터 */
export function forcePacing(v: boolean | null): void { forced = v; }

export function pacingTable(tables: Tables): O | null {
  const p = obj(obj(tables['days'])['pacing']);
  return Object.keys(p).length > 0 ? p : null;
}

/** 켜짐 여부: 인자 강제 > forcePacing > days.pacing.enabled */
export function pacingOn(tables: Tables, force: boolean | null | undefined = forced): boolean {
  if (force === true || force === false) return force && pacingTable(tables) !== null;
  return pacingTable(tables)?.['enabled'] === true;
}

/** 곡선 값(초). 구간 선형 보간 → roundTo 단위 반올림, 마지막 knot 뒤는 endlessSec. 곡선이 없으면 null */
export function pacingSec(tables: Tables, day: number): number | null {
  const c = obj(pacingTable(tables)?.['dayPhaseSec']);
  const knots = (Array.isArray(c['knots']) ? c['knots'] : [])
    .filter((k): k is [number, number] => Array.isArray(k) && isNum(k[0]) && isNum(k[1]))
    .slice().sort((a, b) => a[0] - b[0]);
  if (knots.length === 0) return null;
  const round = isNum(c['roundTo']) && c['roundTo'] > 0 ? c['roundTo'] : 0.5;
  const last = knots[knots.length - 1]!;
  let v: number;
  if (day > last[0]) v = isNum(c['endlessSec']) ? c['endlessSec'] : last[1];
  else if (day <= knots[0]![0]) v = knots[0]![1];
  else {
    v = last[1];
    for (let i = 0; i + 1 < knots.length; i++) {
      const [d0, s0] = knots[i]!, [d1, s1] = knots[i + 1]!;
      if (day >= d0 && day <= d1) { v = d1 === d0 ? s1 : s0 + (s1 - s0) * (day - d0) / (d1 - d0); break; }
    }
  }
  // 부동소수 오차 보정 뒤 반올림. 정확히 .5면 짝수 쪽(검사기 validate_data.py의 Python round와 같음, 사양표 35일차 33.25 → 33)
  const q = Math.round(v / round * 1e6) / 1e6, f = Math.floor(q);
  const n = q - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(q);
  return n * round;
}

/** 덮어쓰지 않는 키(사양 §7 _authoredRule) */
const KEEP = new Set(['day', 'rankId', 'weekday', 'seed', 'contentFromDay']);

/** 수작업 날 얕은 덮어쓰기(배열 통째 교체, '_' 키·contentFromDay·day·rankId·weekday·seed 무시). 덮어쓰기가 없으면 원본 그대로 */
export function applyAuthoredOverride(tables: Tables, day: number, authored: O): O {
  const ov = obj(obj(pacingTable(tables)?.['authoredOverrides'])[String(day)]);
  const keys = Object.keys(ov).filter((k) => !k.startsWith('_') && !KEEP.has(k));
  if (keys.length === 0) return authored;
  const out: O = { ...authored };
  for (const k of keys) out[k] = ov[k];
  return out;
}
