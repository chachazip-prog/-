/**
 * T-274 ①고스트 레이스 통신·기기 보관(동적 import 청크). 모든 호출은 cloud/sync의 3초 제한을 따르고, 실패하면 null → 고스트 없이 레이스.
 * 요청·응답에 사람 식별 정보 없음(세션 토큰 + 층 키·숫자·경로만). 보상 없음.
 * 기기 Storage: live.raceBest(오늘 최고·올린 횟수·보류) · live.raceFriends(오늘 친구 목록, 하루 1번) · live.raceConsent(고지 확인·올리기 토글, 추가 키)
 */
import { cloud } from '../cloud';
import { call, http, socialUsable } from '../cloud/sync';
import { getPlatform } from '../platform';
import { ghostSenders, myCode } from '../social/net';
import { liveRace } from './index';
import { RACE_KEY_RE, parseRaceBest, parseRaceConsent, parseRaceEntries, shouldUpload, type RaceBest, type RaceConsent, type RaceEntry } from './race';

export const RACE_KEYS = { best: 'live.raceBest', friends: 'live.raceFriends', consent: 'live.raceConsent' } as const;

type ErrBody = { __error?: number; error?: string };
const st = () => getPlatform().storage;
async function readJ(k: string): Promise<unknown> { try { const r = await st().getItem(k); return r ? JSON.parse(r) as unknown : null; } catch { return null; } }
async function writeJ(k: string, v: unknown): Promise<void> { try { await st().setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } }

export async function loadConsent(): Promise<RaceConsent> { return parseRaceConsent(await readJ(RACE_KEYS.consent), liveRace()); }
export async function saveConsent(c: RaceConsent): Promise<void> { await writeJ(RACE_KEYS.consent, c); }
export async function loadBest(ymd: string): Promise<RaceBest> { return parseRaceBest(await readJ(RACE_KEYS.best), ymd); }

/** 전국 상위(공개 GET, 엣지 캐시 300초). 실패 = null */
export async function fetchTop(key: string): Promise<RaceEntry[] | null> {
  if (!cloud().on || !RACE_KEY_RE.test(key) || !(await socialUsable().catch(() => false))) return null;
  const r = await http<unknown>(`/v1/race/top?k=${encodeURIComponent(key)}`, null, null, 'GET').catch(() => null);
  if (!r || r === 'auth' || (r as ErrBody).__error) return null;
  return parseRaceEntries(r, liveRace().validate.fetchTopN);
}

/** 친구(초대 짝·도전장 보낸 사람) 오늘 기록 ≤ friendsMax. 하루 1번 받고 기기에 보관. 실패 = null */
export async function fetchFriends(key: string, ymd: string): Promise<RaceEntry[] | null> {
  const cfg = liveRace();
  const c = (await readJ(RACE_KEYS.friends)) as { ymd?: string; key?: string; runs?: unknown } | null;
  if (c && c.ymd === ymd && c.key === key) return parseRaceEntries({ runs: c.runs }, cfg.friendsMax);
  if (!cloud().on) return null;
  const r = await call<{ runs?: unknown } & ErrBody>('/v1/race/friends', { k: key, ghostIds: await ghostSenders() }).catch(() => null);
  if (!r || r.__error) return null;
  const runs = parseRaceEntries(r, cfg.friendsMax);
  await writeJ(RACE_KEYS.friends, { ymd, key, runs });
  return runs;
}

export type UploadResult = 'sent' | 'kept' | 'skipped' | 'limit' | 'paused' | 'failed';

/**
 * 결과 화면에서 한 번: 보류분 재시도(1회) → 이번 기록 올리기(동의·토글·하루 3번·내 최고보다 빠를 때만).
 * 실패는 하루 횟수를 줄이지 않고 보류로 남김. 서버 레이스 멈춤(race_paused)이면 그날은 더 시도하지 않음.
 */
export async function uploadRace(ymd: string, key: string, timeDs: number, path: string | null): Promise<UploadResult> {
  const cfg = liveRace();
  const consent = await loadConsent();
  let best = await loadBest(ymd);
  const send = async (k: string, t: number, p: string): Promise<UploadResult> => {
    const r = await call<{ ok?: boolean; kept?: boolean } & ErrBody>('/v1/race/put', { k, timeDs: t, path: p, ...(await myCode()) }).catch(() => null);
    if (r && !r.__error && r.ok) {
      best = { ...best, ds: best.ds === 0 ? t : Math.min(best.ds, t), n: best.n + (r.kept ? 0 : 1), ...(r.kept ? {} : { path: p }) };
      delete (best as { pending?: unknown }).pending;
      await writeJ(RACE_KEYS.best, best);
      return r.kept ? 'kept' : 'sent';
    }
    if (r?.__error === 503 && r.error === 'race_paused') { best = { ...best, paused: true }; await writeJ(RACE_KEYS.best, best); return 'paused'; }
    if (r?.__error === 429) { best = { ...best, n: cfg.upload.maxPerDay }; await writeJ(RACE_KEYS.best, best); return 'limit'; }
    best = { ...best, pending: { key: k, timeDs: t, path: p } };
    await writeJ(RACE_KEYS.best, best);
    return 'failed';
  };
  if (!consent.seen || !consent.upload) return 'skipped';
  // 보류분(같은 날·같은 층) 한 번 재시도. 이번 기록이 더 빠르면 이번 것만 보냄
  const pend = best.pending;
  const mineBetter = path !== null && (pend === undefined || timeDs < pend.timeDs);
  if (pend && !mineBetter && pend.key === key && !best.paused && best.n < cfg.upload.maxPerDay) return send(pend.key, pend.timeDs, pend.path);
  if (path === null) return 'skipped';
  // 판단 기준 최고(ds) = 서버에 올라간 최고. 보류분은 ds에 넣지 않음
  if (!shouldUpload(cfg, best, timeDs, consent)) return 'skipped';
  return send(key, timeDs, path);
}
