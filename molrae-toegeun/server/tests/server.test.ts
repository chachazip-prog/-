/**
 * 서버 단위 테스트(로컬, mock 모드). `npm test` (server/)
 * 실제 D1 대신 node:sqlite로 같은 SQL을 실행한다. 실패 시 종료 코드 1.
 */
import { fileURLToPath } from 'node:url';
import { DAILY_CRON, cleanup, handle, scheduled } from '../src/index';
import { DAILY_KEY, computeDaily, dailyRules, pickMood, type DayCount, type DailyState } from '../src/routes/daily';
import type { Env } from '../src/env';
import { parseOrder, parseVerify } from '../src/toss';
import { resetRateLimits } from '../src/routes/social';
import { dayIdxOf, prevWeekOf, weekOf } from '../src/routes/league';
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
    check('보낸 사람이 받은 사람 코드 받음(코드 없는 사람은 기본 모습·별명)', acc.length === 2 && acc.some((x) => x.look === 3 && x.nick === 4) && acc.every((x) => x.look >= 1 && x.look <= 6 && x.nick >= 1 && x.nick <= 20));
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
  // ── T-271 오늘의 변형(②감사 + ⑤상사 성격)
  {
    const R = dailyRules();
    const today = '2027-03-10';
    const back = (n: number) => new Date(Date.parse(today) - n * 86400_000).toISOString().slice(0, 10);
    /** 앞 7일 적발 10%(각 1000판) + 어제 비율 y */
    const counts = (y: number, yTotal = 1000): DayCount[] => [
      { day: back(1), count: Math.round(yTotal * (1 - y)), caught: Math.round(yTotal * y) },
      ...[2, 3, 4, 5, 6, 7, 8].map((b) => ({ day: back(b), count: 900, caught: 100 })),
    ];
    check('감사: 어제 적발 적음(전국 칼퇴 많음) → 감사 주간(D-207 고무줄)', computeDaily(R, today, counts(0.06), null).audit === R.lowCatchMeans && R.lowCatchMeans === 'audit_week');
    check('감사: 어제 적발 많음 → 정시 퇴근 캠페인', computeDaily(R, today, counts(0.14), null).audit === R.highCatchMeans && R.highCatchMeans === 'on_time_campaign');
    check('감사: 중앙값 ±3%p 안 → none', computeDaily(R, today, counts(0.11), null).audit === 'none');
    check('감사: 어제 표본 300판 미만 → none', computeDaily(R, today, counts(0.02, 200), null).audit === 'none');
    check('감사: 기준 날 부족 → none', computeDaily(R, today, counts(0.02).slice(0, 3), null).audit === 'none');
    const st = (audits: string[]): DailyState => {
      const hist = audits.map((a, i) => ({ date: back(i + 1), audit: a, bossMood: 'plain' }));
      return { ...hist[0]!, hist };
    };
    check('감사: 같은 결과 2일 연속 뒤 3일째 none', computeDaily(R, today, counts(0.06), st(['audit_week', 'audit_week'])).audit === 'none');
    check('감사: 2일째는 허용', computeDaily(R, today, counts(0.06), st(['audit_week', 'none'])).audit === 'audit_week');
    check('감사: 7일 중 3일 상한', computeDaily(R, today, counts(0.06), st(['none', 'on_time_campaign', 'none', 'audit_week', 'on_time_campaign'])).audit === 'none');
    // 상사 성격
    const ids = R.pool.map((p) => p.id);
    let sameAsPrev = 0, hardOnAudit = 0, unknown = 0;
    const freq = new Map<string, number>();
    let prev: string | null = null;
    for (let i = 0; i < 4000; i++) {
      const d = new Date(Date.parse('2027-01-01') + i * 86400_000).toISOString().slice(0, 10);
      const m = pickMood(R, d, 'none', prev);
      if (m === prev) sameAsPrev++;
      if (!ids.includes(m)) unknown++;
      freq.set(m, (freq.get(m) ?? 0) + 1);
      if (R.pool.find((p) => p.id === pickMood(R, d, 'audit_week', null))?.kind === 'hard') hardOnAudit++;
      prev = m;
    }
    check('성격: 전날과 같은 id 없음·모르는 id 없음', sameAsPrev === 0 && unknown === 0);
    check('성격: 감사 주간 날 어려움 성격 없음(avoidHardOnAuditHard)', hardOnAudit === 0);
    check('성격: 같은 날짜 = 같은 결과', pickMood(R, today, 'none', 'plain') === pickMood(R, today, 'none', 'plain'));
    const hardShare = [...freq].filter(([id]) => R.pool.find((p) => p.id === id)?.kind === 'hard').reduce((a, [, n]) => a + n, 0) / 4000;
    check('성격: 어려움 비중 0.3 이하(검사기 기준)', hardShare <= 0.3, hardShare.toFixed(3));
    check('성격: 7종 모두 등장', freq.size === R.pool.length, [...freq].map(([k, n]) => `${k}:${n}`).join(' '));

    // cron → KV → /v1/config daily 블록, sync caught
    const env = mkEnv();
    // T0 = 2027-01-15 08:00 UTC(KST 17:00). 자정 = KST 다음 날 0시
    const kst = (sec: number) => new Date((sec + 9 * 3600) * 1000).toISOString().slice(0, 10);
    const c0 = await call(env, '/v1/config', undefined, undefined, T0, 'GET');
    check('config: 오늘 값 없으면 daily 없음', c0.status === 200 && c0.j['daily'] === undefined && c0.j['version'] === '2026-12-08a');
    const a = await session(env, 'daily-user-0001');
    resetRateLimits();
    await call(env, '/v1/social/sync', { add: 3, caught: 2, votes: [], since: 0 }, a);
    const row = await env.DB.prepare('SELECT count, caught FROM kaltoe_daily WHERE day = ?1').bind(kst(T0)).first<{ count: number; caught: number }>();
    check('sync: caught를 같은 행에 저장', row?.count === 3 && row?.caught === 2);
    resetRateLimits();
    await call(env, '/v1/social/sync', { add: 0, caught: 999, votes: [], since: 0 }, a, T0 + 1000);
    const row2 = await env.DB.prepare('SELECT caught FROM kaltoe_daily WHERE day = ?1').bind(kst(T0)).first<{ caught: number }>();
    check('sync: caught 1회 상한 12', row2?.caught === 14);
    const midnight = T0 + (86400 - ((T0 + 9 * 3600) % 86400)); // 다음 KST 0시
    await scheduled({ cron: DAILY_CRON }, env, midnight + 5);
    const kv1 = await env.CONFIG.get(DAILY_KEY);
    check('cron: KV daily:current 기록(오늘 날짜)', !!kv1 && JSON.parse(kv1).date === kst(midnight + 5));
    await scheduled({ cron: DAILY_CRON }, env, midnight + 60);
    check('cron: 같은 날 두 번째 실행은 그대로', (await env.CONFIG.get(DAILY_KEY)) === kv1);
    const c1 = await call(env, '/v1/config', undefined, undefined, midnight + 100, 'GET');
    const daily = c1.j['daily'] as { date: string; audit: string; bossMood: string } | undefined;
    check('config: daily 블록 {date, audit, bossMood} + 기존 설정 유지', !!daily && daily.date === kst(midnight + 100) && daily.audit === 'none' && R.pool.some((p) => p.id === daily.bossMood) && c1.j['version'] === '2026-12-08a', JSON.stringify(daily));
    check('config: 캐시는 자정을 넘기지 않음', c1.h.get('Cache-Control') === 'public, max-age=300');
    const late = await call(env, '/v1/config', undefined, undefined, midnight + 86400 - 100, 'GET');
    check('config: 자정 100초 전 max-age 100', late.h.get('Cache-Control') === 'public, max-age=100' && !!late.j['daily']);
    const stale = await call(env, '/v1/config', undefined, undefined, midnight + 86400 + 100, 'GET');
    check('config: 날짜 지난 daily는 내려주지 않음(cron 전)', stale.j['daily'] === undefined);
    await scheduled({ cron: DAILY_CRON }, env, midnight + 86400 + 5);
    const kv2 = JSON.parse((await env.CONFIG.get(DAILY_KEY))!) as DailyState;
    check('cron: 다음 날 갱신·이력 누적·전날 성격 제외', kv2.hist.length === 2 && kv2.date === kst(midnight + 86400 + 5) && kv2.bossMood !== JSON.parse(kv1!).bossMood);
    await scheduled({ cron: '17 18 * * *' }, env, midnight + 86400 + 10);
    check('정리 cron은 daily를 건드리지 않음', JSON.parse((await env.CONFIG.get(DAILY_KEY))!).date === kv2.date);
    const bad = mkEnv({ CONFIG: fakeKV({ [DAILY_KEY]: '{broken' }) });
    check('config: 깨진 daily 값이면 daily 없이 정상 응답', (await call(bad, '/v1/config', undefined, undefined, T0, 'GET')).j['daily'] === undefined);
  }

  // ── T-274 ①고스트 레이스
  {
    const env = mkEnv({ DAILY_WRITE_BUDGET: '100' });
    resetRateLimits();
    const ymd = (sec: number) => new Date((sec + 9 * 3600) * 1000).toISOString().slice(0, 10).replace(/-/g, '');
    const key = `r${ymd(T0)}-g3-0123abcd`;
    /** 표본 n개 경로(첫 표본 escape + 제자리 n−1개, 추가 escape k개) */
    const mkPath = (n: number, extraEsc = 0): string => {
      const b = [1, 0, 0x88, 10, 10];
      for (let i = 1; i < n; i++) b.push(...(i <= extraEsc ? [0x88, 10, 10] : [0x00]));
      return btoa(String.fromCharCode(...b));
    };
    const a = await session(env, 'race-user-000A'), b = await session(env, 'race-user-000B'), c = await session(env, 'race-user-000C');
    const put = (tok: string, timeDs: number, path = mkPath(timeDs / 2), k = key, now = T0) => call(env, '/v1/race/put', { k, timeDs, path, look: 2, nick: 3 }, tok, now);
    check('race put: 형식 맞으면 저장', (await put(a, 400)).j['ok'] === true);
    check('race put: 표본 수가 시간과 안 맞으면 400', (await put(a, 380, mkPath(100))).status === 400);
    check('race put: 순간이동 9개면 400(8개는 통과)', (await put(b, 400, mkPath(200, 9))).status === 400 && (await put(b, 400, mkPath(200, 8))).j['ok'] === true);
    check('race put: 20초 미만·120초 초과 400', (await put(c, 150)).status === 400 && (await put(c, 1300)).status === 400);
    check('race put: 어제 층 키는 404(오늘만 올림)', (await put(c, 400, mkPath(200), `r${ymd(T0 - 86400)}-g3-0123abcd`)).status === 404);
    const slow = await put(a, 500);
    check('race put: 내 최고보다 느리면 쓰기 없이 kept', slow.j['kept'] === true);
    const faster = await put(a, 350);
    check('race put: 더 빠르면 교체(같은 시간 재전송은 kept)', faster.j['ok'] === true && faster.j['kept'] === undefined && (await put(a, 350)).j['kept'] === true);
    await put(a, 300);
    check('race put: 하루 3번 넘으면 429', (await put(a, 250)).status === 429);
    const top = await call(env, `/v1/race/top?k=${key}`, undefined, undefined, T0, 'GET');
    const runs = top.j['runs'] as { timeDs: number; look: number; nick: number; path: string }[];
    check('race top: 시간 순·가명 id 없음·엣지 캐시', top.status === 200 && runs.length === 2 && runs[0]!.timeDs === 300 && !JSON.stringify(top.j).includes('user') && top.h.get('Cache-Control') === 'public, max-age=300', JSON.stringify(runs.map((r) => r.timeDs)));
    check('race top: 다른 층 키는 빈 목록', ((await call(env, `/v1/race/top?k=r${ymd(T0)}-g3-ffffffff`, undefined, undefined, T0, 'GET')).j['runs'] as unknown[]).length === 0);
    check('race top: 잘못된 키 400', (await call(env, '/v1/race/top?k=x', undefined, undefined, T0, 'GET')).status === 400);
    // 친구: c가 a를 초대 → a·c 친구. b는 도전장 id로 친구
    const tok = (await call(env, '/v1/invites/create', { code: { look: 1, nick: 1 } }, c)).j['token'] as string;
    await call(env, '/v1/invites/accept', { token: tok }, a);
    const gb = (await call(env, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: mkPath(200) }, b)).j['id'] as string;
    const fc = await call(env, '/v1/race/friends', { k: key, ghostIds: [] }, c);
    check('race friends: 초대 짝의 오늘 기록', (fc.j['runs'] as unknown[]).length === 1);
    const fc2 = await call(env, '/v1/race/friends', { k: key, ghostIds: [gb, 'zzzzzzzz'] }, c);
    check('race friends: 받은 도전장 보낸 사람 포함·나 제외', (fc2.j['runs'] as unknown[]).length === 2);
    check('race friends: 친구 없으면 빈 목록', ((await call(env, '/v1/race/friends', { k: key, ghostIds: [] }, b)).j['runs'] as unknown[]).length === 0);
    // 멈춤 순서: 레이스 컷오프 0.5 < 소셜 0.6
    const env2 = mkEnv({ DAILY_WRITE_BUDGET: '10' });
    resetRateLimits();
    const d = await session(env2, 'race-user-000D');
    await env2.DB.prepare('INSERT INTO usage(day, writes) VALUES(?1, 5)').bind(new Date(T0 * 1000).toISOString().slice(0, 10)).run();
    const rp = await call(env2, '/v1/race/put', { k: key, timeDs: 400, path: mkPath(200) }, d);
    check('race put: 예산 50%에서 503 race_paused', rp.status === 503 && rp.j['error'] === 'race_paused');
    const gp = await call(env2, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: mkPath(200) }, d);
    check('같은 시점 소셜 쓰기(도전장)는 계속', gp.status === 200);
    // 삭제·정리
    await call(env, '/v1/me/delete', {}, a);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM race_runs WHERE user_id IN (SELECT user_id FROM race_runs)').first<{ n: number }>();
    check('삭제 요청: 내 레이스 행 삭제(남은 행 = 다른 사람 1)', left?.n === 1);
    await env.DB.prepare('INSERT INTO race_runs(ymd, user_id, floor_key, time_ds, look, nick, path, puts, created_at) VALUES(?1, ?2, ?3, 300, 1, 1, ?4, 1, ?5)')
      .bind(ymd(T0 - 2 * 86400), 'olduser', `r${ymd(T0 - 2 * 86400)}-g3-0123abcd`, mkPath(150), T0 - 2 * 86400).run();
    await env.DB.prepare('INSERT INTO race_runs(ymd, user_id, floor_key, time_ds, look, nick, path, puts, created_at) VALUES(?1, ?2, ?3, 300, 1, 1, ?4, 1, ?5)')
      .bind(ymd(T0 - 86400), 'yesterday', `r${ymd(T0 - 86400)}-g3-0123abcd`, mkPath(150), T0 - 86400).run();
    await cleanup(env, T0);
    const ys = await env.DB.prepare('SELECT user_id FROM race_runs ORDER BY ymd').all<{ user_id: string }>();
    check('cron 정리: 2일(어제·오늘)만 남김', ys.results.length === 2 && ys.results[0]!.user_id === 'yesterday', ys.results.map((r) => r.user_id).join(','));
    check('race top: 어제 층은 조회 가능(2일 보관)', (await call(env, `/v1/race/top?k=r${ymd(T0 - 86400)}-g3-0123abcd`, undefined, undefined, T0, 'GET')).status === 200);
  }

  // ── T-278 ④주간 리그
  {
    check('league 주 id: KST 월요일 0시 경계·ISO 주', weekOf(Date.UTC(2026, 11, 13, 14, 59) / 1000) === 'w202650' && weekOf(Date.UTC(2026, 11, 13, 15, 0) / 1000) === 'w202651'
      && weekOf(Date.UTC(2027, 0, 1, 3) / 1000) === 'w202653' && weekOf(Date.UTC(2027, 0, 4, 3) / 1000) === 'w202701' && dayIdxOf(Date.UTC(2026, 11, 13, 15, 0) / 1000) === 0,
      `${weekOf(Date.UTC(2026, 11, 13, 14, 59) / 1000)} ${weekOf(Date.UTC(2027, 0, 1, 3) / 1000)}`);
    const env = mkEnv({ DAILY_WRITE_BUDGET: '1000', LEAGUE_GROUP_SIZE: '2' });
    resetRateLimits();
    const ymd = (sec: number) => new Date((sec + 9 * 3600) * 1000).toISOString().slice(0, 10).replace(/-/g, '');
    const wk = weekOf(T0), pw = prevWeekOf(T0);
    const a = await session(env, 'league-user-0A'), b = await session(env, 'league-user-0B'), c = await session(env, 'league-user-0C'), d = await session(env, 'league-user-0D');
    check('league join: 직급대 범위 밖 400', (await call(env, '/v1/league/join', { bracket: 3 }, a)).status === 400);
    const ja = await call(env, '/v1/league/join', { bracket: 1, look: 2, nick: 5 }, a);
    const cur = ja.j['cur'] as { w: string; b: number; g: number; s: number };
    check('league join: 이번 주 배정(가명 id 없음)', ja.status === 200 && cur.w === wk && cur.b === 1 && cur.g === 0 && cur.s === 0 && !JSON.stringify(ja.j).includes('user'), JSON.stringify(ja.j));
    const seq0 = (await env.DB.prepare('SELECT next FROM league_seq WHERE week = ?1 AND bracket = 1').bind(wk).first<{ next: number }>())?.next;
    const ja2 = await call(env, '/v1/league/join', { bracket: 1 }, a);
    const seq1 = (await env.DB.prepare('SELECT next FROM league_seq WHERE week = ?1 AND bracket = 1').bind(wk).first<{ next: number }>())?.next;
    check('league join: 다시 눌러도 같은 자리(쓰기 없음)', JSON.stringify(ja2.j['cur']) === JSON.stringify(cur) && seq0 === seq1);
    await call(env, '/v1/league/join', { bracket: 1 }, b);
    const jc = (await call(env, '/v1/league/join', { bracket: 1 }, c)).j['cur'] as { g: number; s: number };
    check('league join: 그룹이 차면 다음 그룹(인원 2로 시험)', jc.g === 1 && jc.s === 0, JSON.stringify(jc));
    let t = T0;
    const sync = async (tok: string, league: unknown) => { t += 1000; return call(env, '/v1/social/sync', { add: 0, league }, tok, t); };
    const today = ymd(T0);
    const rowA = async () => env.DB.prepare('SELECT score, day_score, day_puts, days_mask FROM league_members WHERE week = ?1 AND group_no = 0 AND slot = 0').bind(wk).first<{ score: number; day_score: number; day_puts: number; days_mask: number }>();
    const s1 = await sync(a, { day: today, score: 9 });
    check('league 점수: sync에 실려 반영(ack sc 9)', (s1.j['league'] as { sc: number } | undefined)?.sc === 9 && (await rowA())?.score === 9, JSON.stringify(s1.j['league']));
    await sync(a, { day: today, score: 7 });
    check('league 점수: 줄면 갱신 안 함', (await rowA())?.score === 9 && (await rowA())?.day_puts === 1);
    await sync(a, { day: today, score: 40 });
    const r2 = await rowA();
    check('league 점수: 하루 15로 자름·증분만 더함', r2?.score === 15 && r2.day_score === 15 && r2.day_puts === 2, JSON.stringify(r2));
    const sCap = await sync(a, { day: today, score: 15 });
    check('league 점수: 하루 2번 넘으면 cap(쓰기 없음)', (sCap.j['league'] as { cap?: number } | undefined)?.cap === 1 && (await rowA())?.score === 15);
    const sOld = await sync(a, { day: ymd(T0 - 86400), score: 5 });
    check('league 점수: 지난날 소급 없음(무시)', sOld.status === 200 && sOld.j['league'] === undefined && (await rowA())?.score === 15);
    // 다음 날(같은 주인지 확인 후)
    const next = T0 + 86400;
    if (weekOf(next) === wk) {
      t = next;
      await sync(a, { day: ymd(next), score: 6 });
      const r3 = await rowA();
      check('league 점수: 다음 날은 새로 더하고 출근 요일 비트 추가', r3?.score === 21 && r3.day_puts === 1 && r3.days_mask === ((1 << dayIdxOf(T0)) | (1 << dayIdxOf(next))), JSON.stringify(r3));
      t = T0 + 5000;
    }
    const sd = await call(env, '/v1/social/sync', { add: 0, league: { day: today, score: 3, bracket: 0, look: 1, nick: 1 } }, d, T0 + 9000);
    check('league 점수: 참가 행이 없으면 첫 점수 = 배정', (sd.j['league'] as { b: number; sc: number } | undefined)?.b === 0 && (sd.j['league'] as { sc: number }).sc === 3);
    const g = await call(env, `/v1/league/group?w=${wk}&b=1&g=0`, undefined, undefined, T0, 'GET');
    const rows = g.j['rows'] as { s: number; sc: number }[];
    check('league group: 점수 순·가명 id·요일 없음·엣지 캐시 300', g.status === 200 && rows.length === 2 && rows[0]!.s === 0 && g.j['closed'] === false && !JSON.stringify(g.j).includes('user') && !JSON.stringify(g.j).includes('mask') && g.h.get('Cache-Control') === 'public, max-age=300', JSON.stringify(g.j));
    check('league group: 잘못된 값 400·2주 전 404', (await call(env, '/v1/league/group?w=x&b=1&g=0', undefined, undefined, T0, 'GET')).status === 400
      && (await call(env, `/v1/league/group?w=${prevWeekOf(T0 - 7 * 86400)}&b=1&g=0`, undefined, undefined, T0, 'GET')).status === 404);
    // 지난주(lazy_on_read): 1주 뒤 조회 = 마감된 지난주, 엣지 캐시 1일
    const later = T0 + 7 * 86400;
    const gp = await call(env, `/v1/league/group?w=${wk}&b=1&g=0`, undefined, undefined, later, 'GET');
    check('league group: 지난주는 closed·캐시 1일', gp.j['closed'] === true && gp.h.get('Cache-Control') === 'public, max-age=86400');
    const me = await call(env, '/v1/league/me', {}, a, later);
    const prev = me.j['prev'] as { w: string; days: number } | null;
    check('league me: 이번 주 없음·지난주 자리와 출근 일수', me.j['cur'] === null && prev?.w === wk && prev.days >= 1, JSON.stringify(me.j));
    // 멈춤 순서: 레이스 0.5 < 리그 0.55 < 소셜 0.6
    const env2 = mkEnv({ DAILY_WRITE_BUDGET: '100' });
    resetRateLimits();
    const e = await session(env2, 'league-user-0E');
    await env2.DB.prepare('INSERT INTO usage(day, writes) VALUES(?1, 55)').bind(new Date(T0 * 1000).toISOString().slice(0, 10)).run();
    const jp = await call(env2, '/v1/league/join', { bracket: 0 }, e);
    check('league join: 예산 55%에서 503 league_paused', jp.status === 503 && jp.j['error'] === 'league_paused');
    const sp = await call(env2, '/v1/social/sync', { add: 1, league: { day: today, score: 3, bracket: 0 } }, e);
    const cnt = (await env2.DB.prepare('SELECT count FROM kaltoe_daily').first<{ count: number }>())?.count;
    check('같은 시점 sync: 리그만 건너뛰고 카운터는 계속', sp.status === 200 && sp.j['league'] === undefined && cnt === 1);
    // 삭제·정리
    await call(env, '/v1/me/delete', {}, a);
    const leftA = (await env.DB.prepare('SELECT COUNT(*) AS n FROM league_members WHERE slot = 0 AND group_no = 0 AND bracket = 1').first<{ n: number }>())?.n;
    check('삭제 요청: 내 리그 행 삭제', leftA === 0);
    await env.DB.prepare("INSERT INTO league_members(week, user_id, bracket, group_no, slot, look, nick, updated_at) VALUES(?1, 'old', 0, 0, 0, 1, 1, 0)").bind(prevWeekOf(T0 - 7 * 86400)).run();
    await env.DB.prepare("INSERT INTO league_members(week, user_id, bracket, group_no, slot, look, nick, updated_at) VALUES(?1, 'lastweek', 0, 0, 0, 1, 1, 0)").bind(pw).run();
    await env.DB.prepare('INSERT INTO league_seq(week, bracket, next) VALUES(?1, 0, 1)').bind(prevWeekOf(T0 - 7 * 86400)).run();
    await cleanup(env, T0);
    const users = (await env.DB.prepare('SELECT user_id FROM league_members').all<{ user_id: string }>()).results.map((r) => r.user_id);
    const seqOld = (await env.DB.prepare('SELECT COUNT(*) AS n FROM league_seq WHERE week < ?1').bind(pw).first<{ n: number }>())?.n;
    check('cron 정리: 2주(이번 주·지난주)만 남김', !users.includes('old') && users.includes('lastweek') && seqOld === 0, users.join(','));
  }

  // ── D-208 삭제 요청은 예산 컷오프와 무관
  {
    const env = mkEnv({ DAILY_WRITE_BUDGET: '10' });
    resetRateLimits();
    const u = await session(env, 'delete-user-0A');
    await call(env, '/v1/league/join', { bracket: 0 }, u);
    await call(env, '/v1/save/put', { score: 1, body: { a: 1 }, rev: 0 }, u);
    const day = new Date(T0 * 1000).toISOString().slice(0, 10);
    await env.DB.prepare('UPDATE usage SET writes = 999 WHERE day = ?1').bind(day).run();
    await env.DB.prepare('INSERT OR IGNORE INTO usage(day, writes) VALUES(?1, 999)').bind(day).run();
    const before = (await env.DB.prepare('SELECT writes FROM usage WHERE day = ?1').bind(day).first<{ writes: number }>())?.writes;
    const del = await call(env, '/v1/me/delete', {}, u);
    const rows = (await env.DB.prepare('SELECT (SELECT COUNT(*) FROM league_members) + (SELECT COUNT(*) FROM saves) AS n').first<{ n: number }>())?.n;
    const after = (await env.DB.prepare('SELECT writes FROM usage WHERE day = ?1').bind(day).first<{ writes: number }>())?.writes;
    check('삭제 요청: 하루 예산을 다 써도 처리(D-208)·예산 쓰기 없음', del.status === 200 && del.j['deleted'] === true && rows === 0 && before === after, `status ${del.status} rows ${rows}`);
  }

  // ── T-282 ③고자질 동료 빌려주기(lendAsSnitch)
  {
    const env = mkEnv();
    resetRateLimits();
    const u = await session(env, 'snitch-user-0A');
    const b = [1, 0, 0x88, 10, 10, 0, 0, 0];
    const p = btoa(String.fromCharCode(...b));
    const g1 = (await call(env, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: p, lendAsSnitch: 1 }, u)).j['id'] as string;
    const g0 = (await call(env, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: p }, u)).j['id'] as string;
    const gx = (await call(env, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: p, lendAsSnitch: 'yes' }, u)).j['id'] as string;
    const get = async (id: string) => (await call(env, `/v1/ghost/${id}`, undefined, undefined, T0, 'GET')).j['ghost'] as Record<string, unknown>;
    check('도전장: 빌려주기 1이면 조회에 lend 1, 없거나 잘못된 값이면 lend 없음(기본 꺼짐)', (await get(g1))['lend'] === 1 && (await get(g0))['lend'] === undefined && (await get(gx))['lend'] === undefined);
    await call(env, '/v1/me/delete', {}, u);
    check('삭제 요청: 빌려준 도전장도 삭제(철회)', (await call(env, `/v1/ghost/${g1}`, undefined, undefined, T0, 'GET')).status === 404);
  }

  // ── 토스 응답 파서(추정 모양)
  check('검증 응답 파싱', parseVerify(true) && parseVerify({ success: true }) && parseVerify({ success: { valid: true } }) && !parseVerify({ success: false }));
  check('주문 응답 파싱', parseOrder({ success: { status: 'COMPLETED', sku: 'a' } }).status === 'COMPLETED' && parseOrder({}).status === 'NOT_FOUND');

  console.log(failures === 0 ? '\n서버 테스트 전부 통과' : `\n실패 ${failures}건`);
  if (failures) process.exit(1);
}

void main().catch((e) => { console.error(e); process.exit(1); });
