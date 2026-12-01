/**
 * T-175 진행 기록 v2(features-v4 §11) + 판 결과 반영·커리어 점수·승진 심사·출근부 칸 상태. 순수 함수(헤드리스 QA 재사용).
 * - 커리어 점수 = Σ 날짜별 '랭킹용 최고' 땡땡이 점수(D-146 Q2). 줄어들지 않는다.
 * - 랭킹용 판: D-140으로 이어하기 판·아이템 판·도우미 판 모두 포함(LeaderboardConfig.excludeContinued는 항상 false)
 * - 해금: 전날 ★1 이상이면 다음 날. 직급 마지막 날 다음(다음 직급 첫날)은 승진 심사(직급 안 최고 별 합 ≥ starsToPromote) 통과 시에만
 * - 승진 재심사(§2-2-3): 승진 대기 중인 직급의 어느 날을 재플레이해도 결과 직후 다시 심사. 강등 없음
 */
import type { LeaderboardConfig, RankSpan, StageConfig } from './config';
import { rankOfDay } from './config';

export interface ProgressV2 {
  v: 2;
  /** 플레이 가능한 가장 먼 날(frontier) */
  unlockedDay: number;
  bestStars: Record<string, number>;
  /** 날짜별 랭킹용 최고 땡땡이 점수 */
  bestRankedSlack: Record<string, number>;
  /** 날짜별 최고 점수(표시용, 모든 판) */
  bestSlackAny: Record<string, number>;
  /** = Σ bestRankedSlack (캐시, 읽을 때 재계산) */
  careerScore: number;
  /** 마지막으로 제출 성공한 커리어 점수 */
  careerScoreSubmitted: number;
  /** 승진한 최고 직급 order(강등 없음) */
  promotedRankOrder: number;
  lastSelectedDay?: number;
  wallet: number;
  seenHints: string[];
  soundOn: boolean;
  controlHand?: 'right' | 'left';
}

export function freshProgress(): ProgressV2 {
  return {
    v: 2, unlockedDay: 1, bestStars: {}, bestRankedSlack: {}, bestSlackAny: {}, careerScore: 0, careerScoreSubmitted: 0,
    promotedRankOrder: 1, wallet: 0, seenHints: [], soundOn: true,
  };
}

const numRec = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'number' && Number.isFinite(x) && x >= 0) out[k] = x;
  return out;
};

export function careerSum(bestRankedSlack: Readonly<Record<string, number>>): number {
  let s = 0;
  for (const v of Object.values(bestRankedSlack)) s += Math.max(0, Math.floor(v));
  return s;
}

/** 저장된 원본(v2 또는 v1)을 v2로 정규화. v1이면 별·해금·월급·본 안내·소리·조작 위치를 그대로 옮기고 새 기록은 빈 값(§11 이전 규칙) */
export function normalizeProgress(raw: unknown): ProgressV2 {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const base = freshProgress();
  const bestRankedSlack = numRec(p['bestRankedSlack']);
  const out: ProgressV2 = {
    ...base,
    unlockedDay: Math.max(1, Math.floor(typeof p['unlockedDay'] === 'number' ? p['unlockedDay'] : 1)),
    bestStars: numRec(p['bestStars']),
    bestRankedSlack,
    bestSlackAny: numRec(p['bestSlackAny']),
    careerScore: careerSum(bestRankedSlack),
    careerScoreSubmitted: typeof p['careerScoreSubmitted'] === 'number' ? Math.max(0, p['careerScoreSubmitted']) : 0,
    promotedRankOrder: typeof p['promotedRankOrder'] === 'number' ? Math.max(1, p['promotedRankOrder']) : 1,
    wallet: typeof p['wallet'] === 'number' ? p['wallet'] : 0,
    seenHints: Array.isArray(p['seenHints']) ? (p['seenHints'] as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    soundOn: p['soundOn'] !== false,
  };
  if (typeof p['lastSelectedDay'] === 'number') out.lastSelectedDay = p['lastSelectedDay'];
  if (p['controlHand'] === 'left' || p['controlHand'] === 'right') out.controlHand = p['controlHand'];
  return out;
}

/** v1 키에 함께 남길 부분(되돌리기 대비, v1 구조 그대로) */
export function toV1(p: ProgressV2): Record<string, unknown> {
  return {
    unlockedDay: p.unlockedDay, bestStars: p.bestStars, wallet: p.wallet, seenHints: p.seenHints, soundOn: p.soundOn,
    ...(p.controlHand ? { controlHand: p.controlHand } : {}),
  };
}

export interface DayOutcomeInput {
  readonly stars: number;
  readonly slackPoints: number;
  readonly continued: boolean;
}

export interface ApplyResult {
  readonly progress: ProgressV2;
  /** 커리어 점수 증가분(0 = 그날 최고 기록을 넘지 못함) */
  readonly careerDelta: number;
  /** 이번 결과로 승진한 직급(다음 직급) */
  readonly promotedTo?: RankSpan;
  /** 재플레이로 승진(마지막 날이 아닌 날에서 심사 통과) */
  readonly promotedOnReplay: boolean;
  /** 승진 대기(마지막 날은 통과했지만 별 부족): 모자란 별 수 */
  readonly promoWaitStars?: number;
}

function rankStars(p: ProgressV2, r: RankSpan): number {
  if (r.to === null) return 0;
  let s = 0;
  for (let d = r.from; d <= r.to; d++) s += p.bestStars[String(d)] ?? 0;
  return s;
}

/** 직급 r의 승진 심사 통과 여부(마지막 날 ★1 이상 + 별 합 ≥ starsToPromote). 엔드리스 직급은 해당 없음 */
export function rankPassed(p: ProgressV2, r: RankSpan): boolean {
  if (r.to === null) return false;
  if ((p.bestStars[String(r.to)] ?? 0) < 1) return false;
  return r.starsToPromote === null || rankStars(p, r) >= r.starsToPromote;
}

export function applyDayResultV2(p0: ProgressV2, cfg: StageConfig, lb: LeaderboardConfig, day: number, r: DayOutcomeInput): ApplyResult {
  const key = String(day);
  const slack = Math.max(0, Math.floor(r.slackPoints));
  const bestStars = { ...p0.bestStars, [key]: Math.max(p0.bestStars[key] ?? 0, r.stars) };
  const bestSlackAny = { ...p0.bestSlackAny, [key]: Math.max(p0.bestSlackAny[key] ?? 0, slack) };
  const ranked = !(lb.excludeContinued && r.continued);
  const bestRankedSlack = ranked && slack > (p0.bestRankedSlack[key] ?? 0) ? { ...p0.bestRankedSlack, [key]: slack } : p0.bestRankedSlack;
  const careerScore = careerSum(bestRankedSlack);
  let p: ProgressV2 = { ...p0, bestStars, bestSlackAny, bestRankedSlack, careerScore, lastSelectedDay: day };
  // 출근부 기능이 꺼져 있으면(days.stages.enabled false) 지금 규칙 그대로: ★1 이상이면 다음 날 해금, 승진 관문 없음
  if (!cfg.enabled) {
    p = { ...p, unlockedDay: r.stars >= 1 ? Math.max(p.unlockedDay, day + 1) : p.unlockedDay };
    return { progress: p, careerDelta: careerScore - p0.careerScore, promotedOnReplay: false };
  }
  const R = rankOfDay(cfg, day);
  let unlocked = p.unlockedDay;
  if (r.stars >= 1 && (!R || R.to === null || day < R.to)) unlocked = Math.max(unlocked, day + 1);
  let promotedTo: RankSpan | undefined;
  let promotedOnReplay = false;
  let promoWaitStars: number | undefined;
  if (R && R.to !== null && (day === R.to || cfg.promotionRecheckOnReplay)) {
    const next = cfg.ranks.find((x) => x.order > R.order);
    if (rankPassed(p, R)) {
      unlocked = Math.max(unlocked, R.to + 1);
      if (next && p.promotedRankOrder < next.order) {
        promotedTo = next;
        promotedOnReplay = day !== R.to;
        p = { ...p, promotedRankOrder: next.order };
      }
    } else if ((bestStars[String(R.to)] ?? 0) >= 1 && R.starsToPromote !== null) {
      promoWaitStars = Math.max(0, R.starsToPromote - rankStars(p, R));
    }
  }
  p = { ...p, unlockedDay: unlocked };
  return {
    progress: p, careerDelta: careerScore - p0.careerScore, promotedOnReplay,
    ...(promotedTo ? { promotedTo } : {}), ...(promoWaitStars !== undefined ? { promoWaitStars } : {}),
  };
}

/** 커리어 점수를 제출해야 하는가(마지막 제출값보다 클 때만, 실패하면 다음 결과 화면에서 다시) */
export function careerNeedsSubmit(p: ProgressV2): boolean {
  return p.careerScore > p.careerScoreSubmitted && p.careerScore > 0;
}

// ── 출근부 표시 ─────────────────────────────────────────

export type CellState = 'locked' | 'new' | 'trying' | 'passed' | 'success' | 'perfect';

export function cellState(p: ProgressV2, cfg: StageConfig, day: number): CellState {
  if (day > p.unlockedDay) return 'locked';
  const k = String(day);
  if (!(k in p.bestStars)) return 'new';
  const s = p.bestStars[k] ?? 0;
  if (s >= 3) return 'perfect';
  if (s >= cfg.successMinStars) return 'success';
  return s >= 1 ? 'passed' : 'trying';
}

/** 승진 구간(1~careerTotalDays) 최고 별 합 / 최대 */
export function totalStars(p: ProgressV2, cfg: StageConfig): { have: number; max: number } {
  let have = 0;
  for (let d = 1; d <= cfg.careerTotalDays; d++) have += p.bestStars[String(d)] ?? 0;
  return { have, max: cfg.careerTotalDays * 3 };
}

export interface RankPromoView { readonly have: number; readonly need: number | null; readonly done: boolean; readonly waiting: boolean }

export function rankPromoView(p: ProgressV2, r: RankSpan): RankPromoView {
  if (r.to === null) return { have: 0, need: null, done: false, waiting: false };
  const have = rankStars(p, r);
  const done = p.unlockedDay > r.to || rankPassed(p, r);
  const waiting = !done && (p.bestStars[String(r.to)] ?? 0) >= 1;
  return { have, need: r.starsToPromote, done, waiting };
}

/** 출근부 직급 탭(엔드리스는 페이지로 나눔). index 0부터 */
export interface StageTab { readonly rank: RankSpan; readonly from: number; readonly to: number; readonly endless: boolean }

export function stageTabs(p: ProgressV2, cfg: StageConfig): StageTab[] {
  const tabs: StageTab[] = [];
  for (const r of cfg.ranks) {
    if (r.to !== null) { tabs.push({ rank: r, from: r.from, to: r.to, endless: false }); continue; }
    // 엔드리스: 페이지 크기 단위, 마지막 페이지는 frontier까지(최소 한 페이지)
    const last = Math.max(r.from, p.unlockedDay);
    for (let a = r.from; a <= last; a += cfg.endlessPageSize) tabs.push({ rank: r, from: a, to: a + cfg.endlessPageSize - 1, endless: true });
  }
  return tabs;
}

export function tabIndexOfDay(tabs: readonly StageTab[], day: number): number {
  const i = tabs.findIndex((t) => day >= t.from && day <= t.to);
  return i >= 0 ? i : Math.max(0, tabs.length - 1);
}

/** 일차 표시: 승진 구간이면 {n, total}, 엔드리스면 임원 n일째 */
export function stageProgress(cfg: StageConfig, day: number): { endless: false; n: number; total: number } | { endless: true; n: number; total: number; endlessDay: number } {
  if (day >= cfg.endlessFromDay) return { endless: true, n: day, total: cfg.careerTotalDays, endlessDay: day - cfg.endlessFromDay + 1 };
  return { endless: false, n: day, total: cfg.careerTotalDays };
}
