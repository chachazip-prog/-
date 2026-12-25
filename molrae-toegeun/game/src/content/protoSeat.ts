/**
 * T-423(REQ-052·D-273) 핵심 루프 A안 '빈자리 들키기' 시험판 — 데이터(proto.json seat) 파서와 켜기용 테이블 변환(순수 함수).
 * - 켜는 길: 개발·미리보기 빌드에서 ?proto=seat → main.ts가 protoSeatTables()로 테이블을 바꿔 끼움(앱 시작 직후 1회).
 * - 쿼리가 없으면 proto.seat.enabled false → protoSeatDef()가 null → 콘텐츠에 키 자체가 없음(기존 판과 같음).
 * QA 헤드리스는 loadTables() 결과에 protoSeatTables()를 씌워 같은 판을 만든다.
 */
import { SeatProto, type SeatProtoDef } from '../core/day/seatProto';
import { protoHooks } from '../core/day/protoHooks';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const s = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);

function seatBlock(t: T): O | null {
  const b = (t['proto'] as O | undefined)?.['seat'] as O | undefined;
  return b && typeof b === 'object' ? b : null;
}

/** ?proto=seat 테이블: proto.seat.enabled = true, 끄는 블록(fun·tension) enabled = false, 문구(stringsKo) 병합. 원본은 바꾸지 않음 */
export function protoSeatTables(t: T): Record<string, unknown> {
  const b = seatBlock(t);
  if (!b) return { ...t };
  const out: Record<string, unknown> = { ...t };
  out['proto'] = { ...(t['proto'] as O), seat: { ...b, enabled: true } };
  const off = (b['off'] ?? {}) as O;
  const offIn = (name: string, keys: unknown) => {
    const src = t[name] as O | undefined;
    if (!src || !Array.isArray(keys)) return;
    const n: O = { ...src };
    for (const k of keys as string[]) if (n[k] && typeof n[k] === 'object') n[k] = { ...n[k], enabled: false };
    out[name] = n;
  };
  offIn('fun', off['fun']);
  offIn('tension', off['tension']);
  const sk = b['stringsKo'] as O | undefined;
  const base = t['strings.ko'] as O | undefined;
  if (sk && base) out['strings.ko'] = { ...base, strings: { ...sk, ...(base['strings'] as O) } };
  return out;
}

/** 그날 시험판 규칙. 꺼짐·대상 아닌 날 = null */
export function protoSeatDef(t: T, day: number): SeatProtoDef | null {
  const b = seatBlock(t);
  if (!b || b['enabled'] !== true) return null;
  const days = Array.isArray(b['days']) ? (b['days'] as number[]) : [];
  if (!days.includes(day)) return null;
  const c = (b['check'] ?? {}) as O, l = (b['lure'] ?? {}) as O, off = (b['off'] ?? {}) as O;
  return {
    barSec: Math.max(1, num((b['barSecByDay'] as O | undefined)?.[String(day)], num(b['barSecDefault'], 12))),
    refillSitSec: Math.max(0, num(b['refillSitSec'], 1)),
    lowRatio: Math.min(1, Math.max(0, num(b['lowRatio'], 0.3))),
    lowSfx: s(b['lowSfx'], ''),
    check: {
      leadActorId: s(c['leadActorId'], 'team_lead'),
      trigger: c['trigger'] === 'look_sees_seat' ? 'look_sees_seat' : 'bar_empty',
      seatPatrolId: s(c['seatPatrolId'], 'p_tl_seat'),
      // 공정성: 예고는 0.4초 아래로 내려가지 않음(rules.tell.minSec)
      noticeSec: Math.max(0.4, num(c['noticeSec'], 1)),
      speedTilesPerSec: Math.max(0.5, num(c['speedTilesPerSec'], 1.8)),
      arriveHoldSec: Math.max(0, num(c['arriveHoldSec'], 1.2)),
      emptySeatSuspicion: Math.max(0, num(c['emptySeatSuspicion'], 0.35)),
      cooldownSec: Math.max(0, num(c['cooldownSec'], 3)),
      minDayLeftMarginSec: Math.max(0, num(c['minDayLeftMarginSec'], 1.5)),
      noticeSfx: s(c['noticeSfx'], ''), standSfx: s(c['standSfx'], ''), safeSfx: s(c['safeSfx'], ''), emptySfx: s(c['emptySfx'], ''),
    },
    lure: { addSec: Math.max(0, num(l['addSec'], 6)), perDay: Math.max(0, Math.floor(num(l['perDay'], 1))), atSeatOnly: l['atSeatOnly'] !== false },
    ignoreQuota: off['workQuota'] === true,
    noBossTours: off['bossTours'] === true,
  };
}

/** 시험판 규칙 등록(main.ts ?proto=seat 분기·QA 헤드리스). 등록 전에는 buildDay·DaySim이 시험판을 모름 */
export function enableProtoSeat(): void {
  protoHooks.seatDef = protoSeatDef;
  protoHooks.seatMake = (def, host) => new SeatProto(def, host);
}
