/**
 * T-271(REQ-040 1단계) 오늘의 변형 진입점 — 초기 번들에 들어가므로 가볍게 유지. 통신은 cloud/sync를 동적 import한다.
 * - 플래그(server·social·live·dailyVariants)가 하나라도 꺼져 있으면 아무것도 하지 않음 = 기본 난이도, 안내 줄 숨김.
 * - 서버 실패·시간 초과(3초)·날짜 지남·모르는 id = 그날 기본 난이도. 판 시작을 막지 않는다.
 * - 판 시작 때 메모리에 있는 id로 그 판 수치를 고정(lockAt run_start). 받은 뒤에는 다음 판부터 적용.
 * 기기 Storage 키: `live.daily` = {date, audit, bossMood} (사양 §5)
 */
import { cloud } from '../cloud';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { kstDay } from '../social/config';
import { liveDailyConfig, parseDailyIds, resolveDaily, type DailyIds, type DailyVariant, type LiveDailyConfig } from './daily';
import { raceConfig, type RaceConfig } from './raceConfig';
import type { RacePick } from './race';
import { debugParam } from '../config/debugQuery';

export const LIVE_DAILY_KEY = 'live.daily';

let cfgCache: LiveDailyConfig | null = null;
let mem: DailyIds | null = null;
let fetchedFor = '';
let fetching: Promise<DailyIds | null> | null = null;

function isMock(): boolean { try { return getPlatform().name === 'mock'; } catch { return false; } }
function devParam(name: string): string | null {
  if (!isMock() && !import.meta.env.DEV) return null; // 토스 환경에서는 무시
  return debugParam(name); // T-329: 개발·미리보기 빌드만
}

export function liveDaily(): LiveDailyConfig {
  if (cfgCache) return cfgCache;
  let t: Readonly<Record<string, unknown>> = getDataTables();
  // 로컬 mock·개발 전용: ?live=1 이면 소셜·live·dailyVariants(감사·성격) 플래그를 켠 것으로 봄(서버 주소는 ?cloud=1&cloudUrl=…)
  if (devParam('live') === '1') {
    const lv = (t['live'] ?? {}) as Record<string, Record<string, unknown>>;
    const dv = (lv['dailyVariants'] ?? {}) as Record<string, Record<string, unknown>>;
    t = {
      ...t, social: { ...(t['social'] as object), enabled: true },
      live: { ...lv, enabled: true, dailyVariants: { ...dv, enabled: true, audit: { ...dv['audit'], enabled: true }, bossMood: { ...dv['bossMood'], enabled: true } } },
    };
  }
  cfgCache = liveDailyConfig(t, cloud().on || devParam('liveDaily') !== null);
  return cfgCache;
}

/** 앱 시작 때(네트워크 없음) 받아 둔 오늘 값을 읽는다. 개발용 ?liveDaily=audit_week,stretching 은 서버 없이 오늘 값으로 씀(mock 전용) */
export async function liveStartupLocal(): Promise<void> {
  const forced = devParam('liveDaily');
  if (forced) {
    const [audit, bossMood] = forced.split(',');
    mem = parseDailyIds({ date: kstDay(Date.now()), audit: audit || 'none', bossMood: bossMood || 'plain' });
    if (mem) fetchedFor = mem.date;
    return;
  }
  if (!liveDaily().on) return;
  try {
    const raw = await getPlatform().storage.getItem(LIVE_DAILY_KEY);
    mem = raw ? parseDailyIds(JSON.parse(raw)) : null;
  } catch { mem = null; }
}

/** 서버 응답의 daily 블록을 받아 둔다(모양이 틀리면 무시). cloud/sync가 /v1/config를 받을 때마다 부른다 */
export async function acceptDaily(raw: unknown): Promise<DailyIds | null> {
  if (!liveDaily().on) return null;
  const ids = parseDailyIds(raw);
  if (!ids) return null;
  mem = ids;
  try { await getPlatform().storage.setItem(LIVE_DAILY_KEY, JSON.stringify(ids)); } catch { /* 저장 실패 무시 */ }
  return ids;
}

/** 서버 기록 삭제(옵트아웃) 뒤: 받아 둔 값 지움 → 기본 난이도 */
export async function clearDaily(): Promise<void> {
  mem = null; fetchedFor = ''; fetching = null;
  try { await getPlatform().storage.removeItem(LIVE_DAILY_KEY); } catch { /* 무시 */ }
}

/**
 * 받아 둔 date가 오늘(KST)이 아니면 오늘 한 번만 다시 받는다(타이틀·출근 준비에서 호출, 기다리지 않아도 됨).
 * 꺼짐·실패면 null.
 */
export function ensureDaily(nowMs = Date.now()): Promise<DailyIds | null> {
  if (!liveDaily().on) return Promise.resolve(null);
  const today = kstDay(nowMs);
  if (mem?.date === today) return Promise.resolve(mem);
  if (fetchedFor === today && fetching) return fetching;
  if (fetchedFor === today) return Promise.resolve(null);
  fetchedFor = today;
  fetching = import('../cloud/sync').then((m) => m.fetchDaily()).then((raw) => acceptDaily(raw))
    .then((ids) => (ids && ids.date === kstDay(Date.now()) ? ids : null)).catch(() => null);
  return fetching;
}

/** 지금(판 시작 시점) 적용할 변형. 꺼짐·없음·날짜 지남·모르는 id = null(기본 난이도) */
export function todayVariant(nowMs = Date.now()): DailyVariant | null {
  const cfg = liveDaily();
  if (!cfg.on || !mem || mem.date !== kstDay(nowMs)) return null;
  return resolveDaily(cfg, mem);
}

export interface NewsLines { readonly head: string; readonly names: string; readonly detail: string }

/**
 * 타이틀·출근 준비용 '오늘의 사무실 소식'. 변형이 없으면 null(줄 숨김). day를 주면 그 일차에 적용되지 않을 때(1~5일) null.
 * 문구는 live.* 키. 비율·확률은 표시하지 않는다(사양 §8).
 */
export function newsLines(str: { has(k: string): boolean; t(k: string): string }, day: number | null, nowMs = Date.now()): NewsLines | null {
  const dv = todayVariant(nowMs);
  if (!dv) return null;
  if (day !== null && day < dv.appliesFromDay) return null;
  const tk = (k: string | undefined) => (k && str.has(k) ? str.t(k) : '');
  const names = [tk(dv.audit?.nameKey), tk(dv.mood?.nameKey)].filter(Boolean).join(' · ');
  if (!names) return null;
  const detail = tk(dv.audit?.lineKey) || tk(dv.mood?.lineKey);
  return { head: tk(liveDaily().titleKey), names, detail };
}

// ── T-274 ①오늘의 사무실 고스트 레이스(진입점만. 통신·화면은 ./raceNet·./raceEntry 동적 import) ──

let raceCache: RaceConfig | null = null;

/** 켜짐 조건 = server && social && live && ghostRace. 로컬 mock·개발 전용 ?liveRace=1(서버 주소 필요) / ?liveRace=mock(서버 없이 화면 확인) */
export function liveRace(): RaceConfig {
  if (raceCache) return raceCache;
  let t: Readonly<Record<string, unknown>> = getDataTables();
  const force = devParam('liveRace');
  if (force === '1' || force === 'mock') {
    const lv = (t['live'] ?? {}) as Record<string, Record<string, unknown>>;
    t = { ...t, social: { ...(t['social'] as object), enabled: true }, live: { ...lv, enabled: true, ghostRace: { ...lv['ghostRace'], enabled: true } } };
  }
  raceCache = raceConfig(t, cloud().on || force === 'mock');
  return raceCache;
}

/** 레이스 판 하나(출근부 → 판). 판 시작 때 꺼냄 */
export interface RaceRun {
  readonly ymd: string;
  readonly seed: string;
  /** 직급 수치를 빌려 오는 가상 일차(16~25) */
  readonly day: number;
  readonly key: string;
  readonly pick: RacePick | null;
  /** 고스트를 못 받음(서버 실패) → 결과에 '불러올 수 없어요' 한 줄 */
  readonly unavailable: boolean;
  /** 오늘 이미 올린 내 경로(순위 계산에서 뺌) */
  readonly ownPath: string | null;
}

let armedRace: RaceRun | null = null;
export function armRaceRun(run: RaceRun | null): void { armedRace = run; }
/** 판 시작 때 꺼냄(같은 가상 일차일 때만). 꺼내면 지움 */
export function takeRaceRun(day: number): RaceRun | null {
  const r = armedRace;
  armedRace = null;
  return r && r.day === day && liveRace().on ? r : null;
}

// ── T-278 ④주간 리그(진입점만. 규칙·통신·화면은 ./league·./leagueNet·./leagueEntry 동적 import) ──

export interface LeagueFlags { readonly on: boolean; readonly unlockAfterDay: number }
let leagueCache: LeagueFlags | null = null;

/** 켜짐 조건 = server && social && live && league. 로컬 mock·개발 전용 ?liveLeague=1(서버 주소 필요) */
export function liveLeague(): LeagueFlags {
  if (leagueCache) return leagueCache;
  const t = getDataTables(), lv = (t['live'] ?? {}) as Record<string, Record<string, unknown> | boolean>;
  const lg = (lv['league'] ?? {}) as Record<string, unknown>;
  const on = devParam('liveLeague') === '1' || (cloud().on && (t['social'] as { enabled?: boolean } | undefined)?.enabled === true && lv['enabled'] === true && lg['enabled'] === true);
  const u = lg['unlockAfterDay'];
  leagueCache = { on, unlockAfterDay: typeof u === 'number' ? u : 5 };
  return leagueCache;
}

// ── T-282 ③친구 고자질 동료(진입점만. 순찰 만들기는 ./snitch 동적 import) ──

let snitchCache: { readonly on: boolean; readonly minDay: number } | null = null;
/** 켜짐 조건 = server && social && live && friendSnitch(+ 도전장 기능). 로컬 mock·개발 전용 ?liveSnitch=1 */
export function liveSnitch(): { readonly on: boolean; readonly minDay: number } {
  if (snitchCache) return snitchCache;
  const t = getDataTables(), lv = (t['live'] ?? {}) as Record<string, Record<string, unknown> | boolean>;
  const fs = (lv['friendSnitch'] ?? {}) as Record<string, unknown>;
  const on = devParam('liveSnitch') === '1' || (cloud().on && (t['social'] as { enabled?: boolean } | undefined)?.enabled === true && lv['enabled'] === true && fs['enabled'] === true);
  snitchCache = { on, minDay: typeof fs['minDay'] === 'number' ? fs['minDay'] : 8 };
  return snitchCache;
}
