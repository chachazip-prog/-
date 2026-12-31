/**
 * T-343 오늘의 목표 보드(REQ-046, D-233, design/stage-goal-outro-spec.md §3, cinematics.json goalBoard) — 렌더링 무관 순수 TS.
 * - 목표 줄: sets를 위에서부터 보고 when이 모두 맞는 첫 세트 → goals(값 0이면 omitIfZero로 뺌, 최대 maxGoals)
 * - 오늘의 변수 도장: specials 첫 일치 0~1개
 * - 달성 판정: 이미 나온 결과 값만 읽음(판정·별·시계 무관). 보상·점수·확률 없음(표시만)
 * 데이터는 검사기(validate_data.py T-342 블록)가 형식을 보장하므로 원본 객체를 그대로 읽는다(용량 절약).
 */
import { condOk, type CineCond, type CineFacts } from './cinematics';
import { crackdownRawFor } from './scenarioRules';
import { ceoScheduledDay } from './tensionRules';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;

export interface GoalDef { readonly icon: string; readonly iconFallback?: string; readonly labelKey: string; readonly args?: Readonly<Record<string, string>>; readonly omitIfZero?: string; readonly check: O }
export interface GoalSpecialDef { readonly id: string; readonly when: readonly CineCond[]; readonly sprite: string; readonly labelKey: string; readonly passIfNotCaughtBy?: readonly string[] }
export interface GoalBoardDef {
  readonly enabled: boolean;
  readonly maxGoals?: number;
  readonly sets: readonly { readonly id: string; readonly when: readonly CineCond[]; readonly goals: readonly string[] }[];
  readonly goals: Readonly<Record<string, GoalDef>>;
  readonly specials?: readonly GoalSpecialDef[];
  readonly timing?: { readonly popStepSec?: number; readonly stampStepSec?: number };
  readonly resultRow?: boolean;
  readonly bannerRow?: boolean;
}

/** goalBoard 정의(enabled 아님·없음 = null) */
export function goalBoardOf(tables: Tables): GoalBoardDef | null {
  const g = (tables['cinematics'] as { goalBoard?: GoalBoardDef } | undefined)?.goalBoard;
  return g?.enabled === true && Array.isArray(g.sets) ? g : null;
}

/** 그날 목표 재료(출근 준비 화면과 같은 값) */
export interface GoalDayInput {
  readonly day: number;
  readonly rankId: string | null;
  /** 그날 사실(introFacts + ceoToday) */
  readonly facts: CineFacts;
  readonly quota: number;
  readonly missionsRequired: number;
  /** 첫 미션 eventId(icon_{mission0}) */
  readonly mission0: string | null;
}

export interface GoalLine {
  readonly id: string;
  /** 아이콘 후보(앞에서부터 아틀라스에 있는 것) */
  readonly icons: readonly string[];
  readonly labelKey: string;
  readonly args: Readonly<Record<string, string | number>>;
  readonly check: O;
}
export interface GoalSpecial { readonly id: string; readonly sprite: string; readonly labelKey: string; readonly pass: readonly string[] | null }
export interface DayGoals { readonly set: string; readonly lines: readonly GoalLine[]; readonly special: GoalSpecial | null }

/** 결과 값(이미 나온 값만) */
export interface GoalResult {
  readonly outcome: string;
  readonly work: number;
  readonly quota: number;
  readonly missionsDone: number;
  readonly missionsRequired: number;
  readonly caughtBy: string | null;
  /** 마감 날 팀 업무 게이지 */
  readonly crackWork?: number;
  /** 마감 날 17:48 함께 마감 */
  readonly allTogether?: boolean;
}

/** 대표님 오는 날(정기 순시 또는 출근 준비 예보, D-027). forecast = 그날 content.ceoVisit 유무 */
export function ceoTodayOf(tables: Tables, day: number, forecast: boolean): boolean { return forecast || ceoScheduledDay(tables, day); }

/** 그날 목표 보드(1~maxGoals줄 + 도장 0~1) */
export function dayGoals(tables: Tables, def: GoalBoardDef, inp: GoalDayInput): DayGoals | null {
  const ok = (w: readonly CineCond[] | undefined) => (w ?? []).every((c) => condOk(inp.facts, c));
  const set = def.sets.find((s) => ok(s.when));
  if (!set) return null;
  // 값 경로: quotaPct·missionsRequired = 그날 재료, 'scenario.crackdown.*' = 직급·일차 덮어쓰기 반영, 그 외 = 표 경로. 끝 '%' = ×100 정수
  const val = (p: string): string | number | null => {
    const pct = p.endsWith('%'), seg = (pct ? p.slice(0, -1) : p).split('.');
    let v: unknown = seg[0] === 'quotaPct' ? Math.round(inp.quota * 100) : seg[0] === 'missionsRequired' ? inp.missionsRequired
      : seg[1] === 'crackdown' ? crackdownRawFor(tables, inp.rankId, undefined, inp.day) : tables[seg[0]!];
    for (const k of seg.slice(seg[1] === 'crackdown' ? 2 : 1)) v = (v as O | undefined)?.[k];
    return typeof v === 'number' ? (pct ? Math.round(v * 100) : v) : typeof v === 'string' ? v : null;
  };
  const lines: GoalLine[] = [];
  for (const id of set.goals) {
    const g = def.goals[id];
    if (!g || (g.omitIfZero && val(g.omitIfZero) === 0)) continue;
    const args: Record<string, string | number> = {}, check: O = {};
    for (const [k, p] of Object.entries(g.args ?? {})) { const x = val(p); if (x !== null) args[k] = x; }
    // check 값이 경로 문자열이면 미리 숫자로(crackWorkGte)
    for (const [k, x] of Object.entries(g.check)) check[k] = typeof x === 'string' ? val(x) : x;
    lines.push({ id, icons: [g.icon.replace('{mission0}', inp.mission0 ?? ''), g.iconFallback ?? ''], labelKey: g.labelKey, args, check });
    if (lines.length >= (def.maxGoals ?? 3)) break;
  }
  const sp = def.specials?.find((s) => ok(s.when));
  const sub = (x: string) => x.replace('{debutBoss}', String(inp.facts['debutBoss']));
  return { set: set.id, lines, special: sp ? { id: sp.id, sprite: sub(sp.sprite), labelKey: sp.labelKey, pass: sp.passIfNotCaughtBy?.map(sub) ?? null } : null };
}

/** 목표 줄 달성(결과 값 읽기 5종, 여러 키면 모두). 모르는 키는 무시 */
export function goalDone(l: GoalLine, r: GoalResult): boolean {
  const c = l.check as { outcomeIn?: string[]; workGteQuota?: boolean; missionsGteRequired?: boolean; crackWorkGte?: number; allTogether?: boolean };
  return !(c.outcomeIn && !c.outcomeIn.includes(r.outcome))
    && !(c.workGteQuota && !(r.work >= r.quota))
    && !(c.missionsGteRequired && !(r.missionsDone >= r.missionsRequired))
    && !('crackWorkGte' in c && !((r.crackWork ?? -1) >= (c.crackWorkGte ?? 1) - 1e-9))
    && !(c.allTogether && r.allTogether !== true);
}

/** 도장 결과: pass(무사 통과) / caught(딱 걸림) / null(도장 그대로) */
export function specialMark(sp: GoalSpecial | null, r: GoalResult): 'pass' | 'caught' | null {
  if (!sp?.pass) return null;
  return r.outcome === 'caught' && r.caughtBy !== null && sp.pass.includes(r.caughtBy) ? 'caught' : 'pass';
}
