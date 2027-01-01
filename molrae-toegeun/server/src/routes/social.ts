/**
 * T-242(REQ-039, D-197·D-198) 서버 소셜: 고스트 도전장·사무실 쪽지·전국 칼퇴 카운터. 게임 판정·보상과 무관(보상 없음, D-021).
 * - 다른 이용자에게 내려주는 응답에는 가명 id를 넣지 않는다(프리셋 모습·별명 번호, 문구 id, 좌표, 숫자만).
 * - 자유 입력 없음: 한마디·문구는 정해진 id 형식만 받는다(문구 풀 대조는 클라이언트 데이터).
 * - 쓰기는 소셜 컷오프(하루 예산의 60%)를 넘으면 503 social_paused. 읽기는 계속.
 * - 레이트리밋: 하루 횟수(도전장 5·쪽지 2·도움 10)는 created_at COUNT로(추가 쓰기 없음).
 *   동기화(카운터) 하루 4번은 기기에서만 세고(PM 결정), 서버는 가명 id·IP 단위 메모리 레이트리밋만 둔다(쓰기 0).
 */
import { leagueScore, type LeagueAck } from './league';
import { spendSocialWrite } from '../budget';
import { num, type Env } from '../env';
import { HttpError, isInt, isStr } from '../http';

export const FLOOR_KEY_RE = /^d\d{1,4}-g\d{1,3}-[0-9a-f]{8}$/;
export const GHOST_ID_RE = /^[a-z2-9]{8}$/;
const PHRASE_RE = /^[a-z][a-z0-9_]{0,23}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
/** 경로 base64 상한: 경로 2KB + 머리 2 + 사건 128×3 → 약 3.3KB */
const MAX_PATH_B64 = 3300;
/** 회신 내용 저장 상한. 넘는 회신은 (ghost_id, 가명 id) 행만 남기고 내용을 비워(OVERFLOW) 수만 셈 — 중복 회신은 PK로 계속 막힘 */
const REACT_ROWS_MAX = 50;
const OVERFLOW = '_';
/** 1회 동기화 카운터 상한(social.counter.sync.maxAddPerCall) */
const MAX_ADD = 12;
/** 기본 모습·별명 범위(server.json invites.defaultIdentity, D-184) */
const LOOK_RANGE = [1, 6] as const, NICK_RANGE = [1, 20] as const;
const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';

export const kstDay = (nowSec: number): string => new Date((nowSec + 9 * 3600) * 1000).toISOString().slice(0, 10);
/** 오늘(KST) 0시의 초 */
const kstDayStart = (nowSec: number): number => Math.floor(Date.parse(kstDay(nowSec)) / 1000) - 9 * 3600;

function newGhostId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => ALPHA[x & 31]).join('');
}

/** 내 모습·별명(보낸 값이 있으면 그것, 없으면 가명 id 해시로 기본값 — 다른 사람에게는 번호만 보임) */
export function identityOf(userId: string, input: Record<string, unknown>): { look: number; nick: number } {
  const look = input['look'], nick = input['nick'];
  if (isInt(look, 1, 999) && isInt(nick, 1, 999)) return { look, nick };
  const h = (i: number) => parseInt(userId.slice(i, i + 4), 16) || 0;
  return { look: LOOK_RANGE[0] + (h(0) % (LOOK_RANGE[1] - LOOK_RANGE[0] + 1)), nick: NICK_RANGE[0] + (h(4) % (NICK_RANGE[1] - NICK_RANGE[0] + 1)) };
}

// ── 메모리 레이트리밋(isolate 단위, D1 쓰기 0) ───────────────

const lastSync = new Map<string, number>();
const ipWindow = new Map<string, { start: number; n: number }>();
const MAP_MAX = 20000;
/** IP당 1분 소셜 쓰기 요청 상한(통신사 NAT 공유를 고려해 넉넉히) */
const IP_PER_MIN = 60;

/** IP 단위 남용 차단(소셜 쓰기 전부). 넘으면 429 rate_limited(클라이언트는 쉬지 않고 그 기능만 실패 처리) */
export function ipLimit(ip: string | null, nowSec: number): void {
  if (!ip) return;
  if (ipWindow.size > MAP_MAX) ipWindow.clear();
  const w = ipWindow.get(ip);
  if (!w || nowSec - w.start >= 60) { ipWindow.set(ip, { start: nowSec, n: 1 }); return; }
  if (++w.n > IP_PER_MIN) throw new HttpError(429, 'rate_limited');
}

/** 테스트용: 메모리 레이트리밋 초기화 */
export function resetRateLimits(): void { lastSync.clear(); ipWindow.clear(); }

// ── 고스트 도전장 ─────────────────────────────────────

export async function createGhost(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ id: string }> {
  const fk = input['floorKey'], day = input['day'], timeDs = input['timeDs'], boost = input['boost'], path = input['path'];
  if (!isStr(fk, 8, 32, FLOOR_KEY_RE) || !isInt(day, 2, 9999) || !isInt(timeDs, 1, 36000) || !(boost === 0 || boost === 1)) throw new HttpError(400, 'bad_ghost');
  // T-282: 보낸 사람이 버튼으로 고른 경우만 1(없거나 다른 값 = 0, 기본 꺼짐)
  const lend = input['lendAsSnitch'] === 1 ? 1 : 0;
  if (typeof path !== 'string' || path.length > MAX_PATH_B64) throw new HttpError(413, 'path_too_large');
  if (!B64_RE.test(path)) throw new HttpError(400, 'bad_path');
  let head = -1, len = 0;
  try { const raw = atob(path); head = raw.charCodeAt(0); len = raw.length; } catch { /* 아래 400 */ }
  if (head !== 1 || len < 5) throw new HttpError(400, 'bad_path');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM ghosts WHERE owner_id = ?1 AND created_at >= ?2').bind(userId, kstDayStart(nowSec)).first<{ n: number }>();
  if ((n?.n ?? 0) >= num(env.GHOST_CREATE_PER_DAY, 5)) throw new HttpError(429, 'ghost_daily_limit');
  const me = identityOf(userId, input);
  await spendSocialWrite(env, nowSec);
  for (let i = 0; i < 3; i++) {
    const id = newGhostId();
    const r = await env.DB.prepare(
      'INSERT OR IGNORE INTO ghosts(id, owner_id, floor_key, day, time_ds, boost, look, nick, path, react_count, created_at, lend) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10, ?11)',
    ).bind(id, userId, fk, day, timeDs, boost, me.look, me.nick, path, nowSec, lend).run();
    if (r.meta.changes > 0) return { id };
  }
  throw new HttpError(503, 'id_retry');
}

interface GhostRow { lend?: number; id: string; owner_id: string; floor_key: string; day: number; time_ds: number; boost: number; look: number; nick: number; path: string; react_count: number; created_at: number }

async function liveGhost(env: Env, id: unknown, nowSec: number): Promise<GhostRow> {
  if (!isStr(id, 8, 8, GHOST_ID_RE)) throw new HttpError(404, 'not_found');
  const g = await env.DB.prepare('SELECT * FROM ghosts WHERE id = ?1').bind(id).first<GhostRow>();
  if (!g) throw new HttpError(404, 'not_found');
  if (g.created_at < nowSec - num(env.GHOST_TTL_DAYS, 30) * 86400) throw new HttpError(410, 'expired');
  return g;
}

/** 공개 조회(링크 id만으로). 만든 사람 가명 id는 내려주지 않음 */
export async function getGhost(env: Env, id: string, nowSec: number): Promise<{ ghost: Record<string, unknown> }> {
  const g = await liveGhost(env, id, nowSec);
  return { ghost: { id: g.id, day: g.day, timeDs: g.time_ds, boost: g.boost, look: g.look, nick: g.nick, floorKey: g.floor_key, path: g.path, ...(g.lend === 1 ? { lend: 1 } : {}) } };
}

export async function reactGhost(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ ok: true }> {
  const react = input['react'], success = input['success'];
  if (!isStr(react, 1, 24, PHRASE_RE) || !(success === 0 || success === 1)) throw new HttpError(400, 'bad_react');
  const g = await liveGhost(env, input['ghostId'], nowSec);
  if (g.owner_id === userId) throw new HttpError(409, 'own');
  const dup = await env.DB.prepare('SELECT 1 AS x FROM ghost_reacts WHERE ghost_id = ?1 AND user_id = ?2').bind(g.id, userId).first();
  if (dup) throw new HttpError(409, 'react_done');
  const me = identityOf(userId, input);
  await spendSocialWrite(env, nowSec);
  const keep = g.react_count < REACT_ROWS_MAX;
  const r = await env.DB.prepare('INSERT OR IGNORE INTO ghost_reacts(ghost_id, user_id, react, success, look, nick, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(g.id, userId, keep ? react : OVERFLOW, keep ? success : 0, keep ? me.look : 0, keep ? me.nick : 0, nowSec).run();
  if (r.meta.changes === 0) throw new HttpError(409, 'react_done');
  await env.DB.prepare('UPDATE ghosts SET react_count = react_count + 1 WHERE id = ?1').bind(g.id).run();
  return { ok: true };
}

// ── 사무실 쪽지 ───────────────────────────────────────

interface NoteRow { id: number; x: number; y: number; phrase: string; helpful: number; created_at: number }

/** 공개 조회: 도움 많은 8장 + 최신 4장(최대 12행). 작성자 id 없음 */
export async function listNotes(env: Env, floor: string | null, nowSec: number): Promise<{ notes: { id: number; x: number; y: number; phrase: string; helpful: number; ageSec: number }[] }> {
  if (!isStr(floor, 8, 32, FLOOR_KEY_RE)) throw new HttpError(400, 'bad_floor');
  const cut = nowSec - num(env.NOTE_TTL_DAYS, 14) * 86400;
  const top = await env.DB.prepare('SELECT id, x, y, phrase, helpful, created_at FROM notes WHERE floor_key = ?1 AND created_at >= ?2 ORDER BY helpful DESC, created_at DESC LIMIT 8').bind(floor, cut).all<NoteRow>();
  const fresh = await env.DB.prepare('SELECT id, x, y, phrase, helpful, created_at FROM notes WHERE floor_key = ?1 AND created_at >= ?2 ORDER BY created_at DESC LIMIT 4').bind(floor, cut).all<NoteRow>();
  const seen = new Set<number>();
  const notes = [...top.results, ...fresh.results].filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)))
    .map((n) => ({ id: n.id, x: n.x, y: n.y, phrase: n.phrase, helpful: n.helpful, ageSec: Math.max(0, nowSec - n.created_at) }));
  return { notes };
}

export async function putNote(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ id: number; replaced: boolean }> {
  const fk = input['floorKey'], x = input['x'], y = input['y'], phrase = input['phrase'];
  if (!isStr(fk, 8, 32, FLOOR_KEY_RE) || !isInt(x, 0, 255) || !isInt(y, 0, 255) || !isStr(phrase, 1, 24, PHRASE_RE)) throw new HttpError(400, 'bad_note');
  const dayStart = kstDayStart(nowSec);
  const n = await env.DB.prepare('SELECT COALESCE(SUM(puts), 0) AS n FROM notes WHERE user_id = ?1 AND created_at >= ?2').bind(userId, dayStart).first<{ n: number }>();
  if ((n?.n ?? 0) >= num(env.NOTE_PER_DAY, 2)) throw new HttpError(429, 'note_daily_limit');
  const crowd = await env.DB.prepare('SELECT COUNT(*) AS n FROM notes WHERE floor_key = ?1 AND user_id != ?2 AND ABS(x - ?3) <= 2 AND ABS(y - ?4) <= 2 AND created_at >= ?5')
    .bind(fk, userId, x, y, nowSec - num(env.NOTE_TTL_DAYS, 14) * 86400).first<{ n: number }>();
  if ((crowd?.n ?? 0) >= 3) throw new HttpError(409, 'note_crowded');
  const own = await env.DB.prepare('SELECT id FROM notes WHERE floor_key = ?1 AND user_id = ?2').bind(fk, userId).first<{ id: number }>();
  await spendSocialWrite(env, nowSec, own ? 2 : 1);
  if (own) {
    // 같은 층에 다시 붙이면 내 쪽지 교체(위치가 바뀌므로 도움 표시는 새로 셈)
    await env.DB.batch([
      env.DB.prepare('UPDATE notes SET x = ?1, y = ?2, phrase = ?3, helpful = 0, puts = CASE WHEN created_at >= ?6 THEN puts + 1 ELSE 1 END, created_at = ?4 WHERE id = ?5')
        .bind(x, y, phrase, nowSec, own.id, dayStart),
      env.DB.prepare('DELETE FROM note_votes WHERE note_id = ?1').bind(own.id),
    ]);
    return { id: own.id, replaced: true };
  }
  const r = await env.DB.prepare('INSERT INTO notes(floor_key, user_id, x, y, phrase, helpful, created_at) VALUES(?1, ?2, ?3, ?4, ?5, 0, ?6) RETURNING id')
    .bind(fk, userId, x, y, phrase, nowSec).first<{ id: number }>();
  // 층당 저장 상한: (도움, 최신) 낮은 것부터 삭제
  await env.DB.prepare('DELETE FROM notes WHERE floor_key = ?1 AND id NOT IN (SELECT id FROM notes WHERE floor_key = ?1 ORDER BY helpful DESC, created_at DESC, id DESC LIMIT ?2)')
    .bind(fk, num(env.NOTE_FLOOR_MAX, 60)).run();
  return { id: r?.id ?? 0, replaced: false };
}

// ── 동기화(카운터 + 도움 표시 + 답장함) ─────────────────────

export interface SyncOut { league?: LeagueAck; today: number; replies: { day: number; react: string; success: number; look: number; nick: number; at: number }[]; more: number; helped: number; cursor: number; limited?: true }

async function todayOf(env: Env, nowSec: number): Promise<number> {
  return (await env.DB.prepare('SELECT count FROM kaltoe_daily WHERE day = ?1').bind(kstDay(nowSec)).first<{ count: number }>())?.count ?? 0;
}

export async function socialSync(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<SyncOut> {
  const since = isInt(input['since'], 0, 1e11) ? input['since'] : 0;
  const minGap = num(env.SOCIAL_SYNC_MIN_SEC, 900);
  if (lastSync.size > MAP_MAX) lastSync.clear();
  const prev = lastSync.get(userId);
  const limited = prev !== undefined && nowSec - prev < minGap;
  let league: LeagueAck | undefined;
  if (!limited) {
    lastSync.set(userId, nowSec);
    // T-278 ④리그: 하루 점수(같은 요청, 요청 추가 0). 실패·리그 예산 멈춤이어도 나머지 동기화는 계속
    if (input['league'] !== undefined) league = await leagueScore(env, userId, input['league'], nowSec).catch(() => undefined);
    const add = isInt(input['add'], 0, 1e6) ? Math.min(input['add'], MAX_ADD) : 0; // 넘는 값은 잘라냄(부풀리기 억제)
    // T-271 ②감사: 적발 판 수(같은 행·같은 쓰기 1회, 요청 추가 0). 상한은 add와 같음
    const caught = isInt(input['caught'], 0, 1e6) ? Math.min(input['caught'], MAX_ADD) : 0;
    if (add > 0 || caught > 0) {
      await spendSocialWrite(env, nowSec);
      await env.DB.prepare('INSERT INTO kaltoe_daily(day, count, caught) VALUES(?1, ?2, ?3) ON CONFLICT(day) DO UPDATE SET count = count + excluded.count, caught = caught + excluded.caught')
        .bind(kstDay(nowSec), add, caught).run();
    }
    const votes = Array.isArray(input['votes']) ? [...new Set(input['votes'].filter((v): v is number => isInt(v, 1, 1e12)))].slice(0, 10) : [];
    if (votes.length) {
      const used = (await env.DB.prepare('SELECT COUNT(*) AS n FROM note_votes WHERE user_id = ?1 AND created_at >= ?2').bind(userId, kstDayStart(nowSec)).first<{ n: number }>())?.n ?? 0;
      let left = num(env.NOTE_VOTES_PER_DAY, 10) - used;
      for (const id of votes) {
        if (left <= 0) break;
        const note = await env.DB.prepare('SELECT user_id FROM notes WHERE id = ?1').bind(id).first<{ user_id: string }>();
        if (!note || note.user_id === userId) continue; // 내 쪽지에는 못 누름
        await spendSocialWrite(env, nowSec, 2);
        const r = await env.DB.prepare('INSERT OR IGNORE INTO note_votes(note_id, user_id, created_at) VALUES(?1, ?2, ?3)').bind(id, userId, nowSec).run();
        if (r.meta.changes > 0) { await env.DB.prepare('UPDATE notes SET helpful = helpful + 1 WHERE id = ?1').bind(id).run(); left--; }
      }
    }
  }
  const rep = await env.DB.prepare(
    `SELECT g.day AS day, r.react AS react, r.success AS success, r.look AS look, r.nick AS nick, r.created_at AS at
     FROM ghost_reacts r JOIN ghosts g ON g.id = r.ghost_id WHERE g.owner_id = ?1 AND r.created_at > ?2 AND r.react != ?3 ORDER BY r.created_at LIMIT 50`,
  ).bind(userId, since, OVERFLOW).all<SyncOut['replies'][number]>();
  const more = (await env.DB.prepare('SELECT COUNT(*) AS n FROM ghost_reacts r JOIN ghosts g ON g.id = r.ghost_id WHERE g.owner_id = ?1 AND r.react = ?2').bind(userId, OVERFLOW).first<{ n: number }>())?.n ?? 0;
  const helped = (await env.DB.prepare('SELECT COALESCE(SUM(helpful), 0) AS n FROM notes WHERE user_id = ?1').bind(userId).first<{ n: number }>())?.n ?? 0;
  const replies = rep.results;
  return {
    today: await todayOf(env, nowSec), replies, more, helped, cursor: replies.length ? replies[replies.length - 1]!.at : since,
    ...(limited ? { limited: true as const } : {}), ...(league ? { league } : {}),
  };
}

export async function socialToday(env: Env, nowSec: number): Promise<{ today: number }> {
  return { today: await todayOf(env, nowSec) };
}

// ── 삭제·정리 ─────────────────────────────────────────

/** 서버 기록 삭제 요청: 내 도전장·회신·쪽지·도움 표시. 내가 누른 '도움됐어요'는 쪽지 helpful에서 빼고 지움(PM 결정). 카운터는 합계만이라 대상 아님 */
export function deleteSocialStatements(env: Env, user: string) {
  return [
    env.DB.prepare('UPDATE notes SET helpful = MAX(0, helpful - 1) WHERE id IN (SELECT note_id FROM note_votes WHERE user_id = ?1)').bind(user),
    env.DB.prepare('DELETE FROM note_votes WHERE user_id = ?1 OR note_id IN (SELECT id FROM notes WHERE user_id = ?1)').bind(user),
    env.DB.prepare('DELETE FROM notes WHERE user_id = ?1').bind(user),
    env.DB.prepare('UPDATE ghosts SET react_count = MAX(0, react_count - 1) WHERE id IN (SELECT ghost_id FROM ghost_reacts WHERE user_id = ?1)').bind(user),
    env.DB.prepare('DELETE FROM ghost_reacts WHERE user_id = ?1 OR ghost_id IN (SELECT id FROM ghosts WHERE owner_id = ?1)').bind(user),
    env.DB.prepare('DELETE FROM ghosts WHERE owner_id = ?1').bind(user),
  ];
}

/** cron: 도전장 30일(회신 함께), 쪽지 14일(도움 표시 함께), 카운터 14일 */
export function cleanupSocialStatements(env: Env, now: number) {
  const ghostCut = now - num(env.GHOST_TTL_DAYS, 30) * 86400;
  const noteCut = now - num(env.NOTE_TTL_DAYS, 14) * 86400;
  return [
    env.DB.prepare('DELETE FROM ghosts WHERE created_at < ?1').bind(ghostCut),
    env.DB.prepare('DELETE FROM ghost_reacts WHERE created_at < ?1 OR ghost_id NOT IN (SELECT id FROM ghosts)').bind(ghostCut),
    env.DB.prepare('DELETE FROM notes WHERE created_at < ?1').bind(noteCut),
    env.DB.prepare('DELETE FROM note_votes WHERE note_id NOT IN (SELECT id FROM notes)'),
    env.DB.prepare('DELETE FROM kaltoe_daily WHERE day < ?1').bind(kstDay(now - 14 * 86400)),
  ];
}
