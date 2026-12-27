/**
 * T-458(D-296) 들킨 사진첩: 들킨 상황마다 한 장. 순수 규칙 + 기기 저장. 보상 없음(D-021).
 */
import type { StorageAdapter } from '../platform';

export interface CaughtFacts {
  /** 잡은 사람 actorId */
  readonly by: string | null;
  /** 그날 팀장 버릇('' = 없음). 버릇 있는 상사에게 걸렸을 때만 씀 */
  readonly habit: string;
  readonly leaving: boolean;
  /** 할 일을 하던 중 */
  readonly busy: boolean;
  /** 초록 칸까지 한 걸음 */
  readonly nearCover: boolean;
  /** 근무 시작 뒤 초 */
  readonly sec: number;
}
const boss = (f: CaughtFacts) => f.by === 'senior' || f.by === 'team_lead';
/** 순서 = 사진첩 칸 순서. 겹치면 없는 것부터, 그다음 뒤쪽(특별한 상황)부터 */
export const ALBUM: readonly { readonly id: string; readonly ok: (f: CaughtFacts) => boolean }[] = [
  { id: 'senior', ok: (f) => f.by === 'senior' },
  { id: 'lead', ok: (f) => f.by === 'team_lead' },
  { id: 'guard', ok: (f) => f.by === 'security_guard' },
  { id: 'director', ok: (f) => f.by === 'director' || f.by === 'ceo' },
  { id: 'busy', ok: (f) => f.busy },
  { id: 'near', ok: (f) => f.nearCover },
  { id: 'early', ok: (f) => f.sec < 15 },
  { id: 'leave', ok: (f) => f.leaving },
  { id: 'call', ok: (f) => boss(f) && f.habit === 'call' },
  { id: 'grudge', ok: (f) => boss(f) && f.habit === 'grudge' },
  { id: 'cup', ok: (f) => boss(f) && f.habit === 'cup' },
  { id: 'quiet', ok: (f) => boss(f) && f.habit === 'quiet' },
];
/** 사진 한 장: 그때 일차와 상사 그림 키 */
export interface Shot { readonly day: number; readonly boss: string }
export type Album = Readonly<Record<string, Shot>>;
const KEY = 'mt.album.v1';

/** 이번에 찍힌 칸(없는 것 우선). 맞는 칸이 없으면 null */
export function shotOf(f: CaughtFacts, have: Album): string | null {
  const l = ALBUM.filter((s) => s.ok(f)).map((s) => s.id).reverse();
  return l.find((id) => !have[id]) ?? l[0] ?? null;
}
export async function loadAlbum(s: StorageAdapter): Promise<Album> {
  try {
    const x = JSON.parse((await s.getItem(KEY)) ?? '{}') as Record<string, Partial<Shot>>, out: Record<string, Shot> = {};
    for (const { id } of ALBUM) { const v = x?.[id]; if (v && typeof v.day === 'number' && typeof v.boss === 'string') out[id] = { day: v.day, boss: v.boss }; }
    return out;
  } catch { return {}; }
}
export async function saveAlbum(s: StorageAdapter, a: Album): Promise<void> { try { await s.setItem(KEY, JSON.stringify(a)); } catch { /* 무시 */ } }
