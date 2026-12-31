/**
 * T-242 소셜 통신·기기 보관(동적 import 청크). 모든 호출은 cloud/sync의 3초 제한을 따르고, 실패하면 null → 호출 측은 그 UI만 숨긴다.
 * 링크·요청에 사람 식별 정보를 넣지 않는다(세션 토큰 + 무작위 id·숫자만). 보상 없음.
 */
import { localDate } from '../ads/interstitialPolicy';
import { call, http, socialUsable } from '../cloud/sync';
import { liveLeague } from '../live';
import { getPlatform } from '../platform';
import { loadHelpers } from '../state/progress';
import { v4 } from '../state/v4';
import { FLOOR_KEY_RE, GHOST_ID_RE, kstDay } from './config';
import { afterSync, batchOf, canSync, parsePending } from './counter';
import { social, type GhostRun, type Incoming } from './index';
import { parseNotes, type ServerNote } from './notes';

const K = {
  inbox: 'social.ghostInbox', notesToday: 'social.notesToday', notesCache: (fk: string) => `social.notesCache.${fk}`,
  pending: 'social.kaltoePending', today: 'social.todayCount', reacted: 'social.reacted',
  /** 추가 키(사양 §4 밖): 내가 붙인 쪽지 id(내 쪽지에 '도움됐어요' 막기)·누른 쪽지 id·받은 답장 */
  myNotes: 'social.myNotes', voted: 'social.voted', replies: 'social.replies',
  /** T-274 ①레이스 친구 찾기용: 받은 도전장 id(최근 10개, 기기에만. 서버가 id → 보낸 사람으로 바꿔 오늘 레이스 기록을 찾음) */
  senders: 'social.ghostSenders',
} as const;

/** T-274: 받은 도전장 id 목록(레이스 친구 고스트용) */
export async function ghostSenders(): Promise<string[]> { return (await readJ<string[]>(K.senders, [])).filter((x) => GHOST_ID_RE.test(x)); }
async function rememberSender(id: string): Promise<void> {
  await writeJ(K.senders, [...(await ghostSenders()).filter((x) => x !== id), id].slice(-10));
}

type ErrBody = { __error?: number; error?: string };
const st = () => getPlatform().storage;

async function readJ<T>(k: string, d: T): Promise<T> {
  try { const r = await st().getItem(k); return r ? JSON.parse(r) as T : d; } catch { return d; }
}
async function writeJ(k: string, v: unknown): Promise<void> { try { await st().setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } }

export const usable = (): Promise<boolean> => socialUsable().catch(() => false);

/** BUG-048: 서버에 실제로 닿는가(공개 GET 1회, 엣지 캐시·3초 제한). 60초 동안 결과를 재사용. 실패·미도달이면 소셜 버튼을 숨김 */
let reach: { at: number; p: Promise<boolean> } | null = null;
export function reachable(): Promise<boolean> {
  const now = Date.now();
  if (reach && now - reach.at < 60_000) return reach.p;
  const p = (async () => {
    if (!(await usable())) return false;
    const r = await http<{ today?: number } & ErrBody>('/v1/social/today', null, null, 'GET').catch(() => null);
    return !!r && r !== 'auth' && !r.__error && typeof r.today === 'number';
  })();
  reach = { at: now, p };
  return p;
}

/** 다른 사람에게 보일 내 모습·별명 번호(내 동료 코드가 있으면 그것, 없으면 서버가 가명 id 해시로 기본값을 정함, D-184) */
export async function myCode(): Promise<{ look?: number; nick?: number }> {
  try {
    const h = v4().helper;
    const own = (await loadHelpers(st(), h.invite.storageKey)).own;
    const c = own[own.length - 1];
    return c ? { look: c.look, nick: c.nick } : {};
  } catch { return {}; }
}

// ── 고스트 도전장 ─────────────────────────────────────

function parseGhost(v: unknown): Omit<GhostRun, 'practice'> | null {
  const g = v && typeof v === 'object' ? (v as { ghost?: Record<string, unknown> }).ghost : undefined;
  if (!g) return null;
  const int = (k: string, lo: number, hi: number) => (Number.isInteger(g[k]) && (g[k] as number) >= lo && (g[k] as number) <= hi ? g[k] as number : null);
  const id = g['id'], fk = g['floorKey'], path = g['path'];
  const day = int('day', 1, 9999), timeDs = int('timeDs', 1, 36000), look = int('look', 1, 999), nick = int('nick', 1, 999);
  if (typeof id !== 'string' || !GHOST_ID_RE.test(id) || typeof fk !== 'string' || !FLOOR_KEY_RE.test(fk) || typeof path !== 'string' || path.length > 4096) return null;
  if (day === null || timeDs === null || look === null || nick === null) return null;
  return { id, day, timeDs, look, nick, floorKey: fk, path, boost: g['boost'] === 1 || g['boost'] === true, ...(g['lend'] === 1 ? { lend: true } : {}) };
}

export async function fetchGhost(id: string): Promise<Omit<GhostRun, 'practice'> | 'expired' | null> {
  if (!(await usable())) return null;
  const r = await http<unknown>(`/v1/ghost/${id}`, null, null, 'GET');
  if (!r || r === 'auth') return null;
  const e = r as ErrBody;
  if (e.__error) return e.__error === 404 || e.__error === 410 ? 'expired' : null;
  return parseGhost(r);
}

/** 보관함(최대 inboxMax, 넘치면 가장 오래된 것 뺌). 반환: 넘쳐서 뺐는가 */
export async function inboxAdd(id: string): Promise<boolean> {
  const max = social().ghost.inboxMax;
  const list = (await readJ<string[]>(K.inbox, [])).filter((x) => GHOST_ID_RE.test(x) && x !== id);
  list.push(id);
  const dropped = list.length > max;
  await writeJ(K.inbox, list.slice(-max));
  return dropped;
}
export async function inboxRemove(id: string): Promise<void> {
  await writeJ(K.inbox, (await readJ<string[]>(K.inbox, [])).filter((x) => x !== id));
}

/** 실행 때 한 번: 링크 id(없으면 보관함 최근 것)를 받아 옴. 링크로 받다 실패하면 보관함에 id만 넣어 둠 */
export async function intakeGhost(linkId: string | null): Promise<Incoming | null> {
  const inbox = (await readJ<string[]>(K.inbox, [])).filter((x) => GHOST_ID_RE.test(x));
  const id = linkId ?? inbox[inbox.length - 1] ?? null;
  if (!id) return null;
  const g = await fetchGhost(id);
  if (g === 'expired') { await inboxRemove(id); return linkId ? { error: 'expired', id } : null; }
  if (!g) {
    if (linkId) { await inboxAdd(id); return { error: 'unavailable', id }; }
    return null;
  }
  await rememberSender(g.id);
  return { run: g, fromInbox: !linkId };
}

export type CreateResult = { id: string } | 'limit' | 'failed';

export async function createGhost(p: { floorKey: string; day: number; timeDs: number; boost: boolean; path: string; lend?: boolean }): Promise<CreateResult> {
  const { lend, ...body } = p;
  const r = await call<{ id?: string } & ErrBody>('/v1/ghost/create', { ...body, boost: p.boost ? 1 : 0, ...(lend ? { lendAsSnitch: 1 } : {}), ...(await myCode()) });
  if (!r) return 'failed';
  if (r.__error) return r.__error === 429 ? 'limit' : 'failed';
  return typeof r.id === 'string' && GHOST_ID_RE.test(r.id) ? { id: r.id } : 'failed';
}

export async function hasReacted(id: string): Promise<boolean> { return (await readJ<string[]>(K.reacted, [])).includes(id); }

export async function sendReact(ghostId: string, react: string, success: boolean): Promise<'sent' | 'done' | 'failed'> {
  const r = await call<{ ok?: boolean } & ErrBody>('/v1/ghost/react', { ghostId, react, success: success ? 1 : 0, ...(await myCode()) });
  const mark = async () => writeJ(K.reacted, [...(await readJ<string[]>(K.reacted, [])).filter((x) => x !== ghostId), ghostId].slice(-50));
  if (r && !r.__error && r.ok) { await mark(); return 'sent'; }
  if (r?.__error === 409) { await mark(); return 'done'; }
  return 'failed';
}

// ── 쪽지 ──────────────────────────────────────────────

/** 층 쪽지 목록(기기 캐시 clientCacheMin분). 실패하면 null */
export async function loadNotes(floorKey: string): Promise<ServerNote[] | null> {
  if (!FLOOR_KEY_RE.test(floorKey) || !(await usable())) return null;
  const cache = await readJ<{ at: number; notes: ServerNote[] } | null>(K.notesCache(floorKey), null);
  if (cache && Date.now() - cache.at < social().notes.cacheMin * 60_000) return cache.notes;
  const r = await http<unknown>(`/v1/notes?floor=${encodeURIComponent(floorKey)}`, null, null, 'GET');
  if (!r || r === 'auth' || (r as ErrBody).__error) return null;
  const notes = parseNotes(r);
  await writeJ(K.notesCache(floorKey), { at: Date.now(), notes });
  return notes;
}

async function notesToday(): Promise<{ date: string; n: number }> {
  const v = await readJ<{ date: string; n: number }>(K.notesToday, { date: '', n: 0 });
  const today = localDate(Date.now());
  return v.date === today ? v : { date: today, n: 0 };
}
export async function notesLeft(): Promise<number> { return Math.max(0, social().notes.perDay - (await notesToday()).n); }

export type PutResult = 'left' | 'replaced' | 'limit' | 'crowded' | 'failed';

export async function putNote(floorKey: string, x: number, y: number, phrase: string): Promise<PutResult> {
  if ((await notesLeft()) <= 0) return 'limit';
  const r = await call<{ id?: number; replaced?: boolean } & ErrBody>('/v1/notes/put', { floorKey, x, y, phrase });
  if (!r) return 'failed'; // 실패는 하루 횟수를 줄이지 않음
  if (r.__error) return r.__error === 409 && r.error === 'note_crowded' ? 'crowded' : r.__error === 429 ? 'limit' : 'failed';
  const t = await notesToday();
  await writeJ(K.notesToday, { date: t.date, n: t.n + 1 });
  if (typeof r.id === 'number') await writeJ(K.myNotes, [...(await readJ<number[]>(K.myNotes, [])), r.id].slice(-20));
  try { await st().removeItem(K.notesCache(floorKey)); } catch { /* 무시 */ }
  return r.replaced ? 'replaced' : 'left';
}

export async function myNoteIds(): Promise<number[]> { return readJ<number[]>(K.myNotes, []); }
export async function votedIds(): Promise<number[]> { return readJ<number[]>(K.voted, []); }

/** '도움됐어요': 기기에 쌓았다가 동기화 때 함께 보냄(쪽지당 1회, 하루 상한은 서버) */
export async function voteHelpful(noteId: number): Promise<boolean> {
  const voted = await votedIds();
  if (voted.includes(noteId) || (await myNoteIds()).includes(noteId)) return false;
  await writeJ(K.voted, [...voted, noteId].slice(-100));
  const p = parsePending(await st().getItem(K.pending).catch(() => null), Date.now());
  await writeJ(K.pending, { ...p, votes: [...p.votes, noteId].slice(-20) });
  void trySync();
  return true;
}

// ── 카운터·동기화 ──────────────────────────────────────

/** T-271 ②감사: 적발 판 1회(기록 판만, 체험 판 제외는 호출 측). 다음 묶음 동기화에 caught로 실림(요청 추가 0) */
export async function countCaught(): Promise<void> {
  const p = parsePending(await st().getItem(K.pending).catch(() => null), Date.now());
  await writeJ(K.pending, { ...p, caught: (p.caught ?? 0) + 1 });
  await trySync();
}

/** 퇴근 성공 판 1회(야근·체험 판 제외는 호출 측) */
export async function countRun(): Promise<void> {
  const p = parsePending(await st().getItem(K.pending).catch(() => null), Date.now());
  await writeJ(K.pending, { ...p, pending: p.pending + 1 });
  // BUG-052: 동기화 완료를 기다릴 수 있게 반환(결과 화면은 응답 뒤 버튼 목록을 다시 계산)
  await trySync();
}

export interface Reply { readonly day: number; readonly react: string; readonly success: boolean; readonly look: number; readonly nick: number; readonly at: number }
interface ReplyStore { cursor: number; list: Reply[]; unseen: number; more: number; helped: number }

export async function replies(): Promise<ReplyStore> { return readJ<ReplyStore>(K.replies, { cursor: 0, list: [], unseen: 0, more: 0, helped: 0 }); }
export async function markRepliesSeen(): Promise<void> { const r = await replies(); await writeJ(K.replies, { ...r, unseen: 0 }); }

let syncing: Promise<void> | null = null;

/**
 * 묶음 전송: 15분에 1번·하루 4번(기기에서만 셈), 칼퇴 수·도움 표시·답장 조회를 한 번에.
 * BUG-052: 이미 진행 중이면 그 동기화가 끝날 때까지 기다린다(전에는 바로 반환해 결과 화면이 응답 전 답장 수로 버튼을 계산)
 */
export function trySync(): Promise<void> {
  if (syncing) return syncing;
  const p = syncOnce().finally(() => { if (syncing === p) syncing = null; });
  syncing = p;
  return p;
}

async function syncOnce(): Promise<void> {
  const S = social();
  if (!(S.counter.on || S.ghost.on || S.notes.on || liveLeague().on) || !(await usable())) return;
  const now = Date.now();
  const p = parsePending(await st().getItem(K.pending).catch(() => null), now);
  if (!canSync(S.counter, p, now)) { await writeJ(K.pending, p); return; }
  {
    const sent = batchOf(S.counter, p);
    const rs = await replies();
    // T-278 ④리그: 참가 중이고 오늘 점수가 늘었을 때만 league 블록(같은 요청, 요청 추가 0). 꺼짐이면 청크도 안 받음
    const lg = liveLeague().on ? await import('../live/leagueNet').catch(() => null) : null;
    const league = lg ? await lg.syncPayload().catch(() => null) : null;
    const r = await call<{ today?: number; replies?: unknown[]; more?: number; helped?: number; cursor?: number; league?: unknown } & ErrBody>('/v1/social/sync', {
      add: S.counter.on ? sent.add : 0, votes: S.notes.on ? sent.votes : [], since: rs.cursor,
      ...(S.counter.on && sent.caught > 0 ? { caught: sent.caught } : {}), ...(league ? { league } : {}),
    });
    const ok = !!r && !r.__error;
    if (ok && lg && league) await lg.acceptSync(league, r.league).catch(() => {});
    await writeJ(K.pending, afterSync(p, S.counter.on ? sent : { add: 0, caught: 0, votes: sent.votes }, now, ok));
    if (!ok || !r) return;
    if (typeof r.today === 'number') await writeJ(K.today, { n: r.today, at: now, day: kstDay(now) });
    const fresh: Reply[] = [];
    for (const x of r.replies ?? []) {
      const o = x && typeof x === 'object' ? x as Record<string, unknown> : {};
      if (Number.isInteger(o['day']) && typeof o['react'] === 'string' && Number.isInteger(o['look']) && Number.isInteger(o['nick']) && typeof o['at'] === 'number') {
        fresh.push({ day: o['day'] as number, react: o['react'], success: o['success'] === 1 || o['success'] === true, look: o['look'] as number, nick: o['nick'] as number, at: o['at'] });
      }
    }
    await writeJ(K.replies, {
      cursor: typeof r.cursor === 'number' ? r.cursor : rs.cursor, list: [...rs.list, ...fresh].slice(-50), unseen: rs.unseen + fresh.length,
      more: typeof r.more === 'number' ? r.more : rs.more, helped: typeof r.helped === 'number' ? r.helped : rs.helped,
    } satisfies ReplyStore);
  }
}

/** 오늘 전국 칼퇴 수(기기 캐시 clientCacheSec, 없으면 조회만 하는 GET). 실패하면 null → 그 줄을 빼고 그림 */
export async function todayCount(): Promise<number | null> {
  const S = social();
  if (!S.counter.on || !(await usable())) return null;
  const now = Date.now();
  const c = await readJ<{ n: number; at: number; day: string } | null>(K.today, null);
  if (c && c.day === kstDay(now) && now - c.at < S.counter.cacheSec * 1000) return c.n;
  const r = await http<{ today?: number } & ErrBody>('/v1/social/today', null, null, 'GET');
  if (!r || r === 'auth' || r.__error || typeof r.today !== 'number') return null;
  await writeJ(K.today, { n: r.today, at: now, day: kstDay(now) });
  return r.today;
}
