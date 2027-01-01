import { cssSafeAreaInsets } from './safeArea';
import { getDataTables } from '../data/loader';
import type { AdKind, AdResult, AdsAdapter, IapAdapter, IapOrderRef, IapProduct, IapPurchaseResult, LeaderboardAdapter, Platform, ShareAdapter, StorageAdapter } from './types';
import { GRANT_TIMEOUT_MS, withTimeout } from './iapTimeout';
import { debugParam } from '../config/debugQuery';

const PREFIX = 'mt-mock:';

export class MockStorage implements StorageAdapter {
  private mem = new Map<string, string>();
  private ls(): Storage | null {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
  }
  async getItem(key: string) { return this.ls()?.getItem(PREFIX + key) ?? this.mem.get(key) ?? null; }
  async setItem(key: string, value: string) {
    this.mem.set(key, value);
    try { this.ls()?.setItem(PREFIX + key, value); } catch { /* 저장 불가 환경은 메모리만 */ }
  }
  async removeItem(key: string) {
    this.mem.delete(key);
    try { this.ls()?.removeItem(PREFIX + key); } catch { /* noop */ }
  }
}

class MockAds implements AdsAdapter {
  private loaded = new Set<AdKind>();
  constructor(private readonly supported: boolean, private readonly outcome: 'reward' | 'dismiss' | 'fail' | 'nofill' = 'reward') { this.needsProof = outcome === 'nofill'; }
  readonly needsProof: boolean;
  isSupported() { return this.supported; }
  async preload(kind: AdKind) {
    if (!this.supported || this.outcome === 'nofill') return false;
    this.loaded.add(kind);
    return true;
  }
  isLoaded(kind: AdKind) { return this.loaded.has(kind); }
  async show(kind: AdKind): Promise<AdResult> {
    if (!this.supported) return { status: 'unsupported' };
    if (!this.loaded.delete(kind)) return { status: 'not_loaded' };
    console.info(`[mock ads] ${kind} 광고 노출(가상, 결과 ${this.outcome})`);
    if (this.outcome === 'fail') return { status: 'failed', reason: 'mock' };
    if (kind === 'rewarded' && this.outcome === 'dismiss') return { status: 'dismissed_without_reward' };
    return kind === 'rewarded' ? { status: 'rewarded', unitType: 'mock', unitAmount: 1 } : { status: 'shown' };
  }
}

class MockLeaderboard implements LeaderboardAdapter {
  isSupported() { return true; }
  async submitScore(score: number) {
    console.info(`[mock leaderboard] 점수 제출: ${score}`);
    return 'success' as const;
  }
  async open() { console.info('[mock leaderboard] 리더보드 열기(가상)'); }
}

class MockShare implements ShareAdapter {
  async saveImage(base64: string, fileName: string) {
    try {
      const a = document.createElement('a');
      a.href = `data:image/png;base64,${base64}`; a.download = fileName; a.click();
      return 'started' as const;
    } catch { return 'failed' as const; }
  }
  isSupported() { return true; }
  async shareText(message: string) {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.share) {
      try { await nav.share({ text: message }); return true; } catch { return false; }
    }
    console.info(`[mock share] ${message}`);
    return true;
  }
  async createLink(pathAndQuery: string) {
    // 로컬: 같은 페이지 URL에 쿼리를 붙인 링크(받는 쪽 흐름을 브라우저에서 바로 시험)
    if (typeof location === 'undefined') return `intoss://molrae-toegeun/${pathAndQuery}`;
    return `${location.origin}${location.pathname}${pathAndQuery}`;
  }
}

/**
 * 가상 결제(로컬·QA). 상품은 데이터(items.json iap.products, ads.json iap.remove_ads)에서 만들고 금액 문자열은 '(가상)' 표시.
 * URL ?iapResult=fail(주문 실패) | pending(결제 뒤 지급 전에 앱이 꺼진 상황: 미지급 주문으로 남김) | refund(완료 주문을 환불 상태로 보고)
 */
class MockIap implements IapAdapter {
  private seq = Date.now() % 100000;
  constructor(private readonly store: MockStorage, private readonly mode: string | null) {}
  isSupported() { return true; }
  async products(): Promise<IapProduct[]> {
    const t = getDataTables() as Record<string, unknown>;
    const items = (t['items'] ?? {}) as { iap?: { products?: { sku?: string; priceKrw?: number; nameKey?: string }[] } };
    const ra = ((t['ads'] as { iap?: { remove_ads?: { sku?: string; priceKrw?: number } } } | undefined)?.iap?.remove_ads) ?? {};
    const amt = (n?: number) => `${(n ?? 0).toLocaleString('ko-KR')}원(가상)`;
    const out: IapProduct[] = (items.iap?.products ?? []).filter((p) => typeof p.sku === 'string')
      .map((p) => ({ sku: p.sku!, displayName: p.sku!, displayAmount: amt(p.priceKrw), type: 'CONSUMABLE' as const }));
    out.push({ sku: ra.sku ?? 'remove_ads', displayName: 'remove_ads', displayAmount: amt(ra.priceKrw), type: 'NON_CONSUMABLE' });
    return out;
  }
  private async list(key: string): Promise<IapOrderRef[]> { try { return JSON.parse((await this.store.getItem(key)) ?? '[]') as IapOrderRef[]; } catch { return []; } }
  private async put(key: string, v: IapOrderRef[]) { await this.store.setItem(key, JSON.stringify(v)); }
  async purchase(sku: string, grant: (orderId: string) => Promise<boolean>): Promise<IapPurchaseResult> {
    if (this.mode === 'fail') return { status: 'failed', reason: 'mock' };
    const orderId = `mock-${++this.seq}`;
    const ref = { orderId, sku };
    await this.put('iap.pending', [...await this.list('iap.pending'), ref]);
    if (this.mode === 'pending') return { status: 'failed', reason: 'mock_app_closed_before_grant' };
    const ok = await withTimeout(grant(orderId), GRANT_TIMEOUT_MS);
    if (!ok) return { status: 'failed', reason: 'grant_failed' };
    await this.completeGrant(orderId);
    return { status: 'success', orderId };
  }
  pendingOrders() { return this.list('iap.pending'); }
  async completeGrant(orderId: string) {
    const p = await this.list('iap.pending');
    const hit = p.find((x) => x.orderId === orderId);
    await this.put('iap.pending', p.filter((x) => x.orderId !== orderId));
    if (hit) await this.put('iap.done', [...await this.list('iap.done'), hit]);
    return true;
  }
  async completedOrRefunded() {
    const done = await this.list('iap.done');
    return done.map((o) => ({ ...o, status: this.mode === 'refund' ? 'REFUNDED' as const : 'COMPLETED' as const }));
  }
}

export interface MockOptions {
  /** 광고 미지원 기기 시뮬레이션: URL에 ?ads=off */
  adsSupported?: boolean;
  /** 가상 광고 결과(QA): URL ?adResult=dismiss(중도 종료) | fail(노출 실패) | nofill(불러올 광고 없음, 출시 직후). 기본 reward */
  adResult?: 'reward' | 'dismiss' | 'fail' | 'nofill';
  /** 가상 결제 결과(QA): URL ?iapResult=fail | pending | refund */
  iapResult?: string | null;
}

export function createMockPlatform(opts: MockOptions = {}): Platform {
  const storage = new MockStorage();
  return {
    name: 'mock',
    storage,
    iap: new MockIap(storage, opts.iapResult ?? null),
    initialUrl: () => (typeof location !== 'undefined' ? location.href : ''),
    ads: new MockAds(opts.adsSupported ?? true, opts.adResult ?? 'reward'),
    leaderboard: new MockLeaderboard(),
    share: new MockShare(),
    safeAreaInsets: cssSafeAreaInsets,
    haptic: () => { /* 로컬: 진동 없음 */ },
    // T-216 로컬 서버 테스트용 가짜 익명 키(기기 저장). ?anonKey=… 로 다른 사용자 흉내
    anonymousKey: async () => {
      const forced = debugParam('anonKey');
      if (forced) return forced;
      let k = await storage.getItem('mt.mock.anonKey');
      if (!k) { k = `mock-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; await storage.setItem('mt.mock.anonKey', k); }
      return k;
    },
  };
}
