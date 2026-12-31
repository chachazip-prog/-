/**
 * 원격 설정(정적 JSON). KV 키 'config:current'에 넣어 두면 그대로 내려준다(쓰기는 배포 때 사람이 1회).
 * 덮어쓰기 가능한 경로는 게임 클라이언트의 허용 목록(데이터 server.remoteConfig.allow)이 최종 판단한다. 서버는 모양만 확인.
 * 읽기 절약: 엣지 캐시(CONFIG_CACHE_SEC, 기본 300초) → KV 읽기는 캐시가 빌 때만.
 */
import { num, type Env } from '../env';
import { json } from '../http';
import { readDaily } from './daily';

interface EdgeCache { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> }

function edgeCache(): EdgeCache | null {
  const c = (globalThis as { caches?: { default?: EdgeCache } }).caches;
  return c?.default ?? null;
}

export function validConfig(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  if (c['v'] !== 1 || typeof c['version'] !== 'string') return false;
  const set = c['set'];
  if (!set || typeof set !== 'object' || Array.isArray(set)) return false;
  return Object.values(set as Record<string, unknown>).every((x) => typeof x === 'number' || typeof x === 'boolean' || typeof x === 'string');
}

/**
 * T-271: 응답에 오늘의 변형 daily {date, audit, bossMood}를 붙인다(KV 'daily:current', 오늘 값일 때만). 요청 추가 0.
 * 캐시는 KST 자정을 넘기지 않게 max-age를 자정까지 남은 초로 줄인다(어제 값이 캐시에 남지 않게).
 */
export async function getConfig(env: Env, req: Request, cors: Record<string, string>, nowSec = Math.floor(Date.now() / 1000)): Promise<Response> {
  const cache = edgeCache();
  const key = new Request(new URL('/v1/config', req.url).toString());
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return withHeaders(hit, cors);
  }
  const raw = await env.CONFIG.get('config:current');
  let body: unknown = null;
  try { body = raw ? JSON.parse(raw) as unknown : null; } catch { body = null; }
  const toMidnight = 86400 - ((nowSec + 9 * 3600) % 86400);
  const maxAge = Math.max(1, Math.min(num(env.CONFIG_CACHE_SEC, 300), toMidnight));
  const daily = await readDaily(env, nowSec).catch(() => null);
  const base = validConfig(body) ? body as Record<string, unknown> : { v: 1, version: 'none', set: {} };
  const res = json(daily ? { ...base, daily } : base, 200, { 'Cache-Control': `public, max-age=${maxAge}` });
  if (cache) await cache.put(key, res.clone());
  return withHeaders(res, cors);
}

function withHeaders(res: Response, extra: Record<string, string>): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}
