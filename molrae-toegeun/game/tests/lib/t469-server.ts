/// <reference types="node" />
/** T-245 서버 대역: server/src handle()을 fake D1(node:sqlite)로 node http에 올림. 실행: QA_PORT(기본 8787)
 *  제어: GET /__down?on=1|0 (연결 끊기), GET /__log (모든 /v1 응답 본문 JSONL), GET /__ids (DB의 가명 id 전부), GET /__dump?t=ghosts|notes|... */
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { handle } from '../../../server/src/index';
import type { Env } from '../../../server/src/env';
import { fakeD1, fakeKV } from '../../../server/tests/fakes';

const SCHEMA = process.env['QA_SCHEMA'] ?? fileURLToPath(new URL('../../../server/schema.sql', import.meta.url));
const KV = fakeKV({ 'config:current': JSON.stringify({ v: 1, version: 't469', set: { 'ads.interstitial.everyNGames': 5 } }) });
const env: Env = { DB: fakeD1(SCHEMA), CONFIG: KV, MODE: 'mock', ALLOWED_ORIGINS: 'http://localhost:5179', ...({ SOCIAL_SYNC_MIN_SEC: '0' } as object) };
let down = false;
const log: { method: string; path: string; status: number; body: string }[] = [];
createServer(async (rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  if (url.pathname === '/__down') { down = url.searchParams.get('on') === '1'; rs.end('ok'); return; }
  if (url.pathname === '/__seed') { const n = Number(url.searchParams.get('n') ?? '0'); const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); await env.DB.prepare('INSERT INTO kaltoe_daily(day, count) VALUES(?1, ?2) ON CONFLICT(day) DO UPDATE SET count = ?2').bind(day, n).run(); rs.end('ok'); return; }
  if (url.pathname === '/__pause') { env.PAUSED = url.searchParams.get('on') === '1' ? '1' : ''; rs.end('ok'); return; }
  if (url.pathname === '/__log') { rs.setHeader('content-type', 'application/json'); rs.end(JSON.stringify(log)); return; }
  if (url.pathname === '/__ids') {
    const ids = new Set<string>();
    for (const [t, c] of [['ghosts', 'owner_id'], ['notes', 'user_id'], ['ghost_reacts', 'user_id'], ['note_votes', 'user_id']] as const) {
      for (const r of (await env.DB.prepare(`SELECT ${c} AS v FROM ${t}`).all<{ v: string }>()).results) ids.add(r.v);
    }
    rs.setHeader('content-type', 'application/json'); rs.end(JSON.stringify([...ids])); return;
  }
  if (url.pathname === '/__dump') {
    const t = url.searchParams.get('t') ?? '';
    if (!/^[a-z_]+$/.test(t)) { rs.statusCode = 400; rs.end('bad'); return; }
    rs.setHeader('content-type', 'application/json');
    rs.end(JSON.stringify((await env.DB.prepare(`SELECT * FROM ${t}`).all()).results)); return;
  }
  if (down) { rq.socket.destroy(); return; }
  const chunks: Buffer[] = [];
  for await (const c of rq) chunks.push(c as Buffer);
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rq.headers)) if (typeof v === 'string') headers[k] = v;
  headers['CF-Connecting-IP'] = '10.0.0.1';
  const init: RequestInit = { method: rq.method ?? 'GET', headers };
  if (rq.method === 'POST') init.body = Buffer.concat(chunks);
  const res = await handle(new Request(`http://api.local${rq.url}`, init), env);
  const text = await res.text();
  log.push({ method: rq.method ?? '', path: url.pathname + url.search, status: res.status, body: text });
  res.headers.forEach((v, k) => rs.setHeader(k, v));

  rs.statusCode = res.status; rs.end(text);
}).listen(Number(process.env['QA_PORT'] ?? 8787), () => console.log('t248 server up'));
