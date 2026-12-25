/** T-429 본 레시피·조합 탭을 연 횟수(craft.guide.seenStorage, 기기에만). 실패하면 처음 보는 것으로 봄 */
import type { StorageAdapter } from '../platform';

export interface CraftSeen { readonly ids: readonly string[]; readonly opens: number }

export async function loadCraftSeen(s: StorageAdapter, key: string): Promise<CraftSeen> {
  try {
    const o = JSON.parse(await s.getItem(key) ?? 'null') as { ids?: unknown; opens?: unknown } | null;
    if (o && Array.isArray(o.ids)) return { ids: o.ids.filter((x): x is string => typeof x === 'string'), opens: typeof o.opens === 'number' ? o.opens : 0 };
  } catch { /* 처음으로 봄 */ }
  return { ids: [], opens: 0 };
}

export async function addCraftSeen(s: StorageAdapter, key: string, cur: CraftSeen, ids: readonly string[]): Promise<void> {
  try { await s.setItem(key, JSON.stringify({ v: 1, ids: [...new Set([...cur.ids, ...ids])], opens: cur.opens + 1 })); } catch { /* 다음에 다시 */ }
}
