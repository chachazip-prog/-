/**
 * T-278(REQ-040 4단계, D-206·D-207) ④주간 리그 — 순수 함수(렌더링·통신 없음, QA 헤드리스 재사용). 지연 청크.
 * 데이터: game/data/live.json `league`(기획 소유). 사양: design/server-tension-spec.md §3·§5.
 * - 판정 영향 0. 칭호는 다음 한 주 동안 리그 화면의 내 줄에만 표시(공유 카드·리더보드·도감 연결 없음). 포인트·아이템·확률 없음.
 * - 하루 점수 = 기록 판 칼퇴 별(1~3) 하루 상위 bestRunsPerDay(5)판 합, dailyMax(15)로 자름.
 * - 등수: 동점 같은 등수, 0점은 순위·칭호 없음. 칭호 조건(rank_1·rank_2_3·active_days_ge_5)과 그룹 인원 하한은 데이터 그대로.
 */
import type { LeagueFlags } from './index';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v ? v : d);

export interface LeagueTitle {
  readonly id: string;
  readonly nameKey: string;
  readonly icon: string;
  /** 등수 범위(rank_1 = [1,1], rank_2_3 = [2,3]) 또는 null */
  readonly rank: readonly [number, number] | null;
  /** 출근한 날 하한(active_days_ge_5 = 5) 또는 null */
  readonly minDays: number | null;
}

export interface LeagueConfig extends LeagueFlags {
  readonly groupSize: number;
  readonly brackets: readonly (readonly string[])[];
  readonly bestRunsPerDay: number;
  readonly dailyMax: number;
  readonly weeklyMax: number;
  readonly minMembersForTop: number;
  readonly minMembersForSteady: number;
  readonly zeroScoreRanked: boolean;
  readonly titles: readonly LeagueTitle[];
  readonly joinPrivacyKey: string;
  readonly itemsNoteKey: string;
}

export function leagueConfig(tables: Readonly<Record<string, unknown>>, flags: LeagueFlags): LeagueConfig {
  const L = obj(obj(tables['live'])['league']);
  const g = obj(L['group']), sc = obj(L['score']), st = obj(L['standings']);
  const br = Array.isArray(g['brackets']) ? g['brackets'].filter(Array.isArray).map((b) => (b as unknown[]).filter((x): x is string => typeof x === 'string')) : [];
  const titles: LeagueTitle[] = [];
  for (const t of Array.isArray(L['titles']) ? L['titles'] : []) {
    const o = obj(t), range = str(o['range'], '');
    const m = /^rank_(\d+)(?:_(\d+))?$/.exec(range), a = /^active_days_ge_(\d+)$/.exec(range);
    if (!m && !a) continue; // 모르는 조건은 표시하지 않음
    titles.push({
      id: str(o['id'], range), nameKey: str(o['nameKey'], ''), icon: str(o['icon'], ''),
      rank: m ? [Number(m[1]), Number(m[2] ?? m[1])] : null, minDays: a ? Number(a[1]) : null,
    });
  }
  return {
    ...flags,
    groupSize: Math.max(2, Math.floor(num(g['size'], 30))),
    brackets: br.length ? br : [['intern', 'staff'], ['assistant_manager', 'manager'], ['deputy_general_manager', 'general_manager', 'executive']],
    bestRunsPerDay: Math.max(1, Math.floor(num(sc['bestRunsPerDay'], 5))),
    dailyMax: Math.max(1, Math.floor(num(sc['dailyMax'], 15))),
    weeklyMax: Math.max(1, Math.floor(num(sc['weeklyMax'], 105))),
    minMembersForTop: Math.floor(num(st['minMembersForTop'], 10)),
    minMembersForSteady: Math.floor(num(st['minMembersForSteady'], 20)),
    zeroScoreRanked: st['zeroScoreRanked'] === true,
    titles,
    joinPrivacyKey: str(L['joinPrivacyKey'], 'live.league.join_privacy'),
    itemsNoteKey: str(L['itemsNoteKey'], 'live.league.items_note'),
  };
}

// ── 날짜 ─────────────────────────────────────────────

/** KST 날짜 YYYYMMDD */
export const leagueYmd = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '');

/** KST 기준 ISO 주 id `w{yyyy}{ww}`(월요일 0시 경계). 서버 server/src/routes/league.ts weekOf와 같은 계산 */
export function leagueWeek(ms: number): string {
  const d = new Date(ms + 9 * 3600_000);
  const dow = (d.getUTCDay() + 6) % 7;
  const th = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow + 3);
  const y = new Date(th).getUTCFullYear();
  return `w${y}${String(1 + Math.floor((th - Date.UTC(y, 0, 1)) / 86400000 / 7)).padStart(2, '0')}`;
}
export const leaguePrevWeek = (ms: number): string => leagueWeek(ms - 7 * 86400_000);

// ── 점수 ─────────────────────────────────────────────

/** 오늘 판 별 목록에 한 판 추가(상위 bestRunsPerDay개만 남김). 0별(적발)은 넣지 않음 */
export function addRunStars(cfg: LeagueConfig, today: readonly number[], stars: number): number[] {
  const s = Math.max(0, Math.min(3, Math.floor(stars)));
  if (s <= 0) return [...today];
  return [...today, s].sort((a, b) => b - a).slice(0, cfg.bestRunsPerDay);
}
/** 하루 점수 = 상위 판 합, dailyMax로 자름 */
export const dayScore = (cfg: LeagueConfig, today: readonly number[]): number =>
  Math.min(cfg.dailyMax, today.slice(0, cfg.bestRunsPerDay).reduce((a, b) => a + b, 0));

/** 진행 단계(직급 id) → 직급대 번호. 모르는 직급은 0 */
export function bracketOf(cfg: LeagueConfig, rankId: string | undefined): number {
  const i = cfg.brackets.findIndex((b) => rankId !== undefined && b.includes(rankId));
  return i < 0 ? 0 : i;
}

// ── 기기 보관 ─────────────────────────────────────────

/** 서버 자리(가명 id 대신 그룹 안 자리 번호 s) */
export interface Placement { readonly w: string; readonly b: number; readonly g: number; readonly s: number }
export function parsePlacement(v: unknown): Placement | null {
  const o = obj(v);
  const w = o['w'], b = o['b'], g = o['g'], s = o['s'];
  if (typeof w !== 'string' || !/^w\d{6}$/.test(w) || !Number.isInteger(b) || !Number.isInteger(g) || !Number.isInteger(s)) return null;
  if ((b as number) < 0 || (b as number) > 9 || (g as number) < 0 || (s as number) < 0 || (s as number) > 999) return null;
  return { w, b: b as number, g: g as number, s: s as number };
}

/** live.leagueState(추가 키): 오늘 별·서버에 보낸 하루 점수·이번 주/지난주 자리 */
export interface LeagueState {
  readonly ymd: string;
  readonly stars: readonly number[];
  /** 서버가 받은 오늘 점수 */
  readonly sent: number;
  /** 서버가 오늘 갱신 횟수를 다 썼다고 알림(그날 더 보내지 않음) */
  readonly cap?: boolean;
  readonly cur?: Placement;
  readonly prev?: Placement & { readonly days: number };
  /** /v1/league/me를 받은 주(주 1번만) */
  readonly meWeek?: string;
}

/** 날이 바뀌면 오늘 별·보낸 값을 비움(지난날 소급 없음). 주가 바뀌면 이번 주 자리를 지난주로 넘김(출근 일수는 me로 다시 받음) */
export function rollLeagueState(v: unknown, nowMs: number): LeagueState {
  const o = obj(v);
  const ymd = leagueYmd(nowMs), week = leagueWeek(nowMs), pw = leaguePrevWeek(nowMs);
  const sameDay = o['ymd'] === ymd;
  const stars = sameDay && Array.isArray(o['stars']) ? o['stars'].filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 3).slice(0, 10) : [];
  const cur = parsePlacement(o['cur']), prevRaw = parsePlacement(o['prev']);
  const pd = obj(o['prev'])['days'];
  const prev = prevRaw && Number.isInteger(pd) ? { ...prevRaw, days: pd as number } : null;
  const meWeek = typeof o['meWeek'] === 'string' && o['meWeek'] === week ? week : undefined;
  return {
    ymd, stars, sent: sameDay && Number.isInteger(o['sent']) ? o['sent'] as number : 0,
    ...(sameDay && o['cap'] === true ? { cap: true } : {}),
    ...(cur && cur.w === week ? { cur } : {}),
    ...(prev && prev.w === pw ? { prev } : {}),
    ...(meWeek ? { meWeek } : {}),
  };
}

/** 이번 동기화에 실을 하루 점수(보낸 값보다 늘었을 때만). 없으면 null */
export function leaguePayloadScore(cfg: LeagueConfig, st: LeagueState): number | null {
  if (st.cap) return null;
  const sc = dayScore(cfg, st.stars);
  return sc > st.sent ? sc : null;
}

// ── 그룹·등수·칭호 ────────────────────────────────────

export interface LeagueRow { readonly s: number; readonly look: number; readonly nick: number; readonly score: number }
export function parseLeagueRows(v: unknown, max: number): LeagueRow[] {
  const list = obj(v)['rows'];
  if (!Array.isArray(list)) return [];
  const out: LeagueRow[] = [];
  for (const x of list) {
    const o = obj(x);
    const s = o['s'], l = o['l'], n = o['n'], sc = o['sc'];
    if (![s, l, n, sc].every((k) => Number.isInteger(k) && (k as number) >= 0 && (k as number) <= 9999)) continue;
    out.push({ s: s as number, look: l as number, nick: n as number, score: sc as number });
    if (out.length >= max) break;
  }
  return out;
}

export interface Standing extends LeagueRow { readonly rank: number | null }

/** 점수 내림차순 + 같은 점수 같은 등수(1, 2, 2, 4). 0점은 등수 없음(zeroScoreRanked false) */
export function standings(cfg: LeagueConfig, rows: readonly LeagueRow[]): Standing[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.s - b.s);
  return sorted.map((r) => ({ ...r, rank: r.score <= 0 && !cfg.zeroScoreRanked ? null : 1 + sorted.filter((x) => x.score > r.score).length }));
}

/**
 * 마감된 지난주 그룹에서 내 칭호(데이터 순서로 처음 맞는 것 하나). 그룹 인원 하한: 등수 칭호 minMembersForTop, 출근 칭호 minMembersForSteady.
 * 0점·내 줄 없음 = null
 */
export function titleFor(cfg: LeagueConfig, rows: readonly LeagueRow[], mySlot: number, myDays: number): LeagueTitle | null {
  const me = standings(cfg, rows).find((r) => r.s === mySlot);
  if (!me || me.score <= 0) return null;
  for (const t of cfg.titles) {
    if (t.rank && me.rank !== null && rows.length >= cfg.minMembersForTop && me.rank >= t.rank[0] && me.rank <= t.rank[1]) return t;
    if (t.minDays !== null && rows.length >= cfg.minMembersForSteady && myDays >= t.minDays) return t;
  }
  return null;
}

/** 리그 화면에 보일 줄: 위에서 maxRows개, 내 줄이 밖이면 위 maxRows−1개 + 내 줄(사이 생략 표시) */
export function visibleRows(list: readonly Standing[], mySlot: number | null, maxRows: number): { rows: Standing[]; gapBeforeLast: boolean } {
  const i = mySlot === null ? -1 : list.findIndex((r) => r.s === mySlot);
  if (i < maxRows) return { rows: list.slice(0, maxRows), gapBeforeLast: false };
  return { rows: [...list.slice(0, maxRows - 1), list[i]!], gapBeforeLast: true };
}
