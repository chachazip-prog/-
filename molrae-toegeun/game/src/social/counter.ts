/**
 * T-242 전국 칼퇴 카운터 — 기기 쪽 묶음 전송 규칙(순수 함수).
 * 하루 호출 횟수 제한은 기기에서만 센다(PM 결정: 서버에는 사용자별 횟수 기록을 남기지 않음).
 */
import { kstDay, type SocialConfig } from './config';

/** caught = T-271 감사(②) 계산용 오늘 적발 판 수(기록 판만, 체험·레이스 제외). 감사 꺼짐이면 항상 0 */
export interface CounterPending { day: string; pending: number; calls: number; lastAt: number; votes: number[]; caught?: number }

export const freshPending = (nowMs: number): CounterPending => ({ day: kstDay(nowMs), pending: 0, calls: 0, lastAt: 0, votes: [] });

/** 날이 바뀌면 못 보낸 값·횟수를 버림(지난날 소급 없음) */
export function rollDay(p: CounterPending | null, nowMs: number): CounterPending {
  if (!p || p.day !== kstDay(nowMs)) return freshPending(nowMs);
  return { day: p.day, pending: Math.max(0, Math.floor(p.pending)), ...(p.caught ? { caught: Math.max(0, Math.floor(p.caught)) } : {}), calls: Math.max(0, Math.floor(p.calls)), lastAt: p.lastAt || 0, votes: Array.isArray(p.votes) ? p.votes.filter(Number.isInteger).slice(0, 20) : [] };
}

export function parsePending(raw: string | null, nowMs: number): CounterPending {
  try { return rollDay(raw ? JSON.parse(raw) as CounterPending : null, nowMs); } catch { return freshPending(nowMs); }
}

/** 지금 보낼 수 있는가: 15분 간격·하루 4번 */
export function canSync(c: SocialConfig['counter'], p: CounterPending, nowMs: number): boolean {
  return p.calls < c.maxCallsPerDay && nowMs - p.lastAt >= c.minIntervalSec * 1000;
}

/** 이번 호출에 실을 값(상한 maxAddPerCall, 남는 값은 다음 호출) */
export function batchOf(c: SocialConfig['counter'], p: CounterPending): { add: number; caught: number; votes: number[] } {
  return { add: Math.min(p.pending, c.maxAddPerCall), caught: Math.min(p.caught ?? 0, c.maxAddPerCall), votes: p.votes.slice(0, 10) };
}

export function afterSync(p: CounterPending, sent: { add: number; caught?: number; votes: number[] }, nowMs: number, ok: boolean): CounterPending {
  if (!ok) return { ...p, lastAt: nowMs };
  const caught = Math.max(0, (p.caught ?? 0) - (sent.caught ?? 0));
  return { ...p, pending: Math.max(0, p.pending - sent.add), ...(p.caught !== undefined ? { caught } : {}), votes: p.votes.filter((v) => !sent.votes.includes(v)), calls: p.calls + 1, lastAt: nowMs };
}
