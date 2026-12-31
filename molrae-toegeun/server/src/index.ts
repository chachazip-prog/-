/**
 * 몰래퇴근 서버(Cloudflare Workers, B안 D-182). 게임 판정은 하지 않는다 — 판 사이 보조 기능만.
 *  GET  /v1/config              원격 설정(정적 JSON) + T-271 오늘의 변형 daily {date, audit, bossMood}
 *  POST /v1/session             {anonKey} → {token, exp}  (토스 익명 키 검증)
 *  POST /v1/save/get | put      진행 기록(진행 많은 쪽 우선)
 *  POST /v1/orders/claim | list 소모성 주문 기록·복원
 *  POST /v1/invites/create | accept | mine  친구 초대 짝 정보
 *  POST /v1/me/delete           내 기록 삭제(개인정보 삭제 요청, T-242 소셜·T-274 레이스·T-278 리그 기록 포함)
 *  T-274 레이스(REQ-040): GET /v1/race/top?k= (공개, 엣지 캐시) · POST /v1/race/friends | /v1/race/put
 *  T-278 리그(REQ-040): GET /v1/league/group?w=&b=&g= (공개, 엣지 캐시) · POST /v1/league/join | /v1/league/me (점수는 /v1/social/sync)
 *  T-242 소셜(REQ-039): GET /v1/ghost/{id} · GET /v1/notes?floor= · GET /v1/social/today (공개, 엣지 캐시)
 *                       POST /v1/ghost/create | /v1/ghost/react | /v1/notes/put | /v1/social/sync
 * 모든 오류는 {error: code}. 클라이언트는 오류·시간 초과를 '서버 없음'으로 보고 로컬로 계속한다.
 */
import { issueToken, requireUser, userIdOf } from './auth';
import { checkPaused } from './budget';
import { num, type Env } from './env';
import { HttpError, corsHeaders, isStr, json, readJson } from './http';
import { getConfig } from './routes/config';
import { runDailyCron } from './routes/daily';
import { acceptInvite, createInvite, myInviteAccepts } from './routes/invites';
import { claimOrder, listOrders } from './routes/orders';
import { getSave, putSave } from './routes/save';
import { cleanupLeagueStatements, deleteLeagueStatements, leagueGroup, leagueJoin, leagueMe } from './routes/league';
import { cleanupRaceStatements, deleteRaceStatements, raceFriends, racePut, raceTop } from './routes/race';
import { cleanupSocialStatements, createGhost, deleteSocialStatements, getGhost, ipLimit, listNotes, putNote, reactGhost, socialSync, socialToday } from './routes/social';
import { tossFor } from './toss';

const nowSec = (): number => Math.floor(Date.now() / 1000);

export async function handle(req: Request, env: Env, now = nowSec()): Promise<Response> {
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(env, origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname;
  try {
    checkPaused(env);
    if (req.method === 'GET' && path === '/v1/config') return await getConfig(env, req, cors, now);
    if (req.method === 'GET') {
      // T-242 공개 조회(로그인 없이 링크 id·층 키로). 고스트는 바뀌지 않으므로 1일, 나머지 300초 엣지 캐시
      const cache = (sec: number) => ({ ...cors, 'Cache-Control': `public, max-age=${sec}` });
      const short = num(env.SOCIAL_CACHE_SEC, 300);
      const gm = /^\/v1\/ghost\/([^/]+)$/.exec(path);
      if (gm) return json(await getGhost(env, gm[1]!, now), 200, cache(86400));
      if (path === '/v1/notes') return json(await listNotes(env, new URL(req.url).searchParams.get('floor'), now), 200, cache(short));
      if (path === '/v1/social/today') return json(await socialToday(env, now), 200, cache(short));
      if (path === '/v1/league/group') {
        const g = await leagueGroup(env, new URL(req.url).searchParams, now);
        return json(g, 200, cache(g.closed ? 86400 : short));
      }
      if (path === '/v1/race/top') return json(await raceTop(env, new URL(req.url).searchParams.get('k'), now), 200, cache(short));
      throw new HttpError(404, 'not_found');
    }
    if (req.method !== 'POST') throw new HttpError(404, 'not_found');
    const social = /^\/v1\/(ghost|notes|social|race|league)\//.test(path);
    if (social) ipLimit(req.headers.get('CF-Connecting-IP'), now);
    // 소셜 요청 본문은 4KB 상한(초과 413)
    const body = await readJson(req, social ? 4096 : num(env.MAX_SAVE_BYTES, 16384) + 1024);
    const toss = tossFor(env);
    let out: unknown;
    if (path === '/v1/session') {
      const k = body['anonKey'];
      if (!isStr(k, 8, 256)) throw new HttpError(400, 'bad_key');
      if (!(await toss.verifyAnonKey(k))) throw new HttpError(401, 'key_rejected');
      out = await issueToken(env, await userIdOf(env, k), now);
    } else {
      const user = await requireUser(env, req, now);
      switch (path) {
        case '/v1/save/get': out = await getSave(env, user); break;
        case '/v1/save/put': out = await putSave(env, user, body, now); break;
        case '/v1/orders/claim': out = await claimOrder(env, toss, user, body, now); break;
        case '/v1/orders/list': out = await listOrders(env, user); break;
        case '/v1/invites/create': out = await createInvite(env, user, body, now); break;
        case '/v1/invites/accept': out = await acceptInvite(env, user, body, now); break;
        case '/v1/invites/mine': out = await myInviteAccepts(env, user, body); break;
        case '/v1/me/delete': out = await deleteMe(env, user); break;
        case '/v1/ghost/create': out = await createGhost(env, user, body, now); break;
        case '/v1/ghost/react': out = await reactGhost(env, user, body, now); break;
        case '/v1/notes/put': out = await putNote(env, user, body, now); break;
        case '/v1/social/sync': out = await socialSync(env, user, body, now); break;
        case '/v1/race/friends': out = await raceFriends(env, user, body, now); break;
        case '/v1/race/put': out = await racePut(env, user, body, now); break;
        case '/v1/league/join': out = await leagueJoin(env, user, body, now); break;
        case '/v1/league/me': out = await leagueMe(env, user, now); break;
        default: throw new HttpError(404, 'not_found');
      }
    }
    return json(out, 200, cors);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status, cors);
    console.error('[server] 처리 실패', e instanceof Error ? e.message : 'unknown');
    return json({ error: 'internal' }, 500, cors);
  }
}

/** 저장·초대·짝 기록 삭제. 주문은 환불 분쟁 대비로 사용자 연결만 끊고 남김(보관 기간은 컴플라이언스 확인) */
async function deleteMe(env: Env, user: string): Promise<{ deleted: true }> {
  // D-208: 삭제 요청은 하루 쓰기 예산·소셜/레이스/리그 컷오프와 무관하게 항상 처리(예산 확인 쓰기도 하지 않음)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM saves WHERE user_id = ?1').bind(user),
    env.DB.prepare('DELETE FROM invite_pairs WHERE invitee_id = ?1 OR token IN (SELECT token FROM invites WHERE inviter_id = ?1)').bind(user),
    env.DB.prepare('DELETE FROM invites WHERE inviter_id = ?1').bind(user),
    env.DB.prepare('UPDATE orders SET user_id = NULL WHERE user_id = ?1').bind(user),
    ...deleteSocialStatements(env, user),
    ...deleteRaceStatements(env, user),
    ...deleteLeagueStatements(env, user),
  ]);
  return { deleted: true };
}

/** 하루 1회(cron): 오래된 초대·짝(30일)·저장(400일)·주문(5년)·사용량(14일)·도전장(30일)·쪽지(14일)·카운터(14일)·레이스(2일)·리그(2주) 정리 */
export async function cleanup(env: Env, now = nowSec()): Promise<void> {
  const inviteCut = now - num(env.INVITE_TTL_DAYS, 30) * 86400;
  const saveCut = now - num(env.SAVE_TTL_DAYS, 400) * 86400;
  const usageCut = new Date((now - 14 * 86400) * 1000).toISOString().slice(0, 10);
  const orderCut = now - num(env.ORDER_RETAIN_DAYS, 1827) * 86400; // 전자상거래법 시행령 제6조 5년(D-185)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM invites WHERE created_at < ?1').bind(inviteCut),
    // 짝은 수락 후 30일 또는 초대가 지워질 때 함께(초대 생성 후 최대 30일)
    env.DB.prepare('DELETE FROM invite_pairs WHERE created_at < ?1 OR token NOT IN (SELECT token FROM invites)').bind(inviteCut),
    env.DB.prepare('DELETE FROM orders WHERE claimed_at < ?1').bind(orderCut),
    env.DB.prepare('DELETE FROM saves WHERE updated_at < ?1').bind(saveCut),
    env.DB.prepare('DELETE FROM usage WHERE day < ?1').bind(usageCut),
    ...cleanupSocialStatements(env, now),
    ...cleanupRaceStatements(env, now),
    ...cleanupLeagueStatements(env, now),
  ]);
}

/** T-271: KST 0시(UTC 15:00) cron = 오늘의 변형 계산. wrangler.toml [triggers] crons와 같은 문자열 */
export const DAILY_CRON = '0 15 * * *';

export async function scheduled(event: { cron?: string } | null | undefined, env: Env, now = nowSec()): Promise<void> {
  if (event?.cron === DAILY_CRON) { await runDailyCron(env, now); return; }
  await cleanup(env, now);
}

export default {
  fetch(req: Request, env: Env): Promise<Response> { return handle(req, env); },
  async scheduled(event: { cron?: string }, env: Env): Promise<void> { await scheduled(event, env); },
};
