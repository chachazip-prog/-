/**
 * T-312 연출 기기 저장(Storage): 본 적 있음 비트셋(fatigue.storageKey, 기본 'cine.seen'), 연출 설정(전체/짧게/끄기), 마지막 인트로 일차(같은 날 다시 하기 = 짧은 판),
 * 마감 챙기는 날 칭호 집계(scenario crackdown.titles). 실패해도 게임은 계속(메모리 값).
 */
import type { StorageAdapter } from '../platform';
import { decodeSeen, encodeSeen, type CineSetting } from '../content/cinematics';

const SETTING_KEY = 'mt.cine.setting.v1';
const LAST_KEY = 'mt.cine.last.v1';
const CRACK_KEY = 'mt.crack.v1';

let setting: CineSetting | null = null;
let seen: Set<number> | null = null;

export function cineSettingNow(def: CineSetting): CineSetting { return setting ?? def; }

export async function loadCineSetting(s: StorageAdapter): Promise<CineSetting | null> {
  try { const v = await s.getItem(SETTING_KEY); if (v === 'full' || v === 'short' || v === 'off') setting = v; } catch { /* 기본값 */ }
  return setting;
}

export async function saveCineSetting(s: StorageAdapter, v: CineSetting): Promise<void> {
  setting = v;
  try { await s.setItem(SETTING_KEY, v); } catch (e) { console.warn('[cine] 설정 저장 실패', e); }
}

export async function loadSeen(s: StorageAdapter, key: string): Promise<Set<number>> {
  if (seen) return seen;
  try { seen = decodeSeen(await s.getItem(key)); } catch { seen = new Set(); }
  return seen;
}

export async function markSeen(s: StorageAdapter, key: string, bit: number): Promise<void> {
  const cur = await loadSeen(s, key);
  if (cur.has(bit)) return;
  cur.add(bit);
  try { await s.setItem(key, encodeSeen(cur)); } catch (e) { console.warn('[cine] 저장 실패', e); }
}

/** 마지막으로 인트로를 본 일차(같은 날 다시 하기 판별) */
export async function swapLastIntroDay(s: StorageAdapter, day: number): Promise<number | null> {
  let prev: number | null = null;
  try { const v = Number(await s.getItem(LAST_KEY)); prev = Number.isFinite(v) && v > 0 ? v : null; await s.setItem(LAST_KEY, String(day)); } catch { /* 무시 */ }
  return prev;
}

export interface CrackTally { v: 1; s3: number; together: number }

/** 마감 챙기는 날 칭호 집계(★3 횟수·함께 마감 횟수). 게임 안 표시만 */
export async function bumpCrackTally(s: StorageAdapter, stars: number, together: boolean): Promise<CrackTally> {
  let t: CrackTally = { v: 1, s3: 0, together: 0 };
  try { const raw = await s.getItem(CRACK_KEY); if (raw) { const j = JSON.parse(raw) as Partial<CrackTally>; t = { v: 1, s3: Number(j.s3) || 0, together: Number(j.together) || 0 }; } } catch { /* 기본값 */ }
  t = { v: 1, s3: t.s3 + (stars >= 3 ? 1 : 0), together: t.together + (together ? 1 : 0) };
  try { await s.setItem(CRACK_KEY, JSON.stringify(t)); } catch { /* 무시 */ }
  return t;
}
