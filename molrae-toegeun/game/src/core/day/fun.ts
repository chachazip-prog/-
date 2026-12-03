/**
 * T-199 재미 1차(D-168, design/fun-review.md §4 F1·F2·F3·F5) — 렌더링 무관 순수 규칙.
 *
 * - F1 갸웃 리액션: '버팀'(상사 시선 구간 내내 위장 + 의심 상승 0) 판정 뒤 대사 고르기(시드 순환, RNG 미사용)
 * - F2 세이프: 판정은 기존 closeCall 그대로. 이 파일은 표시 수치만 담는다(씬이 표시 시간 배율로 사용)
 * - F3 슬쩍 퇴근: 시작 조건·위험 배율·보너스 계산
 * - F5 하루 통계 → 하이라이트 한 줄·칭호(결정적, 확률 없음)
 *
 * 원칙: 여기의 어떤 값도 판 RNG(FloorSim.rng)를 쓰지 않는다. F1·F2·F5는 판정 결과를 바꾸지 않는다.
 * 데이터 블록이 없으면(undefined) 해당 기능은 꺼진 것으로 본다.
 */

/** F1 '갸웃' 리액션(rules.fun.shrug) */
export interface ShrugDef {
  /** 이 날부터 켬(없으면 1일차부터) */
  readonly fromDay: number;
  /** 상사(액터)별 하루 최대 리액션 수 */
  readonly maxPerActorPerDay: number;
  /** 하루 전체 최대(없으면 무제한) */
  readonly maxPerDay: number;
  /** 버팀으로 인정할 최소 시선 구간(초) */
  readonly minSeenSec: number;
  /** 리액션 사이 최소 간격(초, 화면 소음 방지) */
  readonly cooldownSec: number;
  /** 말풍선 표시 시간(초, 표시 전용) */
  readonly bubbleSec: number;
  /** 상사 '?'·플레이어 땀방울 표시 시간(초, 표시 전용) */
  readonly markSec: number;
  /** 액터 id → 대사 키 목록('default' = 공통). 목록이 없는 액터는 '?'·땀방울만 */
  readonly lineKeys: Readonly<Record<string, readonly string[]>>;
  /** 액터 id → 효과음 키('default' = 공통). 없으면 sfx_puzzled_<액터> 별칭 규칙 */
  readonly sfx: Readonly<Record<string, string>>;
  /** 리액션 대상 액터(없으면 시선이 있는 모든 액터) */
  readonly actors: readonly string[] | null;
  /** 아트 프레임(없으면 대체 그림) */
  readonly iconFrame: string;
  readonly sweatFrame: string;
}

/** F2 '세이프!' 연출(rules.fun.safe) — 전부 표시 전용 */
export interface SafeDef {
  /** 표시 시간 배율(0~1, 기존 timeScale 슬로모와 같은 방식) */
  readonly slowMoScale: number;
  /** 슬로모 길이(실제 초) */
  readonly slowMoSec: number;
  /** 도장 표시 시간(실제 초) */
  readonly stampSec: number;
  readonly stampFrame: string;
  /** 도장 문구 키(1회째) / 2회째부터('세이프 ×{n}') */
  readonly textKey: string;
  readonly countTextKey: string;
  readonly sfx: string;
  /** 짧은 진동(플랫폼이 지원할 때만) */
  readonly vibrate: boolean;
}

/** F3 슬쩍 퇴근(rules.fun.sneakLeave) */
export interface SneakDef {
  readonly fromDay: number;
  /** 이 시각(분) 이후에만 시작 가능 */
  readonly minClockMin: number;
  /** 업무 게이지 ≥ 할당량 × 이 값 */
  readonly workQuotaRatio: number;
  /** 필수 미션 수를 다 채워야 함 */
  readonly requireRequiredMissions: boolean;
  /** 자리에서 멈춰 있어야 시작(가방 챙기기는 자리에서) */
  readonly requireAtSeat: boolean;
  /** 슬쩍 퇴근 중 근무 시간(퇴근 시계 시작 전) 동안 의심 상승률 배율 */
  readonly suspicionMulBeforeLeaveClock: number;
  /** 근무 시간 동안 시계 속도(게임 분/초). null = 퇴근 시계 속도와 같음 */
  readonly clockMinPerSecBeforeLeaveClock: number | null;
  /** 보너스: 기준 시각(분) 이전 1분당 점수, 상한 */
  readonly bonusPerMin: number;
  readonly bonusBeforeMin: number;
  readonly bonusMax: number;
  /** 문구·아이콘 키 */
  readonly labelKey: string;
  readonly icon: string;
  readonly startToastKey: string | null;
  readonly bonusToastKey: string | null;
  /** 슬쩍 퇴근 중 적발 리액션(없으면 기존 상사 리액션) */
  readonly caughtReactionKey: string | null;
  /** 슬쩍 퇴근 중 적발 시 결과 제목(없으면 기존) */
  readonly caughtTitleKey: string | null;
  readonly successSfx: string;
}

/** 통계 조건 하나. stat 이름은 statValue() 참고. 여러 개면 모두 만족 */
export interface StatCond {
  readonly stat: string;
  readonly gte?: number;
  readonly lte?: number;
  readonly eq?: number | string | boolean;
  readonly in?: readonly (number | string)[];
}

export interface HighlightRule {
  readonly id: string;
  readonly textKey: string;
  /** 클수록 먼저(같으면 데이터 순서) */
  readonly priority: number;
  readonly when: readonly StatCond[];
  /** 문구 {n}에 넣을 통계(없으면 첫 조건의 stat) */
  readonly nStat?: string;
}

export interface TitleDef {
  readonly id: string;
  readonly nameKey: string;
  readonly descKey?: string;
  readonly priority: number;
  readonly when: readonly StatCond[];
}

export interface HighlightsDef { readonly rules: readonly HighlightRule[]; readonly fallbackKey: string | null }
export interface TitlesDef { readonly list: readonly TitleDef[]; readonly maxShown: number; readonly badgeFrame: string }

export interface FunDef {
  readonly shrug?: ShrugDef;
  readonly safe?: SafeDef;
  readonly sneakLeave?: SneakDef;
  readonly highlights?: HighlightsDef;
  readonly titles?: TitlesDef;
}

/** 하루 통계(F5, 결정적). 판정과 무관한 집계만 */
export interface DayStats {
  /** 상사 시선 구간 시작 수(spotted) */
  spotted: number;
  /** 버팀 수(시선 구간 내내 위장 + 의심 상승 0, 상한 없음) */
  endured: number;
  /** 실제로 보여 준 갸웃 리액션 수(상한 적용) */
  shrugs: number;
  /** 아슬아슬 판정 수(점수 상한과 무관하게 전부) */
  closeCalls: number;
  /** 말걸기를 피한 수(위장·지나감·도망) */
  talkDodged: number;
  /** 말걸기에 붙잡힌 수 */
  talked: number;
  gateFails: number;
  missionsDone: number;
  missionsFailed: number;
  /** 슬쩍 퇴근 시작(0/1), 받은 보너스 */
  sneak: number;
  sneakBonus: number;
  spottedBy: Record<string, number>;
  enduredBy: Record<string, number>;
  missionDoneBy: Record<string, number>;
}

export function freshStats(): DayStats {
  return {
    spotted: 0, endured: 0, shrugs: 0, closeCalls: 0, talkDodged: 0, talked: 0, gateFails: 0,
    missionsDone: 0, missionsFailed: 0, sneak: 0, sneakBonus: 0, spottedBy: {}, enduredBy: {}, missionDoneBy: {},
  };
}

export function bump(rec: Record<string, number>, key: string): void { rec[key] = (rec[key] ?? 0) + 1; }

/** 하루 결과 요약(통계 조건에서 쓰는 결과 값) */
export interface ResultFacts {
  readonly outcome: string;
  readonly stars: number;
  readonly peakSuspicion: number;
  readonly clockMin: number;
  readonly slackPoints: number;
  readonly timeSec: number;
  readonly eyeContact: boolean;
  readonly day: number;
}

/**
 * 통계 이름 → 값. 지원:
 *  spotted·endured·shrugs·closeCalls·talkDodged·talked·gateFails·missionsDone·missionsFailed·sneak·sneakBonus,
 *  spottedBy.<액터>·enduredBy.<액터>·missionDoneBy.<미션>, enduredMax(한 액터 최대 버팀),
 *  outcome·stars·peakSuspicionPct·clockMin·slackPoints·timeSec·eyeContact(0/1)·day
 */
export function statValue(s: DayStats, r: ResultFacts, name: string): number | string | undefined {
  const dot = name.indexOf('.');
  if (dot > 0) {
    const head = name.slice(0, dot), key = name.slice(dot + 1);
    if (head === 'spottedBy') return s.spottedBy[key] ?? 0;
    if (head === 'enduredBy') return s.enduredBy[key] ?? 0;
    if (head === 'missionDoneBy') return s.missionDoneBy[key] ?? 0;
    return undefined;
  }
  switch (name) {
    case 'enduredMax': return Math.max(0, ...Object.values(s.enduredBy));
    case 'outcome': return r.outcome;
    case 'stars': return r.stars;
    case 'peakSuspicionPct': return Math.round(r.peakSuspicion * 100);
    case 'clockMin': return r.clockMin;
    case 'slackPoints': return r.slackPoints;
    case 'timeSec': return r.timeSec;
    case 'eyeContact': return r.eyeContact ? 1 : 0;
    case 'day': return r.day;
    default: {
      const v = (s as unknown as Record<string, unknown>)[name];
      return typeof v === 'number' ? v : undefined;
    }
  }
}

export function condMet(s: DayStats, r: ResultFacts, c: StatCond): boolean {
  const v = statValue(s, r, c.stat);
  if (v === undefined) return false;
  if (c.in && !c.in.includes(v)) return false;
  if (c.eq !== undefined && (typeof c.eq === 'boolean' ? (c.eq ? 1 : 0) : c.eq) !== v) return false;
  if (c.gte !== undefined && !(typeof v === 'number' && v >= c.gte)) return false;
  if (c.lte !== undefined && !(typeof v === 'number' && v <= c.lte)) return false;
  return true;
}

/** 우선순위가 가장 높은(같으면 앞쪽) 하이라이트. 없으면 fallbackKey(있으면) */
export function pickHighlight(def: HighlightsDef, s: DayStats, r: ResultFacts): { id: string; textKey: string; n: number } | null {
  let best: HighlightRule | null = null;
  for (const h of def.rules) {
    if (!h.when.every((c) => condMet(s, r, c))) continue;
    if (!best || h.priority > best.priority) best = h;
  }
  if (best) {
    const st = best.nStat ?? best.when[0]?.stat;
    const v = st ? statValue(s, r, st) : undefined;
    return { id: best.id, textKey: best.textKey, n: typeof v === 'number' ? v : 0 };
  }
  return def.fallbackKey ? { id: 'fallback', textKey: def.fallbackKey, n: 0 } : null;
}

/** 오늘 조건을 만족한 칭호 id(우선순위 높은 순, 같으면 데이터 순서) */
export function earnedTitles(def: TitlesDef, s: DayStats, r: ResultFacts): string[] {
  return def.list
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.when.length > 0 && t.when.every((c) => condMet(s, r, c)))
    .sort((a, b) => b.t.priority - a.t.priority || a.i - b.i)
    .map(({ t }) => t.id);
}

/** 문자열 해시(FNV-1a 32비트). 대사 순환 시작점용 — 판 RNG를 쓰지 않기 위함 */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** F1 대사 고르기: 시드·액터로 정한 시작점에서 순서대로 돎(목록이 2개 이상이면 같은 대사 연속 없음) */
export function shrugLine(def: ShrugDef, actor: string, seed: string, nth: number): string | null {
  const pool = def.lineKeys[actor] ?? def.lineKeys['default'];
  if (!pool || pool.length === 0) return null;
  return pool[(hash32(`${seed}|shrug|${actor}`) + nth) % pool.length]!;
}

/** F1 효과음 후보(앞에서부터 아는 것): 데이터 → sfx_puzzled_<액터> → sfx_puzzled_<액터 앞부분>(hr_inspector → hr) → sfx_puzzled */
export function shrugSfxCandidates(def: ShrugDef, actor: string): string[] {
  const out: string[] = [];
  if (def.sfx[actor]) out.push(def.sfx[actor]!);
  out.push(`sfx_puzzled_${actor}`);
  const head = actor.split('_')[0];
  if (head && head !== actor) out.push(`sfx_puzzled_${head}`);
  if (def.sfx['default']) out.push(def.sfx['default']!);
  out.push('sfx_puzzled');
  return out;
}

/** F3 보너스(결정적): 기준 시각 이전 남은 분 × 분당 점수, 상한 */
export function sneakBonus(def: SneakDef, clockMin: number): number {
  const mins = Math.floor(Math.max(0, def.bonusBeforeMin - clockMin));
  return Math.min(def.bonusMax, mins * def.bonusPerMin);
}
