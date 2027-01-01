/**
 * 친구 초대 양방향(D-143 유지 + D-182). 링크에는 지금처럼 숫자 코드(외형·별명 번호)만, 여기에 숫자 토큰 하나를 더한다.
 * 서버는 '짝 정보'만 보관: 토큰 → 보낸 사람(내부 id), 받은 사람(내부 id) + 각자의 숫자 코드. 이름·닉네임·토스 키 원문 없음.
 * 보상 없음(보내는 쪽·받는 쪽 모두). 받은 사람의 숫자 코드를 보낸 사람 게임에 도우미로 보여 주는 용도뿐.
 */
import { spendWrite, dayOf } from '../budget';
import { num, type Env } from '../env';
import { HttpError, isInt, isStr } from '../http';
import { identityOf } from './social';

const TOKEN_RE = /^\d{10}$/;

function newToken(): string {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  // 10자리(앞자리 1~9). 충돌은 PRIMARY KEY로 막고 재시도
  return String(1_000_000_000 + ((a[0]! * 4294967296 + a[1]!) % 9_000_000_000));
}

const codeOf = (v: unknown): { look: number; nick: number } | null => {
  if (!v || typeof v !== 'object') return null;
  const c = v as Record<string, unknown>;
  return isInt(c['look'], 1, 999) && isInt(c['nick'], 1, 999) ? { look: c['look'], nick: c['nick'] } : null;
};

export async function createInvite(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ token: string }> {
  const code = codeOf(input['code']);
  if (!code) throw new HttpError(400, 'bad_code');
  const dayStart = Math.floor(Date.parse(dayOf(nowSec)) / 1000);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM invites WHERE inviter_id = ?1 AND created_at >= ?2').bind(userId, dayStart).first<{ n: number }>();
  if ((n?.n ?? 0) >= num(env.INVITE_CREATE_PER_DAY, 10)) throw new HttpError(429, 'invite_daily_limit');
  await spendWrite(env, nowSec);
  for (let i = 0; i < 3; i++) {
    const token = newToken();
    const r = await env.DB.prepare('INSERT OR IGNORE INTO invites(token, inviter_id, look, nick, created_at) VALUES(?1, ?2, ?3, ?4, ?5)')
      .bind(token, userId, code.look, code.nick, nowSec).run();
    if (r.meta.changes > 0) return { token };
  }
  throw new HttpError(503, 'token_retry');
}

export type AcceptResult = 'added' | 'duplicate' | 'own' | 'invalid' | 'full';

export async function acceptInvite(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ result: AcceptResult }> {
  const token = input['token'];
  if (!isStr(token, 10, 10, TOKEN_RE)) return { result: 'invalid' };
  const inv = await env.DB.prepare('SELECT inviter_id, created_at FROM invites WHERE token = ?1').bind(token).first<{ inviter_id: string; created_at: number }>();
  if (!inv || inv.created_at < nowSec - num(env.INVITE_TTL_DAYS, 30) * 86400) return { result: 'invalid' };
  if (inv.inviter_id === userId) return { result: 'own' };
  const dup = await env.DB.prepare('SELECT 1 AS x FROM invite_pairs WHERE token = ?1 AND invitee_id = ?2').bind(token, userId).first();
  if (dup) return { result: 'duplicate' };
  const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM invite_pairs WHERE token = ?1').bind(token).first<{ n: number }>();
  if ((cnt?.n ?? 0) >= num(env.INVITE_MAX_ACCEPTS, 20)) return { result: 'full' };
  // D-184: 자기 동료를 정한 적 없으면 가명 id로 정한 기본 모습·별명(보낸 사람 쪽에 표시)
  const code = codeOf(input['code']) ?? identityOf(userId, {});
  await spendWrite(env, nowSec);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO invite_pairs(token, invitee_id, look, nick, created_at) VALUES(?1, ?2, ?3, ?4, ?5)')
    .bind(token, userId, code.look, code.nick, nowSec).run();
  return { result: r.meta.changes > 0 ? 'added' : 'duplicate' };
}

/** 내 초대를 받아 준 사람들의 숫자 코드(since 이후, 코드 없는 사람은 제외) */
export async function myInviteAccepts(env: Env, userId: string, input: Record<string, unknown>): Promise<{ accepts: { look: number; nick: number; at: number }[]; cursor: number }> {
  const since = isInt(input['since'], 0, 1e11) ? input['since'] : 0;
  const r = await env.DB.prepare(
    `SELECT p.look AS look, p.nick AS nick, p.created_at AS at FROM invite_pairs p JOIN invites i ON i.token = p.token
     WHERE i.inviter_id = ?1 AND p.created_at > ?2 AND p.look IS NOT NULL AND p.nick IS NOT NULL ORDER BY p.created_at LIMIT 50`,
  ).bind(userId, since).all<{ look: number; nick: number; at: number }>();
  const accepts = r.results;
  return { accepts, cursor: accepts.length ? accepts[accepts.length - 1]!.at : since };
}
