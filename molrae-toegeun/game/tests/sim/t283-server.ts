/// <reference types="node" />
/** T-283 서버: 빌려준 도전장(lendAsSnitch) 저장·조회 표시와 삭제 요청 뒤 조회 404. handle() + fake D1(t277 방식). 실행: tests/run-t283.sh 와 같은 esbuild 번들 */
import { fileURLToPath } from 'node:url';
import { handle } from '../../../server/src/index';
import type { Env } from '../../../server/src/env';
import { fakeD1, fakeKV } from '../../../server/tests/fakes';
type O = Record<string, unknown>;
const SCHEMA = process.env['QA_SCHEMA'] ?? fileURLToPath(new URL('../../../server/schema.sql', import.meta.url));
const ORIGIN = 'https://mini.example', T0 = 1_800_000_000;
const env: Env = { DB: fakeD1(SCHEMA), CONFIG: fakeKV({}), MODE: 'mock', ALLOWED_ORIGINS: ORIGIN };
let fails = 0, total = 0;
const check = (n: string, ok: boolean, d = ''): void => { total++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  — ${d}` : ''}`); if (!ok) fails++; };
async function call(path: string, body?: unknown, token?: string, method = 'POST'): Promise<{ status: number; j: O; h: Headers }> {
  const headers: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const init: RequestInit = { method, headers }; if (body !== undefined) init.body = JSON.stringify(body);
  const res = await handle(new Request(`https://api.example${path}`, init), env, T0);
  const t = await res.text(); return { status: res.status, j: (t ? JSON.parse(t) : {}) as O, h: res.headers };
}
const sess = async (k: string) => (await call('/v1/session', { anonKey: k })).j['token'] as string;
const mkPath = (n: number) => btoa(String.fromCharCode(1, 0, 0x88, 10, 10, ...Array(n - 1).fill(0)));
const a = await sess('qa-t283-lender-01'), b = await sess('qa-t283-other-01');
const mk = async (tok: string, extra: O) => (await call('/v1/ghost/create', { floorKey: 'd12-g3-0123abcd', day: 12, timeDs: 400, boost: 0, path: mkPath(200), ...extra }, tok)).j['id'] as string;
const g1 = await mk(a, { lendAsSnitch: 1 }), g2 = await mk(a, {}), g3 = await mk(a, { lendAsSnitch: true }), g4 = await mk(b, { lendAsSnitch: 1 });
const get = (id: string) => call(`/v1/ghost/${id}`, undefined, undefined, 'GET');
const r1 = await get(g1), r2 = await get(g2), r3 = await get(g3);
check('빌려준 도전장 조회에 lend:1', r1.status === 200 && (r1.j['ghost'] as O)['lend'] === 1, JSON.stringify(r1.j['ghost'] ?? r1.j).slice(0, 120));
check('빌려주지 않은 도전장(기본)은 lend 필드 없음', r2.status === 200 && !('lend' in (r2.j['ghost'] as O)));
check('lendAsSnitch가 정확히 1이 아니면(true) 빌려주지 않음으로 저장', r3.status === 200 && !('lend' in (r3.j['ghost'] as O)));
console.log('GET 캐시 헤더:', r1.h.get('cache-control'));
const del = await call('/v1/me/delete', {}, a);
const d1 = await get(g1), d2 = await get(g2), d4 = await get(g4);
check('삭제 요청 200', del.status === 200, String(del.status));
check('삭제 뒤 빌려준 도전장 조회 404', d1.status === 404, String(d1.status));
check('삭제 뒤 빌려주지 않은 내 도전장도 404', d2.status === 404, String(d2.status));
check('남의 빌려준 도전장은 유지(200, lend:1)', d4.status === 200 && (d4.j['ghost'] as O)['lend'] === 1, String(d4.status));
const left = (await env.DB.prepare('SELECT COUNT(*) AS n FROM ghosts WHERE lend = 1').first<{ n: number }>())?.n;
check('DB: lend=1 행은 남의 것 1행만', left === 1, String(left));
console.log(`\n[t283-server] ${total - fails}/${total} PASS`);
process.exit(fails ? 1 : 0);
