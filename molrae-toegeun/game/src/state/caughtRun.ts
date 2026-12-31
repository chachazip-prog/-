/**
 * T-441 같은 일차 연속 들킴 횟수(기기 로컬 'mt.caughtrun.v1' = { day, n }). rules.assist(3연속 뒤 의심 상승 완화)용.
 * 들키지 않고 끝내거나 다른 일차를 시작하면 0. 이어하기를 포기하고 끝난 판만 셈. 실패해도 게임은 계속(메모리 값)
 */
import type { StorageAdapter } from '../platform';

const KEY = 'mt.caughtrun.v1';
let run = { day: 0, n: 0 };
let store: StorageAdapter | null = null;

export async function loadCaughtRun(s: StorageAdapter): Promise<void> {
  store = s;
  try {
    const o = JSON.parse((await s.getItem(KEY)) ?? 'null') as { day?: unknown; n?: unknown } | null;
    if (o && typeof o.day === 'number' && typeof o.n === 'number' && o.n >= 0) run = { day: o.day, n: Math.floor(o.n) };
  } catch { /* 기본값 */ }
}

function set(day: number, n: number): void {
  if (run.day === day && run.n === n) return;
  run = { day, n };
  if (store) void store.setItem(KEY, JSON.stringify(run)).catch(() => undefined);
}

/** 판 시작: 이 일차의 연속 들킴 수(다른 일차였으면 0으로) */
export function beginCaughtRun(day: number): number { if (run.day !== day) set(day, 0); return run.n; }
/** 판 끝(한 판에 한 번) */
export function endCaughtRun(day: number, caught: boolean): void { set(day, caught ? (run.day === day ? run.n : 0) + 1 : 0); }
