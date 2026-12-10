/**
 * T-175 v4 실행 컨텍스트: 데이터 설정 + 기능 플래그(로컬 mock에서만 URL 강제 허용) 캐시, 회사 이름 표시값.
 * 씬 전용(Phaser·플랫폼 의존). 판정 로직은 meta/*·core/*의 순수 함수에 있다.
 */
import { getDataTables } from '../data/loader';
import { getStrings } from '../content';
import { getPlatform } from '../platform';
import {
  adsV4Config, companyNameConfig, helperConfig, itemsConfig, leaderboardConfig, stageConfig,
  type AdsV4Config, type CompanyNameConfig, type HelperConfig, type ItemsConfig, type LeaderboardConfig, type StageConfig,
} from '../meta/config';
import { computeV4Flags, type V4Flags } from '../meta/flags';
import { loadProfile } from './progress';

export interface V4 {
  readonly flags: V4Flags;
  readonly stages: StageConfig;
  readonly items: ItemsConfig;
  readonly company: CompanyNameConfig;
  readonly helper: HelperConfig;
  readonly leaderboard: LeaderboardConfig;
  readonly ads: AdsV4Config;
}

let cached: V4 | null = null;

function urlParam(name: string): string | null {
  try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get(name); } catch { return null; }
}

export function v4(): V4 {
  if (cached) return cached;
  const t = getDataTables();
  let mock = true;
  try { mock = getPlatform().name === 'mock'; } catch { /* 플랫폼 초기화 전 = 개발 */ }
  const override = mock || import.meta.env.DEV ? { v4: urlParam('v4'), iap: urlParam('iap') } : null;
  cached = {
    flags: computeV4Flags(t, override),
    stages: stageConfig(t), items: itemsConfig(t), company: companyNameConfig(t), helper: helperConfig(t),
    leaderboard: leaderboardConfig(t), ads: adsV4Config(t),
  };
  if (import.meta.env.DEV) console.info(`[v4] 기능 플래그 ${JSON.stringify(cached.flags)}`);
  return cached;
}

/** 회사 이름 표시값(기능 꺼짐·미설정이면 기본 이름). 값은 화면 표시에만 쓰고 외부로 보내지 않는다(D-136) */
let companyCache: string | null = null;
export function companyNameNow(): string {
  const str = getStrings();
  return companyCache ?? (str.has(v4().company.defaultKey) ? str.t(v4().company.defaultKey) : '');
}

export async function refreshCompanyName(): Promise<string> {
  const p = await loadProfile(getPlatform().storage);
  companyCache = v4().flags.company && p.companyName ? p.companyName : null;
  return companyNameNow();
}

export function setCompanyNameCache(name: string | null): void { companyCache = name; }
