/**
 * T-330 토스 앱 안인데 SDK 어댑터를 못 불러온 경우의 플랫폼.
 * mock처럼 광고 보상·결제·리더보드를 '성공'으로 흉내 내지 않고 모두 '사용 불가'로 둔다. 게임은 계속 플레이할 수 있고 진행은 기기 저장(localStorage)에 남는다.
 * name은 'toss' — mock 전용 디버그 경로(봇·쿼리·가상 결제)가 켜지지 않게 한다.
 */
import { MockStorage } from './mock';
import { cssSafeAreaInsets } from './safeArea';
import type { Platform } from './types';

export function createOfflineTossPlatform(): Platform {
  return {
    name: 'toss',
    storage: new MockStorage(),
    ads: {
      isSupported: () => false,
      preload: async () => false,
      isLoaded: () => false,
      show: async () => ({ status: 'unsupported' as const }),
    },
    leaderboard: {
      isSupported: () => false,
      submitScore: async () => 'unsupported' as const,
      open: async () => { /* 사용 불가 */ },
    },
    share: {
      isSupported: () => false,
      shareText: async () => false,
      createLink: async () => null,
    },
    iap: {
      isSupported: () => false,
      products: async () => [],
      purchase: async () => ({ status: 'unsupported' as const }),
      pendingOrders: async () => [],
      completeGrant: async () => false,
      completedOrRefunded: async () => null,
    },
    anonymousKey: async () => null,
    haptic: () => { /* 사용 불가 */ },
    initialUrl: () => (typeof location !== 'undefined' ? location.href : ''),
    safeAreaInsets: cssSafeAreaInsets,
  };
}
