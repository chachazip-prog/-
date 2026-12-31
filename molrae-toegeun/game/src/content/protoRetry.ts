/**
 * T-441(REQ-054·D-277) 첫 번째 재도전 시험판(?proto=retry) — 데이터(proto.json retry) 파서와 판 내용 변환. 렌더링 무관 순수 함수(QA 헤드리스 재사용).
 * - 켜는 길: 개발·미리보기 빌드의 ?proto=retry → main.ts가 protoRetryTables()로 테이블을 바꿔 끼움(seat 시험판 + retry). 출시 빌드에는 이 모듈이 없음
 * - R2 다른 팀장: 도전 횟수 k → 리듬 j = k mod 4. 층·미션·방해·재료는 그대로, 판 시드(움직임)와 팀장 리듬만 바뀜. 같은 일차·k·입력 = 같은 결과
 * - 보조: 의심이 오르는 속도와 빈자리 의심에만 배율(rules.assist). 감소 속도·전조·콘은 그대로
 */
import type { DayContent } from '../core/day/types';
import type { NpcDef } from '../core/patrol';
import type { SuspicionRules } from '../core/suspicion';
import { protoSeatTables } from './protoSeat';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export interface RhythmDef {
  readonly id: string;
  readonly idleMul: number;
  readonly lookAddSec: number;
  readonly barAddSec: number;
  /** null = 지금 값 */
  readonly doubleChance: number | null;
  readonly secondTellAddSec: number;
}
export interface RetryDef {
  readonly cutinSec: number;
  readonly introAfterSec: number;
  /** 바로 다시 지도의 전체 보기 길이(초) */
  readonly mapAllSec: number;
  /** null = 보조 끔 */
  readonly assist: { readonly threshold: number; readonly mul: number; readonly showHint: boolean } | null;
  readonly rhythm: { readonly leadActorId: string; readonly lookClamp: readonly [number, number]; readonly barMinSec: number; readonly chipSec: number; readonly list: readonly RhythmDef[] };
  readonly feel: { readonly nearSitSec: number; readonly nearBarRatio: number; readonly fullPerRound: number; readonly windowRect: readonly [number, number, number, number] };
}

/** ?proto=retry 테이블: seat 시험판 + proto.retry.enabled = true + 문구 병합. 원본은 바꾸지 않음 */
export function protoRetryTables(t: T): Record<string, unknown> {
  const out = protoSeatTables(t);
  const pr = out['proto'] as O | undefined, b = pr?.['retry'] as O | undefined;
  if (!pr || !b) return out;
  out['proto'] = { ...pr, retry: { ...b, enabled: true } };
  const base = out['strings.ko'] as O | undefined;
  if (b['stringsKo'] && base) out['strings.ko'] = { ...base, strings: { ...b['stringsKo'], ...base['strings'] } };
  return out;
}

export function protoRetryDef(t: T): RetryDef | null {
  const b = (t['proto'] as O | undefined)?.['retry'] as O | undefined;
  if (!b || b['enabled'] !== true) return null;
  const q = (b['quick'] ?? {}) as O, r = (b['rhythm'] ?? {}) as O, f = (b['feel'] ?? {}) as O;
  const as = ((t['rules'] as O | undefined)?.['assist'] ?? null) as O | null;
  const lc = Array.isArray(r['lookClampSec']) ? r['lookClampSec'] as unknown[] : [], w = Array.isArray(f['windowRect']) ? f['windowRect'] as unknown[] : [];
  return {
    cutinSec: Math.max(0, num(q['cutinSec'], 0.8)), introAfterSec: Math.max(0, num(q['introAfterSec'], 0)), mapAllSec: Math.max(0.4, num(q['mapAllSec'], 0.6)),
    assist: b['assist'] === true && as ? { threshold: Math.max(1, num(as['consecutiveCaughtThreshold'], 3)), mul: Math.min(1, Math.max(0, num(as['suspicionGainMultiplier'], 1))), showHint: as['showHint'] !== false } : null,
    rhythm: {
      leadActorId: typeof r['leadActorId'] === 'string' ? r['leadActorId'] : 'team_lead',
      lookClamp: [num(lc[0], 1), num(lc[1], 2)], barMinSec: num(r['barMinSec'], 6), chipSec: num(r['chipSec'], 4),
      list: (Array.isArray(r['list']) ? r['list'] as O[] : []).map((x) => ({
        id: String(x['id']), idleMul: Math.max(0.1, num(x['idleMul'], 1)), lookAddSec: num(x['lookAddSec'], 0), barAddSec: num(x['barAddSec'], 0),
        doubleChance: typeof x['doubleChance'] === 'number' ? Math.min(0.5, Math.max(0, x['doubleChance'])) : null,
        secondTellAddSec: Math.max(0, num(x['secondTellAddSec'], 0)), // 공정성(D-273): 전조는 늘리기만
      })),
    },
    feel: { nearSitSec: num(f['nearSitSec'], 0.7), nearBarRatio: num(f['nearBarRatio'], 0.1), fullPerRound: num(f['fullPerRound'], 2), windowRect: [num(w[0], 6), num(w[1], 46), num(w[2], 48), num(w[3], 34)] },
  };
}

/** k번째 도전의 리듬(팀장이 없는 날·목록이 비면 null) */
export function rhythmFor(d: RetryDef, c: DayContent, k: number): { j: number; r: RhythmDef } | null {
  const L = d.rhythm.list;
  if (!L.length || !c.floor.level.npcs.some((n) => n.actorId === d.rhythm.leadActorId)) return null;
  const j = ((Math.floor(k) % L.length) + L.length) % L.length;
  return { j, r: L[j]! };
}

function leadWith(n: NpcDef, d: RetryDef, r: RhythmDef): NpcDef {
  if (n.actorId !== d.rhythm.leadActorId) return n;
  const [lo, hi] = d.rhythm.lookClamp;
  const look = (v: number) => (r.lookAddSec === 0 ? v : Math.min(hi, Math.max(lo, Math.round((v + r.lookAddSec) * 1000) / 1000)));
  const pair = (p: readonly [number, number], f: (v: number) => number): readonly [number, number] => [f(p[0]), f(p[1])];
  const { doubleLook: dl0, ...rest } = n;
  let dl = dl0;
  if (r.doubleChance === 0) dl = undefined;
  else if (r.doubleChance !== null) {
    const base = dl0?.secondTellSec ?? n.tellSecRange?.[0] ?? n.tellSec;
    dl = { gapSec: 0.5, ...dl0, chance: r.doubleChance, capChance: r.doubleChance, secondTellSec: Math.max(0.4, base) + r.secondTellAddSec };
  }
  return {
    ...rest, lookSec: look(n.lookSec),
    ...(n.lookSecRange ? { lookSecRange: pair(n.lookSecRange, look) } : {}),
    ...(n.idleSecRange ? { idleSecRange: pair(n.idleSecRange, (v) => v * r.idleMul) } : {}),
    ...(dl ? { doubleLook: dl } : {}),
  };
}

/** 리듬 적용. j = 0(평소)은 내용·시드 모두 그대로(같은 객체) */
export function applyRhythm(c: DayContent, d: RetryDef, j: number, r: RhythmDef): DayContent {
  if (j === 0) return c;
  const patrols: Record<string, NpcDef> = {};
  for (const [k, n] of Object.entries(c.patrols)) patrols[k] = leadWith(n, d, r);
  return {
    ...c, seed: `${c.seed}-r${j}`, patrols,
    floor: { ...c.floor, level: { ...c.floor.level, npcs: c.floor.level.npcs.map((n) => leadWith(n, d, r)) } },
    ...(c.protoSeat ? { protoSeat: { ...c.protoSeat, barSec: Math.max(Math.min(c.protoSeat.barSec, d.rhythm.barMinSec), c.protoSeat.barSec + r.barAddSec) } } : {}),
  };
}

const GAIN_KEYS = ['movingPerSec', 'idlePerSec', 'disguisedPerSec', 'seatedWorkingPerSec', 'activityPerSec', 'activityPausedPerSec', 'disguiseStalePerSec'] as const;
/** 3연속 들킴 보조: 오르는 의심만 × mul */
export function applyAssist(c: DayContent, mul: number): DayContent {
  const s = { ...c.floor.rules.suspicion } as { -readonly [K in keyof SuspicionRules]: SuspicionRules[K] };
  for (const k of GAIN_KEYS) { const v = s[k]; if (typeof v === 'number') s[k] = v * mul; }
  const p = c.protoSeat;
  return {
    ...c, floor: { ...c.floor, rules: { ...c.floor.rules, suspicion: s } },
    ...(p ? { protoSeat: { ...p, check: { ...p.check, emptySeatSuspicion: p.check.emptySeatSuspicion * mul } } } : {}),
  };
}
