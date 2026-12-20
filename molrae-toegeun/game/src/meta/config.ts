/**
 * T-175 v4 기능 설정 읽기(data-schema §13 초안 필드). 순수 함수 — tables(game/data/*.json)를 인자로 받아 헤드리스(QA)에서도 쓴다.
 * T-177이 데이터를 넣는 중이라 필드가 없을 수 있다 → 아래 DEFAULTS(기획서 features-v4 + 결정 D-135~D-146 값)로 동작한다.
 * 데이터에 값이 있으면 항상 데이터가 우선. 기능 플래그(enabled false)가 데이터에 있으면 그 기능을 끈다.
 */
import type { CloakRules, ItemBoostOp, ItemId } from '../core/day/items';
import { ITEM_IDS, parseItemBoost } from '../core/day/items';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
export const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);

/**
 * 데이터가 없을 때 쓰는 기획 기본값(design/features-v4.md, pm/decisions.md D-135~D-146).
 * 수치를 코드에 박는 것이 아니라 '데이터 미도착 시 안전망'이다. T-177 데이터가 들어오면 그 값이 덮어쓴다.
 */
export const V4_DEFAULTS = {
  stages: { successMinStars: 2, selectUnlockAfterDay: 2, promotionRecheckOnReplay: true, endlessPageSize: 15 },
  items: {
    unlockDay: 6, perGamePerType: 1, inventoryMaxPerType: 30, adGrantPerDay: 3, starterGift: { day: 6, each: 1 },
    missionMul: 1.5, moveMul: 1.25,
    cloak: { durationSec: 15, consumeTriggerCount: true, cancelPendingTell: true, endWarnSec: 2 },
  },
  /** 미션별 itemBoost(data-schema §13-3 표). 데이터 어느 미션에도 itemBoost가 없을 때만 쓴다 */
  itemBoost: {
    coffee: [{ param: 'pourRatePerSec', op: 'mul', belowBandOnly: true }],
    window: [{ param: 'pourRatePerSec', op: 'mul', belowBandOnly: true }],
    restroom: [{ param: 'insideRestSec', op: 'div' }],
    nap: [{ param: 'fatigueRecoverPerSec', op: 'mul' }],
    shopping: [{ param: 'cartFillPerSec', op: 'mul' }],
    bank: [{ param: 'cartFillPerSec', op: 'mul' }],
    snack: [{ param: 'bitesRequired', op: 'ceilDiv' }],
    chat: [{ param: 'bitesRequired', op: 'ceilDiv' }],
    parcel: [{ param: 'pickupSec', op: 'div' }],
    print: [{ param: 'secPerPage', op: 'div' }],
    cafe: [{ param: 'orderSec', op: 'div' }],
  } as Record<string, ItemBoostOp[]>,
  company: { minLen: 1, maxLen: 8, defaultName: '눈치상사', suggest: ['눈치상사', '칼퇴물산', '정시상회'] },
  helper: { enabled: true, unlockDay: 6, perGameMax: 1, perRealDayMax: 2, appearAtRatio: [0.35, 0.6] as [number, number], arriveTellSec: 1.5, slackPointsMul: 0.5, distractSec: 8 },
  /** 화면 밖 화살표 선행 = 전조 0.4 + 유예 0.12(features-v4 §4-4) */
  contactLeadGraceSec: 0.12,
} as const;

// ── 스테이지(REQ-018·019, D-146 Q1) ─────────────────────────────

export interface RankSpan { readonly id: string; readonly order: number; readonly from: number; readonly to: number | null; readonly starsToPromote: number | null; readonly nameKey: string }

export function rankSpans(tables: Tables): RankSpan[] {
  const out: RankSpan[] = [];
  for (const r of arr(obj(tables['ranks'])['ranks']).map(obj)) {
    const dr = arr(r['dayRange']);
    const from = num(dr[0], NaN);
    if (!Number.isFinite(from)) continue;
    const to = typeof dr[1] === 'number' ? dr[1] : null;
    out.push({
      id: str(r['id'], ''), order: num(r['order'], out.length + 1), from, to,
      starsToPromote: typeof r['starsToPromote'] === 'number' ? r['starsToPromote'] : null, nameKey: str(r['nameKey'], `rank.${str(r['id'], '')}.name`),
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

export interface StageConfig {
  /** 기능 플래그(days.stages.enabled). false면 출근부·HUD 일차·승진 관문 없음(지금 동작) */
  readonly enabled: boolean;
  /** 승진 구간 전체 일수(= max(dayRange[1])) */
  readonly careerTotalDays: number;
  /** 엔드리스 시작일(끝이 null인 직급의 시작일). 없으면 careerTotalDays + 1 */
  readonly endlessFromDay: number;
  readonly successMinStars: number;
  readonly selectUnlockAfterDay: number;
  readonly promotionRecheckOnReplay: boolean;
  readonly endlessPageSize: number;
  readonly ranks: readonly RankSpan[];
}

export function stageConfig(tables: Tables): StageConfig {
  const st = obj(obj(tables['days'])['stages']);
  const ranks = rankSpans(tables);
  const ends = ranks.map((r) => r.to).filter((x): x is number => x !== null);
  const computed = ends.length > 0 ? Math.max(...ends) : 64;
  const endless = ranks.find((r) => r.to === null)?.from ?? computed + 1;
  const D = V4_DEFAULTS.stages;
  return {
    enabled: st['enabled'] === true,
    // 검사기와 같은 원칙: 데이터에서 계산한 값이 기준(적힌 값은 일치 확인용) → 계산값 사용
    careerTotalDays: computed, endlessFromDay: endless,
    successMinStars: num(st['successMinStars'], D.successMinStars),
    selectUnlockAfterDay: num(st['selectUnlockAfterDay'], D.selectUnlockAfterDay),
    promotionRecheckOnReplay: st['promotionRecheckOnReplay'] !== false,
    endlessPageSize: Math.max(5, num(st['endlessPageSize'], D.endlessPageSize)),
    ranks,
  };
}

export function rankOfDay(cfg: StageConfig, day: number): RankSpan | undefined {
  return cfg.ranks.find((r) => day >= r.from && (r.to === null || day <= r.to)) ?? cfg.ranks[cfg.ranks.length - 1];
}

// ── 아이템(REQ-021~023, D-135·D-144·D-145·D-146) ───────────────

export interface ItemDef { readonly id: ItemId; readonly nameKey: string; readonly descKey: string; readonly iconSprite: string; readonly iconSpriteLarge: string }

export interface IapProductDef { readonly sku: string; readonly grants: Partial<Record<ItemId, number>>; readonly nameKey: string }

export interface ItemsConfig {
  /** 기능 플래그(items.json enabled). 없거나 false면 끔(지금 동작) */
  readonly enabled: boolean;
  readonly unlockDay: number;
  /** 하루 사용 한도. D-144: 없음(null). 데이터에 양수가 있으면 따름 */
  readonly dailyUseCap: number | null;
  readonly perGamePerType: number;
  readonly inventoryMaxPerType: number;
  /** 광고로 받기: 종류별 하루 횟수(D-141) */
  readonly adGrantPerDay: number;
  readonly grantedOrderIdsKeep: number;
  readonly starterGift: { readonly day: number; readonly each: number } | null;
  readonly rememberLastLoadout: boolean;
  readonly missionMul: number;
  readonly moveMul: number;
  readonly cloak: CloakRules;
  readonly items: readonly ItemDef[];
  /** 소모성 상품(D-145: 종류별 낱개 3개). 결제 기능 플래그 */
  readonly iap: { readonly enabled: boolean; readonly products: readonly IapProductDef[] };
}

export function itemsConfig(tables: Tables): ItemsConfig {
  const t = obj(tables['items']);
  const lim = obj(t['limits']);
  const D = V4_DEFAULTS.items;
  const defs = arr(t['items']).map(obj);
  const byId = (id: ItemId) => defs.find((d) => d['id'] === id) ?? {};
  const eff = (id: ItemId) => obj(obj(byId(id))['effect']);
  const ce = eff('cloak');
  const sg = lim['starterGiftOnce'];
  const iap = obj(t['iap']);
  const products: IapProductDef[] = arr(iap['products']).map(obj).filter((p) => typeof p['sku'] === 'string').map((p) => {
    const g = obj(p['grants']);
    const grants: Partial<Record<ItemId, number>> = {};
    for (const id of ITEM_IDS) if (typeof g[id] === 'number' && (g[id] as number) > 0) grants[id] = Math.floor(g[id] as number);
    return { sku: p['sku'] as string, grants, nameKey: str(p['nameKey'], p['sku'] as string) };
  });
  return {
    enabled: t['enabled'] === true,
    unlockDay: num(lim['unlockDay'], D.unlockDay),
    dailyUseCap: typeof lim['dailyUseCap'] === 'number' && lim['dailyUseCap'] > 0 ? lim['dailyUseCap'] : null,
    perGamePerType: Math.max(1, num(lim['perGamePerType'], D.perGamePerType)),
    inventoryMaxPerType: Math.max(1, num(lim['inventoryMaxPerType'], D.inventoryMaxPerType)),
    adGrantPerDay: Math.max(0, num(lim['adGrantPerTypePerDay'], num(lim['adGrantPerDay'], D.adGrantPerDay))),
    starterGift: sg === null || sg === false ? null : { day: num(obj(sg)['day'], D.starterGift.day), each: num(obj(sg)['each'], D.starterGift.each) },
    rememberLastLoadout: lim['rememberLastLoadout'] !== false,
    grantedOrderIdsKeep: Math.max(10, num(iap['grantedOrderIdsKeep'], 50)),
    missionMul: num(eff('mission_boost')['mul'], D.missionMul),
    moveMul: num(eff('move_boost')['mul'], D.moveMul),
    cloak: {
      durationSec: num(ce['durationSec'], D.cloak.durationSec),
      consumeTriggerCount: ce['consumeTriggerCount'] !== false,
      cancelPendingTell: ce['cancelPendingTell'] !== false,
      endWarnSec: num(ce['endWarnSec'], D.cloak.endWarnSec),
    },
    items: ITEM_IDS.map((id) => {
      const d = byId(id);
      return {
        id, nameKey: str(d['nameKey'], `item.${id}.name`), descKey: str(d['descKey'], `item.${id}.desc`),
        iconSprite: str(d['iconSprite'], `icon_item_${id}`), iconSpriteLarge: str(d['iconSpriteLarge'], `icon_item_${id}_l`),
      };
    }),
    iap: {
      // D-028·D-142: 사업자 확정 전 꺼 둠. 데이터에 명시적으로 true일 때만 켬
      enabled: iap['enabledUntilBusinessApproved'] === true || iap['enabled'] === true,
      products: products.length > 0 ? products : ITEM_IDS.map((id) => ({ sku: `item_${id}_3`, grants: { [id]: 3 }, nameKey: `shop.${id}_3` })),
    },
  };
}

/**
 * 미션별 itemBoost 찾기: 미션 원본(e) → events.json 같은 id → 기본표(데이터 어디에도 itemBoost가 없을 때만).
 * '목록이 없는 미션은 효과 없음'이 원칙이므로 데이터가 하나라도 itemBoost를 갖기 시작하면 기본표는 쓰지 않는다.
 */
export function itemBoostFor(tables: Tables, missionId: string, raw: O | undefined): ItemBoostOp[] {
  const direct = parseItemBoost(raw?.['itemBoost']);
  if (direct) return direct;
  const ev = arr(obj(tables['events'])['events']).map(obj).find((e) => e['id'] === missionId);
  const fromEv = parseItemBoost(ev?.['itemBoost']);
  if (fromEv) return fromEv;
  if (anyItemBoostInData(tables)) return [];
  return [...(V4_DEFAULTS.itemBoost[missionId] ?? [])];
}

const boostCache = new WeakMap<object, boolean>();
function anyItemBoostInData(tables: Tables): boolean {
  const hit = boostCache.get(tables);
  if (hit !== undefined) return hit;
  const found = JSON.stringify([tables['events'] ?? null, tables['missions'] ?? null]).includes('"itemBoost"');
  boostCache.set(tables, found);
  return found;
}

// ── 랭킹(REQ-024, D-140·D-146 Q2) ─────────────────────────────

export interface LeaderboardConfig {
  /** 기능 플래그(rules.leaderboard.enabled). false면 지금 경로(판마다 slackPoints, 이어간 판 제외) */
  readonly enabled: boolean;
  readonly noticeKey: string;
  readonly metric: 'career_best_ranked_slack_sum';
  /** D-140: 이어하기 판도 포함(기본 false = 제외하지 않음) */
  readonly excludeContinued: boolean;
  readonly includeItemGames: boolean;
  readonly includeHelperGames: boolean;
}

export function leaderboardConfig(tables: Tables): LeaderboardConfig {
  const l = obj(obj(tables['rules'])['leaderboard']);
  return {
    enabled: l['enabled'] === true, noticeKey: str(l['noticeKey'], 'lb.include_note'),
    metric: 'career_best_ranked_slack_sum',
    // 기획 초안의 excludeContinued true(D-056)는 D-140으로 폐지(이어하기 판도 랭킹 포함). 데이터에 옛 값이 남아 있어도 결정이 우선
    excludeContinued: false,
    includeItemGames: l['includeItemGames'] !== false,
    includeHelperGames: l['includeHelperGames'] !== false,
  };
}

// ── 회사 이름(REQ-020, D-136) ─────────────────────────────────

export interface CompanyNameConfig { readonly enabled: boolean; readonly minLen: number; readonly maxLen: number; readonly defaultKey: string; readonly suggestKeys: readonly string[]; readonly askAt: string }

export function companyNameConfig(tables: Tables): CompanyNameConfig {
  const c = obj(obj(tables['rules'])['companyName']);
  const D = V4_DEFAULTS.company;
  const sk = arr(c['suggestKeys']).filter((x): x is string => typeof x === 'string');
  return {
    enabled: c['enabled'] === true,
    minLen: Math.max(1, num(c['minLen'], D.minLen)), maxLen: Math.max(1, num(c['maxLen'], D.maxLen)),
    defaultKey: str(c['defaultKey'], 'company.default'), suggestKeys: sk.length > 0 ? sk : ['company.suggest_1', 'company.suggest_2', 'company.suggest_3'],
    askAt: str(c['askAt'], 'after_day1_result'),
  };
}

// ── 도우미(REQ-025, D-143·D-146 Q11) ─────────────────────────

export type HelperEffect = 'do_mission' | 'distract_lead';

export interface HelperLook { readonly id: number; readonly variant: 'm' | 'f'; readonly spriteKey: string; readonly outfit?: string }

export interface HelperConfig {
  readonly enabled: boolean;
  readonly unlockDay: number;
  readonly perRealDayMax: number;
  readonly appearAtRatio: readonly [number, number];
  readonly arriveTellSec: number;
  readonly slackPointsMul: number;
  readonly distractSec: number;
  /** 대표님 순시 날 부를 수 없음(blockedDays ceo_visit) */
  readonly blockedOnCeoDay: boolean;
  /** 초대 링크로 받을 수 있는 외형·별명(번호 = 1부터, 범위 밖은 링크 무시) */
  readonly looks: readonly HelperLook[];
  readonly nicknameKeys: readonly string[];
  readonly invite: { readonly queryParam: string; readonly version: number; readonly receivedMax: number; readonly ownCodesKeep: number; readonly storageKey: string; readonly ignoreOwnLink: boolean };
}

export function helperConfig(tables: Tables): HelperConfig {
  const h = obj(obj(tables['rules'])['helper']);
  const fx = obj(h['effects']);
  const D = V4_DEFAULTS.helper;
  const ar = arr(h['appearAtRatio']);
  const inv = obj(h['invite']);
  const looks: HelperLook[] = arr(h['looks']).map(obj).filter((l) => typeof l['id'] === 'number').map((l) => ({
    id: l['id'] as number, variant: l['variant'] === 'm' ? 'm' : 'f', spriteKey: str(l['spriteKey'], l['variant'] === 'm' ? 'helper_m' : 'helper_f'),
    ...(typeof l['outfit'] === 'string' ? { outfit: l['outfit'] } : {}),
  }));
  const nicks = arr(h['nicknameKeys']).filter((x): x is string => typeof x === 'string');
  return {
    enabled: h['enabled'] === true,
    unlockDay: num(h['unlockDay'], D.unlockDay),
    perRealDayMax: Math.max(0, num(h['perRealDayMax'], D.perRealDayMax)),
    appearAtRatio: [num(ar[0], D.appearAtRatio[0]), num(ar[1], D.appearAtRatio[1])],
    arriveTellSec: num(h['arriveTellSec'], D.arriveTellSec),
    slackPointsMul: num(obj(fx['do_mission'])['slackPointsMul'], D.slackPointsMul),
    distractSec: num(obj(fx['distract_lead'])['durationSec'], D.distractSec),
    blockedOnCeoDay: arr(h['blockedDays']).includes('ceo_visit') || h['blockedDays'] === undefined,
    looks: looks.length > 0 ? looks : [{ id: 1, variant: 'f', spriteKey: 'helper_f' }, { id: 2, variant: 'm', spriteKey: 'helper_m' }],
    nicknameKeys: nicks.length > 0 ? nicks : Array.from({ length: 20 }, (_, i) => `helper.nick.${String(i + 1).padStart(2, '0')}`),
    invite: {
      queryParam: str(inv['queryParam'], 'inv'), version: num(inv['version'], 1), receivedMax: Math.max(1, num(inv['receivedMax'], 5)),
      ownCodesKeep: Math.max(1, num(inv['ownCodesKeep'], 10)), storageKey: str(inv['storagePath'], 'mt.helpers.v1'), ignoreOwnLink: inv['ignoreOwnLink'] !== false,
    },
  };
}

// ── 광고 v4(REQ-026·027, D-138·D-139·D-141) ───────────────────

export interface AdsV4Config {
  /** 광고 제거 권리가 없애는 것(D-138: 전면 + 이어하기 광고) */
  readonly removeAdsRemovesContinueAd: boolean;
  readonly removeAdsSku: string;
  readonly iapRemoveAdsEnabled: boolean;
}

export function adsV4Config(tables: Tables): AdsV4Config {
  const ra = obj(obj(obj(tables['ads'])['iap'])['remove_ads']);
  return {
    // D-138은 오너 결정이므로 데이터가 옛 값(removes ['interstitial'])이어도 이어하기 광고 제거를 적용
    removeAdsRemovesContinueAd: true,
    removeAdsSku: str(ra['sku'], 'remove_ads'),
    iapRemoveAdsEnabled: ra['enabledUntilBusinessApproved'] === true,
  };
}
