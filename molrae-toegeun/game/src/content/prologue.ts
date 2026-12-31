/**
 * T-438(REQ-055) 지도 프롤로그 데이터 — 렌더링 무관 순수 TS.
 * - 설정(rules.prologue), 장면 길이 계산, 지도 표시 목록(이미 만들어진 판의 값을 읽기만 함: 보여 준 위치 = 실제 위치)
 * - 팀장은 자리만. 순회·시선·나중에 나타나는 사람과 선물은 넣지 않음(사양 §2-4)
 */
import type { DaySim } from '../core';
import type { Tile } from '../core/grid';
import { findPath } from '../core/pathfinding';
import type { DayContent } from '../core/day/types';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export type ProStep = 'open' | 'seat' | 'exit' | 'habit' | 'need' | 'extra' | 'mats' | 'team' | 'all' | 'close';
export type ProPlay = 'slow' | 'normal' | 'retry' | 'crackdown';
export interface PrologueDef {
  readonly slowDays: number;
  readonly ignoreFirstSec: number;
  readonly introAfterSec: number;
  readonly skipCloseSec: number;
  readonly reduceCloseSec: number;
  readonly sec: Readonly<Record<ProPlay, Readonly<Partial<Record<ProStep, number>>>>>;
  readonly map: { readonly box: readonly [number, number, number, number]; readonly maxPxPerTile: number; readonly iconPitch: number; readonly lockBadgeFromSec: number };
  readonly leadSeat: boolean;
  readonly recall: { readonly maxSec: number } | null;
}

let forced: boolean | null = null;
/** QA·개발 강제(null = 데이터) */
export function forcePrologue(v: boolean | null): void { forced = v; }

export function prologueOf(tables: Readonly<Record<string, unknown>>): PrologueDef | null {
  const p = obj(obj(tables['rules'])['prologue']);
  if (!(forced ?? p['enabled'] === true)) return null;
  const m = obj(p['map']), b = Array.isArray(m['box']) ? m['box'] as unknown[] : [], rc = obj(p['recall']);
  const sec = (k: ProPlay) => obj(p[k]) as Partial<Record<ProStep, number>>;
  return {
    slowDays: num(p['slowDays'], 10), ignoreFirstSec: num(p['ignoreFirstSec'], 0.2),
    introAfterSec: num(p['introAfterSec'], 0.4), skipCloseSec: num(p['skipCloseSec'], 0.4), reduceCloseSec: num(p['reduceCloseSec'], 0.2),
    sec: { slow: sec('slow'), normal: sec('normal'), retry: sec('retry'), crackdown: sec('crackdown') },
    map: { box: [num(b[0], 10), num(b[1], 44), num(b[2], 170), num(b[3], 252)], maxPxPerTile: num(m['maxPxPerTile'], 6), iconPitch: num(m['iconPitch'], 15), lockBadgeFromSec: num(m['lockBadgeFromSec'], 5) },
    leadSeat: obj(p['show'])['leadSeat'] !== false,
    recall: rc['enabled'] === true ? { maxSec: num(rc['maxSec'], 3) } : null,
  };
}

export type ProKind = 'me' | 'lead' | 'exit' | 'need' | 'extra' | 'mat' | 'unknown' | 'team';
export interface ProMark {
  readonly kind: ProKind;
  readonly step: ProStep;
  /** 실제 칸(칩·화살표·줍기 판정이 쓰는 값 그대로) */
  readonly tile: Tile;
  /** 두 번째 칸(출력: 자리에서 누르고 프린터에서 받음) */
  readonly tile2?: Tile;
  /** 그림 키 후보(앞에서부터 있는 것) */
  readonly icon: readonly string[];
  readonly lock: boolean;
  /** 자리에서 하는 할 일(내 아이콘 바로 아래) */
  readonly atSeat: boolean;
  readonly id: string;
}

const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
const faceKeys = (who: 'player' | 'teamlead', skin: string): string[] => [`icon_face_${who}_${/(_f|female)$/.test(skin) ? 'f' : 'm'}`, `${skin}/idle_down`, `${who}/idle_down`];

/** T-453 오늘의 팀장 버릇(없으면 빈 문자열) */
export const leadHabit = (sim: DaySim): string => sim.content.floor.level.npcs.find((n) => n.habit)?.habit ?? '';
/** 그 버릇을 가진 상사(senior·team_lead) */
export const habitBoss = (sim: DaySim): string => sim.content.floor.level.npcs.find((n) => n.habit)?.actorId ?? 'team_lead';

/** 이 판의 지도 표시. recall = 판 중 다시 보기(주운 재료·끝낸 할 일·팀장 자리 제외) */
export function prologueMarks(sim: DaySim, def: PrologueDef, playerSkin: string, recall = false): ProMark[] {
  const c = sim.content, seat = c.playerSeat, out: ProMark[] = [];
  out.push({ kind: 'me', step: 'seat', tile: seat, icon: sim.seatProto ? ['ui/jacket_icon', ...faceKeys('player', playerSkin)] : faceKeys('player', playerSkin), lock: false, atSeat: false, id: 'me' });
  const lead = c.spots['tl_seat']?.tile;
  const sr = leadHabit(sim) !== '' && habitBoss(sim) === 'senior';
  if (!recall && sr && lead && !same(lead, seat)) {
    const sk = c.skins?.byActor['senior'] ?? 'senior_m';
    out.push({ kind: 'lead', step: 'habit', tile: lead, icon: [`${sk}/idle_down`, 'senior_m/idle_down'], lock: false, atSeat: false, id: 'senior' });
  } else if (!recall && def.leadSeat && lead && !same(lead, seat) && c.floor.level.npcs.some((n) => n.actorId === 'team_lead')) {
    out.push({ kind: 'lead', step: leadHabit(sim) ? 'habit' : 'seat', tile: lead, icon: faceKeys('teamlead', c.skins?.byActor['team_lead'] ?? 'teamlead'), lock: false, atSeat: false, id: 'team_lead' });
  }
  out.push({ kind: 'exit', step: 'exit', tile: c.leave.gate.spot, icon: ['icon_leave'], lock: false, atSeat: false, id: 'exit' });
  // 먼저 열리는 할 일 n곳(필수 수) → 나머지는 덤. '꼭 여기'가 아니라 먼저 열리는 순서
  const order = sim.missions.map((m, i) => ({ m, i })).sort((a, b) => a.m.def.unlockAtSec - b.m.def.unlockAtSec || a.i - b.i);
  order.forEach(({ m }, k) => {
    if (recall && (m.state === 'done' || m.state === 'failed')) return;
    const need = k < c.missionsRequired, hidden = !!m.def.zoneEntry && !m.revealed;
    const tile = sim.missionStartTile(m), atSeat = same(tile, seat);
    const t2 = !hidden && !same(m.def.spot, tile) && m.def.mechanic === 'remote_start_fetch' ? m.def.spot : undefined;
    out.push({
      kind: need ? 'need' : 'extra', step: need ? 'need' : 'extra', tile, ...(t2 ? { tile2: t2 } : {}),
      icon: hidden ? ['icon_unknown', 'ui/suspect'] : [m.def.iconSprite, `icon_${m.def.id}`],
      lock: recall ? m.state === 'locked' : m.def.unlockAtSec > def.map.lockBadgeFromSec, atSeat, id: m.def.id,
    });
  });
  for (const m of sim.craft?.floorMats ?? []) out.push({ kind: 'mat', step: 'mats', tile: { x: m.x, y: m.y }, icon: [`craft/${m.id}`], lock: false, atSeat: false, id: m.id });
  if (sim.jr && !sim.jr.hit) out.push({ kind: 'unknown', step: 'mats', tile: { x: sim.jr.x, y: sim.jr.y }, icon: ['icon_unknown', 'ui/suspect'], lock: false, atSeat: false, id: 'journal' });
  return out;
}

/** 마감 챙기는 날: 내 자리 → 팀원 자리 → 출구 */
export function crackdownMarks(c: DayContent, seats: readonly Tile[], playerSkin: string): ProMark[] {
  return [
    { kind: 'me', step: 'seat', tile: c.playerSeat, icon: faceKeys('player', playerSkin), lock: false, atSeat: false, id: 'me' },
    ...seats.map((t, i): ProMark => ({ kind: 'team', step: 'team', tile: t, icon: [], lock: false, atSeat: false, id: String(i + 1) })),
    { kind: 'exit', step: 'exit', tile: c.leave.gate.spot, icon: ['icon_leave'], lock: false, atSeat: false, id: 'exit' },
  ];
}

export interface ProBeat { readonly step: ProStep; readonly at: number; readonly sec: number }
const ORDER: Readonly<Record<ProPlay, readonly ProStep[]>> = {
  slow: ['open', 'seat', 'exit', 'habit', 'need', 'extra', 'mats', 'close'], normal: ['open', 'seat', 'exit', 'habit', 'need', 'extra', 'mats', 'close'],
  retry: ['all', 'close'], crackdown: ['open', 'seat', 'team', 'exit', 'close'],
};
/** 장면표: 보여 줄 것이 없는 장면은 그 시간만큼 빠짐 */
export function prologueBeats(def: PrologueDef, play: ProPlay, marks: readonly ProMark[]): { beats: ProBeat[]; sec: number } {
  const beats: ProBeat[] = [];
  let at = 0;
  for (const s of ORDER[play]) {
    if ((s === 'habit' || s === 'need' || s === 'extra' || s === 'mats' || s === 'team') && !marks.some((m) => m.step === s)) continue;
    const sec = Math.max(0, num(def.sec[play][s], s === 'habit' ? 0.4 : 0));
    beats.push({ step: s, at, sec });
    at = Math.round((at + sec) * 1000) / 1000;
  }
  return { beats, sec: at };
}

/** T-444: 톡 해야 넘어가는 쪽. 각 쪽의 마지막 장면 번호(그 장면에서 톡을 기다림) */
const PAGE: Readonly<Partial<Record<ProStep, number>>> = { open: 0, seat: 0, team: 0, exit: 0, all: 0, habit: 1, need: 2, extra: 3, mats: 3 };
export function prologuePages(beats: readonly ProBeat[], merge = false): number[] {
  const out: number[] = [];
  // T-459 merge(3일차부터): 상사 버릇 쪽만 따로, 나머지는 한 쪽
  const pg = (s: ProStep): number | undefined => { const p = PAGE[s]; return merge && p !== undefined ? (s === 'habit' || (p === 0 && beats.some((b) => b.step === 'habit')) ? 1 : 2) : p; };
  beats.forEach((b, i) => { const p = pg(b.step); if (p !== undefined && pg(beats[i + 1]?.step ?? 'close') !== p) out.push(i); });
  return out;
}

/** 재생 판: 다시 하기·연습·연출 '끔' = retry, 1~slowDays일(앞에 컷 장면이 없을 때) = slow, 나머지 = normal */
export function prologuePlay(def: PrologueDef, day: number, f: { retry: boolean; cut: boolean }): ProPlay {
  return f.retry ? 'retry' : day <= def.slowDays && !f.cut ? 'slow' : 'normal';
}

/** 자리에서 출구까지 길(점선용, 없으면 빈 목록) */
export function exitPath(sim: { floor: { map: Parameters<typeof findPath>[0] } }, from: Tile, to: Tile): readonly Tile[] {
  return findPath(sim.floor.map, from, to) ?? [];
}

export interface ProSpot { readonly mark: ProMark; readonly side: 0 | 1; readonly x: number; readonly y: number }
export interface ProLayout { readonly k: number; readonly x0: number; readonly y0: number; readonly spots: readonly ProSpot[]; readonly overflow: boolean }
/** 지도 크기와 좌우 기둥 아이콘 자리(위에서 아래로 실제 높이 순, 간격 iconPitch) */
export function prologueLayout(def: PrologueDef, map: { width: number; height: number }, marks: readonly ProMark[], box: readonly [number, number, number, number] = def.map.box): ProLayout {
  const [bx0, by0, bx1, by1] = box;
  const k = Math.max(1, Math.floor(Math.min((by1 - by0) / map.height, (bx1 - bx0) / map.width, def.map.maxPxPerTile)));
  const w = map.width * k, h = map.height * k;
  const x0 = Math.round((bx0 + bx1 - w) / 2), y0 = Math.round((by0 + by1 - h) / 2);
  const spots: ProSpot[] = [];
  let overflow = false;
  const colX = [Math.max(bx0 + 6, x0 - 24), Math.min(bx1 - 6, x0 + w + 24)] as const;
  for (const side of [0, 1] as const) {
    const list = marks.map((m, i) => ({ m, i })).filter(({ m }) => ((m.tile.x + 0.5 <= map.width / 2) ? 0 : 1) === side)
      .sort((a, b) => a.m.tile.y - b.m.tile.y || a.m.tile.x - b.m.tile.x || a.i - b.i);
    const p = Math.min(def.map.iconPitch, list.length > 1 ? (by1 - by0 - 12) / (list.length - 1) : def.map.iconPitch);
    if (p < 12) overflow = true;
    const lo = by0 + 6, hi = by1 - 6, ys: number[] = [];
    list.forEach(({ m }, i) => { const want = y0 + (m.tile.y + 0.5) * k; ys.push(Math.max(lo, i > 0 ? Math.max(want, ys[i - 1]! + p) : want)); });
    for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i]!, i === ys.length - 1 ? hi : ys[i + 1]! - p);
    list.forEach(({ m }, i) => spots.push({ mark: m, side, x: colX[side], y: Math.round(ys[i]!) }));
  }
  return { k, x0, y0, spots, overflow };
}
