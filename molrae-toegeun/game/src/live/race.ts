/**
 * T-274(REQ-040 2단계, D-206·D-207) ①오늘의 사무실 고스트 레이스 — 순수 함수(렌더링·통신 없음, QA 헤드리스 재사용).
 * 데이터: game/data/live.json `ghostRace`(기획 소유). 사양: design/server-tension-spec.md §2·§5.
 *
 * - 켜지는 조건 = server.enabled(cloud on) && social.enabled && live.enabled && ghostRace.enabled. 하나라도 꺼지면 버튼·UI 없음.
 * - 층: 시드 `race-{ymd}`(KST 날짜, 전국 공통), 직급 수치는 가상 일차 16 + fnv1a32(seed) % 10. 층 키 r{ymd}-g{gen}-{hash8}.
 * - 판 규칙 = 체험 판(진행·별·월급·랭킹·칭호·카운터 반영 없음, 아이템·동료·이어하기 끔, 전면광고 세지 않음). 고스트는 판정 영향 0.
 * - 받는 기기 위조 경로 걸러내기: 벽 통과·순간이동·출구 미도달·이론 최단 시간 미만·시작점 불일치(추가)·표본 수 불일치(추가).
 */
import type { DayContent, DayResult } from '../core/day/types';
import { buildGridMap } from '../core/grid';
import { distanceField } from '../core/pathfinding';
import type { SocialConfig } from '../social/config';
import { decodeTrack, fromBase64, type GhostTrack } from '../social/ghostPath';

import { RACE_KEY_RE, type RaceConfig } from './raceConfig';
export * from './raceConfig';

type O = Record<string, unknown>;
type Rec = SocialConfig['ghost']['rec'];
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});

// ── 서버 기록 ─────────────────────────────────────────

/** 서버가 내려준 레이스 기록 1개(가명 id 없음) */
export interface RaceEntry { readonly timeDs: number; readonly look: number; readonly nick: number; readonly path: string }

/** 응답 목록 모양 검사(틀린 항목은 버림) */
export function parseRaceEntries(v: unknown, max: number): RaceEntry[] {
  const list = obj(v)['runs'];
  if (!Array.isArray(list)) return [];
  const out: RaceEntry[] = [];
  for (const x of list) {
    const o = obj(x);
    const t = o['timeDs'], look = o['look'], nick = o['nick'], path = o['path'];
    if (!Number.isInteger(t) || !Number.isInteger(look) || !Number.isInteger(nick) || typeof path !== 'string' || path.length > 4096) continue;
    if ((t as number) < 1 || (t as number) > 36000 || (look as number) < 1 || (look as number) > 999 || (nick as number) < 1 || (nick as number) > 999) continue;
    out.push({ timeDs: t as number, look: look as number, nick: nick as number, path });
    if (out.length >= max) break;
  }
  return out;
}

// ── 받는 기기 위조 경로 걸러내기 ─────────────────────────

export interface RaceFloor {
  readonly width: number;
  readonly height: number;
  readonly walkable: Uint8Array;
  readonly zones: readonly (string | null)[];
  readonly exitZone: string;
  readonly seat: { readonly x: number; readonly y: number };
  /** 이론 최단 시간(초): 자리→출구 BFS ÷ 플레이어 속도 + 짐 싸기 + 게이트 최소 */
  readonly minSec: number;
  readonly speed: number;
}

export function raceFloorOf(c: DayContent): RaceFloor {
  const m = buildGridMap(c.floor.level.rows, c.floor.level.legend);
  const exitZone = c.floor.level.exitZone;
  const seat = c.playerSeat;
  const df = distanceField(m, seat);
  let best = Infinity;
  for (let i = 0; i < m.zones.length; i++) if (m.zones[i] === exitZone && df[i]! >= 0) best = Math.min(best, df[i]!);
  const speed = Math.max(0.1, c.floor.rules.playerSpeedTilesPerSec);
  const g = c.leave.gate;
  const win = Math.min(1, g.windowRatio * (g.firstTryAttempts > 0 ? g.firstTryWindowScale : 1));
  // 게이트 막대: 0에서 출발해 반 주기 동안 0→1. 창 아래 끝(center − win/2)에 닿는 최소 시간
  const gateMin = Math.max(0, (g.windowCenter ?? 0.5) - win / 2) * g.markerCycleSec / 2;
  const walk = Number.isFinite(best) ? best / speed : 0;
  return { width: m.width, height: m.height, walkable: m.walkable, zones: m.zones, exitZone, seat, minSec: walk + c.leave.packSec + gateMin, speed };
}

export type RaceReject = 'decode' | 'samples' | 'start' | 'wall' | 'jump' | 'exit' | 'too_fast' | 'time_range';

const walkAt = (f: RaceFloor, x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.width && y < f.height && f.walkable[y * f.width + x] === 1;

/** 좌표(칸 단위, 양자화 오차 ±q/2 허용)가 걸을 수 있는 칸 위인가 */
function onWalkable(f: RaceFloor, x: number, y: number, tol: number): boolean {
  for (const dx of [0, -tol, tol]) for (const dy of [0, -tol, tol]) if (walkAt(f, Math.floor(x + dx), Math.floor(y + dy))) return true;
  return false;
}

/**
 * 받은 경로 1개 검사(사양 §2-2 client: path_on_walkable_tiles·ends_at_exit·time_ge_floor_min).
 * 추가 검사: 표본 수 ≈ 시간 × 표본률 ± 5(서버와 같은 기준), 첫 표본이 자리 근처(2칸), 표본 간 이동 ≤ 속도 × 2배 + 여유(순간이동 금지).
 */
export function checkRaceEntry(cfg: RaceConfig, rec: Rec, floor: RaceFloor, e: RaceEntry): { ok: true; track: GhostTrack } | { ok: false; reason: RaceReject } {
  const sec = e.timeDs / 10;
  if (sec < cfg.validate.timeMinSec || sec > cfg.validate.timeMaxSec) return { ok: false, reason: 'time_range' };
  if (sec + 1e-9 < floor.minSec) return { ok: false, reason: 'too_fast' };
  const bin = fromBase64(e.path);
  const tr = bin ? decodeTrack(rec, bin) : null;
  if (!tr) return { ok: false, reason: 'decode' };
  const n = tr.xs.length;
  if (Math.abs(n - sec / rec.sampleSec) > 5) return { ok: false, reason: 'samples' };
  if (Math.max(Math.abs(tr.xs[0]! - (floor.seat.x + 0.5)), Math.abs(tr.ys[0]! - (floor.seat.y + 0.5))) > 2) return { ok: false, reason: 'start' };
  const tol = rec.quant / 2 + 1e-6;
  const maxStep = floor.speed * rec.sampleSec * 2 + rec.quant;
  for (let i = 0; i < n; i++) {
    const x = tr.xs[i]!, y = tr.ys[i]!;
    if (!onWalkable(floor, x, y, tol)) return { ok: false, reason: 'wall' };
    if (i === 0) continue;
    const px = tr.xs[i - 1]!, py = tr.ys[i - 1]!;
    if (Math.hypot(x - px, y - py) > maxStep) return { ok: false, reason: 'jump' };
    // 표본 사이 중간점도 걸을 수 있는 칸(모서리 통과 막기)
    if (!onWalkable(floor, (x + px) / 2, (y + py) / 2, tol)) return { ok: false, reason: 'wall' };
  }
  const lx = Math.floor(tr.xs[n - 1]!), ly = Math.floor(tr.ys[n - 1]!);
  let atExit = false;
  for (let dy = -1; dy <= 1 && !atExit; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = lx + dx, y = ly + dy;
    if (x >= 0 && y >= 0 && x < floor.width && y < floor.height && floor.zones[y * floor.width + x] === floor.exitZone) { atExit = true; break; }
  }
  if (!atExit) return { ok: false, reason: 'exit' };
  return { ok: true, track: tr };
}

export interface RaceGhost {
  readonly kind: 'top' | 'friend';
  /** 상위 목록 안 순번(1부터, top만) */
  readonly rank: number;
  readonly entry: RaceEntry;
  readonly track: GhostTrack;
}

export interface RacePick {
  readonly ghosts: readonly RaceGhost[];
  /** 검사를 통과한 상위 기록(시간 순, 순위 계산용) */
  readonly validTop: readonly RaceEntry[];
  readonly rejected: Readonly<Partial<Record<RaceReject, number>>>;
}

/**
 * 상위 N개(서버 시간 순) → 통과한 앞쪽 top개, 친구 → 통과한 friendsMax개(상위와 같은 경로는 뺌). 합계 maxOnScreen 이하.
 */
export function pickRaceGhosts(cfg: RaceConfig, rec: Rec, floor: RaceFloor, top: readonly RaceEntry[], friends: readonly RaceEntry[]): RacePick {
  const rejected: Partial<Record<RaceReject, number>> = {};
  const validTop: RaceEntry[] = [];
  const ghosts: RaceGhost[] = [];
  const tracks = new Map<RaceEntry, GhostTrack>();
  const sorted = [...top].sort((a, b) => a.timeDs - b.timeDs).slice(0, cfg.validate.fetchTopN);
  for (const e of sorted) {
    const r = checkRaceEntry(cfg, rec, floor, e);
    if (!r.ok) { rejected[r.reason] = (rejected[r.reason] ?? 0) + 1; continue; }
    validTop.push(e); tracks.set(e, r.track);
  }
  const shown = new Set<string>();
  for (const e of validTop.slice(0, cfg.top)) {
    if (ghosts.length >= cfg.maxOnScreen) break;
    ghosts.push({ kind: 'top', rank: ghosts.length + 1, entry: e, track: tracks.get(e)! });
    shown.add(e.path);
  }
  let nf = 0;
  for (const e of [...friends].sort((a, b) => a.timeDs - b.timeDs)) {
    if (nf >= cfg.friendsMax || ghosts.length >= cfg.maxOnScreen) break;
    if (shown.has(e.path)) continue;
    const r = checkRaceEntry(cfg, rec, floor, e);
    if (!r.ok) { rejected[r.reason] = (rejected[r.reason] ?? 0) + 1; continue; }
    ghosts.push({ kind: 'friend', rank: 0, entry: e, track: r.track });
    shown.add(e.path); nf++;
  }
  return { ghosts, validTop, rejected };
}

// ── 결과 비교(표시 전용, 판정 영향 0) ─────────────────────

/** 레이스 시간(초) = 결과 시간 − 인트로(경로 표본·서버 형식 검사와 같은 기준) */
export const raceSec = (r: Pick<DayResult, 'timeSec'>, introSec: number): number => Math.max(0, r.timeSec - introSec);

export const raceEscaped = (r: Pick<DayResult, 'outcome'>): boolean => r.outcome === 'leave' || r.outcome === 'leave_short';

export interface RaceCompare {
  readonly myDs: number | null;
  /** 상위 3 안이면 순위(1~3), 아니면 null */
  readonly rank: number | null;
  /** 전국 3등(검사 통과한 목록 기준)과 차이(0.1초, 절댓값). 3등이 없으면 null */
  readonly gapDs: number | null;
}

/**
 * 내 기록 비교. ownPath = 내가 오늘 이미 올린 경로(같은 경로는 순위 계산에서 뺌 — 내 지난 기록과 겨루지 않음).
 */
export function compareRace(cfg: RaceConfig, escaped: boolean, timeSec: number, validTop: readonly RaceEntry[], ownPath: string | null): RaceCompare {
  if (!escaped) return { myDs: null, rank: null, gapDs: null };
  const mine = Math.round(timeSec * 10);
  const others = validTop.filter((e) => e.path !== ownPath);
  const rank = 1 + others.filter((e) => e.timeDs < mine).length;
  const third = others[2];
  return { myDs: mine, rank: rank <= cfg.top ? rank : null, gapDs: third ? Math.abs(mine - third.timeDs) : null };
}

// ── 올리기 판단(기기 기록) ───────────────────────────────

/** 기기 Storage `live.raceBest` */
export interface RaceBest {
  readonly ymd: string;
  /** 오늘 서버에 올라간 최고 기록(0.1초, 보류분 제외). 없으면 0 */
  readonly ds: number;
  /** 오늘 서버에 올린 횟수(실패는 세지 않음) */
  readonly n: number;
  /** 서버에 올라간 내 경로(순위 계산에서 내 기록 빼기용) */
  readonly path?: string;
  /** 올리기 실패 → 다음 레이스 결과 때 한 번 다시 시도 */
  readonly pending?: { readonly key: string; readonly timeDs: number; readonly path: string };
  /** 서버가 레이스 올리기를 멈춘 날(무료 한도 컷오프) */
  readonly paused?: boolean;
}

export function parseRaceBest(v: unknown, ymd: string): RaceBest {
  const o = obj(v);
  if (o['ymd'] !== ymd) return { ymd, ds: 0, n: 0 };
  const p = obj(o['pending']);
  const pending = typeof p['key'] === 'string' && RACE_KEY_RE.test(p['key']) && Number.isInteger(p['timeDs']) && typeof p['path'] === 'string'
    ? { key: p['key'], timeDs: p['timeDs'] as number, path: p['path'] } : undefined;
  return {
    ymd, ds: Number.isInteger(o['ds']) ? o['ds'] as number : 0, n: Number.isInteger(o['n']) ? o['n'] as number : 0,
    ...(typeof o['path'] === 'string' ? { path: o['path'] } : {}),
    ...(pending ? { pending } : {}),
    ...(o['paused'] === true ? { paused: true } : {}),
  };
}

/** 이 기록을 올릴까(동의·토글·하루 횟수·내 최고보다 빠름·서버 멈춤 아님) */
export function shouldUpload(cfg: RaceConfig, best: RaceBest, timeDs: number, consent: { seen: boolean; upload: boolean }): boolean {
  if (!consent.seen || !consent.upload || best.paused) return false;
  if (timeDs < cfg.validate.timeMinSec * 10 || timeDs > cfg.validate.timeMaxSec * 10) return false;
  if (best.n >= cfg.upload.maxPerDay) return false;
  return !cfg.upload.onlyIfBetter || best.ds === 0 || timeDs < best.ds;
}

/** 기기 Storage `live.raceConsent`(사양 §5 목록 밖 추가 키): 고지를 닫았는가·기록 올리기 토글 */
export interface RaceConsent { readonly seen: boolean; readonly upload: boolean }
export function parseRaceConsent(v: unknown, cfg: RaceConfig): RaceConsent {
  const o = obj(v);
  // D-208: 업로드는 고지에서 '올리고 출근'(또는 설정에서 직접 켬)한 경우만. 저장값이 없으면 끔.
  // live.json uploadDefault(현재 true)는 D-208과 어긋나 쓰지 않음 — 기획에 false로 정리 요청
  void cfg;
  return { seen: o['seen'] === true, upload: o['upload'] === true };
}
