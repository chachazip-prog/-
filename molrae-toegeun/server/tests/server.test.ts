/**
 * 서버 단위 테스트(로컬, mock 모드). `npm test` (server/)
 * 실제 D1 대신 node:sqlite로 같은 SQL을 실행한다. 실패 시 종료 코드 1.
 */
import { fileURLToPath } from 'node:url';
import { cleanup, handle } from '../src/index';
import type { Env } from '../src/env';
import { parseOrder, parseVerify } from '../src/toss';
import { resetRateLimits } from '../src/routes/social';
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

  // ── T-242 서버 소셜: 고스트 도전장
  const FK = 'd5-g3-0123abcd';
  const PATH = btoa(String.fromCharCode(1, 0, 136, 10, 20, 0x11, 0x10, 0x01));
  {
    resetRateLimits();
    const env = mkEnv();
    const a = await session(env, 'ghost-owner-01');
    const b = await session(env, 'ghost-recv-002');
    const c = await session(env, 'ghost-recv-003');
    const cr = await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 612, boost: 0, path: PATH, look: 2, nick: 7 }, a);
    const id = cr.j['id'] as string;
    check('도전장 id 8자(무작위)', cr.status === 200 && /^[a-z2-9]{8}$/.test(id ?? ''));
    const g = await call(env, `/v1/ghost/${id}`, undefined, undefined, T0 + 10, 'GET');
    const gj = g.j['ghost'] as Record<string, unknown>;
    check('도전장 공개 조회(로그인 없이)', g.status === 200 && gj['timeDs'] === 612 && gj['look'] === 2 && gj['nick'] === 7 && gj['path'] === PATH);
    check('조회 응답에 가명 id 없음', !JSON.stringify(g.j).includes('owner') && !/[0-9a-f]{32}/.test(JSON.stringify(g.j)));
    check('고스트 엣지 캐시 1일', (g.h.get('Cache-Control') ?? '').includes('max-age=86400'));
    check('없는 도전장 404', (await call(env, '/v1/ghost/zzzzzzzz', undefined, undefined, T0, 'GET')).status === 404);
    check('내 도전장 회신 = 409', (await call(env, '/v1/ghost/react', { ghostId: id, react: 'respect', success: 1 }, a)).status === 409);
    check('회신 = ok', (await call(env, '/v1/ghost/react', { ghostId: id, react: 'won', success: 1 }, b)).j['ok'] === true);
    check('회신 중복 409', (await call(env, '/v1/ghost/react', { ghostId: id, react: 'again', success: 1 }, b)).status === 409);
    check('자유 입력 한마디 거절 400', (await call(env, '/v1/ghost/react', { ghostId: id, react: '아무 말', success: 0 }, c)).status === 400);
    const big = await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 600, boost: 0, path: 'A'.repeat(5000) }, a);
    check('본문 4KB 초과 413', big.status === 413);
    for (let i = 0; i < 4; i++) await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 600, boost: 1, path: PATH }, a);
    check('도전장 하루 5개 초과 429', (await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 600, boost: 1, path: PATH }, a)).status === 429);
    // 회신 50개 초과: 내용은 저장하지 않고 수만 셈, 같은 사람 중복 회신은 계속 409
    await env.DB.prepare('UPDATE ghosts SET react_count = 50 WHERE id = ?1').bind(id).run();
    check('50개 초과 회신도 1회는 ok', (await call(env, '/v1/ghost/react', { ghostId: id, react: 'again', success: 0 }, c)).j['ok'] === true);
    check('50개 초과 뒤 중복 회신 409', (await call(env, '/v1/ghost/react', { ghostId: id, react: 'again', success: 0 }, c)).status === 409);
    const sy = await call(env, '/v1/social/sync', { add: 0, votes: [], since: 0 }, a);
    const reps = sy.j['replies'] as { react: string; success: number; nick: number }[];
    check('보낸 사람 동기화로 답장 받음(별명 번호·성공·한마디)', reps.length === 1 && reps[0]?.react === 'won' && reps[0]?.success === 1 && typeof reps[0]?.nick === 'number');
    check('답장에 가명 id 없음', !/[0-9a-f]{32}/.test(JSON.stringify(sy.j)));
    check('초과 회신은 내용 없이 수만(more=1)', sy.j['more'] === 1);
    check('만료 도전장(30일) 410', (await call(env, `/v1/ghost/${id}`, undefined, undefined, T0 + 31 * 86400, 'GET')).status === 410);
    await cleanup(env, T0 + 31 * 86400);
    const left = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM ghosts) + (SELECT COUNT(*) FROM ghost_reacts) AS n').first<{ n: number }>();
    check('30일 정리: 도전장·회신 함께 삭제', left?.n === 0);
  }
  // ── T-242 사무실 쪽지
  {
    resetRateLimits();
    const env = mkEnv();
    const u = await Promise.all(['note-user-0001', 'note-user-0002', 'note-user-0003', 'note-user-0004', 'note-user-0005'].map((k) => session(env, k)));
    const p1 = await call(env, '/v1/notes/put', { floorKey: FK, x: 5, y: 10, phrase: 'hang_in' }, u[0]);
    check('쪽지 붙이기', p1.status === 200 && p1.j['replaced'] === false && typeof p1.j['id'] === 'number');
    const p1b = await call(env, '/v1/notes/put', { floorKey: FK, x: 6, y: 12, phrase: 'almost' }, u[0], T0 + 5);
    check('같은 층 다시 붙이면 교체', p1b.j['replaced'] === true && p1b.j['id'] === p1.j['id']);
    check('쪽지 하루 2장 초과 429', (await call(env, '/v1/notes/put', { floorKey: 'd6-g3-0123abcd', x: 1, y: 1, phrase: 'wish' }, u[0], T0 + 6)).status === 429);
    await call(env, '/v1/notes/put', { floorKey: FK, x: 7, y: 12, phrase: 'wish' }, u[1]);
    await call(env, '/v1/notes/put', { floorKey: FK, x: 6, y: 13, phrase: 'thanks' }, u[2]);
    check('반경 2칸에 3장이면 409', (await call(env, '/v1/notes/put', { floorKey: FK, x: 6, y: 11, phrase: 'breath' }, u[3])).status === 409);
    check('자유 입력 문구 거절 400', (await call(env, '/v1/notes/put', { floorKey: FK, x: 30, y: 30, phrase: '커피 여기' }, u[3])).status === 400);
    const l = await call(env, `/v1/notes?floor=${FK}`, undefined, undefined, T0 + 10, 'GET');
    const notes = l.j['notes'] as { id: number; helpful: number }[];
    check('쪽지 공개 조회(작성자 id 없음, 엣지 캐시 300초)', notes.length === 3 && !JSON.stringify(l.j).includes('user') && (l.h.get('Cache-Control') ?? '').includes('max-age=300'));
    const mine = p1.j['id'] as number;
    await call(env, '/v1/social/sync', { add: 0, votes: [mine], since: 0 }, u[0]);
    await call(env, '/v1/social/sync', { add: 0, votes: [mine], since: 0 }, u[3]);
    const h1 = await env.DB.prepare('SELECT helpful FROM notes WHERE id = ?1').bind(mine).first<{ helpful: number }>();
    check('도움됐어요: 내 쪽지는 안 셈, 다른 사람은 1', h1?.helpful === 1);
    const helped = (await call(env, '/v1/social/sync', { add: 0, votes: [], since: 0 }, u[0], T0 + 700)).j['helped'];
    check('내 쪽지 도움 수 받음', helped === 1);
    // 삭제: 내가 누른 도움 표시는 helpful에서 빼고 지움(PM 결정)
    await call(env, '/v1/me/delete', {}, u[3]);
    const h2 = await env.DB.prepare('SELECT helpful FROM notes WHERE id = ?1').bind(mine).first<{ helpful: number }>();
    check('삭제 요청 → 내가 누른 도움 표시 차감', h2?.helpful === 0);
    await call(env, '/v1/me/delete', {}, u[0]);
    check('삭제 요청 → 내 쪽지 삭제', (await env.DB.prepare('SELECT COUNT(*) AS n FROM notes WHERE id = ?1').bind(mine).first<{ n: number }>())?.n === 0);
    await cleanup(env, T0 + 15 * 86400);
    check('14일 정리: 쪽지 삭제', (await env.DB.prepare('SELECT COUNT(*) AS n FROM notes').first<{ n: number }>())?.n === 0);
    // 층당 60장 상한
    resetRateLimits();
    const env2 = mkEnv({ NOTE_FLOOR_MAX: '3' });
    for (let i = 0; i < 5; i++) { const t = await session(env2, `floor-cap-user-${i}`); await call(env2, '/v1/notes/put', { floorKey: FK, x: i * 10, y: 0, phrase: 'wish' }, t, T0 + i); }
    check('층당 저장 상한 넘으면 오래된 것부터 삭제', (await env2.DB.prepare('SELECT COUNT(*) AS n FROM notes').first<{ n: number }>())?.n === 3);
  }
  // ── T-242 칼퇴 카운터·레이트리밋·컷오프·삭제
  {
    resetRateLimits();
    const env = mkEnv();
    const a = await session(env, 'counter-user-01');
    const b = await session(env, 'counter-user-02');
    const s1 = await call(env, '/v1/social/sync', { add: 30, votes: [], since: 0 }, a);
    check('1회 상한 12로 잘라냄', s1.j['today'] === 12);
    const s2 = await call(env, '/v1/social/sync', { add: 5, votes: [], since: 0 }, a, T0 + 30);
    check('짧은 간격 재동기화는 반영 안 함(메모리 레이트리밋, 쓰기 0)', s2.j['limited'] === true && s2.j['today'] === 12);
    await call(env, '/v1/social/sync', { add: 3, votes: [], since: 0 }, b);
    const td = await call(env, '/v1/social/today', undefined, undefined, T0 + 40, 'GET');
    check('오늘 합계 조회(공개, 엣지 캐시)', td.j['today'] === 15 && (td.h.get('Cache-Control') ?? '').includes('max-age=300'));
    check('사용자별 동기화 횟수 기록 테이블 없음', (await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE '%sync%'").first<{ n: number }>())?.n === 0);
    const ipRes = await (async () => { let st = 0; for (let i = 0; i < 70; i++) { const r = await handle(new Request('https://api.example/v1/social/sync', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: `Bearer ${a}`, 'CF-Connecting-IP': '203.0.113.9' }, body: '{}' }), env, T0 + 50); st = r.status; } return st; })();
    check('IP 단위 레이트리밋 429', ipRes === 429);
    await cleanup(env, T0 + 15 * 86400);
    check('카운터 14일 정리', (await env.DB.prepare('SELECT COUNT(*) AS n FROM kaltoe_daily').first<{ n: number }>())?.n === 0);
  }
  {
    resetRateLimits();
    const env = mkEnv({ DAILY_WRITE_BUDGET: '10' });
    const a = await session(env, 'cutoff-user-001');
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await call(env, '/v1/notes/put', { floorKey: `d${i + 2}-g3-0123abcd`, x: 20, y: 20, phrase: 'wish' }, a, T0 + i)).status;
    const env2 = mkEnv({ DAILY_WRITE_BUDGET: '10', NOTE_PER_DAY: '99' });
    const a2 = await session(env2, 'cutoff-user-001');
    const sts: number[] = [];
    for (let i = 0; i < 8; i++) sts.push((await call(env2, '/v1/notes/put', { floorKey: `d${i + 2}-g3-0123abcd`, x: 20, y: 20, phrase: 'wish' }, a2, T0 + i)).status);
    check('소셜 쓰기는 예산 60%에서 503', sts.slice(0, 6).every((x) => x === 200) && sts[6] === 503, sts.join(','));
    check('컷오프 뒤에도 진행 저장은 계속', (await call(env2, '/v1/save/put', { score: 1, body: {} }, a2)).status === 200);
    check('컷오프 뒤에도 읽기는 계속', (await call(env2, `/v1/notes?floor=d2-g3-0123abcd`, undefined, undefined, T0, 'GET')).status === 200);
    void last;
  }
  {
    resetRateLimits();
    const env = mkEnv();
    const a = await session(env, 'delete-user-001');
    const b = await session(env, 'delete-user-002');
    const ga = (await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 600, boost: 0, path: PATH }, a)).j['id'] as string;
    const gb = (await call(env, '/v1/ghost/create', { floorKey: FK, day: 5, timeDs: 600, boost: 0, path: PATH }, b)).j['id'] as string;
    await call(env, '/v1/ghost/react', { ghostId: gb, react: 'respect', success: 0 }, a);
    await call(env, '/v1/ghost/react', { ghostId: ga, react: 'respect', success: 0 }, b);
    const nb = (await call(env, '/v1/notes/put', { floorKey: FK, x: 30, y: 30, phrase: 'wish' }, b)).j['id'] as number;
    await call(env, '/v1/notes/put', { floorKey: FK, x: 10, y: 30, phrase: 'wish' }, a);
    await call(env, '/v1/social/sync', { add: 2, votes: [nb], since: 0 }, a);
    await call(env, '/v1/me/delete', {}, a);
    const uid = (await env.DB.prepare('SELECT owner_id AS u FROM ghosts WHERE id = ?1').bind(gb).first<{ u: string }>())?.u ?? '';
    const rows = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM ghosts WHERE owner_id != ?1) + (SELECT COUNT(*) FROM ghost_reacts WHERE user_id != ?1)
        + (SELECT COUNT(*) FROM notes WHERE user_id != ?1) + (SELECT COUNT(*) FROM note_votes WHERE user_id != ?1) AS n`,
    ).bind(uid).first<{ n: number }>();
    check('삭제 요청 뒤 새 테이블에 내 행 0개(도전장·회신·쪽지·도움)', rows?.n === 0);
    check('내 도전장에 달린 회신도 삭제', (await env.DB.prepare('SELECT COUNT(*) AS n FROM ghost_reacts WHERE ghost_id = ?1').bind(ga).first<{ n: number }>())?.n === 0);
    check('다른 사람 도전장의 회신 수 차감', (await env.DB.prepare('SELECT react_count AS n FROM ghosts WHERE id = ?1').bind(gb).first<{ n: number }>())?.n === 0);
    check('카운터 합계는 남음(개인 연결 없음)', ((await call(env, '/v1/social/today', undefined, undefined, T0, 'GET')).j['today']) === 2);
  }
  // ── 토스 응답 파서(추정 모양)
  check('검증 응답 파싱', parseVerify(true) && parseVerify({ success: true }) && parseVerify({ success: { valid: true } }) && !parseVerify({ success: false }));
  check('주문 응답 파싱', parseOrder({ success: { status: 'COMPLETED', sku: 'a' } }).status === 'COMPLETED' && parseOrder({}).status === 'NOT_FOUND');

  console.log(failures === 0 ? '\n서버 테스트 전부 통과' : `\n실패 ${failures}건`);
  if (failures) process.exit(1);
}

void main().catch((e) => { console.error(e); process.exit(1); });
