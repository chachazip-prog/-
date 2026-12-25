/**
 * T-278 ④주간 리그 통신·기기 보관(동적 import 청크). 모든 호출은 cloud/sync의 3초 제한을 따르고, 실패하면 null → 리그 UI만 '불러올 수 없어요'.
 * 요청·응답에 사람 식별 정보 없음(세션 토큰 + 직급대·점수·프리셋 모습/별명 번호만). 보상 없음.
 * 기기 Storage: live.leagueOptIn(참가 동의) · live.leagueCache(그룹 표 10분, 마감된 지난주는 그 주 동안)
 *   · live.leagueState(추가 키: 오늘 별·보낸 하루 점수·이번 주/지난주 자리)
 */
import { cloud } from '../cloud';
import { call, http, socialUsable } from '../cloud/sync';
import { getDataTables } from '../data/loader';
import { rankOfDay, stageConfig } from '../meta/config';
import { getPlatform } from '../platform';
import { myCode } from '../social/net';
import { loadProgress } from '../state/progress';
import { liveLeague } from './index';
import {
  addRunStars, bracketOf, leagueConfig, leaguePayloadScore, leaguePrevWeek, leagueWeek, parseLeagueRows, parsePlacement, rollLeagueState,
  type LeagueConfig, type LeagueRow, type LeagueState, type Placement,
} from './league';

export const LEAGUE_KEYS = { optIn: 'live.leagueOptIn', cache: 'live.leagueCache', state: 'live.leagueState' } as const;
const CACHE_MS = 10 * 60_000;

type ErrBody = { __error?: number; error?: string };
const st = () => getPlatform().storage;
async function readJ(k: string): Promise<unknown> { try { const r = await st().getItem(k); return r ? JSON.parse(r) as unknown : null; } catch { return null; } }
async function writeJ(k: string, v: unknown): Promise<void> { try { await st().setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } }

let cfgMemo: LeagueConfig | null = null;
export function leagueCfg(): LeagueConfig { return (cfgMemo ??= leagueConfig(getDataTables(), liveLeague())); }

/** 참가 동의: asked = 물어봄(처음 한 번), on = 참가 중 */
export interface OptIn { readonly asked: boolean; readonly on: boolean }
export async function loadOptIn(): Promise<OptIn> { const o = (await readJ(LEAGUE_KEYS.optIn)) as Partial<OptIn> | null; return { asked: o?.asked === true, on: o?.on === true }; }
export async function saveOptIn(o: OptIn): Promise<void> { await writeJ(LEAGUE_KEYS.optIn, o); }

export async function loadState(nowMs = Date.now()): Promise<LeagueState> { return rollLeagueState(await readJ(LEAGUE_KEYS.state), nowMs); }
const saveState = (s: LeagueState) => writeJ(LEAGUE_KEYS.state, s);

/** 내 직급대(진행한 가장 높은 일차의 직급) */
async function myBracket(): Promise<number> {
  try {
    const p = await loadProgress(st());
    return bracketOf(leagueCfg(), rankOfDay(stageConfig(getDataTables()), p.unlockedDay)?.id);
  } catch { return 0; }
}

/** 기록 판 결과(칼퇴 별 1~3) 한 판. 참가 중일 때만 기기에 쌓음 → 다음 social/sync에 실림. 체험·레이스 판 제외는 호출 측 */
export async function recordRun(stars: number, nowMs = Date.now()): Promise<void> {
  if (!liveLeague().on || stars < 1 || !(await loadOptIn()).on) return;
  const s = await loadState(nowMs);
  await saveState({ ...s, stars: addRunStars(leagueCfg(), s.stars, stars) });
}

/** social/sync 본문에 붙일 league 블록(참가 중·오늘 점수가 늘었을 때만). 없으면 null */
export async function syncPayload(nowMs = Date.now()): Promise<Record<string, unknown> | null> {
  if (!liveLeague().on || !(await loadOptIn()).on) return null;
  const s = await loadState(nowMs);
  const score = leaguePayloadScore(leagueCfg(), s);
  if (score === null) return null;
  return { day: s.ymd, score, bracket: s.cur?.b ?? await myBracket(), ...(await myCode()) };
}

/** social/sync 응답 처리: 서버가 받은 하루 점수·자리 저장. 응답에 league가 없으면(실패·멈춤) 다음 동기화 때 다시 보냄 */
export async function acceptSync(sentPayload: Record<string, unknown> | null, ack: unknown, nowMs = Date.now()): Promise<void> {
  if (!sentPayload) return;
  const p = parsePlacement(ack);
  if (!p) return;
  const s = await loadState(nowMs);
  const sc = (ack as { sc?: unknown }).sc;
  if (sentPayload['day'] !== s.ymd) return;
  await saveState({ ...s, sent: Math.max(s.sent, Number.isInteger(sc) ? sc as number : 0), ...((ack as { cap?: unknown }).cap ? { cap: true } : {}), ...(p.w === leagueWeek(nowMs) ? { cur: p } : {}) });
}

/** 참가 동의 → 이번 주 배정(서버 실패여도 동의는 기기에 저장, 자리는 첫 점수 때 정해짐) */
export async function join(nowMs = Date.now()): Promise<Placement | null> {
  await saveOptIn({ asked: true, on: true });
  if (!cloud().on) return null;
  const r = await call<{ cur?: unknown } & ErrBody>('/v1/league/join', { bracket: await myBracket(), ...(await myCode()) }).catch(() => null);
  const p = r && !r.__error ? parsePlacement(r.cur) : null;
  if (p) { const s = await loadState(nowMs); await saveState({ ...s, cur: p }); }
  return p;
}

/** 빠지기: 기기 동의만 끔(서버 이번 주 행은 2주 뒤 지워짐, 다음 주부터 배정 안 함). 기록 삭제는 설정의 서버 기록 삭제 */
export async function leave(): Promise<void> { await saveOptIn({ asked: true, on: false }); }

/** 주 1번: 이번 주·지난주 내 자리(지난주 출근 일수 포함). 실패해도 기기 값으로 계속 */
async function refreshMe(nowMs: number): Promise<LeagueState> {
  let s = await loadState(nowMs);
  if (s.meWeek === leagueWeek(nowMs) || !cloud().on) return s;
  const r = await call<{ cur?: unknown; prev?: unknown } & ErrBody>('/v1/league/me', {}).catch(() => null);
  if (!r || r.__error) return s;
  const cur = parsePlacement(r.cur), prev = parsePlacement(r.prev);
  const days = (r.prev as { days?: unknown } | null)?.days;
  s = rollLeagueState({ ...s, ...(cur ? { cur } : {}), ...(prev ? { prev: { ...prev, days: Number.isInteger(days) ? days : 0 } } : {}), meWeek: leagueWeek(nowMs) }, nowMs);
  await saveState(s);
  return s;
}

interface CacheEntry { k: string; at: number; rows: LeagueRow[] }
interface CacheFile { cur?: CacheEntry; prev?: CacheEntry }
const keyOf = (p: Placement) => `${p.w}.${p.b}.${p.g}`;

/** 그룹 표(공개 GET, 엣지 캐시). 이번 주는 10분 캐시, 마감된 지난주는 받은 뒤 바뀌지 않으므로 그 주 동안 재사용. 실패 = null */
async function group(p: Placement, which: 'cur' | 'prev', nowMs: number): Promise<LeagueRow[] | null> {
  const c = ((await readJ(LEAGUE_KEYS.cache)) ?? {}) as CacheFile;
  const e = c[which];
  if (e && e.k === keyOf(p) && Array.isArray(e.rows) && (which === 'prev' || nowMs - e.at < CACHE_MS)) return parseLeagueRows({ rows: e.rows.map((x) => ({ s: x.s, l: x.look, n: x.nick, sc: x.score })) }, leagueCfg().groupSize);
  if (!cloud().on || !(await socialUsable().catch(() => false))) return null;
  const r = await http<unknown>(`/v1/league/group?w=${p.w}&b=${p.b}&g=${p.g}`, null, null, 'GET').catch(() => null);
  if (!r || r === 'auth' || (r as ErrBody).__error) return null;
  const rows = parseLeagueRows(r, leagueCfg().groupSize);
  await writeJ(LEAGUE_KEYS.cache, { ...c, [which]: { k: keyOf(p), at: nowMs, rows } });
  return rows;
}

export interface LeagueView {
  readonly state: LeagueState;
  /** 이번 주 그룹 표(자리 없음 = []·실패 = null) */
  readonly cur: LeagueRow[] | null;
  /** 마감된 지난주 그룹 표(자리 없음·실패 = null) */
  readonly prev: LeagueRow[] | null;
}

/** 리그 화면 한 번 열 때: 내 자리(주 1번) → 이번 주·지난주 그룹 표 */
export async function loadView(nowMs = Date.now()): Promise<LeagueView> {
  const s = await refreshMe(nowMs);
  const [cur, prev] = await Promise.all([
    s.cur ? group(s.cur, 'cur', nowMs) : Promise.resolve([] as LeagueRow[]),
    s.prev && s.prev.w === leaguePrevWeek(nowMs) ? group(s.prev, 'prev', nowMs) : Promise.resolve(null),
  ]);
  return { state: s, cur, prev };
}

