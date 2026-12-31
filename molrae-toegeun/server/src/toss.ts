/**
 * 토스 파트너 API(서버 → 앱인토스 서버, mTLS). 인증서가 없으면 MODE=mock으로 모의 응답.
 * 경로·응답 모양은 [추정]: 검색 요약 기준(공식 문서 직접 열람 불가, 2026-12-08)
 * - 익명 키 검증: POST /api-partner/v1/apps-in-toss/users/anon-key/verify, 헤더 x-anon-key → true/false [검색]
 * - 주문 상태 조회: 경로 미확인 → TOSS_ORDER_STATUS_PATH 환경 변수로 넣는다 [추정]
 * 실제 연동 전에 응답 예시로 parse* 함수를 맞출 것(README 오너 할 일 참고).
 */
import { isMock, type Env } from './env';
import { HttpError } from './http';

export type OrderStatus = 'COMPLETED' | 'REFUNDED' | 'PENDING' | 'NOT_FOUND';

export interface TossApi {
  verifyAnonKey(anonKey: string): Promise<boolean>;
  orderStatus(orderId: string): Promise<{ status: OrderStatus; sku: string | null }>;
}

const DEFAULT_BASE = 'https://apps-in-toss-api.toss.im';
const DEFAULT_VERIFY = '/api-partner/v1/apps-in-toss/users/anon-key/verify';

/** 응답에서 true/false 찾기: true | {success:true} | {result:true} | {success:{valid:true}} [추정] */
export function parseVerify(body: unknown): boolean {
  if (body === true) return true;
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  for (const k of ['success', 'result', 'valid', 'verified']) {
    const v = b[k];
    if (v === true) return true;
    if (v && typeof v === 'object' && parseVerify(v)) return true;
  }
  return false;
}

export function parseOrder(body: unknown): { status: OrderStatus; sku: string | null } {
  const b = (body && typeof body === 'object' ? ((body as Record<string, unknown>)['success'] ?? body) : {}) as Record<string, unknown>;
  const raw = String(b['status'] ?? b['orderStatus'] ?? '').toUpperCase();
  const status: OrderStatus = raw === 'COMPLETED' || raw === 'PURCHASED' ? 'COMPLETED' : raw === 'REFUNDED' ? 'REFUNDED' : raw === 'PENDING' ? 'PENDING' : 'NOT_FOUND';
  const sku = typeof b['sku'] === 'string' ? b['sku'] : typeof b['productId'] === 'string' ? b['productId'] : null;
  return { status, sku };
}

/** 모의: 키 모양만 보고 통과, 주문은 'mock-' 또는 'order-'로 시작하면 완료(sku는 클라이언트 값 사용) */
export function mockToss(): TossApi {
  return {
    async verifyAnonKey(k) { return /^[A-Za-z0-9+/=_-]{8,256}$/.test(k); },
    async orderStatus(id) { return /^(mock|order)-/.test(id) ? { status: 'COMPLETED', sku: null } : { status: 'NOT_FOUND', sku: null }; },
  };
}

export function realToss(env: Env): TossApi {
  const f = env.TOSS_MTLS;
  const base = env.TOSS_API_BASE || DEFAULT_BASE;
  const call = async (path: string, init: RequestInit): Promise<unknown> => {
    if (!f) throw new HttpError(503, 'mtls_missing');
    const r = await f.fetch(base + path, init);
    if (r.status === 404) return {};
    if (!r.ok) throw new HttpError(502, 'toss_api_error');
    return r.json() as Promise<unknown>;
  };
  return {
    async verifyAnonKey(k) {
      return parseVerify(await call(env.TOSS_ANON_VERIFY_PATH || DEFAULT_VERIFY, { method: 'POST', headers: { 'x-anon-key': k } }));
    },
    async orderStatus(id) {
      const path = env.TOSS_ORDER_STATUS_PATH;
      if (!path) throw new HttpError(503, 'order_api_unset');
      return parseOrder(await call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: id }) }));
    },
  };
}

export const tossFor = (env: Env): TossApi => (isMock(env) ? mockToss() : realToss(env));
