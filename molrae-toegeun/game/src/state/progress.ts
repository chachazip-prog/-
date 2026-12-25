/**
 * 진행·광고 카운터·v4 저장(앱인토스 Storage 어댑터, 로컬은 mock). 실패해도 게임은 계속(메모리 값 사용).
 *
 * T-175 저장 구조 v2(features-v4 §11): 키를 나눠 진행 기록이 깨져도 가방·권리가 같이 사라지지 않게 한다.
 * - mt.progress.v2   진행(별·해금·커리어 점수·월급·본 안내·설정). 처음 읽을 때 v2가 없으면 mt.progress.v1을 복사해 만든다
 * - mt.progress.v1   지우지 않고 저장 때마다 같은 내용(v1 필드)을 함께 써 둔다(되돌리기 대비)
 * - mt.profile.v1    회사 이름(기기에만, D-136)
 * - mt.inventory.v1  아이템 가방
 * - mt.entitlements.v1 광고 제거 권리
 * - mt.helpers.v1    받은 동료 코드(데이터 helper.invite.storagePath)
 */
import { freshCounters, localDate, type AdCounters } from '../ads/interstitialPolicy';
import type { StorageAdapter } from '../platform';
import { normalizeProgress, toV1, type ProgressV2 } from '../meta/career';
import { normalizeInventory, type InventoryV1 } from '../meta/inventory';
import { freshHelpers, normalizeHelpers, type HelpersStore } from '../meta/invite';
import { notifyCloud } from '../cloud';

/** 하위 호환 이름: 기존 코드의 Progress = v2 */
export type Progress = ProgressV2;

const PROGRESS_V1 = 'mt.progress.v1';
const PROGRESS_V2 = 'mt.progress.v2';
const ADS_KEY = 'mt.adCounters.v1';
const PROFILE_KEY = 'mt.profile.v1';
const INVENTORY_KEY = 'mt.inventory.v1';
const ENTITLEMENTS_KEY = 'mt.entitlements.v1';

async function readJson(s: StorageAdapter, key: string): Promise<unknown> {
  const raw = await s.getItem(key);
  return raw ? JSON.parse(raw) as unknown : null;
}

/** T-429 지금까지 열린 가장 높은 일차(진화 외형 기준, 표시 전용). 진행을 읽거나 쓸 때마다 갱신 → 판 씬이 동기로 읽음 */
let reached = 1;
export function reachedDay(): number { return reached; }

export async function loadProgress(s: StorageAdapter): Promise<Progress> {
  const p = await readProgress(s);
  reached = p.unlockedDay;
  return p;
}

async function readProgress(s: StorageAdapter): Promise<Progress> {
  try {
    const v2 = await readJson(s, PROGRESS_V2);
    if (v2) return normalizeProgress(v2);
    // v1 → v2 이전: 별·해금·월급·본 안내·소리·조작 위치 복사, 새 기록은 빈 값. v1 키는 남김
    const v1 = await readJson(s, PROGRESS_V1);
    const p = normalizeProgress(v1);
    if (v1) await s.setItem(PROGRESS_V2, JSON.stringify(p));
    return p;
  } catch (e) { console.warn('[progress] 읽기 실패', e); }
  return normalizeProgress(null);
}

export async function saveProgress(s: StorageAdapter, p: Progress): Promise<void> {
  reached = p.unlockedDay;
  try {
    await s.setItem(PROGRESS_V2, JSON.stringify({ ...p, v: 2 }));
    await s.setItem(PROGRESS_V1, JSON.stringify(toV1(p)));
  } catch (e) { console.warn('[progress] 저장 실패', e); }
  notifyCloud({ kind: 'progress' }); // T-216: 서버 저장이 꺼져 있으면 아무것도 안 함
}

/** (구) 하루 결과 반영: 다음 날 해금 = ★1 이상. v4 경로는 meta/career.applyDayResultV2 */
export function applyDayResult(p: Progress, day: number, stars: number): Progress {
  const best = Math.max(p.bestStars[String(day)] ?? 0, stars);
  return {
    ...p,
    unlockedDay: stars >= 1 ? Math.max(p.unlockedDay, day + 1) : p.unlockedDay,
    bestStars: { ...p.bestStars, [String(day)]: best },
  };
}

export async function loadAdCounters(s: StorageAdapter, nowMs: number): Promise<AdCounters> {
  try {
    const raw = await s.getItem(ADS_KEY);
    if (raw) return { ...freshCounters(nowMs), ...(JSON.parse(raw) as Partial<AdCounters>) };
  } catch (e) { console.warn('[ads] 카운터 읽기 실패', e); }
  const c = freshCounters(nowMs);
  await saveAdCounters(s, c);
  return c;
}

export async function saveAdCounters(s: StorageAdapter, c: AdCounters): Promise<void> {
  try { await s.setItem(ADS_KEY, JSON.stringify(c)); } catch (e) { console.warn('[ads] 카운터 저장 실패', e); }
}

// ── 회사 이름(기기 Storage만, D-136) ─────────────────────────

export interface Profile {
  v: 1;
  /** 없으면 기본 이름(문구 company.default) */
  companyName?: string;
  companyNameSetAt?: number;
  /** 입사 축하 화면(1일차 결과 직후)을 이미 보여 줬는가(건너뛰기 포함) */
  companyAsked?: boolean;
}

export async function loadProfile(s: StorageAdapter): Promise<Profile> {
  try {
    const r = await readJson(s, PROFILE_KEY) as Record<string, unknown> | null;
    if (r && typeof r === 'object') {
      const p: Profile = { v: 1 };
      if (typeof r['companyName'] === 'string' && r['companyName']) p.companyName = r['companyName'];
      if (typeof r['companyNameSetAt'] === 'number') p.companyNameSetAt = r['companyNameSetAt'];
      if (r['companyAsked'] === true) p.companyAsked = true;
      return p;
    }
  } catch { console.warn('[profile] 읽기 실패'); }
  return { v: 1 };
}

export async function saveProfile(s: StorageAdapter, p: Profile): Promise<void> {
  // 회사 이름 값은 로그에 찍지 않는다(D-136)
  try { await s.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { console.warn('[profile] 저장 실패'); }
}

// ── 아이템 가방 ─────────────────────────────────────────

export async function loadInventory(s: StorageAdapter, nowMs = Date.now()): Promise<InventoryV1> {
  const today = localDate(nowMs);
  try { return normalizeInventory(await readJson(s, INVENTORY_KEY), today); } catch { console.warn('[inventory] 읽기 실패'); }
  return normalizeInventory(null, today);
}

export async function saveInventory(s: StorageAdapter, inv: InventoryV1): Promise<void> {
  try { await s.setItem(INVENTORY_KEY, JSON.stringify(inv)); } catch { console.warn('[inventory] 저장 실패'); }
}

/** 가방 읽기 → 변경 → 저장(한 번에). 변경 함수가 같은 객체를 돌려주면 저장 생략 */
export async function updateInventory(s: StorageAdapter, fn: (inv: InventoryV1) => InventoryV1): Promise<InventoryV1> {
  const cur = await loadInventory(s);
  const next = fn(cur);
  if (next !== cur) await saveInventory(s, next);
  return next;
}

// ── 광고 제거 권리 ──────────────────────────────────────

export interface Entitlements { v: 1; removeAds: boolean; checkedAt: number; orderId?: string }

export async function loadEntitlements(s: StorageAdapter): Promise<Entitlements> {
  try {
    const r = await readJson(s, ENTITLEMENTS_KEY) as Record<string, unknown> | null;
    if (r && typeof r === 'object') return { v: 1, removeAds: r['removeAds'] === true, checkedAt: typeof r['checkedAt'] === 'number' ? r['checkedAt'] : 0, ...(typeof r['orderId'] === 'string' ? { orderId: r['orderId'] } : {}) };
  } catch { console.warn('[entitlements] 읽기 실패'); }
  return { v: 1, removeAds: false, checkedAt: 0 };
}

export async function saveEntitlements(s: StorageAdapter, e: Entitlements): Promise<void> {
  try { await s.setItem(ENTITLEMENTS_KEY, JSON.stringify(e)); } catch { console.warn('[entitlements] 저장 실패'); }
}

// ── 받은 동료 ──────────────────────────────────────────

export async function loadHelpers(s: StorageAdapter, key: string): Promise<HelpersStore> {
  try { return normalizeHelpers(await readJson(s, key)); } catch { console.warn('[helpers] 읽기 실패'); }
  return freshHelpers();
}

export async function saveHelpers(s: StorageAdapter, key: string, h: HelpersStore): Promise<void> {
  try { await s.setItem(key, JSON.stringify(h)); } catch { console.warn('[helpers] 저장 실패'); }
}

// ── T-199 칭호 모음(F5, 기기 Storage). 진행 기록과 키를 나눠 서로 깨지지 않게 함 ──

const TITLES_KEY = 'mt.titles.v1';

/** 지금까지 받은 칭호 id(받은 순서) */
export async function loadTitles(s: StorageAdapter): Promise<string[]> { return loadIds(s, TITLES_KEY) as Promise<string[]>; }

/** 오늘 받은 칭호를 더해 저장. 반환: 이번에 처음 받은 id */
export async function addTitles(s: StorageAdapter, ids: readonly string[]): Promise<string[]> { return addIds(s, TITLES_KEY, ids) as Promise<string[]>; }

/** T-418 기기 로컬 id 모음({ v: 1, [f]: [...] }). 칭호·관찰 일지·소문·도장 공용 */
export async function loadIds(s: StorageAdapter, key: string, f = 'ids'): Promise<(string | number)[]> {
  try {
    const v = (await readJson(s, key) as Record<string, unknown> | null)?.[f];
    if (Array.isArray(v)) return v.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number');
  } catch { /* 무시 */ }
  return [];
}

/** 더해 저장. 반환: 이번에 처음 들어간 것 */
export async function addIds(s: StorageAdapter, key: string, ids: readonly (string | number)[], f = 'ids'): Promise<(string | number)[]> {
  const have = await loadIds(s, key, f);
  const fresh = ids.filter((id) => !have.includes(id));
  if (fresh.length > 0) try { await s.setItem(key, JSON.stringify({ v: 1, [f]: [...have, ...fresh] })); } catch { /* 무시 */ }
  return fresh;
}
