/**
 * T-175 앱 시작·판 밖 서비스: 결제 지급/복원(D-142), 동료 초대 링크 읽기(D-143), 커리어 점수 제출(D-146 Q2).
 * 결제는 기능 플래그(iapItems·iapRemoveAds)가 켜졌을 때만 동작한다(D-028, 기본 꺼짐).
 */
import { getPlatform } from '../platform';
import { decodeInvite, invitePayloadFromUrl, acceptInvite, type AcceptResult, type HelperCode } from '../meta/invite';
import { grantOrder, revokeOrder } from '../meta/inventory';
import type { ItemId } from '../core/day/items';
import { careerNeedsSubmit } from '../meta/career';
import { loadEntitlements, loadHelpers, loadInventory, loadProgress, saveEntitlements, saveHelpers, saveInventory, saveProgress } from './progress';
import { v4 } from './v4';
import { cloud, notifyCloud } from '../cloud';

/** 상품 → 지급 내용(소모성). 광고 제거는 null */
function grantsOf(sku: string): Partial<Record<ItemId, number>> | null {
  return v4().items.iap.products.find((p) => p.sku === sku)?.grants ?? null;
}

/** 주문 지급(processProductGrant 안에서 호출). Storage에 쓰고 true. 중복 주문이면 이미 지급된 것으로 true */
export async function grantOrderNow(orderId: string, sku: string): Promise<boolean> {
  const s = getPlatform().storage;
  try {
    if (sku === v4().ads.removeAdsSku) {
      await saveEntitlements(s, { v: 1, removeAds: true, checkedAt: Date.now(), orderId });
      return true;
    }
    const g = grantsOf(sku);
    if (!g) return false;
    const inv = await loadInventory(s);
    const r = grantOrder(inv, v4().items, orderId, g);
    if (!r.already) await saveInventory(s, r.inv);
    notifyCloud({ kind: 'order', orderId, sku }); // T-216: 서버 주문 기록(기다리지 않음, 멱등)
    return true;
  } catch { return false; }
}

/** 앱 시작: 결제됐지만 지급되지 않은 주문 재지급 → 완료 알림. 광고 제거 권리 복원·환불 회수 */
export async function startupIap(): Promise<void> {
  const f = v4().flags;
  if (!f.iapItems && !f.iapRemoveAds) return;
  const p = getPlatform();
  if (!p.iap.isSupported()) return;
  for (const o of await p.iap.pendingOrders()) {
    if (await grantOrderNow(o.orderId, o.sku)) await p.iap.completeGrant(o.orderId);
  }
  await restorePurchases(false);
}

/** 구매 복원(설정 '구매 복원' 버튼 + 앱 시작). 광고 제거: 완료 주문이 있으면 켬, 환불이면 끔. 소모성 환불은 남은 수량에서 회수 */
export async function restorePurchases(userInitiated: boolean): Promise<boolean> {
  const p = getPlatform();
  const list = await p.iap.completedOrRefunded();
  if (!list) return false;
  const s = p.storage;
  const ra = list.filter((o) => o.sku === v4().ads.removeAdsSku);
  if (ra.length > 0 || userInitiated) {
    const latest = ra[ra.length - 1];
    const on = !!latest && latest.status === 'COMPLETED';
    await saveEntitlements(s, { v: 1, removeAds: on, checkedAt: Date.now(), ...(latest ? { orderId: latest.orderId } : {}) });
  }
  let inv = await loadInventory(s);
  const before = inv;
  for (const o of list) {
    if (o.status !== 'REFUNDED') continue;
    const g = grantsOf(o.sku);
    if (g) inv = revokeOrder(inv, o.orderId, g);
  }
  if (inv !== before) await saveInventory(s, inv);
  return true;
}

export async function removeAdsEntitled(): Promise<boolean> {
  if (!v4().flags.iapRemoveAds) return false;
  return (await loadEntitlements(getPlatform().storage)).removeAds;
}

// ── 동료 초대 링크(받는 쪽) ───────────────────────────────

export interface InviteIntake { readonly result: AcceptResult; readonly code: HelperCode | null; readonly dropped: boolean }

let intakeDone: InviteIntake | null = null;

/** 앱 시작 때 한 번: 진입 URL의 ?inv= 코드를 검사해 받은 동료로 저장. 숫자 코드 외에는 조용히 무시 */
export async function intakeInviteLink(): Promise<InviteIntake | null> {
  if (intakeDone) return intakeDone;
  const h = v4().helper;
  if (!v4().flags.helper) return null;
  const payload = invitePayloadFromUrl(h, getPlatform().initialUrl());
  if (!payload) return null;
  const code = decodeInvite(h, payload);
  const s = getPlatform().storage;
  const store = await loadHelpers(s, h.invite.storageKey);
  const r = acceptInvite(store, h, code);
  if (r.result === 'added') await saveHelpers(s, h.invite.storageKey, r.store);
  // T-216 양방향: 링크에 숫자 토큰이 있으면 서버에 짝 기록(내가 보낸 적 있는 코드 중 마지막 것을 함께). 꺼져 있으면 아무것도 안 함
  const token = new URLSearchParams((getPlatform().initialUrl().split('?')[1] ?? '').split('#')[0]).get(cloud().inviteTokenParam);
  if (token && /^\d{10}$/.test(token) && (r.result === 'added' || r.result === 'duplicate')) {
    const own = (r.result === 'added' ? r.store : store).own;
    const mine = own[own.length - 1] ?? null;
    notifyCloud({ kind: 'inviteAccept', token, code: mine });
  }
  intakeDone = { result: r.result, code, dropped: r.dropped };
  return intakeDone;
}

/** 결과 화면 한 번 보여 준 뒤 지움(같은 실행에서 토스트 반복 방지) */
export function consumeInviteIntake(): InviteIntake | null {
  const r = intakeDone;
  intakeDone = r ? { ...r, result: 'duplicate' } : null;
  return r && r.result === 'added' ? r : null;
}

// ── 커리어 점수 제출(D-146 Q2, rules.leaderboard) ─────────────

/** 커리어 점수가 마지막 제출값보다 클 때만 제출. 성공하면 제출값 저장, 실패하면 다음 결과 화면에서 다시 */
export async function submitCareerIfNeeded(): Promise<void> {
  const p = getPlatform();
  if (!p.leaderboard.isSupported()) return;
  const prog = await loadProgress(p.storage);
  if (!careerNeedsSubmit(prog)) return;
  const score = prog.careerScore;
  const r = await p.leaderboard.submitScore(score);
  if (r !== 'success') return;
  const now = await loadProgress(p.storage);
  if (score > now.careerScoreSubmitted) await saveProgress(p.storage, { ...now, careerScoreSubmitted: score });
}
