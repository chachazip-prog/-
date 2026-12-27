/**
 * T-457(D-296) 오늘의 사무실: 날짜마다 모두 같은 층·같은 팀장. 서버 없음, 보상·별·월급·랭킹·연속 기록 없음(내 기록과 공유 글만).
 * 저장: mt.today.v1 = 오늘 것만(날이 바뀌면 새로 시작)
 */
import { buildDayContent, type Tables } from '../content/buildDay';
import { todayDeckOf, todayDef, todayTables } from '../content/hideDay';
import type { PlayerVariant } from '../content/gender';
import type { DayContent } from '../core';
import { getDataTables } from '../data/loader';
import type { StorageAdapter } from '../platform';
import { kstDay } from '../social/config';
import { MARKS, type TodayLog } from './todayLog';

export { addTry, mdOf, todayShare, type TodayLog } from './todayLog';

export interface TodayRun { readonly ymd: string; readonly day: number; readonly habit: string; readonly seed: string }
const KEY = 'mt.today.v1';

export function todayRunOf(nowMs = Date.now()): TodayRun | null {
  const d = todayDef(getDataTables());
  if (!d) return null;
  const ymd = kstDay(nowMs), { deck } = todayDeckOf(d, ymd);
  return { ymd, day: d.day, habit: deck.habit, seed: `today-${ymd}` };
}
export const todayOpen = (unlockedDay: number): boolean => { const d = todayDef(getDataTables()); return !!d && unlockedDay > d.openAfterDay; };

let armed: TodayRun | null = null;
export function armTodayRun(r: TodayRun | null): void { armed = r; }
/** 판 시작 때 한 번 꺼냄 */
export function takeTodayRun(day: number): TodayRun | null { const r = armed; armed = null; return r && r.day === day ? r : null; }

export function todayContent(run: TodayRun, pv: PlayerVariant | null): DayContent {
  const T = getDataTables(), d = todayDef(T)!, w: string[] = [];
  return buildDayContent(todayTables(T, d, todayDeckOf(d, run.ymd).deck) as Tables, run.day, w, { playerVariant: pv });
}

export async function loadToday(s: StorageAdapter, ymd: string): Promise<TodayLog> {
  const none: TodayLog = { ymd, marks: '', tries: 0, firstTry: 0, best: 0 };
  try {
    const x = JSON.parse((await s.getItem(KEY)) ?? 'null') as TodayLog | null;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
    return x && x.ymd === ymd ? { ymd, marks: String(x.marks ?? '').replace(/[^ox]/g, '').slice(0, MARKS), tries: n(x.tries), firstTry: n(x.firstTry), best: n(x.best) } : none;
  } catch { return none; }
}
export async function saveToday(s: StorageAdapter, l: TodayLog): Promise<void> { try { await s.setItem(KEY, JSON.stringify(l)); } catch { /* 저장 실패는 무시 */ } }
