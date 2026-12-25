/**
 * T-260(A-08) 광고 로드 실패 재시도 간격 — 순수 함수(헤드리스 검사용).
 * 로드 실패(오류·시간 초과)가 이어지면 그 종류 광고는 간격 동안 제안하지 않는다(버튼 숨김). 성공하면 초기화.
 * 간격 = min(maxSec, baseSec × 2^(연속 실패 − 1)). 자동 재시도는 하지 않음(다음 화면 진입 때 다시 판단).
 * 데이터: ads.json `loadRetry` {baseSec, maxSec, timeoutSec}(T-264). 아래 기본값은 데이터가 없거나 잘못됐을 때만 쓰는 안전값.
 */

export interface LoadRetryRules { readonly baseSec: number; readonly maxSec: number; readonly timeoutSec: number }
export interface LoadRetryState { readonly fails: number; readonly nextAt: number }

const DEFAULTS: LoadRetryRules = { baseSec: 30, maxSec: 300, timeoutSec: 8 };
const pos = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);

export function parseLoadRetry(ads: Readonly<Record<string, unknown>>): LoadRetryRules {
  const r = (ads['loadRetry'] ?? {}) as Record<string, unknown>;
  const baseSec = pos(r['baseSec'], DEFAULTS.baseSec);
  return { baseSec, maxSec: Math.max(baseSec, pos(r['maxSec'], DEFAULTS.maxSec)), timeoutSec: pos(r['timeoutSec'], DEFAULTS.timeoutSec) };
}

export const freshRetry: LoadRetryState = { fails: 0, nextAt: 0 };

export const canTryLoad = (s: LoadRetryState, nowMs: number): boolean => nowMs >= s.nextAt;

export function onLoadResult(rules: LoadRetryRules, s: LoadRetryState, ok: boolean, nowMs: number): LoadRetryState {
  if (ok) return freshRetry;
  const fails = s.fails + 1;
  const waitSec = Math.min(rules.maxSec, rules.baseSec * 2 ** Math.min(16, fails - 1));
  return { fails, nextAt: nowMs + waitSec * 1000 };
}

/** SDK 콜백이 오지 않는 경우 대비: timeoutSec 안에 끝나지 않으면 실패로 봄 */
export function withLoadTimeout(p: Promise<boolean>, timeoutSec: number): Promise<boolean> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), timeoutSec * 1000);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(false); });
  });
}
