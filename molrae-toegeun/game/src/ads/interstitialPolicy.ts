/**
 * 전면광고 빈도 판정 (D-031 + D-048, ads.json interstitial). 순수 함수 — 실제 광고 UI·노출은 다음 작업.
 *
 * 판정 순서(data-schema §8, D-048로 '평생 판수 면제' 제외):
 *   비활성 → IAP 광고 제거 → 플레이 중 → 설치 당일(installDayMaxShows) → 오늘 횟수 ≥ maxPerDay
 *   → 마지막 광고 후 < minIntervalSec → 이번 판 보상형 봄 → 마지막 광고 후 판수 < everyNGames
 * 하나라도 걸리면 건너뜀. 카운터는 ads.json counters.persist 이름 그대로(앱인토스 Storage에 저장).
 */
export interface InterstitialRules {
  readonly enabled: boolean;
  readonly installDayMaxShows: number;
  readonly everyNGames: number;
  readonly maxPerDay: number;
  readonly minIntervalSec: number;
  readonly skipIfRewardedWatchedThisGame: boolean;
  readonly noticeSec: number;
  readonly noticeKey: string;
  /**
   * T-237(D-194) 빈도 기준. 'games' = 기존 판 수(everyNGames), 'time' = 누적 플레이 시간(intervalSec마다 1회).
   * ads.interstitial.cadence가 없으면 'games'(기존과 같음)
   */
  readonly cadence: { readonly mode: 'games' } | { readonly mode: 'time'; readonly intervalSec: number; readonly graceSec: number; readonly graceScope: 'session' | 'day' };
}

export interface AdCounters {
  installDate: string;
  gamesPlayedLifetime: number;
  gamesSinceLastInterstitial: number;
  interstitialShownToday: number;
  /** epoch ms, 0 = 없음 */
  lastInterstitialAt: number;
  rewardedShownToday: number;
  rewardedByPlacementToday: Record<string, number>;
  /** 오늘 카운터 기준일(로컬 자정 경계) */
  countersDate: string;
  /** T-237 마지막 전면광고 뒤 누적 플레이 시간(초, 판 결과 시간 합) */
  playSecSinceLastInterstitial: number;
  /** T-237 오늘 누적 플레이 시간(초, 자정에 0) */
  playSecToday: number;
}

export type SkipReason = 'disabled' | 'iap' | 'during_play' | 'install_day' | 'daily_cap' | 'interval' | 'rewarded_this_game' | 'not_nth_game' | 'grace' | 'not_play_interval';
export type InterstitialDecision = { show: true } | { show: false; reason: SkipReason };

export function parseInterstitialRules(ads: Readonly<Record<string, unknown>>): InterstitialRules {
  const i = (ads['interstitial'] ?? {}) as Record<string, unknown>;
  const n = (k: string, d: number) => (typeof i[k] === 'number' ? i[k] as number : d);
  return {
    enabled: i['enabled'] === true,
    installDayMaxShows: n('installDayMaxShows', 0),
    everyNGames: Math.max(1, n('everyNGames', 3)),
    maxPerDay: n('maxPerDay', 5),
    minIntervalSec: n('minIntervalSec', 180),
    skipIfRewardedWatchedThisGame: i['skipIfRewardedWatchedThisGame'] !== false,
    noticeSec: n('noticeSec', 1),
    noticeKey: typeof i['noticeKey'] === 'string' ? i['noticeKey'] as string : 'ad.interstitial_notice',
    cadence: cadenceOf(i['cadence']),
  };
}

function cadenceOf(v: unknown): InterstitialRules['cadence'] {
  const c = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  if (c['mode'] !== 'time') return { mode: 'games' };
  const n = (k: string, d: number) => (typeof c[k] === 'number' && Number.isFinite(c[k]) ? Math.max(0, c[k] as number) : d);
  return { mode: 'time', intervalSec: Math.max(1, n('intervalSec', 180)), graceSec: n('graceSec', 0), graceScope: c['graceScope'] === 'day' ? 'day' : 'session' };
}

/** 로컬 날짜 'YYYY-MM-DD' (dayBoundary: local_midnight) */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function freshCounters(nowMs: number): AdCounters {
  const today = localDate(nowMs);
  return {
    installDate: today, gamesPlayedLifetime: 0, gamesSinceLastInterstitial: 0, interstitialShownToday: 0,
    lastInterstitialAt: 0, rewardedShownToday: 0, rewardedByPlacementToday: {}, countersDate: today,
    playSecSinceLastInterstitial: 0, playSecToday: 0,
  };
}

/**
 * 날짜가 바뀌었으면 '오늘' 카운터 초기화.
 * D-068(BUG-014): 설치 첫날이 끝나는 전환(countersDate = installDate → 다른 날)이면 '3판마다' 카운터도 0으로.
 * 설치일 판수는 이월하지 않으므로 둘째 날은 0판부터 센다(첫날 사용자 보호 취지를 둘째 날 첫 판까지 유지)
 */
export function rollDay(c: AdCounters, nowMs: number): AdCounters {
  const today = localDate(nowMs);
  if (c.countersDate === today) return c;
  const leavingInstallDay = c.countersDate === c.installDate;
  return {
    ...c, interstitialShownToday: 0, rewardedShownToday: 0, rewardedByPlacementToday: {}, countersDate: today, playSecToday: 0,
    ...(leavingInstallDay ? { gamesSinceLastInterstitial: 0 } : {}),
  };
}

/** 한 판이 끝났을 때(결과 화면 진입) 카운터 갱신 */
export function onGameFinished(c: AdCounters, nowMs: number, playSec = 0): AdCounters {
  const r = rollDay(c, nowMs);
  const ps = Math.max(0, playSec);
  return {
    ...r, gamesPlayedLifetime: r.gamesPlayedLifetime + 1, gamesSinceLastInterstitial: r.gamesSinceLastInterstitial + 1,
    playSecSinceLastInterstitial: (r.playSecSinceLastInterstitial ?? 0) + ps, playSecToday: (r.playSecToday ?? 0) + ps,
  };
}

export function decideInterstitial(
  rules: InterstitialRules, c0: AdCounters, nowMs: number,
  ctx: { iapRemoveAds: boolean; duringPlay: boolean; rewardedWatchedThisGame: boolean; sessionPlaySec?: number },
): InterstitialDecision {
  const c = rollDay(c0, nowMs);
  if (!rules.enabled) return { show: false, reason: 'disabled' };
  if (ctx.iapRemoveAds) return { show: false, reason: 'iap' };
  if (ctx.duringPlay) return { show: false, reason: 'during_play' };
  if (localDate(nowMs) === c.installDate && c.interstitialShownToday >= rules.installDayMaxShows) return { show: false, reason: 'install_day' };
  if (c.interstitialShownToday >= rules.maxPerDay) return { show: false, reason: 'daily_cap' };
  if (c.lastInterstitialAt > 0 && nowMs - c.lastInterstitialAt < rules.minIntervalSec * 1000) return { show: false, reason: 'interval' };
  if (rules.skipIfRewardedWatchedThisGame && ctx.rewardedWatchedThisGame) return { show: false, reason: 'rewarded_this_game' };
  const cd = rules.cadence;
  if (cd.mode === 'time') {
    // T-237: 첫 진입 면제(이번 실행 또는 오늘 누적 플레이 < graceSec) → 마지막 광고 뒤 누적 플레이 < intervalSec
    const graceBase = cd.graceScope === 'day' ? (c.playSecToday ?? 0) : (ctx.sessionPlaySec ?? 0);
    if (graceBase < cd.graceSec) return { show: false, reason: 'grace' };
    if ((c.playSecSinceLastInterstitial ?? 0) < cd.intervalSec) return { show: false, reason: 'not_play_interval' };
    return { show: true };
  }
  if (c.gamesSinceLastInterstitial < rules.everyNGames) return { show: false, reason: 'not_nth_game' };
  return { show: true };
}

export function onInterstitialShown(c: AdCounters, nowMs: number): AdCounters {
  const r = rollDay(c, nowMs);
  return { ...r, interstitialShownToday: r.interstitialShownToday + 1, lastInterstitialAt: nowMs, gamesSinceLastInterstitial: 0, playSecSinceLastInterstitial: 0 };
}

// ── 보상형(ads.json rewarded, D-031 하루 최대 12회 + 배치별 maxPerDay) ─────────────

export interface RewardedPlacement {
  readonly id: string;
  readonly screen: string;
  readonly labelKey: string;
  readonly descKey?: string;
  readonly maxPerDay: number;
  readonly declineLabelKey?: string;
  readonly notCompletedKey?: string;
  readonly unavailableKey?: string;
  readonly declineButtonSameSize?: boolean;
  readonly autoCountdown?: boolean;
  readonly buttonOnlyNoPopup?: boolean;
  /** D-305 광고가 안 나오는 동안 광고 없이 제공 */
  freeWhenNoAds?: boolean;
  /** 보상 미수령 시 처리(continue = go_to_result_no_retry, ceo_pass = keep_visit_button_reenabled, T-136) */
  readonly onNotEarned?: string;
}

export interface RewardedRules {
  readonly enabled: boolean;
  readonly maxPerDay: number;
  readonly placements: Readonly<Record<string, RewardedPlacement>>;
  /** 하루 상한 도달 안내 문구 키(ads.rewarded.dailyCapReachedKey, T-136·D-066) */
  readonly dailyCapReachedKey?: string;
}

export function parseRewardedRules(ads: Readonly<Record<string, unknown>>): RewardedRules {
  const r = (ads['rewarded'] ?? {}) as Record<string, unknown>;
  const placements: Record<string, RewardedPlacement> = {};
  for (const p of (Array.isArray(r['placements']) ? r['placements'] : []) as Record<string, unknown>[]) {
    const id = typeof p['id'] === 'string' ? p['id'] : '';
    if (!id) continue;
    const s = (k: string) => (typeof p[k] === 'string' ? { [k]: p[k] as string } : {});
    const b = (k: string) => (typeof p[k] === 'boolean' ? { [k]: p[k] as boolean } : {});
    placements[id] = {
      id, screen: typeof p['screen'] === 'string' ? p['screen'] : '', labelKey: typeof p['labelKey'] === 'string' ? p['labelKey'] : id,
      maxPerDay: typeof p['maxPerDay'] === 'number' ? p['maxPerDay'] : 1,
      ...s('descKey'), ...s('declineLabelKey'), ...s('notCompletedKey'), ...s('unavailableKey'), ...s('onNotEarned'),
      ...b('declineButtonSameSize'), ...b('autoCountdown'), ...b('buttonOnlyNoPopup'), ...b('freeWhenNoAds'), ...s('freeLabelKey'), ...s('freeDescKey'),
    } as RewardedPlacement;
  }
  return {
    enabled: r['enabled'] === true, maxPerDay: typeof r['maxPerDay'] === 'number' ? r['maxPerDay'] : 12, placements,
    ...(typeof r['dailyCapReachedKey'] === 'string' ? { dailyCapReachedKey: r['dailyCapReachedKey'] } : {}),
  };
}

export type RewardedSkip = 'disabled' | 'unknown_placement' | 'daily_cap' | 'placement_cap';

/** 보상형 제안 가능 여부(하루 총량·배치별 상한). 광고 SDK 지원 여부는 호출 측이 isSupported()로 따로 본다(D-050 ⑥) */
export function canOfferRewarded(rules: RewardedRules, c0: AdCounters, placementId: string, nowMs: number): { ok: true } | { ok: false; reason: RewardedSkip } {
  const c = rollDay(c0, nowMs);
  if (!rules.enabled) return { ok: false, reason: 'disabled' };
  const p = rules.placements[placementId];
  if (!p) return { ok: false, reason: 'unknown_placement' };
  if (c.rewardedShownToday >= rules.maxPerDay) return { ok: false, reason: 'daily_cap' };
  if ((c.rewardedByPlacementToday[placementId] ?? 0) >= p.maxPerDay) return { ok: false, reason: 'placement_cap' };
  return { ok: true };
}

/** 보상 수령(userEarnedReward)했을 때만 호출 */
export function onRewardedShown(c: AdCounters, placementId: string, nowMs: number): AdCounters {
  const r = rollDay(c, nowMs);
  return {
    ...r, rewardedShownToday: r.rewardedShownToday + 1,
    rewardedByPlacementToday: { ...r.rewardedByPlacementToday, [placementId]: (r.rewardedByPlacementToday[placementId] ?? 0) + 1 },
  };
}
