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
  /** T-335: 다른 표의 누적 조건으로 해금하는 칭호(예: 'scenario.crackdown.titles.quiet_leader'). when이 비어 하루 판정에서는 안 나옴 */
  readonly source?: string;
  /** T-418 도감 이름 변수({n} 등, openTitleCodex가 nameKey에 넘김) */
  readonly nv?: Readonly<Record<string, string | number>>;
}

export interface HighlightsDef { readonly rules: readonly HighlightRule[]; readonly fallbackKey: string | null }
export interface TitlesDef { readonly list: readonly TitleDef[]; readonly maxShown: number; readonly badgeFrame: string }

// ── T-205 재미 2차(D-175, fun-review F6·F7·F8) ──

/** F6 연속 땡땡이 콤보(fun.combo). 점수만 바뀜(판정 무관) */
export interface ComboDef {
  readonly fromDay: number;
  /** 연속 무사고 n번째 미션의 점수 배율(1번째부터). 목록을 넘으면 마지막 값(= 상한) */
  readonly multipliers: readonly number[];
  /** 한 스텝 의심 상승이 이 값을 넘으면 '들킴' → 콤보 끊김(0 = 조금이라도) */
  readonly breakGain: number;
  /** 'moving' = 이동 중 상승만 끊김(기획 예시), 'any' = 위장·활동 중 상승도 끊김 */
  readonly breakWhen: 'moving' | 'any';
  /** 미션 실패(시간 초과 포함)도 끊김 */
  readonly breakOnMissionFail: boolean;
  /** 말걸기에 붙잡히면 끊김 */
  readonly breakOnTalked: boolean;
  /** 이 연속 수부터 토스트 표시(점수는 배율대로) */
  readonly showFromStreak: number;
  readonly toastKey: string;
  readonly breakToastKey: string | null;
  readonly sfx: string;
  readonly breakSfx: string | null;
}

/** F7 등 뒤 통과 스릴 점수(fun.backPass). 점수·통계만(판정 무관) */
export interface BackPassDef {
  readonly fromDay: number;
  /** 상사 중심에서 이 거리(칸) 안을 지나가야 함 */
  readonly radiusTiles: number;
  /** 반경을 벗어난 뒤 이 시간(초) 동안 의심 상승 0이면 성립 */
  readonly confirmSec: number;
  /** 콘이 켜져 있으면 상사 정면 기준 이 각도(도) 이상 뒤쪽이어야 함(180 = 정확히 뒤). 콘이 꺼져 있으면 각도 무관 */
  readonly behindMinDeg: number;
  /** 반경 안에서 계속 이동 중이어야 함(멈추면 = 위장 → 무효) */
  readonly requireMoving: boolean;
  readonly maxPerActorPerDay: number;
  readonly maxPerDay: number;
  /** 액터 id → 점수('default' = 공통). 0이면 그 액터 제외 */
  readonly points: Readonly<Record<string, number>>;
  /** 대상 액터(없으면 points에 있는 액터 + default) */
  readonly actors: readonly string[] | null;
  readonly toastKey: string;
  readonly sfx: string;
}

/** F8 변명 하나 */
export interface ExcuseOption { readonly id: string; readonly textKey: string; readonly wrongReplyKey?: string }

/** F8 상황 → 정답 변명. 조건이 여러 개면 모두 만족(없는 조건은 무시). 위에서부터 첫 일치 */
export interface ExcuseSituation {
  readonly id: string;
  /** 진행 중(활동·들고 오는 중·출력 대기) 미션 id 중 하나 */
  readonly missions?: readonly string[];
  /** 플레이어가 선 구역 id 중 하나(content.zones·맵 legend 구역) */
  readonly zones?: readonly string[];
  /** 들고 있는 소품(params.carryProp) 중 하나 */
  readonly carry?: readonly string[];
  /** 하루 단계('day' | 'leave') */
  readonly phases?: readonly string[];
  /** true = 자리(좌석 칸)에 있음 / false = 자리 밖 */
  readonly atSeat?: boolean;
  readonly answer: string;
}

/** F8 '추궁 타임'(fun.excuse). 데이터 on일 때만 적발 결과에 영향 */
export interface ExcuseDef {
  readonly fromDay: number;
  readonly maxPerDay: number;
  /** 의심이 max × 이 비율 이상이 되는 순간 발동(1 = 적발 순간을 가로챔) */
  readonly triggerRatio: number;
  /** 발동 가능한 단계 */
  readonly phases: readonly string[];
  /** 고르기 제한 시간(판 시간 초, 판정 시계 정지 중에도 이 타이머만 흐름) */
  readonly timeLimitSec: number;
  /** 보기 수(2~4, 정답 포함) */
  readonly choices: number;
  /** 맞히면 의심 감소량(절대값, 0~max) */
  readonly okSuspicionRelief: number;
  /** 틀리면(시간 초과 포함): 'caught' = 즉시 적발, 'continue' = wrongSuspicionAdd만큼 더하고 계속 */
  readonly wrongOutcome: 'caught' | 'continue';
  readonly wrongSuspicionAdd: number;
  /** 묻는 상사 후보 액터(보고 있는 상사 → 적발 원인 → fallbackActor 순). 없으면 모든 액터 */
  readonly actors: readonly string[] | null;
  readonly fallbackActor: string;
  readonly askKeys: Readonly<Record<string, readonly string[]>>;
  readonly okReplyKeys: Readonly<Record<string, readonly string[]>>;
  readonly wrongReplyKeys: Readonly<Record<string, readonly string[]>>;
  readonly timeoutKey: string | null;
  readonly titleKey: string;
  readonly situations: readonly ExcuseSituation[];
  readonly excuses: readonly ExcuseOption[];
  /** 틀려서 적발이면 결과 리액션·제목(없으면 기존) */
  readonly caughtReactionKey: string | null;
  readonly caughtTitleKey: string | null;
  readonly sfxAsk: string;
  readonly sfxOk: string;
  readonly sfxWrong: string;
  /** 말풍선 표시(초, 표시 전용) */
  readonly bubbleSec: number;
}

// ── T-228 긴장 요소 4종(D-190, design/tension-spec.md) ──

/** §1 고자질 추격전(INT-03 강화) */
export interface TattleDef {
  /** 직급 id → 하루 최대(없으면 기존 INT-03 maxPerDay) */
  readonly maxPerDayByRank: Readonly<Record<string, number>>;
  readonly cooldownSec: number;
  /** 벌떡 일어남 전조(초, ≥ 0.4) */
  readonly tellSec: number;
  /** 동료 → 팀장 경로가 이 칸 수 미만이면 추격전 없음 */
  readonly minRunTiles: number;
  /** 간식 없이 옆에 붙어 붙잡기(없으면 기존: 간식만) */
  readonly intercept: { readonly radiusTiles: number; readonly holdSec: number; readonly lineKey: string } | null;
  /** 도착 때 자리에서 이 시간 이상 열일 중이면 무마(기존 '자리에서 멈춤' 대신) */
  readonly seatDisguiseSec: number;
  /** 도착 의심 가산(없으면 기존 INT-03 effect.arrivalSuspicion) */
  readonly arrivalSuspicion: number | null;
  /** 도착하면 찍힘 상태(§2) */
  readonly marks: boolean;
  readonly showPath: boolean;
  readonly remainingBar: boolean;
}

/** §2 찍힘 상태 */
export interface MarkedDef {
  readonly triggerSuspicion: number;
  readonly alsoOnTattleArrival: boolean;
  /** 팀장 대기 배율(전조·페이크 불변) */
  readonly leadIdleMul: number;
  /** 길게 보기 하루 추가 횟수(길게 보기가 켜진 날만) */
  readonly longLookExtraPerDay: number;
  readonly recoverCalmSec: number;
  readonly recoverBelow: number;
  readonly maxPerDay: number;
  readonly leadIcon: string;
  readonly hudBadgeKey: string;
  readonly enterLineKey: string | null;
  readonly leaveLineKey: string | null;
  readonly sfxEnter: string | null;
}

/** §3 엘리베이터 타임어택 */
export interface ElevatorRushDef {
  readonly includePack: boolean;
  readonly pathMul: number;
  readonly extraSec: number;
  /** T-235 직급 id → 출발 여유(있으면 pathMul·extraSec를 이 값으로). 없으면 공통값 */
  readonly departByRank: Readonly<Record<string, { readonly pathMul?: number; readonly extraSec?: number }>>;
  readonly caughtWaitSec: number;
  readonly missedWaitSec: number;
  readonly leadArrivesAtSec: number;
  readonly leadTellSec: number;
  readonly leadTellSfx: string;
  readonly missedLineKey: string | null;
  readonly noEarlyLeaveBonus: boolean;
  readonly missedSuspicion: number;
  readonly caughtLineKey: string | null;
  readonly caughtSfx: string;
  readonly countdownKey: string;
  readonly warnUnderSec: number;
  readonly blinkHz: number;
  /**
   * T-257(D-201): 출발 시각에 더하는 그날 예약된 퇴근 방해 1건당 초. elevatorRush.leaveInterruptSec
   * (숫자 = 모든 방해 공통, 객체 = { default, byId })가 없으면 ranks.budgetModel.perLeaveInterruptSec(1.7). 0 = 끔
   */
  readonly leaveInterruptSecDefault: number;
  readonly leaveInterruptSecById: Readonly<Record<string, number>>;
  /** 세지 않는 퇴근 방해 id 또는 category(기본 ['talk_stop']: 근접 말걸기형은 동선에 따라 안 걸리고 INT-01은 늘 예약돼 직급별 extraSec에 이미 들어 있음) */
  readonly leaveInterruptExclude: readonly string[];
}

/** §4 심장소리·발소리(표시·소리 전용, 판정 불변) */
export interface TensionAudioDef {
  readonly heartbeat: { readonly sfx: string; readonly stages: readonly { readonly min: number; readonly bpm: number; readonly volume: number }[]; readonly alsoWhenMarked: boolean } | null;
  readonly footsteps: { readonly sources: readonly string[]; readonly stages: readonly string[]; readonly offscreenOnly: boolean; readonly sfx: readonly string[]; readonly volumeByPathTiles: readonly (readonly [number, number])[]; readonly pan: boolean } | null;
}

export interface FunDef {
  readonly shrug?: ShrugDef;
  readonly safe?: SafeDef;
  readonly sneakLeave?: SneakDef;
  readonly highlights?: HighlightsDef;
  readonly titles?: TitlesDef;
  readonly combo?: ComboDef;
  readonly backPass?: BackPassDef;
  readonly excuse?: ExcuseDef;
  readonly tattle?: TattleDef;
  readonly marked?: MarkedDef;
  readonly elevatorRush?: ElevatorRushDef;
  readonly tensionAudio?: TensionAudioDef;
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
  // ── T-205(해당 블록이 켜진 날만 생김 = 꺼진 날 결과 불변) ──
  /** F6 하루 최고 연속 / 콤보로 더 받은 점수 */
  comboMax?: number;
  comboBonus?: number;
  /** F7 등 뒤 통과 수(상한 적용 = 점수 받은 수) / 받은 점수 / 액터별 */
  backPasses?: number;
  backPassPoints?: number;
  backPassesBy?: Record<string, number>;
  /** F8 추궁 발생(0/1) / 맞힘(0/1) / 틀림·시간 초과(0/1) */
  excuse?: number;
  excuseOk?: number;
  excuseWrong?: number;
  // ── T-214 ⑦ 동료 선물·부탁(블록이 켜진 날만) ──
  giftsGot?: number;
  asksGot?: number;
  asksDone?: number;
  asksFailed?: number;
  /** T-418 P3 불금 마주침(0/1, 켜진 날만. QA 집계용) */
  friMeet?: number;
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
 *  (T-205, 블록이 켜진 날만) comboMax·comboBonus·backPasses·backPassPoints·backPassesBy.<액터>·excuse·excuseOk·excuseWrong,
 *  outcome·stars·peakSuspicionPct·clockMin·slackPoints·timeSec·eyeContact(0/1)·day
 */
export function statValue(s: DayStats, r: ResultFacts, name: string): number | string | undefined {
  const dot = name.indexOf('.');
  if (dot > 0) {
    const head = name.slice(0, dot), key = name.slice(dot + 1);
    if (head === 'spottedBy') return s.spottedBy[key] ?? 0;
    if (head === 'enduredBy') return s.enduredBy[key] ?? 0;
    if (head === 'missionDoneBy') return s.missionDoneBy[key] ?? 0;
    if (head === 'backPassesBy') return s.backPassesBy ? (s.backPassesBy[key] ?? 0) : undefined;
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

// ── T-205 재미 2차 순수 규칙 ──

/** F6: 연속 n번째(1부터) 무사고 미션 배율. 목록을 넘으면 마지막 값 */
export function comboMultiplier(def: ComboDef, streak: number): number {
  const l = def.multipliers;
  if (streak <= 0 || l.length === 0) return 1;
  return l[Math.min(streak, l.length) - 1]!;
}

/** 각도 차(0~π) */
function angDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/**
 * F7 근접 통과 자격(이 스텝): 반경 안 + (콘 꺼짐 또는 상사 정면에서 behindMinDeg 이상 뒤쪽) + 상사가 플레이어를 보지 않음.
 * 위치는 칸 단위 연속 좌표. 반환: 'out'(반경 밖) / 'ok' / 'bad'(반경 안이지만 자격 없음)
 */
export function backPassCheck(def: BackPassDef, npc: { x: number; y: number; facing: number; coneOn: boolean; sees: boolean },
  player: { x: number; y: number }): 'out' | 'ok' | 'bad' {
  const dx = player.x - npc.x, dy = player.y - npc.y;
  if (Math.hypot(dx, dy) > def.radiusTiles + 1e-9) return 'out';
  if (npc.sees) return 'bad';
  if (!npc.coneOn) return 'ok';
  return angDiff(Math.atan2(dy, dx), npc.facing) + 1e-9 >= (def.behindMinDeg * Math.PI) / 180 ? 'ok' : 'bad';
}

/** F7 액터 점수(없으면 default, 그것도 없으면 0) */
export function backPassPoints(def: BackPassDef, actor: string): number {
  if (def.actors && !def.actors.includes(actor)) return 0;
  return def.points[actor] ?? def.points['default'] ?? 0;
}

/** F8 지금 상황 */
export interface ExcuseFacts {
  readonly missions: readonly string[];
  readonly zones: readonly string[];
  readonly carry: string | null;
  readonly phase: string;
  readonly atSeat: boolean;
}

/** F8 상황 고르기(위에서부터 첫 일치). 없으면 null(= 추궁 없음) */
export function matchSituation(def: ExcuseDef, f: ExcuseFacts): ExcuseSituation | null {
  for (const s of def.situations) {
    if (s.missions && !s.missions.some((m) => f.missions.includes(m))) continue;
    if (s.zones && !s.zones.some((z) => f.zones.includes(z))) continue;
    if (s.carry && !(f.carry !== null && s.carry.includes(f.carry))) continue;
    if (s.phases && !s.phases.includes(f.phase)) continue;
    if (s.atSeat !== undefined && s.atSeat !== f.atSeat) continue;
    if (!def.excuses.some((e) => e.id === s.answer)) continue;
    return s;
  }
  return null;
}

/**
 * F8 보기(결정적, 판 RNG 미사용): 정답 + 다른 변명 중 해시 순서 앞의 (choices − 1)개, 자리 순서도 해시로 섞음.
 * 같은 시드·같은 상황이면 같은 보기.
 */
export function excuseOptions(def: ExcuseDef, sit: ExcuseSituation, seed: string): ExcuseOption[] {
  const ans = def.excuses.find((e) => e.id === sit.answer)!;
  const n = Math.max(2, Math.min(def.choices, def.excuses.length));
  const others = def.excuses.filter((e) => e.id !== ans.id)
    .map((e) => ({ e, k: hash32(`${seed}|excuse|${sit.id}|${e.id}`) }))
    .sort((a, b) => a.k - b.k || (a.e.id < b.e.id ? -1 : 1))
    .slice(0, n - 1).map((x) => x.e);
  const all = [ans, ...others];
  return all.map((e) => ({ e, k: hash32(`${seed}|excusePos|${sit.id}|${e.id}`) }))
    .sort((a, b) => a.k - b.k || (a.e.id < b.e.id ? -1 : 1)).map((x) => x.e);
}

/** F8 대사 고르기(액터 목록 → default, 시드 해시로 하나) */
export function pickLine(map: Readonly<Record<string, readonly string[]>>, actor: string, seed: string, tag: string): string | null {
  const pool = map[actor] ?? map['default'];
  if (!pool || pool.length === 0) return null;
  return pool[hash32(`${seed}|${tag}|${actor}`) % pool.length]!;
}
