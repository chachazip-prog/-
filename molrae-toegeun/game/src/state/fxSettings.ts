/**
 * T-339(REQ-045, D-231) 기기 저장: 진동 켬/끔(mt.fx.haptic.v1), 화면 효과 줄이기(mt.fx.reduce.v1, 기본 = 기기 '동작 줄이기'),
 * 긴장 순간 피로 카운터(mt.moments.v1). 실패해도 게임은 계속(메모리 값).
 * - 진동 래퍼 vibrate(): 설정 끔이면 호출 0, minIntervalSec(0.5초) 안 연속 진동은 버림. 플랫폼에 haptic이 없으면(mock·offline) 조용히 생략.
 *   기존 세이프·변명 진동도 이 래퍼를 지난다(D-231 설정 하나로 통일).
 */
import { getDataTables } from '../data/loader';
import { getPlatform, type StorageAdapter } from '../platform';
import { EMPTY_FATIGUE, momentsTableOf, type FatigueRec, type HapticKind } from '../content/momentsRules';

const DEF_HAPTIC_KEY = 'mt.fx.haptic.v1';
const DEF_REDUCE_KEY = 'mt.fx.reduce.v1';
const DEF_FATIGUE_KEY = 'mt.moments.v1';

let hapticOn: boolean | null = null;
let reduceOn: boolean | null = null;
let fatigue: FatigueRec | null = null;
let lastHapticMs = -1e9;
/** QA 확인용(개발): 실제로 플랫폼에 넘긴 진동 수 */
export let hapticCalls = 0;

function keys(): { h: string; r: string; f: string; defH: boolean; defR: string; gapSec: number } {
  const d = momentsTableOf(getDataTables())?.settings;
  return {
    h: d?.haptic.storageKey ?? DEF_HAPTIC_KEY, r: d?.reduceFx.storageKey ?? DEF_REDUCE_KEY, f: momentsTableOf(getDataTables())?.fatigue.storageKey ?? DEF_FATIGUE_KEY,
    defH: d?.haptic.default !== 'off', defR: d?.reduceFx.default ?? 'os', gapSec: d?.haptic.minIntervalSec ?? 0.5,
  };
}

/** 기기 '동작 줄이기'(prefers-reduced-motion) */
export function osReduceMotion(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function hapticSettingNow(): boolean { return hapticOn ?? keys().defH; }
export function reduceFxNow(): boolean {
  if (reduceOn !== null) return reduceOn;
  const m = keys().defR;
  return m === 'on' ? true : m === 'off' ? false : osReduceMotion();
}

export async function loadFxSettings(s: StorageAdapter): Promise<void> {
  const k = keys();
  try { const v = await s.getItem(k.h); if (v === 'on' || v === 'off') hapticOn = v === 'on'; } catch { /* 기본값 */ }
  try { const v = await s.getItem(k.r); if (v === 'on' || v === 'off') reduceOn = v === 'on'; } catch { /* 기본값 */ }
  await loadFatigue(s);
}

export async function saveHapticSetting(s: StorageAdapter, on: boolean): Promise<void> {
  hapticOn = on;
  try { await s.setItem(keys().h, on ? 'on' : 'off'); } catch (e) { console.warn('[fx] 진동 설정 저장 실패', e); }
}

export async function saveReduceSetting(s: StorageAdapter, on: boolean): Promise<void> {
  reduceOn = on;
  try { await s.setItem(keys().r, on ? 'on' : 'off'); } catch (e) { console.warn('[fx] 화면 효과 설정 저장 실패', e); }
}

/** 진동(설정·간격 가드). SDK에 없거나 실패하면 조용히 생략 */
export function vibrate(kind: HapticKind | null | undefined): void {
  if (!kind || !hapticSettingNow()) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastHapticMs < keys().gapSec * 1000) return;
  let p;
  try { p = getPlatform(); } catch { return; }
  if (!p.haptic) return;
  lastHapticMs = now;
  hapticCalls++;
  try { p.haptic(kind); } catch { /* 미지원 */ }
}

// ── 피로 카운터 ──

export async function loadFatigue(s: StorageAdapter): Promise<FatigueRec> {
  if (fatigue) return fatigue;
  let f: FatigueRec = { ...EMPTY_FATIGUE };
  try {
    const raw = await s.getItem(keys().f);
    if (raw) {
      const j = JSON.parse(raw) as Partial<FatigueRec>;
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
      f = { v: 1, start: n(j.start), win: n(j.win), caught: n(j.caught), hint: n(j.hint), lastStartDay: n(j.lastStartDay), caughtDay: n(j.caughtDay), caughtToday: n(j.caughtToday), star3: j.star3 === true, endlessSeen: j.endlessSeen === true };
    }
  } catch { /* 기본값 */ }
  fatigue = f;
  return f;
}

export function fatigueNow(): FatigueRec { return fatigue ?? { ...EMPTY_FATIGUE }; }

/** 피로 카운터 갱신(메모리 즉시, 저장은 뒤에서) */
export function bumpFatigue(fn: (f: FatigueRec) => FatigueRec): FatigueRec {
  fatigue = fn(fatigueNow());
  const snap = JSON.stringify(fatigue);
  try { void getPlatform().storage.setItem(keys().f, snap).catch(() => {}); } catch { /* 무시 */ }
  return fatigue;
}
