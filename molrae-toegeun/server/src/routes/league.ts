/**
 * T-278(REQ-040 4단계, D-206·D-207) ④주간 리그. 게임 판정·보상과 무관(표시 전용 칭호, 포인트·아이템·확률 없음).
 * - 참가는 기기에서 동의한 사람만(POST /v1/league/join). 서버는 동의 여부를 따로 저장하지 않는다(참가 = 이번 주 행).
 * - 점수 = 기록 판 칼퇴 별. 하루 최대 LEAGUE_DAILY_MAX(15)로 자르고, 기존 /v1/social/sync 본문의 league {day, score}로 받는다(요청 추가 0).
 *   하루 점수가 늘었을 때만, 하루 LEAGUE_PUTS_PER_DAY(2)번까지 행을 갱신(쓰기 1행). 지난날 소급 없음(day = 오늘 KST만).
 * - 그룹 배정: 그 주 첫 점수(또는 참가 동의) 때 같은 직급대(0~2)의 열린 그룹에 30명씩 차례로(순번 1 + 멤버 1 = 쓰기 2행).
 * - 마감 cron 없음(lazy_on_read). 그룹 조회는 공개 GET(가명 id 없이 자리 번호·모습·별명 번호·점수만) — 등수·칭호는 기기가 데이터 규칙으로 계산.
 * - 무료 한도 멈춤 순서(D-207): 레이스 올리기(0.5) → 리그 점수(LEAGUE_WRITE_CUTOFF 0.55) → 기존 소셜(0.6).
 * - 보관 2주(이번 주·지난주). 정리는 일일 cron, 삭제 요청은 내 행 전부.
 */
import { spendWrite } from '../budget';
import { num, type Env } from '../env';
import { HttpError, isInt, isStr } from '../http';
import { ymdOf } from './race';

const LOOK_RANGE = [1, 6] as const, NICK_RANGE = [1, 20] as const;
export const WEEK_RE = /^w\d{6}$/;

/** KST 날짜 기준 ISO 주 id `w{yyyy}{ww}`(월요일 0시 경계, live.league.week) */
export function weekOf(nowSec: number): string {
  const d = new Date((nowSec + 9 * 3600) * 1000);
  const dow = (d.getUTCDay() + 6) % 7; // 월 = 0
  const th = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow + 3)); // 그 주 목요일
  const y = th.getUTCFullYear();
  const wk = 1 + Math.floor((th.getTime() - Date.UTC(y, 0, 1)) / 86400000 / 7);
  return `w${y}${String(wk).padStart(2, '0')}`;
}
/** 월 = 0 … 일 = 6 (KST) */
export const dayIdxOf = (nowSec: number): number => (new Date((nowSec + 9 * 3600) * 1000).getUTCDay() + 6) % 7;
export const prevWeekOf = (nowSec: number): string => weekOf(nowSec - 7 * 86400);

const cfg = (env: Env) => ({
  size: Math.max(2, Math.floor(num(env.LEAGUE_GROUP_SIZE, 30))),
  dailyMax: Math.max(1, Math.floor(num(env.LEAGUE_DAILY_MAX, 15))),
  weeklyMax: Math.max(1, Math.floor(num(env.LEAGUE_WEEKLY_MAX, 105))),
  puts: Math.max(1, Math.floor(num(env.LEAGUE_PUTS_PER_DAY, 2))),
  brackets: Math.max(1, Math.floor(num(env.LEAGUE_BRACKETS, 3))),
});

function identityOf(userId: string, o: Record<string, unknown>): { look: number; nick: number } {
  const look = o['look'], nick = o['nick'];
  if (isInt(look, 1, 999) && isInt(nick, 1, 999)) return { look, nick };
  const h = (i: number) => parseInt(userId.slice(i, i + 4), 16) || 0;
  return { look: LOOK_RANGE[0] + (h(0) % (LOOK_RANGE[1] - LOOK_RANGE[0] + 1)), nick: NICK_RANGE[0] + (h(4) % (NICK_RANGE[1] - NICK_RANGE[0] + 1)) };
}

/** 리그 쓰기 예산: 하루 쓰기 예산의 LEAGUE_WRITE_CUTOFF(기본 0.55)를 넘으면 503 league_paused(레이스 0.5 다음, 소셜 0.6 앞) */
export async function spendLeagueWrite(env: Env, nowSec: number, n = 1): Promise<void> {
  const ratio = Math.min(num(env.LEAGUE_WRITE_CUTOFF, 0.55), num(env.SOCIAL_WRITE_CUTOFF, 0.6), 1);
  for (let i = 0; i < n; i++) {
    try { await spendWrite(env, nowSec, ratio); } catch (e) {
      if (e instanceof HttpError && e.code === 'paused') throw new HttpError(503, 'league_paused');
      throw e;
    }
  }
}

/** 기기에 돌려주는 내 자리(가명 id 대신 그룹 안 자리 번호 s로 내 줄을 찾음) */
export interface Placement { w: string; b: number; g: number; s: number }
interface MemberRow { bracket: number; group_no: number; slot: number; score: number; day_ymd: string; day_score: number; day_puts: number; days_mask: number }
const placeOf = (w: string, r: Pick<MemberRow, 'bracket' | 'group_no' | 'slot'>): Placement => ({ w, b: r.bracket, g: r.group_no, s: r.slot });
const popcount = (m: number): number => { let n = 0; for (let x = m & 0x7f; x; x &= x - 1) n++; return n; };

async function rowOf(env: Env, week: string, userId: string): Promise<MemberRow | null> {
  return env.DB.prepare('SELECT bracket, group_no, slot, score, day_ymd, day_score, day_puts, days_mask FROM league_members WHERE week = ?1 AND user_id = ?2')
    .bind(week, userId).first<MemberRow>();
}

/** 이번 주 배정(쓰기 2행: 순번 + 멤버). 첫 점수를 같이 넣을 수 있음 */
async function assign(env: Env, userId: string, week: string, bracket: number, o: Record<string, unknown>, nowSec: number, first: { ymd: string; score: number; bit: number } | null): Promise<Placement> {
  const C = cfg(env);
  await spendLeagueWrite(env, nowSec, 2);
  const seq = await env.DB.prepare('INSERT INTO league_seq(week, bracket, next) VALUES(?1, ?2, 1) ON CONFLICT(week, bracket) DO UPDATE SET next = next + 1 RETURNING next')
    .bind(week, bracket).first<{ next: number }>();
  const idx = Math.max(0, (seq?.next ?? 1) - 1);
  const me = identityOf(userId, o);
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO league_members(week, user_id, bracket, group_no, slot, look, nick, score, day_ymd, day_score, day_puts, days_mask, updated_at)
     VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?8, ?10, ?11, ?12)`,
  ).bind(week, userId, bracket, Math.floor(idx / C.size), idx % C.size, me.look, me.nick, first?.score ?? 0, first?.ymd ?? '', first ? 1 : 0, first?.bit ?? 0, nowSec).run();
  if (r.meta.changes === 0) { // 동시에 다른 요청이 먼저 넣음 → 그 행(순번 1칸은 빈자리로 남음)
    const cur = await rowOf(env, week, userId);
    if (cur) return placeOf(week, cur);
  }
  return { w: week, b: bracket, g: Math.floor(idx / C.size), s: idx % C.size };
}

/** POST /v1/league/join: 참가 동의 → 이번 주 배정(이미 있으면 쓰기 없이 그 자리) */
export async function leagueJoin(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ cur: Placement }> {
  const b = input['bracket'];
  if (!isInt(b, 0, cfg(env).brackets - 1)) throw new HttpError(400, 'bad_bracket');
  const week = weekOf(nowSec);
  const cur = await rowOf(env, week, userId);
  return { cur: cur ? placeOf(week, cur) : await assign(env, userId, week, b, input, nowSec, null) };
}

/** POST /v1/league/me: 이번 주·지난주 내 자리(읽기만). 지난주는 출근한 날 수(days)를 같이 — '꾸준히 출근한 분' 칭호 계산용 */
export async function leagueMe(env: Env, userId: string, nowSec: number): Promise<{ week: string; cur: Placement | null; prev: (Placement & { days: number }) | null }> {
  const week = weekOf(nowSec), pw = prevWeekOf(nowSec);
  const [c, p] = await Promise.all([rowOf(env, week, userId), rowOf(env, pw, userId)]);
  return { week, cur: c ? placeOf(week, c) : null, prev: p ? { ...placeOf(pw, p), days: popcount(p.days_mask) } : null };
}

export interface LeagueAck extends Placement { sc: number; cap?: 1 }

/**
 * social/sync 본문의 league {day, score, bracket, look?, nick?} 처리. 형식이 틀리거나 지난날이면 무시(undefined).
 * 리그 예산 멈춤이면 undefined(동기화의 다른 부분은 계속). 그 주 행이 없으면 첫 점수 = 배정.
 */
export async function leagueScore(env: Env, userId: string, raw: unknown, nowSec: number): Promise<LeagueAck | undefined> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const C = cfg(env);
  const ymd = ymdOf(nowSec);
  if (!isStr(o['day'], 8, 8) || o['day'] !== ymd || !isInt(o['score'], 1, 1000)) return undefined;
  const score = Math.min(o['score'], C.dailyMax);
  const week = weekOf(nowSec), bit = 1 << dayIdxOf(nowSec);
  try {
    const row = await rowOf(env, week, userId);
    if (!row) {
      const b = o['bracket'];
      if (!isInt(b, 0, C.brackets - 1)) return undefined;
      return { ...(await assign(env, userId, week, b, o, nowSec, { ymd, score, bit })), sc: score };
    }
    const same = row.day_ymd === ymd;
    if (same && row.day_puts >= C.puts) return { ...placeOf(week, row), sc: row.day_score, cap: 1 };
    if (same && score <= row.day_score) return { ...placeOf(week, row), sc: row.day_score };
    const delta = same ? score - row.day_score : score;
    await spendLeagueWrite(env, nowSec);
    await env.DB.prepare(
      `UPDATE league_members SET score = MIN(?3, score + ?4), day_ymd = ?5, day_score = ?6, day_puts = ?7, days_mask = days_mask | ?8, updated_at = ?9
       WHERE week = ?1 AND user_id = ?2`,
    ).bind(week, userId, C.weeklyMax, delta, ymd, score, same ? row.day_puts + 1 : 1, bit, nowSec).run();
    return { ...placeOf(week, row), sc: score };
  } catch (e) {
    if (e instanceof HttpError && e.status === 503) return undefined;
    throw e;
  }
}

/**
 * GET /v1/league/group?w=&b=&g= 공개 조회(엣지 캐시: 이번 주 300초, 지난주 1일).
 * 응답 = 자리 번호·모습·별명 번호·점수만(가명 id·출근 요일 없음). 이번 주·지난주만.
 */
export async function leagueGroup(env: Env, q: URLSearchParams, nowSec: number): Promise<{ closed: boolean; rows: { s: number; l: number; n: number; sc: number }[] }> {
  const w = q.get('w') ?? '', b = Number(q.get('b')), g = Number(q.get('g'));
  if (!WEEK_RE.test(w) || !isInt(b, 0, cfg(env).brackets - 1) || !isInt(g, 0, 99999)) throw new HttpError(400, 'bad_group');
  const cur = weekOf(nowSec);
  if (w !== cur && w !== prevWeekOf(nowSec)) throw new HttpError(404, 'not_found');
  const r = await env.DB.prepare('SELECT slot, look, nick, score FROM league_members WHERE week = ?1 AND bracket = ?2 AND group_no = ?3 ORDER BY score DESC, slot LIMIT ?4')
    .bind(w, b, g, cfg(env).size).all<{ slot: number; look: number; nick: number; score: number }>();
  return { closed: w !== cur, rows: r.results.map((x) => ({ s: x.slot, l: x.look, n: x.nick, sc: x.score })) };
}

/** 삭제 요청: 내 리그 행 전부(순번 표는 개인과 연결 없음) */
export function deleteLeagueStatements(env: Env, user: string) {
  return [env.DB.prepare('DELETE FROM league_members WHERE user_id = ?1').bind(user)];
}

/** cron: 보관 2주(이번 주·지난주)보다 오래된 행 삭제. 주 id는 0 채움이라 문자열 비교 = 시간 순 */
export function cleanupLeagueStatements(env: Env, now: number) {
  const keepFrom = prevWeekOf(now);
  return [
    env.DB.prepare('DELETE FROM league_members WHERE week < ?1').bind(keepFrom),
    env.DB.prepare('DELETE FROM league_seq WHERE week < ?1').bind(keepFrom),
  ];
}
