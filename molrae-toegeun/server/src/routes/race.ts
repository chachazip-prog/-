/**
 * T-274(REQ-040 2단계, D-206·D-207) ①오늘의 사무실 고스트 레이스. 게임 판정·보상과 무관(표시 전용, 보상 없음).
 * - 서버는 층을 모르므로 형식만 검사: 표본 수 ≈ 시간 × 5 ± 5, 순간이동(escape) 기록 ≤ 8, 20~120초, 층 키 형식·오늘 날짜.
 *   벽 통과·출구 미도달·이론 최단 미만은 받는 기기가 자기 층에서 걸러 냄(game/src/live/race.ts).
 * - 응답에 가명 id를 넣지 않는다(프리셋 모습·별명 번호, 시간, 경로만).
 * - 무료 한도 멈춤 순서(D-207): 레이스 올리기가 가장 먼저 멈춤(RACE_WRITE_CUTOFF 기본 0.5 < 소셜 0.6). 503 race_paused.
 * - 보관 2일(어제·오늘 KST). 정리는 일일 cron, 삭제 요청은 내 행 전부.
 */
import { spendWrite } from '../budget';
import { num, type Env } from '../env';
import { HttpError, isInt, isStr } from '../http';
import { kstDay } from './social';

export const RACE_KEY_RE = /^r\d{8}-g\d{1,3}-[0-9a-f]{8}$/;
const GHOST_ID_RE = /^[a-z2-9]{8}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_PATH_B64 = 3300;
/** social.ghost.recording(sampleHz 5, absEscapeByte 0x88)와 같은 값 */
const SAMPLE_HZ = 5, ESCAPE = 0x88;
const LOOK_RANGE = [1, 6] as const, NICK_RANGE = [1, 20] as const;

export const ymdOf = (nowSec: number): string => kstDay(nowSec).replace(/-/g, '');
const ymdOfKey = (k: string): string => k.slice(1, 9);

function identityOf(userId: string, input: Record<string, unknown>): { look: number; nick: number } {
  const look = input['look'], nick = input['nick'];
  if (isInt(look, 1, 999) && isInt(nick, 1, 999)) return { look, nick };
  const h = (i: number) => parseInt(userId.slice(i, i + 4), 16) || 0;
  return { look: LOOK_RANGE[0] + (h(0) % (LOOK_RANGE[1] - LOOK_RANGE[0] + 1)), nick: NICK_RANGE[0] + (h(4) % (NICK_RANGE[1] - NICK_RANGE[0] + 1)) };
}

/** 경로 바이너리 형식 검사 결과(표본 수·escape 수). 형식이 틀리면 null */
export function scanPath(b64: string): { samples: number; escapes: number } | null {
  let raw: string;
  try { raw = atob(b64); } catch { return null; }
  if (raw.length < 5 || raw.charCodeAt(0) !== 1) return null;
  const ne = raw.charCodeAt(1);
  let o = 2 + ne * 3;
  if (o > raw.length) return null;
  let samples = 0, escapes = 0;
  while (o < raw.length) {
    if (raw.charCodeAt(o) === ESCAPE) { if (o + 3 > raw.length) return null; o += 3; escapes++; } else o += 1;
    samples++;
  }
  return samples > 0 ? { samples, escapes } : null;
}

/** 형식 검사(사양 §2-2 server). 첫 표본의 escape(절대 좌표 시작)는 셈에서 뺌 */
export function validRacePath(env: Env, timeDs: number, path: string): boolean {
  const s = scanPath(path);
  if (!s) return false;
  const expect = (timeDs / 10) * SAMPLE_HZ;
  return Math.abs(s.samples - expect) <= 5 && s.escapes - 1 <= num(env.RACE_MAX_ESCAPES, 8);
}

/** 레이스 올리기 예산: 하루 쓰기 예산의 RACE_WRITE_CUTOFF(기본 0.5)를 넘으면 503 race_paused(소셜 0.6보다 먼저 멈춤) */
export async function spendRaceWrite(env: Env, nowSec: number): Promise<void> {
  const ratio = Math.min(num(env.RACE_WRITE_CUTOFF, 0.5), num(env.SOCIAL_WRITE_CUTOFF, 0.6), 1);
  try { await spendWrite(env, nowSec, ratio); } catch (e) {
    if (e instanceof HttpError && e.code === 'paused') throw new HttpError(503, 'race_paused');
    throw e;
  }
}

interface RunRow { time_ds: number; look: number; nick: number; path: string }
const out = (r: RunRow) => ({ timeDs: r.time_ds, look: r.look, nick: r.nick, path: r.path });

function checkKey(env: Env, k: unknown, nowSec: number, todayOnly: boolean): string {
  if (!isStr(k, 10, 32, RACE_KEY_RE)) throw new HttpError(400, 'bad_key');
  const ymd = ymdOfKey(k);
  const today = ymdOf(nowSec);
  if (todayOnly ? ymd !== today : (ymd > today || ymd < ymdOf(nowSec - (Math.max(1, num(env.RACE_RETENTION_DAYS, 2)) - 1) * 86400))) throw new HttpError(404, 'not_found');
  return k;
}

/** 공개 조회: 그 층 상위 N개(시간 순). 엣지 캐시 300초 */
export async function raceTop(env: Env, k: string | null, nowSec: number): Promise<{ runs: ReturnType<typeof out>[] }> {
  const key = checkKey(env, k, nowSec, false);
  const r = await env.DB.prepare('SELECT time_ds, look, nick, path FROM race_runs WHERE ymd = ?1 AND floor_key = ?2 ORDER BY time_ds, created_at LIMIT ?3')
    .bind(ymdOfKey(key), key, num(env.RACE_TOP_N, 10)).all<RunRow>();
  return { runs: r.results.map(out) };
}

/**
 * 친구 오늘 기록 ≤ RACE_FRIENDS_MAX(5): 초대 짝(내가 초대한 사람·나를 초대한 사람) + 기기가 보낸 받은 도전장 id의 보낸 사람.
 * 새 저장 없음(읽기만). 친구 id는 응답에 넣지 않음
 */
export async function raceFriends(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ runs: ReturnType<typeof out>[] }> {
  const key = checkKey(env, input['k'], nowSec, false);
  const ids = Array.isArray(input['ghostIds']) ? [...new Set(input['ghostIds'].filter((x): x is string => isStr(x, 8, 8, GHOST_ID_RE)))].slice(0, 10) : [];
  const ghostCut = nowSec - num(env.GHOST_TTL_DAYS, 30) * 86400;
  const ph = ids.map((_, i) => `?${i + 5}`).join(',');
  const r = await env.DB.prepare(
    `WITH f(uid) AS (
       SELECT p.invitee_id FROM invite_pairs p JOIN invites i ON i.token = p.token WHERE i.inviter_id = ?1
       UNION SELECT i.inviter_id FROM invite_pairs p JOIN invites i ON i.token = p.token WHERE p.invitee_id = ?1
       ${ids.length ? `UNION SELECT owner_id FROM ghosts WHERE created_at >= ?4 AND id IN (${ph})` : ''}
     )
     SELECT time_ds, look, nick, path FROM race_runs WHERE ymd = ?2 AND floor_key = ?3 AND user_id IN (SELECT uid FROM f) AND user_id != ?1
     ORDER BY time_ds LIMIT ${Math.floor(num(env.RACE_FRIENDS_MAX, 5))}`,
  ).bind(userId, ymdOfKey(key), key, ...(ids.length ? [ghostCut, ...ids] : [])).all<RunRow>();
  return { runs: r.results.map(out) };
}

/** 내 오늘 최고 기록 올리기: 오늘 층만, 하루 3번, 더 빠를 때만 바꿈(느리면 쓰기 없이 kept) */
export async function racePut(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ ok: true; kept?: true }> {
  const key = checkKey(env, input['k'], nowSec, true);
  const timeDs = input['timeDs'], path = input['path'];
  const lo = num(env.RACE_TIME_MIN_SEC, 20) * 10, hi = num(env.RACE_TIME_MAX_SEC, 120) * 10;
  if (!isInt(timeDs, lo, hi)) throw new HttpError(400, 'bad_time');
  if (typeof path !== 'string' || path.length > MAX_PATH_B64) throw new HttpError(413, 'path_too_large');
  if (!B64_RE.test(path) || !validRacePath(env, timeDs, path)) throw new HttpError(400, 'bad_path');
  const ymd = ymdOfKey(key);
  const cur = await env.DB.prepare('SELECT time_ds, puts, floor_key FROM race_runs WHERE ymd = ?1 AND user_id = ?2').bind(ymd, userId).first<{ time_ds: number; puts: number; floor_key: string }>();
  if (cur && cur.puts >= num(env.RACE_PUT_PER_DAY, 3)) throw new HttpError(429, 'race_daily_limit');
  if (cur && cur.floor_key === key && cur.time_ds <= timeDs) return { ok: true, kept: true };
  const me = identityOf(userId, input);
  await spendRaceWrite(env, nowSec);
  await env.DB.prepare(
    `INSERT INTO race_runs(ymd, user_id, floor_key, time_ds, look, nick, path, puts, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)
     ON CONFLICT(ymd, user_id) DO UPDATE SET floor_key = excluded.floor_key, time_ds = excluded.time_ds, look = excluded.look, nick = excluded.nick,
       path = excluded.path, puts = race_runs.puts + 1, created_at = excluded.created_at`,
  ).bind(ymd, userId, key, timeDs, me.look, me.nick, path, nowSec).run();
  return { ok: true };
}

/** 삭제 요청: 내 레이스 기록 전부 */
export function deleteRaceStatements(env: Env, user: string) {
  return [env.DB.prepare('DELETE FROM race_runs WHERE user_id = ?1').bind(user)];
}

/** cron: 보관 2일(어제·오늘 KST)보다 오래된 행 삭제 */
export function cleanupRaceStatements(env: Env, now: number) {
  const keepFrom = ymdOf(now - (Math.max(1, num(env.RACE_RETENTION_DAYS, 2)) - 1) * 86400);
  return [env.DB.prepare('DELETE FROM race_runs WHERE ymd < ?1').bind(keepFrom)];
}
