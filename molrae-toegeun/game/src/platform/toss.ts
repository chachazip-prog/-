/**
 * @apps-in-toss/web-framework 3.10.0 어댑터.
 * API 시그니처 출처: npm 패키지 dist/index.d.ts (상세: game/docs/platform-integration.md)
 * 이 모듈은 platform/index.ts에서 동적 import로만 불러와 mock 환경 번들 진입 경로에서 분리한다.
 */
import { Device, Environment, File as TossFile, Game, IAP, SafeArea, Share, Storage, User, loadFullScreenAd, showFullScreenAd } from '@apps-in-toss/web-framework';
import { cssSafeAreaInsets } from './safeArea';
import { GRANT_TIMEOUT_MS, withTimeout } from './iapTimeout';
import type {
  SafeAreaInsets, AdKind, AdResult, AdUnitConfig, AdsAdapter, IapAdapter, IapOrderRef, IapProduct, IapPurchaseResult,
  LeaderboardAdapter, LeaderboardSubmitResult, Platform, ShareAdapter, StorageAdapter,
} from './types';

/**
 * 딥링크 앱 이름(apps-in-toss.config.ts appName과 같아야 함). 콘솔 등록 전 임시값 [추측]
 * 공유 링크 경로 형식 'intoss://{appName}/?inv=…'는 SDK 문서(Share.createLink: path는 intoss://로 시작) 기준 [확인: d.ts 주석]
 */
const APP_NAME = 'molrae-toegeun';

class TossStorage implements StorageAdapter {
  getItem(key: string) { return Storage.getItem(key); }
  setItem(key: string, value: string) { return Storage.setItem(key, value); }
  removeItem(key: string) { return Storage.removeItem(key); }
}

/**
 * 전면·보상형 모두 loadFullScreenAd/showFullScreenAd(adGroupId)로 처리.
 * 보상 지급 판단은 show 이벤트 'userEarnedReward' 수신 여부로 한다.
 * (추측: 타입 정의상 같은 API에 보상 이벤트가 포함되어 있어 그렇게 해석. 공식 문서로 재확인 필요)
 */
class TossAds implements AdsAdapter {
  private loaded = new Set<AdKind>();
  constructor(private readonly units: AdUnitConfig) {}

  readonly needsProof = true;

  isSupported(kind?: AdKind) {
    if (kind ? !this.units[kind] : !this.units.rewarded && !this.units.interstitial) return false;
    try { return loadFullScreenAd.isSupported() && showFullScreenAd.isSupported(); } catch { return false; }
  }
  isLoaded(kind: AdKind) { return this.loaded.has(kind); }

  preload(kind: AdKind): Promise<boolean> {
    const adGroupId = this.units[kind];
    if (!adGroupId || !this.isSupported()) return Promise.resolve(false);
    return new Promise((resolve) => {
      let unsubscribe: (() => void) | undefined;
      unsubscribe = loadFullScreenAd({
        options: { adGroupId },
        onEvent: (e) => {
          if (e.type === 'loaded') { this.loaded.add(kind); unsubscribe?.(); resolve(true); }
        },
        onError: () => { unsubscribe?.(); resolve(false); },
      });
    });
  }

  show(kind: AdKind): Promise<AdResult> {
    const adGroupId = this.units[kind];
    if (!this.isSupported()) return Promise.resolve({ status: 'unsupported' });
    if (!adGroupId || !this.loaded.has(kind)) return Promise.resolve({ status: 'not_loaded' });
    this.loaded.delete(kind);
    return new Promise((resolve) => {
      let reward: { unitType: string; unitAmount: number } | undefined;
      let unsubscribe: (() => void) | undefined;
      const done = (r: AdResult) => { unsubscribe?.(); resolve(r); };
      unsubscribe = showFullScreenAd({
        options: { adGroupId },
        onEvent: (e) => {
          if (e.type === 'userEarnedReward') reward = e.data;
          else if (e.type === 'failedToShow') done({ status: 'failed', reason: 'failedToShow' });
          else if (e.type === 'dismissed') {
            if (kind === 'rewarded') done(reward ? { status: 'rewarded', ...reward } : { status: 'dismissed_without_reward' });
            else done({ status: 'shown' });
          }
        },
        onError: (err) => done({ status: 'failed', reason: err instanceof Error ? err.message : String(err) }),
      });
    });
  }
}

class TossLeaderboard implements LeaderboardAdapter {
  isSupported() {
    try { return Game.setLeaderboardScore.isSupported(); } catch { return false; }
  }
  async submitScore(score: number): Promise<LeaderboardSubmitResult> {
    if (!this.isSupported()) return 'unsupported';
    try {
      // SDK 요구: 실수형 숫자의 문자열
      const res = await Game.setLeaderboardScore({ score: String(score) });
      if (!res) return 'unsupported'; // 토스앱 최소 버전 미만
      switch (res.statusCode) {
        case 'SUCCESS': return 'success';
        case 'LEADERBOARD_NOT_FOUND': return 'leaderboard_not_found';
        case 'PROFILE_NOT_FOUND': return 'profile_not_found';
        case 'UNPARSABLE_SCORE': return 'unparsable_score';
      }
    } catch {
      return 'failed';
    }
  }
  async open() {
    if (Game.openLeaderboard.isSupported()) await Game.openLeaderboard();
  }
}

class TossShare implements ShareAdapter {
  async saveImage(base64: string, fileName: string) {
    // File.saveBase64: 토스앱 Android 5.218.0·iOS 5.216.0 이상(d.ts 주석)
    try { if (!TossFile.saveBase64.isSupported()) return 'none' as const; await TossFile.saveBase64({ data: base64, fileName, mimeType: 'image/png' }); return 'saved' as const; } catch { return 'failed' as const; }
  }
  isSupported() { return true; }
  async shareText(message: string) {
    try { await Share.sendMessage({ message }); return true; } catch { return false; }
  }
  async createLink(pathAndQuery: string) {
    try { return await Share.createLink({ path: `intoss://${APP_NAME}/${pathAndQuery.replace(/^\//, '')}` }); } catch { return null; }
  }
}

/**
 * SDK 3.10 IAP 어댑터(D-142). 결제 기능 플래그가 꺼져 있으면 게임 코드가 부르지 않는다.
 * - purchase: createOneTimePurchaseOrder → processProductGrant(orderId) 안에서 지급(25초 제한) → success 이벤트
 * - pendingOrders/completeGrant: 앱 시작 때 미지급 주문 재지급
 * [추정] createOneTimePurchaseOrder의 success 이벤트는 processProductGrant가 true를 돌려준 뒤 온다고 가정(d.ts 주석 기준). 실기기 확인 필요
 */
class TossIap implements IapAdapter {
  isSupported() {
    try { return IAP.createOneTimePurchaseOrder.isSupported() && IAP.getProductItemList.isSupported(); } catch { return false; }
  }
  async products(): Promise<IapProduct[]> {
    try {
      const r = await IAP.getProductItemList();
      return (r?.products ?? []).map((p) => ({
        sku: p.sku, displayName: p.displayName, displayAmount: p.displayAmount,
        type: p.type === 'CONSUMABLE' || p.type === 'NON_CONSUMABLE' ? p.type : 'OTHER',
      }));
    } catch { return []; }
  }
  purchase(sku: string, grant: (orderId: string) => Promise<boolean>): Promise<IapPurchaseResult> {
    if (!this.isSupported()) return Promise.resolve({ status: 'unsupported' });
    return new Promise((resolve) => {
      let cleanup: (() => void) | undefined;
      let settled = false;
      const done = (r: IapPurchaseResult) => { if (settled) return; settled = true; try { cleanup?.(); } catch { /* noop */ } resolve(r); };
      try {
        cleanup = IAP.createOneTimePurchaseOrder({
          options: { sku, processProductGrant: ({ orderId }) => withTimeout(grant(orderId), GRANT_TIMEOUT_MS) },
          onEvent: (e) => { if (e.type === 'success') done({ status: 'success', orderId: e.data.orderId }); },
          onError: (err) => done({ status: 'failed', reason: err instanceof Error ? err.message : String(err) }),
        });
      } catch (err) { done({ status: 'failed', reason: err instanceof Error ? err.message : String(err) }); }
    });
  }
  async pendingOrders(): Promise<IapOrderRef[]> {
    try {
      if (!IAP.getPendingOrders.isSupported()) return [];
      const r = await IAP.getPendingOrders();
      return (r?.orders ?? []).map((o) => ({ orderId: o.orderId, sku: o.sku }));
    } catch { return []; }
  }
  async completeGrant(orderId: string) {
    try { return IAP.completeProductGrant.isSupported() ? await IAP.completeProductGrant({ params: { orderId } }) : false; } catch { return false; }
  }
  async completedOrRefunded() {
    try {
      if (!IAP.getCompletedOrRefundedOrders.isSupported()) return null;
      const out: { orderId: string; sku: string; status: 'COMPLETED' | 'REFUNDED' }[] = [];
      let key: string | null | undefined = null;
      for (let page = 0; page < 20; page++) {
        const r: Awaited<ReturnType<typeof IAP.getCompletedOrRefundedOrders>> = await IAP.getCompletedOrRefundedOrders(key ? { key } : undefined);
        for (const o of r?.orders ?? []) out.push({ orderId: o.orderId, sku: o.sku, status: o.status });
        if (!r?.hasNext || !r.nextKey) break;
        key = r.nextKey;
      }
      return out;
    } catch { return null; }
  }
}

export function createTossPlatform(units: AdUnitConfig): Platform {
  return {
    name: 'toss',
    storage: new TossStorage(),
    ads: new TossAds(units),
    leaderboard: new TossLeaderboard(),
    share: new TossShare(),
    iap: new TossIap(),
    // T-199 F2 세이프 진동. SDK 3.10 Device.triggerHaptic(generateHapticFeedback는 deprecated). [확인 필요] 실기기 체감·설정 연동
    anonymousKey: async () => {
      // [확인-타입] User.getAnonymousKey(5.232.0+): 미지원이면 throw. hash는 게임별로 다름 [검색]
      try {
        if (!User.getAnonymousKey.isSupported()) return null;
        const r = await User.getAnonymousKey();
        return r && r.type === 'HASH' && typeof r.hash === 'string' && r.hash ? r.hash : null;
      } catch { return null; }
    },
    // T-339: SDK에 triggerHaptic이 있을 때만(없으면 조용히 생략). 설정·간격 가드는 state/fxSettings.vibrate
    haptic: (type) => { try { const d = Device as unknown as { triggerHaptic?: (o: { type: string }) => Promise<unknown> }; if (typeof d?.triggerHaptic !== 'function') return; void d.triggerHaptic({ type }).catch(() => {}); } catch { /* 미지원 */ } },
    // 딥링크 쿼리(?inv=…) 읽기. [확인 필요] 샌드박스 intoss-private:// 스킴으로 쿼리가 웹뷰 location까지 전달되는지 실측 전 → 둘 다 본다
    initialUrl: () => {
      try { const u = Environment.initialURL; if (u) return u; } catch { /* 미지원 */ }
      return typeof location !== 'undefined' ? location.href : '';
    },
    // SDK 3.10 SafeArea.get()(getSafeAreaInsets는 deprecated). [추측] 값 단위를 CSS px로 가정 — 실기기 확인 필요. 실패하면 CSS env
    safeAreaInsets: (): SafeAreaInsets => {
      try { const v = SafeArea.get(); if (v && typeof v.bottom === 'number') return { top: v.top, bottom: v.bottom, left: v.left, right: v.right }; } catch { /* 미지원 */ }
      return cssSafeAreaInsets();
    },
  };
}
