/**
 * T-175 아이템 가방(mt.inventory.v1, features-v4 §11) — 순수 함수. 저장은 state/progress.ts가 한다.
 * - 판당 종류별 1개(장착 구조). 하루 사용 한도는 데이터가 양수일 때만(D-144: 기본 없음)
 * - 미션·이동 아이템은 [출근!] 뒤 판 시작 때 소모, 망토는 판 중에 켤 때 소모(안 켜면 가방에 그대로 = 반환)
 * - 광고로 받기는 종류별 하루 N회(D-141), 보유 상한 종류별 M개
 * - 결제 지급은 주문 id로 중복 방지(최근 K개 기억)
 */
import { ITEM_IDS, isItemId, type ItemId } from '../core/day/items';
import type { ItemsConfig } from './config';

export interface InventoryV1 {
  v: 1;
  items: Record<ItemId, number>;
  /** 오늘 카운터 기준일(기기 시각 자정, 광고 카운터와 같은 경계) */
  day: string;
  usedToday: number;
  adGrantsToday: Record<ItemId, number>;
  nightSnackToday: number;
  helperUsedToday: number;
  starterGiftGiven: boolean;
  lastLoadout: ItemId[];
  grantedOrderIds: string[];
  /** 환불로 회수한 주문(중복 회수 방지) */
  revokedOrderIds: string[];
}

const zero = (): Record<ItemId, number> => ({ mission_boost: 0, move_boost: 0, cloak: 0 });

export function freshInventory(today: string): InventoryV1 {
  return {
    v: 1, items: zero(), day: today, usedToday: 0, adGrantsToday: zero(), nightSnackToday: 0, helperUsedToday: 0,
    starterGiftGiven: false, lastLoadout: [], grantedOrderIds: [], revokedOrderIds: [],
  };
}

const n0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function normalizeInventory(raw: unknown, today: string): InventoryV1 {
  if (!raw || typeof raw !== 'object') return freshInventory(today);
  const r = raw as Record<string, unknown>;
  const it = (r['items'] ?? {}) as Record<string, unknown>;
  const ag = (r['adGrantsToday'] ?? {}) as Record<string, unknown>;
  const inv: InventoryV1 = {
    v: 1,
    items: { mission_boost: n0(it['mission_boost']), move_boost: n0(it['move_boost']), cloak: n0(it['cloak']) },
    day: typeof r['day'] === 'string' ? r['day'] : today,
    usedToday: n0(r['usedToday']),
    adGrantsToday: { mission_boost: n0(ag['mission_boost']), move_boost: n0(ag['move_boost']), cloak: n0(ag['cloak']) },
    nightSnackToday: n0(r['nightSnackToday']),
    helperUsedToday: n0(r['helperUsedToday']),
    starterGiftGiven: r['starterGiftGiven'] === true,
    lastLoadout: ids(r['lastLoadout']).filter(isItemId),
    grantedOrderIds: ids(r['grantedOrderIds']),
    revokedOrderIds: ids(r['revokedOrderIds']),
  };
  return rollInventoryDay(inv, today);
}

/** 날짜가 바뀌면 '오늘' 카운터 초기화 */
export function rollInventoryDay(inv: InventoryV1, today: string): InventoryV1 {
  if (inv.day === today) return inv;
  return { ...inv, day: today, usedToday: 0, adGrantsToday: zero(), nightSnackToday: 0, helperUsedToday: 0 };
}

export function itemsUnlocked(cfg: ItemsConfig, day: number): boolean { return day >= cfg.unlockDay; }

/** 오늘 사용 한도가 남았는가(D-144: 한도 없음이면 항상 true) */
export function dailyUseLeft(inv: InventoryV1, cfg: ItemsConfig, add = 1): boolean {
  return cfg.dailyUseCap === null || inv.usedToday + add <= cfg.dailyUseCap;
}

/** 이 종류를 이번 판에 장착할 수 있는가(재고·해금일·하루 한도) */
export function canEquip(inv: InventoryV1, cfg: ItemsConfig, day: number, id: ItemId, alreadyEquipped: readonly ItemId[]): boolean {
  if (!itemsUnlocked(cfg, day) || inv.items[id] <= 0) return false;
  if (alreadyEquipped.includes(id)) return true;
  return dailyUseLeft(inv, cfg, alreadyEquipped.length + 1);
}

/** 지난 판 장착 조합 중 지금 장착 가능한 것만(재고·한도가 될 때만 미리 체크) */
export function rememberedLoadout(inv: InventoryV1, cfg: ItemsConfig, day: number): ItemId[] {
  if (!cfg.rememberLastLoadout) return [];
  const out: ItemId[] = [];
  for (const id of inv.lastLoadout) if (canEquip(inv, cfg, day, id, out)) out.push(id);
  return out;
}

/**
 * [출근!] 뒤 판 시작: 미션·이동 아이템 소모(망토는 예약만, 켤 때 소모). 장착 기억 갱신.
 * 반환 consumed = 실제로 이번 판에 효과를 주는 장착 목록(망토 포함, 재고 확인 통과분)
 */
export function consumeOnStart(inv0: InventoryV1, cfg: ItemsConfig, day: number, loadout: readonly ItemId[]): { inv: InventoryV1; active: ItemId[] } {
  const active: ItemId[] = [];
  const items = { ...inv0.items };
  let used = inv0.usedToday;
  for (const id of ITEM_IDS) {
    if (!loadout.includes(id) || !itemsUnlocked(cfg, day) || items[id] <= 0) continue;
    if (cfg.dailyUseCap !== null && used + 1 > cfg.dailyUseCap) continue;
    active.push(id);
    if (id !== 'cloak') { items[id] -= 1; used += 1; }
  }
  return { inv: { ...inv0, items, usedToday: used, lastLoadout: [...loadout].filter(isItemId) }, active };
}

/** 판 중 망토를 켬: 재고 1 소모 */
export function consumeCloak(inv: InventoryV1): InventoryV1 {
  if (inv.items.cloak <= 0) return inv;
  return { ...inv, items: { ...inv.items, cloak: inv.items.cloak - 1 }, usedToday: inv.usedToday + 1 };
}

/** n개 지급(보유 상한까지). granted = 실제로 들어간 수 */
export function grantItem(inv: InventoryV1, cfg: ItemsConfig, id: ItemId, n: number): { inv: InventoryV1; granted: number } {
  const room = Math.max(0, cfg.inventoryMaxPerType - inv.items[id]);
  const g = Math.min(room, Math.max(0, Math.floor(n)));
  if (g === 0) return { inv, granted: 0 };
  return { inv: { ...inv, items: { ...inv.items, [id]: inv.items[id] + g } }, granted: g };
}

/** 광고로 받기 남은 횟수(종류별) */
export function adGrantLeft(inv: InventoryV1, cfg: ItemsConfig, id: ItemId): number {
  return Math.max(0, cfg.adGrantPerDay - inv.adGrantsToday[id]);
}

/** 광고 보상 수령(userEarnedReward) 후에만 호출 */
export function onAdGrant(inv: InventoryV1, cfg: ItemsConfig, id: ItemId, source: 'item_grant' | 'night_snack'): { inv: InventoryV1; granted: number } {
  const g = grantItem(inv, cfg, id, 1);
  const i = g.inv;
  return {
    inv: source === 'item_grant'
      ? { ...i, adGrantsToday: { ...i.adGrantsToday, [id]: i.adGrantsToday[id] + 1 } }
      : { ...i, nightSnackToday: i.nightSnackToday + 1 },
    granted: g.granted,
  };
}

/** 사원 첫날(6일차) 첫 출근 준비 때 한 번(성적 무관 고정, Q12) */
export function applyStarterGift(inv: InventoryV1, cfg: ItemsConfig, day: number): { inv: InventoryV1; given: boolean } {
  const sg = cfg.starterGift;
  if (!sg || inv.starterGiftGiven || day < sg.day) return { inv, given: false };
  let cur = inv;
  for (const id of ITEM_IDS) cur = grantItem(cur, cfg, id, sg.each).inv;
  return { inv: { ...cur, starterGiftGiven: true }, given: true };
}

/** 결제 주문 지급(중복 방지). 이미 지급한 주문이면 already = true(다시 완료 처리만) */
export function grantOrder(inv: InventoryV1, cfg: ItemsConfig, orderId: string, grants: Partial<Record<ItemId, number>>): { inv: InventoryV1; already: boolean; overflow: boolean } {
  if (inv.grantedOrderIds.includes(orderId)) return { inv, already: true, overflow: false };
  let cur = inv;
  let overflow = false;
  for (const id of ITEM_IDS) {
    const n = grants[id] ?? 0;
    if (n <= 0) continue;
    const g = grantItem(cur, cfg, id, n);
    if (g.granted < n) overflow = true;
    cur = g.inv;
  }
  const keep = [...cur.grantedOrderIds, orderId].slice(-cfg.grantedOrderIdsKeep);
  return { inv: { ...cur, grantedOrderIds: keep }, already: false, overflow };
}

/** 구매 전 보유 상한 확인(상한을 넘기게 되는 구매는 막음) */
export function wouldOverflow(inv: InventoryV1, cfg: ItemsConfig, grants: Partial<Record<ItemId, number>>): boolean {
  return ITEM_IDS.some((id) => (grants[id] ?? 0) > 0 && inv.items[id] + (grants[id] ?? 0) > cfg.inventoryMaxPerType);
}

/** 환불된 주문 회수(남은 수량에서 차감, 0 아래로 내리지 않음) [추정: SDK가 소모성 환불 상태를 준다는 가정] */
export function revokeOrder(inv: InventoryV1, orderId: string, grants: Partial<Record<ItemId, number>>): InventoryV1 {
  if (!inv.grantedOrderIds.includes(orderId) || inv.revokedOrderIds.includes(orderId)) return inv;
  const items = { ...inv.items };
  for (const id of ITEM_IDS) items[id] = Math.max(0, items[id] - (grants[id] ?? 0));
  return { ...inv, items, revokedOrderIds: [...inv.revokedOrderIds, orderId].slice(-50) };
}
