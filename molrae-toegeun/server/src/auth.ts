/**
 * 사용자 식별: 토스 익명 사용자 키(getUserKeyForGame = User.getAnonymousKey의 hash)만 쓴다.
 * - 원래 키는 저장하지 않고 HMAC(USER_PEPPER, key)의 앞 32자(hex)를 내부 id로 쓴다(가명 처리).
 * - 세션 토큰 = base64url(JSON{u,exp}).base64url(HMAC(SESSION_SECRET, payload)). 서버에 세션 저장 없음(쓰기 0).
 */
import { isMock, num, type Env } from './env';
import { HttpError } from './http';

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

function b64url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): string {
  return atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
}

/** 실서비스에서 비밀값이 없으면 시작하지 않는다. mock은 개발용 고정값 허용 */
function secret(env: Env, name: 'SESSION_SECRET' | 'USER_PEPPER'): string {
  const v = env[name];
  if (v && v.length >= 16) return v;
  if (isMock(env)) return `dev-only-${name}`;
  throw new HttpError(503, 'server_misconfigured');
}

export async function userIdOf(env: Env, anonKey: string): Promise<string> {
  return hex(await hmac(secret(env, 'USER_PEPPER'), anonKey)).slice(0, 32);
}

export async function issueToken(env: Env, userId: string, nowSec: number): Promise<{ token: string; exp: number }> {
  const exp = nowSec + num(env.SESSION_TTL_SEC, 30 * 86400);
  const payload = b64url(enc.encode(JSON.stringify({ u: userId, exp })));
  const sig = b64url(await hmac(secret(env, 'SESSION_SECRET'), payload));
  return { token: `${payload}.${sig}`, exp };
}

/** Authorization: Bearer 토큰 검사 → 내부 사용자 id. 실패 401 */
export async function requireUser(env: Env, req: Request, nowSec: number): Promise<string> {
  const h = req.headers.get('Authorization') ?? '';
  const m = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(h);
  if (!m) throw new HttpError(401, 'no_token');
  const [, payload, sig] = m as unknown as [string, string, string];
  const want = b64url(await hmac(secret(env, 'SESSION_SECRET'), payload));
  if (want.length !== sig.length) throw new HttpError(401, 'bad_token');
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) throw new HttpError(401, 'bad_token');
  let p: { u?: unknown; exp?: unknown };
  try { p = JSON.parse(fromB64url(payload)) as { u?: unknown; exp?: unknown }; } catch { throw new HttpError(401, 'bad_token'); }
  if (typeof p.u !== 'string' || typeof p.exp !== 'number' || p.exp < nowSec) throw new HttpError(401, 'expired');
  return p.u;
}
