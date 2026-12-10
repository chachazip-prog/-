/**
 * T-212 v5 1단계 데이터 읽기(D-180, design/v5-spec.md §1, data-schema §19).
 * - bosses.team_lead.sim.longLook·clockRush(직급 보간 후 sim)
 * - npcs.walkerV5: 배경 동료 일부를 '걷는 동료'로 변환(인원 불변)
 * 블록이 없거나 enabled !== true면 아무것도 하지 않는다(= 기존 판과 같음).
 */
import { findPath } from '../core/pathfinding';
import type { GridMap, Tile } from '../core/grid';
import { nearestWalkable } from '../core/grid';
import type { WaypointDef } from '../core/patrol';
import type { BackgroundDef } from '../core/day/types';
import { seededSeq, type ClockRushDef, type GiftEffect, type GiftItemDef, type GiftOfferPlan, type GiftsDef, type LongLookDef, type WalkerDef } from '../core/day/v5';
import type { Dir } from '../core/vision';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const range2 = (v: unknown, d: readonly [number, number]): readonly [number, number] =>
  (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number' ? [v[0], v[1]] : d);
const on = (b: O): boolean => b['enabled'] === true;
interface Warn { push(msg: string): void }

/** ⑥ 길게 보기: 하루 N회 시각을 windowFrac 구간을 N등분해 칸마다 하나씩(시드) */
export function longLookOf(sim: O, rankId: string, day: number, dayPhaseSec: number): LongLookDef | undefined {
  const b = obj(sim['longLook']);
  if (!on(b)) return undefined;
  const n = Math.max(0, Math.floor(num(obj(b['perDayByRank'])[rankId], 0)));
  if (n === 0) return undefined;
  const [w0, w1] = range2(b['windowFrac'], [0.2, 0.8]);
  const [l0, l1] = range2(b['lookSecRange'], [2.2, 2.6]);
  const rnd = seededSeq(str(b['seed'], 'day-{day}-longlook').replace('{day}', String(day)));
  const atSec: number[] = [], lookSec: number[] = [], dirPick: number[] = [];
  const span = Math.max(0, w1 - w0) / n;
  for (let i = 0; i < n; i++) {
    atSec.push(Math.round((w0 + span * (i + rnd())) * dayPhaseSec * 100) / 100);
    lookSec.push(Math.round((l0 + (l1 - l0) * rnd()) * 100) / 100);
    dirPick.push(rnd());
  }
  return {
    atSec, lookSec, dirPick,
    tellSec: Math.max(0.4, num(b['tellSec'], 1.0)),
    halfAngleDegAdd: num(b['halfAngleDegAdd'], 0),
    notWithinSecOfTour: Math.max(0, num(b['notWithinSecOfTour'], 3)),
    tellVisual: str(b['tellVisual'], 'stretch'),
    tellSfx: str(b['tellSfx'], 'sfx_chair_creak'),
  };
}

/** ⑥ 시계 보기 가속 */
export function clockRushOf(sim: O): ClockRushDef | undefined {
  const b = obj(sim['clockRush']);
  if (!on(b)) return undefined;
  return {
    startBeforeLeaveSec: Math.max(0, num(b['startBeforeLeaveSec'], 20)),
    idleMul: Math.min(1, Math.max(0.1, num(b['idleMul'], 1))),
    tellVisual: str(b['tellVisual'], 'check_watch'),
    tellSfx: str(b['tellSfx'], 'sfx_chair_creak'),
  };
}

export interface WalkerCtx {
  readonly day: number;
  readonly rankId: string;
  readonly rankOrder: (id: unknown) => number;
  readonly grid: GridMap;
  readonly spots: Readonly<Record<string, { tile: Tile; facing?: Dir }>>;
  readonly zones: readonly { id: string; rect: readonly [number, number, number, number] }[];
  readonly seat: Tile;
  /** rules.sight.cornerTurnTellSec·returnSec */
  readonly turnTellSec: number;
  readonly returnSec: number;
}

/** 경로 순환 길이(목적지 왕복 회수). 판 길이(≤95초) 안에 다 못 돌아도 순환하므로 충분 */
const WALK_LEGS = 6;

/**
 * ② 걷는 동료: background 중 converts(앞에서부터 countByRank개)를 자리 ↔ 목적지 순환 + 약한 콘으로 바꾼다.
 * 경로가 없으면 그 동료는 그대로 둔다. 반환: 새 배경 목록과 걷는 동료 정의(없으면 null)
 */
export function applyWalkers(npcsTable: O, background: BackgroundDef[], c: WalkerCtx, warn: Warn): { background: BackgroundDef[]; walker: WalkerDef | null } {
  const b = obj(npcsTable['walkerV5']);
  if (!on(b) || c.day < num(b['fromDay'], 6)) return { background, walker: null };
  const count = Math.max(0, Math.floor(num(obj(b['countByRank'])[c.rankId], 0)));
  if (count === 0) return { background, walker: null };
  const route = obj(b['route']), cone = obj(b['cone']), glance = obj(b['glance']);
  const cross = obj(b['crossCorridor']);
  const crossOn = typeof cross['fromRank'] === 'string' && c.rankOrder(c.rankId) >= c.rankOrder(cross['fromRank']);
  const converts = Array.isArray(b['converts']) ? b['converts'].filter((x): x is string => typeof x === 'string') : [];
  const named = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!c.spots[x]);
  // 수작업 층(layout.enabled false)에는 tour_* 스팟이 없음 → route.fallbackDestinations(없으면 [임시] 탕비실 커피·회의실 문)
  let dests = named(route['destinations']);
  if (dests.length === 0) dests = named(route['fallbackDestinations'] ?? ['coffee_use', 'meeting_door_w']);
  const tellSec = Math.max(0.4, num(glance['tellSec'], 0.5));
  const coneActive = (Array.isArray(cone['activeIn']) ? cone['activeIn'] : ['walk', 'glance']).map((s) => (s === 'glance' ? 'look' : s))
    .filter((s): s is 'walk' | 'wait' | 'tell' | 'look' => s === 'walk' || s === 'wait' || s === 'tell' || s === 'look');
  const out = background.slice();
  const ids: string[] = [];
  for (const id of converts) {
    if (ids.length >= count) break;
    const i = out.findIndex((x) => x.npc.id === id);
    if (i < 0) continue;
    const bg = out[i]!;
    const home = bg.npc.waypoints[0]!;
    const homeFacing = home.facing;
    const rnd = seededSeq(`${str(route['seed'], 'day-{day}-walker').replace('{day}', String(c.day))}|${id}`);
    const pick = (r: readonly [number, number]) => Math.round((r[0] + (r[1] - r[0]) * rnd()) * 10) / 10;
    // 옆 팀 지나가는 사람(crossCorridor): 퇴근 복도(corridor_mid 구역 가운데) 왕복, 주기 = periodSecRange [추측: 복도 = corridor_mid]
    const isCross = crossOn && cross['actor'] === id;
    let goals: Tile[] = dests.map((d) => c.spots[d]!.tile);
    if (isCross) {
      const z = c.zones.find((zz) => zz.id === 'corridor_mid');
      const t = z ? nearestWalkable(c.grid, Math.floor(z.rect[0] + z.rect[2] / 2), Math.floor(z.rect[1] + z.rect[3] / 2), 3) : null;
      if (t) goals = [t];
    }
    goals = goals.filter((g) => !!findPath(c.grid, home, g) && !!findPath(c.grid, g, home));
    if (goals.length === 0) { warn.push(`walkerV5 ${id}: 갈 수 있는 목적지 없음 → 변환 안 함`); continue; }
    const sit = isCross ? range2(cross['periodSecRange'], [15, 25]) : range2(route['sitSecRange'], [6, 12]);
    const stop = range2(route['stopSecRange'], [2, 4]);
    const wps: WaypointDef[] = [];
    let prev = -1;
    for (let k = 0; k < WALK_LEGS; k++) {
      let gi = Math.floor(rnd() * goals.length) % goals.length;
      if (goals.length > 1 && gi === prev) gi = (gi + 1) % goals.length;
      prev = gi;
      const g = goals[gi]!;
      wps.push({ x: home.x, y: home.y, waitSec: pick(sit), lookChance: 0, departTellSec: tellSec, ...(homeFacing ? { facing: homeFacing } : {}) });
      wps.push({ x: g.x, y: g.y, waitSec: Math.max(tellSec + 0.1, pick(stop)), lookChance: glance['atStops'] === false ? 0 : 1, lookTellSec: tellSec, departTellSec: tellSec });
    }
    const speed = num(route['speedTilesPerSec'], bg.npc.speedTilesPerSec);
    out[i] = {
      ...bg, behavior: 'walk', idleAnims: [],
      npc: {
        ...bg.npc, role: 'walker', cone: { range: num(cone['range'], 3), halfAngleDeg: num(cone['halfAngleDeg'], 25) },
        coneOff: false, coneActiveIn: coneActive, gazeMultiplier: num(cone['gazeMultiplier'], 0.5), speedTilesPerSec: speed,
        tellSec, stopLookTellSec: tellSec, turnTellSec: Math.max(0.4, c.turnTellSec), returnSec: c.returnSec,
        lookSec: num(glance['lookSec'], 0.8), lookChance: 0, waypoints: wps, loop: true, seated: false,
        ...(glance['fake'] === true ? {} : { fake: { chance: 0, capChance: 0 } }),
      },
    };
    delete (out[i]!.npc as { idleSecRange?: unknown }).idleSecRange;
    ids.push(id);
  }
  if (ids.length === 0) return { background, walker: null };
  const pk = obj(b['peekBehindSeat']);
  const oa = obj(b['offscreenArrow']);
  return {
    background: out,
    walker: {
      ids,
      peek: on(pk) ? {
        radiusTiles: num(pk['radiusTiles'], 2), warnSec: Math.max(0.4, num(pk['warnSec'], 0.5)),
        onlyWhileSlackMission: pk['onlyWhileSlackMission'] !== false, gazeMultiplier: num(pk['gazeMultiplier'], 0.5),
      } : null,
      offscreenArrow: oa['enabled'] !== false,
      tutorialKey: typeof b['tutorialKey'] === 'string' ? b['tutorialKey'] : null,
      glanceSfx: str(glance['tellSfx'], 'sfx_look_swish'),
      seat: c.seat,
    },
  };
}

// ── T-214 ⑦ 동료 선물·부탁(npcGifts) ──

function giftEffectOf(e: O): GiftEffect | null {
  switch (e['type']) {
    case 'missionProgressMul': return { type: 'missionProgressMul', value: Math.max(1, num(e['value'], 1.3)), missions: Math.max(1, Math.floor(num(e['missions'], 1))) };
    case 'leadTellAdd': return { type: 'leadTellAdd', sec: Math.max(0, num(e['sec'], 0.2)), count: Math.max(1, Math.floor(num(e['count'], 2))) };
    case 'moveSuspicionMul': return { type: 'moveSuspicionMul', value: Math.min(1, Math.max(0, num(e['value'], 0.8))), sec: Math.max(0, num(e['sec'], 15)) };
    case 'moveSpeedMul': return { type: 'moveSpeedMul', value: Math.min(1, Math.max(0.5, num(e['value'], 0.85))), dropWithinPathTiles: Math.max(1, Math.floor(num(e['dropWithinPathTiles'], 6))) };
    case 'deliverToLead': return { type: 'deliverToLead', sec: Math.max(1, num(e['sec'], 15)), radiusTiles: Math.max(0.5, num(e['radiusTiles'], 1.5)), failSuspicion: Math.max(0, num(e['failSuspicion'], 0.1)) };
    default: return null;
  }
}

/**
 * 오늘 선물·부탁 계획(시드 day-{day}-gift, 모든 사용자 같음). 블록: tables.gifts.npcGifts 또는 fun.npcGifts(먼저 찾은 것).
 * givers: 좋은 것 = 공범(앉은 순찰 accomplice, minDay 이상)·앉은/선 배경 동료, 부탁 = 걷는 동료·지정 배경 동료(ask.giverIds)
 */
export function giftsOf(tables: Readonly<Record<string, unknown>>, day: number, rankId: string,
  cand: { goodGivers: readonly string[]; askGivers: readonly string[] }, dayPhaseSec: number, warn: Warn): GiftsDef | undefined {
  const b = obj(obj(tables['gifts'])['npcGifts'] ?? obj(tables['fun'])['npcGifts']);
  if (!on(b) || day < num(b['fromDay'], 6)) return undefined;
  const items: GiftItemDef[] = [];
  for (const [id, x0] of Object.entries(obj(b['items']))) {
    const x = obj(x0);
    if (x['enabled'] === false) continue;
    const eff = giftEffectOf(obj(x['effect']));
    if (!eff) { warn.push(`npcGifts.items.${id}.effect 알 수 없음 → 제외`); continue; }
    items.push({
      id, kind: x['kind'] === 'ask' ? 'ask' : 'good', effect: eff, icon: str(x['icon'], ''),
      nameKey: str(x['nameKey'], `gift.${id}.name`), lineKey: typeof x['lineKey'] === 'string' ? x['lineKey'] : null,
      doneKey: typeof x['doneKey'] === 'string' ? x['doneKey'] : null,
      failKey: typeof x['failKey'] === 'string' ? x['failKey'] : null,
    });
  }
  const cnt = obj(obj(b['countByRank'])[rankId]);
  const rnd = seededSeq(str(b['seed'], 'day-{day}-gift').replace('{day}', String(day)));
  const pickN = (r: readonly [number, number]) => r[0] + Math.floor(rnd() * (r[1] - r[0] + 1));
  const [w0, w1] = range2(b['windowFrac'], [0.15, 0.7]);
  const offers: GiftOfferPlan[] = [];
  const used = new Set<string>();
  for (const kind of ['good', 'ask'] as const) {
    const n = pickN(range2(cnt[kind], [0, 0]));
    const pool = items.filter((i) => i.kind === kind);
    const givers = (kind === 'good' ? cand.goodGivers : cand.askGivers).filter((g) => !used.has(g));
    for (let k = 0; k < n && pool.length && givers.length; k++) {
      const item = pool[Math.floor(rnd() * pool.length) % pool.length]!;
      const gi = Math.floor(rnd() * givers.length) % givers.length;
      const giverId = givers.splice(gi, 1)[0]!;
      used.add(giverId);
      offers.push({ item, giverId, atSec: Math.round((w0 + (w1 - w0) * rnd()) * dayPhaseSec * 10) / 10 });
    }
  }
  if (offers.length === 0) return undefined;
  offers.sort((a, c) => a.atSec - c.atSec);
  return {
    offers,
    receiveRadiusTiles: Math.max(0.5, num(b['receiveRadiusTiles'], 1.5)),
    handTellSec: Math.max(0.4, num(b['handTellSec'], 0.6)),
    offerSec: Math.max(3, num(b['offerSec'], 20)),
    sfxHand: str(b['sfxHand'], 'sfx_hey'),
    sfxGot: str(b['sfxGot'], 'sfx_pop'),
    tutorialKey: b['tutorialKey'] === null ? null : str(b['tutorialKey'], 'tutorial.tut_gift'),
  };
}
