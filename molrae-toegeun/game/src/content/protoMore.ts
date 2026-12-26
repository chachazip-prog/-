/**
 * T-443(D-277 R3) '한 건만 더' 시험판(?proto=more) 데이터 파서. seat + retry 시험판 위에 얹는다(design/replay-spec.md §3).
 * 출시 빌드에는 이 모듈이 없음(main.ts의 DEBUG_QUERY 분기에서만 부름).
 */
import { MoreRun, type MoreDef } from '../core/day/moreProto';
import { protoHooks } from '../core/day/protoHooks';
import { protoRetryTables } from './protoRetry';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map((x) => num(x, 0)) : []);

/** ?proto=more 테이블: retry 시험판 + more 켬 + 겹치는 재미 요소 끔 + 문구 병합. 원본은 바꾸지 않음 */
export function protoMoreTables(t: T): Record<string, unknown> {
  const out = protoRetryTables(t);
  const pr = out['proto'] as O | undefined, b = pr?.['more'] as O | undefined;
  if (!pr || !b) return out;
  out['proto'] = { ...pr, more: { ...b, enabled: true } };
  const fun: O = { ...(out['fun'] as O) };
  for (const k of (b['off']?.['fun'] ?? []) as string[]) if (fun[k] && typeof fun[k] === 'object') fun[k] = { ...fun[k], enabled: false };
  out['fun'] = fun;
  const base = out['strings.ko'] as O | undefined;
  if (b['stringsKo'] && base) out['strings.ko'] = { ...base, strings: { ...b['stringsKo'], ...base['strings'] } };
  return out;
}

export function protoMoreDef(t: T, day: number): MoreDef | null {
  const pr = t['proto'] as O | undefined, b = pr?.['more'] as O | undefined;
  if (!b || b['enabled'] !== true || !((pr!['seat']?.['days'] ?? []) as number[]).includes(day)) return null;
  return {
    mul: nums(b['mul']), barSub: nums(b['barSub']), minBarSec: Math.max(1, num(b['minBarSec'], 6)), marginSec: Math.max(0, num(b['marginSec'], 1.5)),
    fastForward: Math.max(1, num(b['fastForward'], 4)), actSec: (b['actSec'] ?? {}) as Record<string, number>, actDefaultSec: num(b['actDefaultSec'], 6),
  };
}

export function enableProtoMore(): void {
  protoHooks.moreDef = protoMoreDef;
  protoHooks.moreMake = (def, host) => new MoreRun(def, host);
}
