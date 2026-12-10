/**
 * 소모성 아이템 주문 기록(멱등). 지급 자체는 클라이언트가 processProductGrant 안에서 로컬로 먼저 한다(30초 규칙, 로컬 우선).
 * 서버는 '이 계정이 산 주문' 목록을 보관해, 새 기기·앱 재설치 때 클라우드 저장본에 빠진 주문을 다시 지급하게 한다.
 * - 같은 주문 id는 한 번만 기록(PRIMARY KEY). 다른 계정이 같은 주문을 가져가려 하면 409
 * - 주문 상태는 토스 파트너 API로 확인(mTLS). 인증서가 없으면 MODE=mock 모의 확인
 */
import { spendWrite } from '../budget';
import type { Env } from '../env';
import { HttpError, isStr } from '../http';
import type { TossApi } from '../toss';

const ID_RE = /^[A-Za-z0-9._:-]+$/;

export async function claimOrder(env: Env, toss: TossApi, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ result: 'recorded' | 'already' }> {
  const orderId = input['orderId'];
  const sku = input['sku'];
  if (!isStr(orderId, 1, 100, ID_RE) || !isStr(sku, 1, 100, ID_RE)) throw new HttpError(400, 'bad_order');
  const cur = await env.DB.prepare('SELECT user_id FROM orders WHERE order_id = ?1').bind(orderId).first<{ user_id: string | null }>();
  if (cur) {
    if (cur.user_id === userId) return { result: 'already' };
    throw new HttpError(409, 'order_owned_by_other');
  }
  const st = await toss.orderStatus(orderId);
  if (st.status !== 'COMPLETED' && st.status !== 'REFUNDED') throw new HttpError(422, 'order_not_completed');
  if (st.sku !== null && st.sku !== sku) throw new HttpError(422, 'sku_mismatch');
  await spendWrite(env, nowSec);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO orders(order_id, user_id, sku, status, claimed_at) VALUES(?1, ?2, ?3, ?4, ?5)')
    .bind(orderId, userId, sku, st.status, nowSec).run();
  if (r.meta.changes === 0) {
    const again = await env.DB.prepare('SELECT user_id FROM orders WHERE order_id = ?1').bind(orderId).first<{ user_id: string | null }>();
    if (again?.user_id !== userId) throw new HttpError(409, 'order_owned_by_other');
    return { result: 'already' };
  }
  return { result: 'recorded' };
}

export async function listOrders(env: Env, userId: string): Promise<{ orders: { orderId: string; sku: string; status: string; claimedAt: number }[] }> {
  const r = await env.DB.prepare('SELECT order_id, sku, status, claimed_at FROM orders WHERE user_id = ?1 ORDER BY claimed_at LIMIT 200')
    .bind(userId).all<{ order_id: string; sku: string; status: string; claimed_at: number }>();
  return { orders: r.results.map((o) => ({ orderId: o.order_id, sku: o.sku, status: o.status, claimedAt: o.claimed_at })) };
}
