/**
 * T-216(D-182) 서버 통신·동기화(동적 import 청크). 모든 호출은 시간 제한(timeoutMs) + 실패 시 null → 호출 측은 로컬로 계속.
 * 서버가 '일시 중지(무료 한도)'를 알리면 pauseHoursOnLimit 동안 서버를 부르지 않는다.
 * 익명 키는 세션 발급에만 쓰고 로그·Storage에 남기지 않는다(세션 토큰만 저장).
 */
import { getPlatform } from '../platform';
import { localDate } from '../ads/interstitialPolicy';
import { acceptInvite, decodeInvite, encodeInvite } from '../meta/invite';
import { addTitles, loadHelpers, loadInventory, loadProgress, loadTitles, saveHelpers, saveInventory, saveProgress } from '../state/progress';
import { v4 } from '../state/v4';
import { REMOTE_KEY, STAGED_KEY, cloud, type CloudEvent } from './index';
import { applyServerOrders, buildBody, decideSync, isFreshProgress, parseBody, progressScore, restoredProgress, type ServerOrder } from './merge';
import { parseRemoteConfig } from './remotePatch';
import { acceptDaily, clearDaily } from '../live';

const STATE_KEY = 'mt.cloud.v1';

interface CloudState { optOut?: boolean; token?: string; exp?: number; pausedUntil?: number; cfgAt?: number; inviteCursor?: number; lastUploadAt?: number; socialPausedUntil?: number }

async function readState(): Promise<CloudState> {
  try { const r = await getPlatform().storage.getItem(STATE_KEY); return r ? JSON.parse(r) as CloudState : {}; } catch { return {}; }
}
async function writeState(patch: Partial<CloudState>): Promise<CloudState> {
  const next = { ...await readState(), ...patch };
  try { await getPlatform().storage.setItem(STATE_KEY, JSON.stringify(next)); } catch { /* 저장 실패 무시 */ }
  return next;
}

const nowSec = (): number => Math.floor(Date.now() / 1000);

/** 일시 중지(무료 한도) 또는 사용자가 서버 기록을 지워 사용 안 함을 고른 경우 */
async function paused(): Promise<boolean> { const st = await readState(); return st.optOut === true || (st.pausedUntil ?? 0) > nowSec(); }

async function pause(): Promise<void> {
  await writeState({ pausedUntil: nowSec() + Math.round(cloud().pauseHoursOnLimit * 3600) });
}

/** T-242 소셜 경로: 서버 소셜 쓰기 컷오프(503)는 소셜만 쉬게 한다(진행 저장·주문 복원은 계속). 사용자별 하루 한도(429)는 쉬지 않음 */
const SOCIAL_PATH = /^\/v1\/(ghost|notes|social|race|league)\//;

/** T-242 소셜 기능을 지금 써도 되는가(서버 기록 삭제·무료 한도 쉼이 아니면 true) */
export async function socialUsable(): Promise<boolean> {
  const st = await readState();
  return st.optOut !== true && (st.pausedUntil ?? 0) <= nowSec() && (st.socialPausedUntil ?? 0) <= nowSec();
}

/** 한 번의 HTTP 호출. 성공 JSON 또는 null(오프라인·시간 초과·오류). 401이면 'auth' */
export async function http<T>(path: string, body: unknown, token: string | null, method: 'GET' | 'POST' = 'POST'): Promise<T | null | 'auth'> {
  const c = cloud();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), c.timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const init: RequestInit = { method, headers };
    if (ctl) init.signal = ctl.signal;
    if (method === 'POST') init.body = JSON.stringify(body ?? {});
    const res = await fetch(c.baseUrl + path, init);
    if (res.status === 401) return 'auth';
    if (!res.ok) {
      // 무료 한도·일시 중지(서버 503 paused, 플랫폼 한도 초과 429/5xx)는 한동안 쉬기
      if (SOCIAL_PATH.test(path)) {
        const errBody = await res.json().catch(() => ({})) as { error?: string };
        // T-274: 레이스 올리기 컷오프(무료 한도 멈춤 순서 1번)는 레이스 올리기만 그날 멈춤(소셜 전체를 쉬지 않음)
        if (res.status === 503 && (errBody.error === 'race_paused' || errBody.error === 'league_paused')) return { __error: 503, ...errBody } as T;
        if (res.status === 503 || res.status >= 520) await writeState({ socialPausedUntil: nowSec() + Math.round(cloud().pauseHoursOnLimit * 3600) });
        return (res.status === 409 || res.status === 429 || res.status === 404 || res.status === 410) ? { __error: res.status, ...errBody } as T : null;
      }
      if (res.status === 503 || (res.status === 429 && path !== '/v1/invites/create') || res.status >= 520) await pause();
      return null;
    }
    return await res.json() as T;
  } catch { return null; } finally { clearTimeout(timer); }
}

async function session(force: boolean): Promise<string | null> {
  const st = await readState();
  if (!force && st.token && (st.exp ?? 0) > nowSec() + 60) return st.token;
  const key = await getPlatform().anonymousKey?.() ?? null;
  if (!key) return null;
  const r = await http<{ token: string; exp: number }>('/v1/session', { anonKey: key }, null);
  if (!r || r === 'auth') return null;
  await writeState({ token: r.token, exp: r.exp });
  return r.token;
}

/** 인증이 필요한 호출(토큰 만료면 한 번 다시 발급). force = 일시 중지여도 시도(삭제 요청) */
export async function call<T>(path: string, body: unknown = {}, force = false): Promise<T | null> {
  if (!force && await paused()) return null;
  if (!force && SOCIAL_PATH.test(path) && !(await socialUsable())) return null;
  let tok = await session(false);
  if (!tok) return null;
  let r = await http<T>(path, body, tok);
  if (r === 'auth') {
    tok = await session(true);
    if (!tok) return null;
    r = await http<T>(path, body, tok);
  }
  return r === 'auth' ? null : r;
}

// ── 진행 저장 ──────────────────────────────────────────

interface RemoteSave { score: number; body: unknown; rev: number; updatedAt: number }

const invOn = (): boolean => cloud().features.inventory;

async function localBody(nowMs: number) {
  const s = getPlatform().storage;
  const progress = await loadProgress(s);
  const inventory = invOn() ? await loadInventory(s, nowMs) : null;
  return { progress, body: buildBody(progress, inventory, await loadTitles(s), nowMs) };
}

function grantsOf(sku: string) { return v4().items.iap.products.find((p) => p.sku === sku)?.grants ?? null; }

/** 서버 주문 중 sinceSec 이후 기록분을 가방에 다시 지급(중복은 주문 id로 막힘) */
async function restoreOrders(sinceSec: number): Promise<void> {
  if (!invOn()) return;
  const r = await call<{ orders: ServerOrder[] }>('/v1/orders/list');
  if (!r) return;
  const s = getPlatform().storage;
  const inv = await loadInventory(s);
  const out = applyServerOrders(inv, v4().items, r.orders, sinceSec, grantsOf);
  if (out.inv !== inv) await saveInventory(s, out.inv);
}

/** 서버 저장본을 이 기기에 적용(소리·조작 손잡이는 기기 설정 유지) */
async function applyRemote(remote: RemoteSave): Promise<boolean> {
  const s = getPlatform().storage;
  const body = parseBody(remote.body, localDate(Date.now()));
  if (!body) return false;
  const local = await loadProgress(s);
  await saveProgress(s, restoredProgress(body.progress, local));
  if (invOn() && body.inventory) await saveInventory(s, body.inventory);
  if (body.titles.length) await addTitles(s, body.titles);
  await restoreOrders(remote.updatedAt - 60);
  return true;
}

async function syncSave(): Promise<void> {
  const r = await call<{ save: RemoteSave | null }>('/v1/save/get');
  if (!r) return;
  const { progress, body } = await localBody(Date.now());
  const d = decideSync(progress, r.save?.score ?? null);
  if (d === 'upload') await upload(progress, body);
  else if (d === 'restore_now' && r.save) {
    // 응답을 기다리는 사이 첫 판을 끝냈으면 미룬다
    if (isFreshProgress(await loadProgress(getPlatform().storage))) await applyRemote(r.save);
    else await getPlatform().storage.setItem(STAGED_KEY, JSON.stringify(r.save));
  } else if (d === 'stage' && r.save) await getPlatform().storage.setItem(STAGED_KEY, JSON.stringify(r.save));
  else if (d === 'none' && !r.save && isFreshProgress(progress)) await restoreOrders(0); // 저장 전에 기기를 바꾼 구매자
}

async function upload(progress: Parameters<typeof progressScore>[0], body: unknown): Promise<void> {
  const r = await call<{ accepted: boolean }>('/v1/save/put', { score: progressScore(progress), body });
  if (!r) return;
  await writeState({ lastUploadAt: nowSec() });
  if (r.accepted) return;
  // 다른 기기 진행이 더 많음 → 다음 실행 때 적용하도록 미뤄 둔다
  const g = await call<{ save: RemoteSave | null }>('/v1/save/get');
  if (g?.save) await getPlatform().storage.setItem(STAGED_KEY, JSON.stringify(g.save));
}

/** 앱 시작 때(씬 시작 전) 미뤄 둔 저장본 적용: 지금 기기보다 진행이 많을 때만 */
export async function applyStaged(): Promise<void> {
  const s = getPlatform().storage;
  const raw = await s.getItem(STAGED_KEY);
  await s.removeItem(STAGED_KEY);
  if (!raw) return;
  const staged = JSON.parse(raw) as RemoteSave;
  if (typeof staged.score === 'number' && staged.score > progressScore(await loadProgress(s))) await applyRemote(staged);
}

// ── 원격 설정 받기(다음 실행부터 적용) ────────────────────

async function refreshRemoteConfig(): Promise<void> {
  const c = cloud();
  const st = await readState();
  if ((st.cfgAt ?? 0) > nowSec() - c.configRefreshHours * 3600 || await paused()) return;
  const r = await http<unknown>('/v1/config', null, null, 'GET');
  if (!r || r === 'auth') return;
  await keepConfig(r);
}

/** /v1/config 응답 보관: 원격 설정(다음 실행부터) + T-271 오늘의 변형 daily 블록(다음 판부터) */
async function keepConfig(r: unknown): Promise<void> {
  if (cloud().features.remoteConfig) {
    const rc = parseRemoteConfig(r);
    if (rc) await getPlatform().storage.setItem(REMOTE_KEY, JSON.stringify(rc));
    await writeState({ cfgAt: nowSec() });
  }
  const daily = r && typeof r === 'object' ? (r as { daily?: unknown }).daily : undefined;
  if (daily !== undefined) await acceptDaily(daily);
}

/**
 * T-271 오늘의 변형: 기기의 date가 오늘이 아닐 때 오늘 첫 판 전에 한 번(live/index ensureDaily). 요청은 기존 GET /v1/config(추가 엔드포인트 없음).
 * 일시 중지·옵트아웃·실패·시간 초과면 null → 기본 난이도
 */
export async function fetchDaily(): Promise<unknown> {
  if (!cloud().on || await paused()) return null;
  const r = await http<unknown>('/v1/config', null, null, 'GET');
  if (!r || r === 'auth') return null;
  await keepConfig(r);
  return (r as { daily?: unknown }).daily ?? null;
}

// ── 초대 양방향 ────────────────────────────────────────

export async function inviteToken(code: { look: number; nick: number }): Promise<string | null> {
  const r = await call<{ token: string }>('/v1/invites/create', { code }); // optOut이면 null(paused)
  return r && /^\d{10}$/.test(r.token) ? r.token : null;
}

/** 내 초대를 받아 준 친구들의 숫자 코드를 '받은 동료'로 추가(보상 없음) */
async function pullInviteAccepts(): Promise<void> {
  if (!v4().flags.helper) return;
  const st = await readState();
  const r = await call<{ accepts: { look: number; nick: number }[]; cursor: number }>('/v1/invites/mine', { since: st.inviteCursor ?? 0 });
  if (!r) return;
  const h = v4().helper;
  const s = getPlatform().storage;
  let store = await loadHelpers(s, h.invite.storageKey);
  let changed = false;
  for (const a of r.accepts) {
    const code = decodeInvite(h, encodeInvite(h, a)); // 숫자 범위 검사 재사용
    const res = acceptInvite(store, h, code);
    if (res.result === 'added') { store = res.store; changed = true; }
  }
  if (changed) await saveHelpers(s, h.invite.storageKey, store);
  await writeState({ inviteCursor: r.cursor });
}

// ── 서버 기록 삭제(T-219) ───────────────────────────────

/** 서버의 저장·초대·짝 삭제(주문은 연결만 끊김). 성공하면 이 기기는 서버에 다시 올리지 않는다 */
export async function deleteServerRecords(): Promise<boolean> {
  const r = await call<{ deleted: boolean }>('/v1/me/delete', {}, true);
  if (!r?.deleted) return false;
  if (uploadTimer) { clearTimeout(uploadTimer); uploadTimer = null; }
  const s = getPlatform().storage;
  await s.removeItem(STAGED_KEY);
  await s.removeItem(STATE_KEY);
  // T-242: 소셜 기기 기록(보관함·대기 카운터·회신·내 쪽지)도 지움. 이후 소셜 UI는 optOut으로 숨김(D-186)
  for (const k of ['social.ghostInbox', 'social.notesToday', 'social.kaltoePending', 'social.todayCount', 'social.reacted', 'social.myNotes', 'social.ghostSenders']) await s.removeItem(k).catch(() => {});
  // T-274 레이스 기기 기록(오늘 최고·친구 목록·보류 업로드). 고지 확인·토글은 설정이라 남김
  // T-278 리그 기기 기록(오늘 별·자리·그룹 표). 참가 동의(live.leagueOptIn)는 설정이라 남김
  for (const k of ['live.raceBest', 'live.raceFriends', 'live.leagueState', 'live.leagueCache']) await s.removeItem(k).catch(() => {});
  await clearDaily().catch(() => {}); // T-271 오늘의 변형도 기본 난이도로
  await writeState({ optOut: true });
  return true;
}

// ── 진입점 ────────────────────────────────────────────

export async function startupSync(): Promise<void> {
  const c = cloud();
  if (await paused()) return;
  if (c.features.remoteConfig) await refreshRemoteConfig();
  if (c.features.save) await syncSave();
  if (c.features.invites) await pullInviteAccepts();
}

let uploadTimer: ReturnType<typeof setTimeout> | null = null;

export async function onEvent(ev: CloudEvent): Promise<void> {
  const c = cloud();
  if (await paused()) return;
  if (ev.kind === 'order') {
    await call('/v1/orders/claim', { orderId: ev.orderId, sku: ev.sku });
    if (c.features.save) scheduleUpload(0);
  } else if (ev.kind === 'inviteAccept') {
    await call('/v1/invites/accept', { token: ev.token, ...(ev.code ? { code: ev.code } : {}) });
  } else scheduleUpload(c.uploadMinIntervalSec);
}

/** 진행 저장 뒤 올리기: 마지막 올린 뒤 minIntervalSec이 지나야(모아서 한 번) */
function scheduleUpload(minIntervalSec: number): void {
  if (uploadTimer) return;
  void readState().then((st) => {
    const wait = Math.max(3, (st.lastUploadAt ?? 0) + minIntervalSec - nowSec());
    uploadTimer = setTimeout(() => {
      uploadTimer = null;
      void localBody(Date.now()).then(({ progress, body }) => (isFreshProgress(progress) ? undefined : upload(progress, body))).catch(() => {});
    }, wait * 1000);
  });
}
