/**
 * T-175 v4 기능 플래그. 기본은 데이터(T-177: 모두 enabled false = 지금 동작 그대로).
 * 로컬·미리보기(mock 플랫폼)에서만 URL로 강제할 수 있다: ?v4=1(전부, 결제 제외) 또는 ?v4=stages,items,company,helper,leaderboard
 * 결제(iap)는 ?iap=1(mock 전용). 토스 환경에서는 URL 강제를 무시한다(공유 링크 쿼리로 기능이 켜지는 일 방지).
 */
import { adsV4Config, companyNameConfig, helperConfig, itemsConfig, leaderboardConfig, stageConfig } from './config';

type Tables = Readonly<Record<string, unknown>>;

export interface V4Flags {
  readonly stages: boolean;
  readonly items: boolean;
  readonly company: boolean;
  readonly helper: boolean;
  readonly leaderboard: boolean;
  /** 소모성 아이템 결제(D-028·D-142, 기본 꺼짐) */
  readonly iapItems: boolean;
  /** 광고 제거 결제(기본 꺼짐) */
  readonly iapRemoveAds: boolean;
}

export const FLAG_NAMES = ['stages', 'items', 'company', 'helper', 'leaderboard'] as const;

export function computeV4Flags(tables: Tables, override: { v4?: string | null; iap?: string | null } | null): V4Flags {
  const base: V4Flags = {
    stages: stageConfig(tables).enabled,
    items: itemsConfig(tables).enabled,
    company: companyNameConfig(tables).enabled,
    helper: helperConfig(tables).enabled,
    leaderboard: leaderboardConfig(tables).enabled,
    iapItems: itemsConfig(tables).iap.enabled,
    iapRemoveAds: adsV4Config(tables).iapRemoveAdsEnabled,
  };
  if (!override) return base;
  const v = (override.v4 ?? '').trim();
  const all = v === '1' || v === 'all';
  const off = v === '0';
  const list = new Set(v.split(',').map((x) => x.trim()));
  const pick = (k: (typeof FLAG_NAMES)[number]): boolean => (off ? false : all || list.has(k) ? true : base[k]);
  const iap = override.iap === '1' ? true : override.iap === '0' ? false : null;
  return {
    stages: pick('stages'), items: pick('items'), company: pick('company'), helper: pick('helper'), leaderboard: pick('leaderboard'),
    iapItems: iap ?? base.iapItems, iapRemoveAds: iap ?? base.iapRemoveAds,
  };
}
