/**
 * 서버 단위 테스트(로컬, mock 모드). `npm test` (server/)
 * 실제 D1 대신 node:sqlite로 같은 SQL을 실행한다. 실패 시 종료 코드 1.
 */
import { fileURLToPath } from 'node:url';
import { cleanup, handle } from '../src/index';
import type { Env } from '../src/env';
import { parseOrder, parseVerify } from '../src/toss';
import { fakeD1, fakeKV } from './fakes';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

const SCHEMA = fileURLToPath(new URL('../schema.sql', import.meta.url));
const ORIGIN = 'https://mini.example';
const T0 = 1_800_000_000;

function mkEnv(over: Partial<Env> = {}): Env {
  return {
    DB: fakeD1(SCHEMA),
    CONFIG: fakeKV({ 'config:current': JSON.stringify({ v: 1, version: '2026-12-08a', set: { 'ads.interstitial.everyNDays': 3 } }) }),
    MODE: 'mock', ALLOWED_ORIGINS: ORIGIN, ...over,
  };
}

async function call(env: Env, path: string, body?: unknown, token?: string, now = T0, method = 'POST'): Promise<{ status: number; j: Record<string, unknown>; h: Headers }> {
  const headers: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await handle(new Request(`https://api.example${path}`, init), env, now);
  const text = await res.text();
  return { status: res.status, j: (text ? JSON.parse(text) : {}) as Record<string, unknown>, h: res.headers };
}

async function session(env: Env, key: string, now = T0): Promise<string> {
  const r = await call(env, '/v1/session', { anonKey: key }, undefined, now);
  return r.j['token'] as string;
}

async function main(): Promise<void> {
  // ── 세션
  {
    const env = mkEnv();
    const ok = await call(env, '/v1/session', { anonKey: 'hashAAAAAAAA1' });
    check('세션 발급', ok.status === 200 && typeof ok.j['token'] === 'string');
    check('CORS 허용 Origin 반영', ok.h.get('Access-Control-Allow-Origin') === ORIGIN);
    const bad = await call(env, '/v1/session', { anonKey: 'x' });
    check('짧은 키 거절', bad.status === 400);
    const noTok = await call(env, '/v1/save/get', {});
    check('토큰 없으면 401', noTok.status === 401);
    const t = ok.j['token'] as string;
    const forged = t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA');
    check('변조 토큰 401', (await call(env, '/v1/save/get', {}, forged)).status === 401);
    check('만료 토큰 401', (await call(env, '/v1/save/get', {}, t, T0 + 31 * 86400)).status === 401);
    const pre = await handle(new Request('https://api.example/v1/save/get', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env, T0);
    check('허용 밖 Origin은 CORS 헤더 없음', pre.headers.get('Access-Control-Allow-Origin') === null);
    const tossNoSecret = mkEnv({ MODE: 'toss' });
    check('실서비스 모드에서 비밀값·인증서 없으면 503', (await call(tossNoSecret, '/v1/session', { anonKey: 'hashAAAAAAAA1' })).status === 503);
  }
  // ── 진행 저장: 진행 많은 쪽 우선
  {
    const env = mkEnv();
    const a = await session(env, 'userA-hash-0001');
    const b = await session(env, 'userB-hash-0002');
    check('처음엔 저장 없음', (await call(env, '/v1/save/get', {}, a)).j['save'] === null);
    const p1 = await call(env, '/v1/save/put', { score: 100, body: { progress: { unlockedDay: 3 } } }, a);
    check('저장 수락', p1.j['accepted'] === true && p1.j['rev'] === 1);
    const p2 = await call(env, '/v1/save/put', { score: 50, body: { progress: { unlockedDay: 2 } } }, a);
    check('진행 적은 저장은 거절', p2.j['accepted'] === false && p2.j['score'] === 100);
    const p3 = await call(env, '/v1/save/put', { score: 100, body: { progress: { unlockedDay: 3, x: 1 } } }, a, T0 + 5);
    check('같은 점수는 새 저장 수락', p3.j['accepted'] === true && p3.j['rev'] === 2);
    const g = await call(env, '/v1/save/get', {}, a);
    const save = g.j['save'] as { score: number; body: { progress: { x?: number } } };
    check('저장 읽기', save.score === 100 && save.body.progress.x === 1);
    check('다른 사용자와 분리', (await call(env, '/v1/save/get', {}, b)).j['save'] === null);
    const big = await call(env, '/v1/save/put', { score: 1, body: { pad: 'x'.repeat(20000) } }, b);
    check('너무 큰 저장 거절(413)', big.status === 413);
    check('잘못된 점수 400', (await call(env, '/v1/save/put', { score: -1, body: {} }, b)).status === 400);
  }
  // ── 주문: 멱등·다른 계정 차단
  {
    const env = mkEnv();
    const a = await session(env, 'userA-hash-0001');
    const b = await session(env, 'userB-hash-0002');
    const c1 = await call(env, '/v1/orders/claim', { orderId: 'mock-1', sku: 'item_cloak_3' }, a);
    check('주문 기록', c1.j['result'] === 'recorded');
    const c2 = await call(env, '/v1/orders/claim', { orderId: 'mock-1', sku: 'item_cloak_3' }, a);
    check('같은 주문 재요청 = already(멱등)', c2.j['result'] === 'already');
    const c3 = await call(env, '/v1/orders/claim', { orderId: 'mock-1', sku: 'item_cloak_3' }, b);
    check('다른 계정이 같은 주문 → 409', c3.status === 409);
    const c4 = await call(env, '/v1/orders/claim', { orderId: 'fake-9', sku: 'item_cloak_3' }, a);
    check('없는 주문 → 422', c4.status === 422);
    const l = await call(env, '/v1/orders/list', {}, a);
    const orders = l.j['orders'] as { orderId: string }[];
    check('주문 목록', orders.length === 1 && orders[0]?.orderId === 'mock-1');
  }
  // ── 초대 양방향
  {
    const env = mkEnv();
    const a = await session(env, 'inviter-hash-01');
    const b = await session(env, 'invitee-hash-02');
    const c = await session(env, 'invitee-hash-03');
    const cr = await call(env, '/v1/invites/create', { code: { look: 2, nick: 5 } }, a);
    const token = cr.j['token'] as string;
    check('초대 토큰 10자리 숫자', /^\d{10}$/.test(token));
    check('내 초대 수락 = own', (await call(env, '/v1/invites/accept', { token, code: { look: 1, nick: 1 } }, a)).j['result'] === 'own');
    check('받은 사람 수락 = added', (await call(env, '/v1/invites/accept', { token, code: { look: 3, nick: 4 } }, b)).j['result'] === 'added');
    check('중복 수락 = duplicate', (await call(env, '/v1/invites/accept', { token, code: { look: 3, nick: 4 } }, b)).j['result'] === 'duplicate');
    check('코드 없이 수락도 added', (await call(env, '/v1/invites/accept', { token }, c)).j['result'] === 'added');
    check('잘못된 토큰 = invalid', (await call(env, '/v1/invites/accept', { token: '12ab' }, b)).j['result'] === 'invalid');
    const m = await call(env, '/v1/invites/mine', { since: 0 }, a);
    const acc = m.j['accepts'] as { look: number; nick: number }[];
    check('보낸 사람이 받은 사람 코드 받음(코드 없는 사람 제외)', acc.length === 1 && acc[0]?.look === 3 && acc[0]?.nick === 4);
    const m2 = await call(env, '/v1/invites/mine', { since: m.j['cursor'] }, a);
    check('커서 이후 새 항목 없음', (m2.j['accepts'] as unknown[]).length === 0);
    check('잘못된 코드 400', (await call(env, '/v1/invites/create', { code: { look: 0, nick: 1 } }, a)).status === 400);
    for (let i = 0; i < 9; i++) await call(env, '/v1/invites/create', { code: { look: 2, nick: 5 } }, a);
    check('하루 생성 한도 429', (await call(env, '/v1/invites/create', { code: { look: 2, nick: 5 } }, a)).status === 429);
    const old = await call(env, '/v1/invites/accept', { token, code: { look: 3, nick: 4 } }, c, T0 + 31 * 86400);
    check('만료 초대(30일) = invalid', old.j['result'] === 'invalid' || old.status === 401);
  }
  // ── 무료 한도 보호
  {
    const env = mkEnv({ DAILY_WRITE_BUDGET: '2' });
    const a = await session(env, 'userA-hash-0001');
    await call(env, '/v1/save/put', { score: 1, body: {} }, a);
    await call(env, '/v1/save/put', { score: 2, body: {} }, a);
    const over = await call(env, '/v1/save/put', { score: 3, body: {} }, a);
    check('하루 쓰기 예산 초과 → 503 paused', over.status === 503 && over.j['error'] === 'paused');
    check('읽기는 계속 가능', (await call(env, '/v1/save/get', {}, a)).status === 200);
    const next = await call(env, '/v1/save/put', { score: 3, body: {} }, a, T0 + 86400);
    check('다음 날 재개', next.status === 200);
    const paused = mkEnv({ PAUSED: '1' });
    check('PAUSED=1 전체 중지', (await call(paused, '/v1/session', { anonKey: 'userA-hash-0001' })).status === 503);
  }
  // ── 원격 설정
  {
    const env = mkEnv();
    const r = await call(env, '/v1/config', undefined, undefined, T0, 'GET');
    check('원격 설정 내려줌', r.status === 200 && r.j['version'] === '2026-12-08a');
    const env2 = mkEnv({ CONFIG: fakeKV({ 'config:current': '{"v":1,"version":"x","set":{"a":{"b":1}}}' }) });
    const r2 = await call(env2, '/v1/config', undefined, undefined, T0, 'GET');
    check('잘못된 설정(중첩 객체)은 빈 설정으로', r2.j['version'] === 'none');
  }
  // ── 삭제·정리
  {
    const env = mkEnv();
    const a = await session(env, 'userA-hash-0001');
    await call(env, '/v1/save/put', { score: 10, body: {} }, a);
    await call(env, '/v1/orders/claim', { orderId: 'mock-7', sku: 's' }, a);
    await call(env, '/v1/me/delete', {}, a);
    check('삭제 후 저장 없음', (await call(env, '/v1/save/get', {}, a)).j['save'] === null);
    check('삭제 후 주문 연결 끊김', ((await call(env, '/v1/orders/list', {}, a)).j['orders'] as unknown[]).length === 0);
    await call(env, '/v1/save/put', { score: 10, body: {} }, a);
    await cleanup(env, T0 + 401 * 86400);
    const later = T0 + 401 * 86400;
    const a2 = await session(env, 'userA-hash-0001', later);
    check('400일 지난 저장 정리', (await call(env, '/v1/save/get', {}, a2, later)).j['save'] === null);
  }
  // ── 보관 기간: 주문 5년, 초대 짝 30일(D-185)
  {
    const env = mkEnv();
    const a = await session(env, 'inviter-hash-01');
    const b = await session(env, 'invitee-hash-02');
    await call(env, '/v1/orders/claim', { orderId: 'mock-old', sku: 's' }, a);
    const tok = (await call(env, '/v1/invites/create', { code: { look: 1, nick: 1 } }, a)).j['token'] as string;
    await call(env, '/v1/invites/accept', { token: tok, code: { look: 2, nick: 2 } }, b, T0 + 29 * 86400);
    await cleanup(env, T0 + 31 * 86400);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM invite_pairs').first<{ n: number }>();
    check('초대가 30일로 지워지면 짝도 함께 삭제(29일째 수락분 포함)', rows?.n === 0);
    await cleanup(env, T0 + 1826 * 86400);
    check('주문 5년 안에는 보관', (await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>())?.n === 1);
    await cleanup(env, T0 + 1828 * 86400);
    check('주문 5년 지나면 삭제', (await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>())?.n === 0);
  }
  // ── 토스 응답 파서(추정 모양)
  check('검증 응답 파싱', parseVerify(true) && parseVerify({ success: true }) && parseVerify({ success: { valid: true } }) && !parseVerify({ success: false }));
  check('주문 응답 파싱', parseOrder({ success: { status: 'COMPLETED', sku: 'a' } }).status === 'COMPLETED' && parseOrder({}).status === 'NOT_FOUND');

  console.log(failures === 0 ? '\n서버 테스트 전부 통과' : `\n실패 ${failures}건`);
  if (failures) process.exit(1);
}

void main().catch((e) => { console.error(e); process.exit(1); });
