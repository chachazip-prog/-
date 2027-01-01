/**
 * 광고 흐름(플랫폼 어댑터 경유). 규칙: 플레이 중 호출 금지(D-023) — 호출 측은 출근 준비·이어하기 제안·결과 화면에서만 부른다.
 * - 보상형: 버튼을 누른 뒤에만 로드·노출(D-050 ①). isSupported false면 제안 자체를 생략(⑥). 보상 수령 때만 카운터 증가(⑤).
 * - 전면: 결과 → 다음 날 전환 때 빈도 판정(D-031/D-048) → 예고(noticeKey, noticeSec) → 노출.
 */
import { getAdsTable } from '../content';
import type { Platform } from '../platform';
import { loadAdCounters, saveAdCounters } from '../state/progress';
import {
  canOfferRewarded, decideInterstitial, onGameFinished, onInterstitialShown, onRewardedShown, parseInterstitialRules, parseRewardedRules, rollDay,
  type RewardedPlacement,
} from './interstitialPolicy';
import { canTryLoad, freshRetry, onLoadResult, parseLoadRetry, withLoadTimeout, type LoadRetryState } from './loadRetry';
import type { AdKind } from '../platform/types';

export type RewardedOutcome = 'rewarded' | 'not_completed' | 'unavailable';

/** '오늘 광고 끝' 안내를 이미 띄운 날(광고 카운터 날짜). 앱 실행 동안 하루 1회(D-066) — 저장하지 않음 */
let capNoticeDate: string | null = null;

/** T-470 보상형을 불러온 적이 있음(기기 저장). 불러오기에 실패하면 지움 */
const PROOF_KEY = 'ad.rewardedProof';

export class AdFlow {
  /** T-470 보상형이 실제로 나오는 기기인가. null = 아직 기기 기록을 안 읽음 */
  private static proof: boolean | null = null;
  private static loading: Partial<Record<AdKind, Promise<boolean>>> = {};
  /** T-237 이번 실행(앱 켠 뒤) 누적 플레이 시간(초). 저장하지 않음 = '첫 진입 면제' 기준 */
  static sessionPlaySec = 0;
  private readonly rewarded = parseRewardedRules(getAdsTable());
  private readonly interstitial = parseInterstitialRules(getAdsTable());
  private readonly loadRetry = parseLoadRetry(getAdsTable());
  /** T-260(A-08) 종류별 로드 실패 간격(앱 실행 동안, 저장하지 않음) */
  static retry: Record<AdKind, LoadRetryState> = { rewarded: freshRetry, interstitial: freshRetry };
  constructor(private readonly platform: Platform) {}

  /** 로드(이미 로드돼 있으면 그대로). 실패·시간 초과면 재시도 간격 시작, 간격 중이면 시도하지 않음 */
  private async ensureLoaded(kind: AdKind, maxSec = this.loadRetry.timeoutSec): Promise<boolean> {
    const ads = this.platform.ads;
    if (ads.isLoaded(kind)) return true;
    if (!canTryLoad(AdFlow.retry[kind], Date.now())) return false;
    // 이미 불러오는 중이면 같은 요청을 함께 기다림
    const first = !AdFlow.loading[kind];
    const job = (AdFlow.loading[kind] ??= ads.preload(kind).catch(() => false).finally(() => { delete AdFlow.loading[kind]; }));
    const ok = await withLoadTimeout(job, Math.min(maxSec, this.loadRetry.timeoutSec));
    if (!first) return ok;
    AdFlow.retry[kind] = onLoadResult(this.loadRetry, AdFlow.retry[kind], ok, Date.now());
    if (!ok) console.info(`[ads] ${kind} 로드 실패(연속 ${AdFlow.retry[kind].fails}회) — 간격 동안 버튼 숨김`);
    if (kind === 'rewarded' && ads.needsProof && AdFlow.proof !== ok) {
      AdFlow.proof = ok;
      await (ok ? this.platform.storage.setItem(PROOF_KEY, '1') : this.platform.storage.removeItem(PROOF_KEY)).catch(() => {});
    }
    return ok;
  }

  placement(id: string): RewardedPlacement | undefined { return this.rewarded.placements[id]; }

  /** 이 배치의 보상형 버튼을 보여 줄 수 있는가(지원 환경 + 하루 상한) */
  async canOffer(placementId: string): Promise<boolean> {
    if (!this.platform.ads.isSupported('rewarded')) return false;
    const now = Date.now();
    // A-08: 로드 실패 간격 중이면 버튼을 보이지 않음(이미 로드된 광고가 있으면 예외)
    if (!this.platform.ads.isLoaded('rewarded') && !canTryLoad(AdFlow.retry.rewarded, now)) return false;
    if (!(await this.proven())) return false;
    return canOfferRewarded(this.rewarded, await loadAdCounters(this.platform.storage, now), placementId, now).ok;
  }

  /**
   * T-470: 광고가 나온 적 없는 기기면 버튼을 숨기고 뒤에서 한 번 불러 본다(화면에 아무것도 안 뜸, 기다리지 않음). 성공하면 다음 화면부터 버튼이 보임.
   * 한 번 성공한 뒤에는 예전처럼 버튼을 누른 뒤에만 불러온다
   */
  private async proven(): Promise<boolean> {
    const ads = this.platform.ads;
    if (!ads.needsProof || ads.isLoaded('rewarded')) return true;
    AdFlow.proof ??= (await this.platform.storage.getItem(PROOF_KEY).catch(() => null)) === '1';
    if (!AdFlow.proof) void this.ensureLoaded('rewarded').catch(() => false);
    return AdFlow.proof;
  }

  /** 앱을 켠 직후 한 번(기다리지 않음) */
  warmUp(): void { if (this.platform.ads.isSupported('rewarded')) void this.proven().catch(() => false); }

  /** 오늘 보상형을 더 볼 수 없는가(하루 총량, '오늘 광고 끝' 안내용) */
  async rewardedDailyCapReached(): Promise<boolean> {
    if (!this.platform.ads.isSupported('rewarded')) return false;
    const now = Date.now();
    const c = rollDay(await loadAdCounters(this.platform.storage, now), now);
    return c.rewardedShownToday >= this.rewarded.maxPerDay;
  }

  /**
   * D-066: 하루 보상형 상한에 닿았으면 안내 문구 키(ads.rewarded.dailyCapReachedKey)를 돌려준다. 같은 날 두 번째부터는 null(토스트 1회).
   * 보상형 버튼 자체는 canOffer가 false라 숨겨진다.
   */
  async dailyCapNoticeKey(): Promise<string | null> {
    const key = this.rewarded.dailyCapReachedKey;
    if (!key || !this.platform.ads.isSupported('rewarded')) return null;
    const now = Date.now();
    const c = rollDay(await loadAdCounters(this.platform.storage, now), now);
    if (c.rewardedShownToday < this.rewarded.maxPerDay || capNoticeDate === c.countersDate) return null;
    capNoticeDate = c.countersDate;
    return key;
  }

  /**
   * T-175 광고 제거 권리자의 '바로 이어하기'(D-138·D-146 Q6 A): 광고 없이, 이어하기 자리의 하루 한도(maxPerDay)를 광고 이어하기와 함께 씀.
   * 광고가 아니므로 보상형 하루 총량(12회)에는 넣지 않고, 광고 지원 여부와도 무관
   */
  async canFreeContinue(): Promise<boolean> {
    const p = this.rewarded.placements['continue'];
    if (!p) return false;
    const now = Date.now();
    const c = rollDay(await loadAdCounters(this.platform.storage, now), now);
    return (c.rewardedByPlacementToday['continue'] ?? 0) < p.maxPerDay;
  }

  /** D-305: 이 기기에 보상형 광고가 안 나오는 동안인가(ads.json continue.freeWhenNoAds가 켜졌을 때만 true) */
  async freeBecauseNoAds(): Promise<boolean> {
    if (this.rewarded.placements['continue']?.freeWhenNoAds !== true) return false;
    return !this.platform.ads.isSupported('rewarded') || !(await this.proven());
  }

  async recordFreeContinue(): Promise<void> {
    const now = Date.now();
    const c = rollDay(await loadAdCounters(this.platform.storage, now), now);
    await saveAdCounters(this.platform.storage, { ...c, rewardedByPlacementToday: { ...c.rewardedByPlacementToday, continue: (c.rewardedByPlacementToday['continue'] ?? 0) + 1 } });
  }

  /** 보상형 노출(사용자가 버튼을 누른 뒤). 보상 수령 시에만 'rewarded' */
  async showRewarded(placementId: string): Promise<RewardedOutcome> {
    if (!(await this.canOffer(placementId))) return 'unavailable';
    const ads = this.platform.ads;
    if (!(await this.ensureLoaded('rewarded'))) return 'unavailable';
    const r = await ads.show('rewarded');
    if (r.status === 'rewarded') {
      const now = Date.now();
      await saveAdCounters(this.platform.storage, onRewardedShown(await loadAdCounters(this.platform.storage, now), placementId, now));
      return 'rewarded';
    }
    return r.status === 'dismissed_without_reward' ? 'not_completed' : 'unavailable';
  }

  /**
   * T-441(replay-spec §4-3) 실패 화면이 뜰 때: 이번 판까지 넣어 전면광고 조건을 미리 계산하고, 맞으면 불러 둔다(저장·횟수 변화 없음).
   * true = 조건이 맞고 이미 불러왔음(예고를 보여 줄 수 있음)
   */
  async prepareInterstitial(rewardedWatchedThisGame: boolean, iapRemoveAds: boolean, playSec: number): Promise<boolean> {
    if (!this.platform.ads.isSupported('interstitial')) return false;
    const now = Date.now(), c = onGameFinished(await loadAdCounters(this.platform.storage, now), now, playSec);
    const d = decideInterstitial(this.interstitial, c, now, { iapRemoveAds, duringPlay: false, rewardedWatchedThisGame, sessionPlaySec: AdFlow.sessionPlaySec + Math.max(0, playSec) });
    return d.show && await this.ensureLoaded('interstitial');
  }

  /**
   * 한 판 종료 처리 + 결과 → 다음 날 전환의 전면광고. notice는 예고 표시(초) 후 resolve되는 콜백.
   * 광고 미지원 환경에서는 판정하지 않음. allow = false면 판 수·시간만 세고 광고는 내지 않음(재도전 시험판)
   */
  async afterGame(rewardedWatchedThisGame: boolean, notice: (key: string, sec: number) => Promise<void>, iapRemoveAds = false, playSec = 0, allow = true): Promise<void> {
    const now = Date.now();
    // T-237: 판 플레이 시간 누적(시간 기준 빈도용). 이번 실행 누적은 메모리(첫 진입 면제)
    AdFlow.sessionPlaySec += Math.max(0, playSec);
    let c = onGameFinished(await loadAdCounters(this.platform.storage, now), now, playSec);
    if (allow && this.platform.ads.isSupported('interstitial')) {
      const d = decideInterstitial(this.interstitial, c, now, { iapRemoveAds, duringPlay: false, rewardedWatchedThisGame, sessionPlaySec: AdFlow.sessionPlaySec });
      if (d.show) {
        // T-470: 실패 화면에서 미리 불러 둔 것을 쓴다. 아직이면 1.5초만 기다리고 광고 없이 넘어감
        const loaded = await this.ensureLoaded('interstitial', 1.5);
        if (loaded) {
          await notice(this.interstitial.noticeKey, this.interstitial.noticeSec);
          const r = await this.platform.ads.show('interstitial');
          if (r.status === 'shown') c = onInterstitialShown(c, Date.now());
        }
      } else console.info(`[ads] 전면광고 건너뜀(${d.reason})`);
    }
    await saveAdCounters(this.platform.storage, c);
  }
}
