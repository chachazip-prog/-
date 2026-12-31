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

/** T-438 곡선 종류: dayPhaseSec = 보통 날, ceoPhaseSec = 대표님 날, crackPhaseSec = 마감 챙기는 날(없으면 보통 날 곡선) */
export type PaceCurve = 'dayPhaseSec' | 'ceoPhaseSec' | 'crackPhaseSec';
export function hasPaceCurve(tables: Tables, key: PaceCurve): boolean { return Array.isArray(obj(pacingTable(tables)?.[key])['knots']); }

/** 곡선 값(초). 구간 선형 보간 → roundTo 단위 반올림, 마지막 knot 뒤는 endlessSec. 곡선이 없으면 null */
export function pacingSec(tables: Tables, day: number, key: PaceCurve = 'dayPhaseSec'): number | null {
  const c = obj(pacingTable(tables)?.[hasPaceCurve(tables, key) ? key : 'dayPhaseSec']);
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

export function hasUnlockCap(tables: Tables): boolean { return isNum(pacingTable(tables)?.['unlockMaxFrac']); }
/**
 * T-438 pacing.unlockMaxFrac: 마지막 미션이 근무의 이 비율 안에 열리도록 해금 간격을 같은 비율로 좁힘(첫 해금 3초 기준, 순서 유지, 늦추지 않음).
 * 키가 없거나 곡선이 꺼져 있으면 그대로. unit = 내림 단위(생성 날 0.1초, 수작업 날 1초). 반환 = 상한 시각(초, 없으면 null)
 */
export function capUnlocks(tables: Tables, missions: O[], daySec: number, unit: number): number | null {
  const f = pacingTable(tables)?.['unlockMaxFrac'];
  if (!isNum(f)) return null;
  const n = Math.round(1 / unit), dn = (x: number) => Math.floor(x * n + 1e-6) / n;
  const cap = Math.max(3, dn(daySec * f));
  const max = Math.max(0, ...missions.map((m) => (isNum(m['unlockAtSec']) ? m['unlockAtSec'] : 0)));
  if (max > cap) for (const m of missions) { const u = m['unlockAtSec'] as number; if (u > 3) m['unlockAtSec'] = dn(3 + (u - 3) * (cap - 3) / (max - 3)); }
  return cap;
}

/** 원본에서 복사하지 않는 키 */
const KEEP = new Set(['day', 'rankId', 'weekday', 'seed']);
/** 반올림(half-up, 검사기 _hu_와 같음) */
const hu = (x: number, nd = 0): number => { const m = 10 ** nd; return Math.floor(x * m + 0.5) / m; };

/**
 * T-359 수작업 날 펼침(pacing.ao 압축형, 사양 §12, 참조 = validate_data.py pace_authored_).
 * ① f(내용을 가져올 수작업 일차, 없으면 그날) 항목 복사(day·rankId·weekday·seed·'_' 키 제외)
 * ② 비율 r = 곡선 ÷ 원본 근무로 시각 환산(미션 해금 > 3초, 방해 > 0초, 스크립트 > 2초)
 * ③ q·rq·t·m·g 덮어쓰기. 반환 = 그날 항목 위에 얹은 결과
 */
export function paceAuthored(tables: Tables, day: number, authored: readonly O[]): O | null {
  const own = authored.find((a) => a['day'] === day);
  const o = obj(obj(pacingTable(tables)?.['ao'])[String(day)]);
  const src = authored.find((a) => a['day'] === (isNum(o['f']) ? o['f'] : day));
  const ph = pacingSec(tables, day);
  if (!own || !src || ph === null) return own ?? null;
  const r = ph / (isNum(src['dayPhaseSec']) ? src['dayPhaseSec'] : ph);
  const out: O = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(src).filter(([k]) => !KEEP.has(k) && !k.startsWith('_')))));
  const list = (k: string): O[] => (Array.isArray(out[k]) ? out[k] as O[] : []);
  out['dayPhaseSec'] = ph;
  out['missions'] = list('missions').map((m) => { const u = m['unlockAtSec'] as number; return { ...m, unlockAtSec: u > 3 ? hu(3 + (u - 3) * r) : u }; });
  out['dayInterrupts'] = list('dayInterrupts').map((x) => ((x['atSec'] as number) > 0 ? { ...x, atSec: hu((x['atSec'] as number) * r, 1) } : x));
  out['scripted'] = list('scripted').map((x) => {
    const y = { ...x };
    for (const k of ['atSec', 'fallbackAtSec']) if (isNum(y[k]) && y[k] > 2) y[k] = hu(y[k] * r, 1);
    return y;
  });
  for (const [ck, lk] of [['q', 'workQuotaOverride'], ['rq', 'missionsRequired'], ['t', 'titleKey']] as const) if (o[ck] !== undefined) out[lk] = o[ck];
  if (Array.isArray(o['m'])) out['missions'] = (o['m'] as [string, number][]).map(([eventId, unlockAtSec]) => ({ eventId, unlockAtSec }));
  capUnlocks(tables, list('missions'), ph, 1);
  if (Array.isArray(o['g'])) out['scripted'] = [...list('scripted').filter((x) => x['type'] !== 'gate_window_scale'), { type: 'gate_window_scale', scale: o['g'][0], attempts: o['g'][1] }];
  return { ...own, ...out };
}

/** T-359 pacing.ceoRank: 대표님 날(마감 날 제외)은 곡선 대신 끔과 같은 근무(k = 1), 인물별 RNG도 끔. ceoPhaseSec 곡선이 있으면 쓰지 않음(T-438) */
export function pacingCeoRank(tables: Tables): boolean { return pacingTable(tables)?.['ceoRank'] === true && !hasPaceCurve(tables, 'ceoPhaseSec'); }
