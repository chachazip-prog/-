/**
 * 무료 한도 보호(D-182: 초과 시 요금 대신 기능 중지).
 * 1차 안전장치: Cloudflare 계정을 Workers Free 플랜으로 두면 한도 초과 요청은 실패(1027)하고 요금이 생기지 않는다(README).
 * 2차(여기): D1 하루 쓰기 예산. 초과하면 쓰기 기능을 503 paused로 멈추고, 클라이언트는 다음 날까지 서버를 쉬게 둔다.
 */
import { num, type Env } from './env';
import { HttpError } from './http';

export const dayOf = (nowSec: number): string => new Date(nowSec * 1000).toISOString().slice(0, 10);

/** 쓰기 1회 예약. 예산 초과면 503. 예산 확인도 쓰기 1회라 예산 값은 D1 무료 쓰기 한도의 절반 이하로 둔다 */
export async function spendWrite(env: Env, nowSec: number): Promise<void> {
  const budget = num(env.DAILY_WRITE_BUDGET, 40000);
  const r = await env.DB.prepare(
    'INSERT INTO usage(day, writes) VALUES(?1, 1) ON CONFLICT(day) DO UPDATE SET writes = writes + 1 WHERE writes < ?2',
  ).bind(dayOf(nowSec), budget).run();
  if (r.meta.changes === 0) throw new HttpError(503, 'paused');
}

export function checkPaused(env: Env): void {
  if (env.PAUSED === '1') throw new HttpError(503, 'paused');
}
