/**
 * T-216 클라우드 저장 규칙 — 순수 함수(헤드리스 테스트 가능).
 * - 저장본 = 진행(v2) + (켜졌으면) 아이템 가방 + 칭호. 회사 이름(D-136 기기에만)·받은 동료 코드는 올리지 않는다
 * - 충돌 규칙: 진행 점수가 큰 쪽이 이긴다(점수 = 해금일 × 10억 + 커리어 점수). 같으면 그대로
 * - 이 기기가 새것(진행 없음)이면 바로 복원, 아니면 다음 실행 때 적용(판 도중 덮어쓰기 방지)
 */
import { normalizeProgress, type ProgressV2 } from '../meta/career';
import { grantOrder, normalizeInventory, revokeOrder, type InventoryV1 } from '../meta/inventory';
import type { ItemsConfig } from '../meta/config';
import type { ItemId } from '../core/day/items';

export interface CloudBody { v: 1; progress: ProgressV2; inventory?: InventoryV1; titles: string[]; savedAt: number }

const DAY_WEIGHT = 1_000_000_000;

export function progressScore(p: ProgressV2): number {
  return Math.max(1, Math.floor(p.unlockedDay)) * DAY_WEIGHT + Math.min(DAY_WEIGHT - 1, Math.max(0, Math.floor(p.careerScore)));
}

export function isFreshProgress(p: ProgressV2): boolean {
  return p.unlockedDay <= 1 && p.careerScore <= 0 && Object.keys(p.bestStars).length === 0;
}

export function buildBody(progress: ProgressV2, inventory: InventoryV1 | null, titles: readonly string[], nowMs: number): CloudBody {
  return { v: 1, progress, ...(inventory ? { inventory } : {}), titles: [...titles], savedAt: nowMs };
}

export function parseBody(raw: unknown, today: string): CloudBody | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r['v'] !== 1 || !r['progress']) return null;
  const titles = Array.isArray(r['titles']) ? r['titles'].filter((x): x is string => typeof x === 'string') : [];
  return {
    v: 1,
    progress: normalizeProgress(r['progress']),
    ...(r['inventory'] ? { inventory: normalizeInventory(r['inventory'], today) } : {}),
    titles,
    savedAt: typeof r['savedAt'] === 'number' ? r['savedAt'] : 0,
  };
}

export type SyncDecision = 'upload' | 'restore_now' | 'stage' | 'none';

export function decideSync(local: ProgressV2, remoteScore: number | null): SyncDecision {
  const ls = progressScore(local);
  if (remoteScore === null) return isFreshProgress(local) ? 'none' : 'upload';
  if (remoteScore > ls) return isFreshProgress(local) ? 'restore_now' : 'stage';
  return remoteScore < ls ? 'upload' : 'none';
}

/** 복원할 진행: 소리·조작 손잡이는 이 기기 설정 유지 */
export function restoredProgress(remote: ProgressV2, local: ProgressV2): ProgressV2 {
  const { controlHand: _drop, ...rest } = remote;
  return { ...rest, soundOn: local.soundOn, ...(local.controlHand ? { controlHand: local.controlHand } : {}) };
}

export interface ServerOrder { readonly orderId: string; readonly sku: string; readonly status: string; readonly claimedAt: number }

/**
 * 서버 주문 기록을 가방에 반영. sinceSec보다 늦게 기록된 주문만 다시 지급(저장본에 빠졌을 수 있는 주문).
 * grantOrder가 주문 id로 중복을 막고, 환불은 revokeOrder.
 */
export function applyServerOrders(inv0: InventoryV1, cfg: ItemsConfig, orders: readonly ServerOrder[], sinceSec: number, grantsOf: (sku: string) => Partial<Record<ItemId, number>> | null): { inv: InventoryV1; granted: number } {
  let inv = inv0, granted = 0;
  for (const o of orders) {
    const g = grantsOf(o.sku);
    if (!g) continue;
    if (o.status === 'REFUNDED') { inv = revokeOrder(inv, o.orderId, g); continue; }
    if (o.status !== 'COMPLETED' || o.claimedAt < sinceSec) continue;
    const r = grantOrder(inv, cfg, o.orderId, g);
    if (!r.already) { inv = r.inv; granted++; }
  }
  return { inv, granted };
}
