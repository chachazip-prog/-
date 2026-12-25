import { isMock, type Env } from './env';

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export function allowedOrigin(env: Env, origin: string | null): string | null {
  if (!origin) return null;
  const list = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return isMock(env) ? origin : null;
  return list.includes(origin) ? origin : null;
}

export function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const o = allowedOrigin(env, origin);
  if (!o) return {};
  return {
    'Access-Control-Allow-Origin': o,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
}

/** 요청 본문 JSON(크기 제한). 잘못되면 400 */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, 'too_large');
  if (!text) return {};
  try {
    const v = JSON.parse(text) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* 아래에서 400 */ }
  throw new HttpError(400, 'bad_json');
}

export const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
export const isStr = (v: unknown, lo: number, hi: number, re?: RegExp): v is string =>
  typeof v === 'string' && v.length >= lo && v.length <= hi && (!re || re.test(v));
