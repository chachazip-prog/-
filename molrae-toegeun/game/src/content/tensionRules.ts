/**
 * T-288 tension.json 로더(4종 공용, REQ-041·D-211, design/data-schema.md §28).
 * - 켜지는 조건: tension.enabled && 블록.enabled && day ≥ 블록.fromDay. 둘 다 기본 false → undefined(기존 판과 완전히 같음)
 * - 공용: tensionSource·blockOn·fairnessOf·forceTension(개발·QA 강제)
 * - 파서: ① overtimeReturn ② waitCall(T-291 int01Guard) ③ graze(T-293) ④ hide(T-295: 숨는 곳 배치 = 생성기 후처리, 시드 'day-{day}-hide'). 판정 수치는 데이터에만 있고, 공정성 하한(fairness)은 여기서 강제(어기면 경고 + 보정·끔)
 * - 시드: 'day-{day}-overtime'(회차 추첨), 'waitcall-{day}'(발생 해시, 검사기와 같은 fnv1a32 + fmix32). 판 RNG 미사용
 * - T-302(REQ-042·D-213) 2차 4종(기본 끔): noiseGauge·elevatorBoss('elevboss-{day}' 해시)·coWalk('cowalk-{day}' 해시)·powerSave('day-{day}-powersave' 구역 추첨)
 */
import type { CoWalkDef, ElevatorBossDef, GrazeDef, HideDef, HideSpot, LocalTensionDef, NoiseGaugeDef, OvertimeReturnDef, OvertimeSlot, PowerSaveDef, TensionFairness, WaitCallDef } from '../core/day/localTension';
import type { Threat } from '../core/floorSim';
import { buildGridMap, isGateOnly, isWalkable, zoneAt, type GridMap, type Tile } from '../core/grid';
import { distanceField } from '../core/pathfinding';
import type { DayContent } from '../core/day/types';
import type { ConeState } from '../core/patrol';
import { seededSeq } from '../core/day/v5';
import { fmix32, fnv1a32 } from './gender';
import { hhmm } from './time';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
interface Warn { push(msg: string): void }

const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): O => (isObj(v) ? v : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strOr = (v: unknown, d: string | null): string | null => (typeof v === 'string' && v !== '' ? v : d);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);

export const TENSION_BLOCKS = ['overtimeReturn', 'waitCall', 'graze', 'hide', 'noiseGauge', 'elevatorBoss', 'coWalk', 'powerSave'] as const;
/** 강제 켜기 묶음: 'all' = 1차 4종(REQ-041), 'all2' = 2차 4종(REQ-042), 'all8' = 8종 모두 */
const FORCE_GROUPS: Readonly<Record<string, readonly TensionBlock[]>> = {
  all: ['overtimeReturn', 'waitCall', 'graze', 'hide'],
  all2: ['noiseGauge', 'elevatorBoss', 'coWalk', 'powerSave'],
  all8: ['overtimeReturn', 'waitCall', 'graze', 'hide', 'noiseGauge', 'elevatorBoss', 'coWalk', 'powerSave'],
};
export type TensionBlock = (typeof TENSION_BLOCKS)[number];

/** tension 표(없으면 null) */
export function tensionSource(tables: Tables): O | null {
  return isObj(tables['tension']) ? tables['tension'] : null;
}

/** 블록이 오늘 켜졌는가(전역 enabled && 블록 enabled && fromDay) */
export function blockOn(tables: Tables, name: TensionBlock, day: number): O | null {
  const t = tensionSource(tables);
  if (!t || t['enabled'] !== true) return null;
  const b = t[name];
  if (!isObj(b) || b['enabled'] !== true) return null;
  return day >= num(b['fromDay'], 1) ? b : null;
}

/**
 * 개발·QA 강제: 표를 복사해 전역 + 지정 블록 enabled true(원본 불변). list 'all' = 1단계 구현분(①②).
 * 게임 빌드는 개발 URL ?lt=…(content/index.ts)로만 부름. 앱인토스 환경에는 URL 파라미터가 없음. 'all' = 1차 ①②③④, 'all2' = 2차 4종, 'all8' = 8종
 */
export function forceTension(tables: Tables, list: readonly string[]): Tables {
  const t = tensionSource(tables);
  if (!t) return tables;
  const names = new Set<string>();
  for (const x of list) {
    const g = FORCE_GROUPS[x];
    if (g) for (const n of g) names.add(n);
    else if ((TENSION_BLOCKS as readonly string[]).includes(x)) names.add(x);
  }
  const next: O = { ...t, enabled: true };
  for (const n of names) if (isObj(t[n])) next[n] = { ...(t[n] as O), enabled: true };
  return { ...tables, tension: next };
}

export function fairnessOf(t: O, rules: O): TensionFairness {
  const f = obj(t['fairness']);
  const nj = obj(f['noJumpScare']);
  const ruleTell = num(obj(rules['tell'])['minSec'], 0.4);
  const ruleFake = num(obj(rules['fake'])['absoluteCapProb'], 0.35);
  return {
    // 규칙 표보다 약하게는 못 함(둘 중 엄격한 값)
    minTellSec: Math.max(num(f['minTellSec'], 0.4), ruleTell),
    minNoticeSec: Math.max(num(f['minNoticeSec'], 0.6), ruleTell),
    offscreenNoJudgement: f['offscreenNoJudgement'] !== false,
    stopIsDisguise: f['stopIsDisguise'] !== false,
    fakeCap: Math.min(num(f['fakeCap'], 0.35), ruleFake),
    maxSfxVolume: num(nj['maxSfxVolume'], 0.5),
    minSfxFadeInSec: num(nj['minSfxFadeInSec'], 0.1),
    maxZoom: num(nj['maxZoom'], 1.08),
  };
}

/** 직급 id(ranks.dayRange, 검사기와 같은 식) */
function rankIdFor(tables: Tables, day: number): string {
  const ranks = (Array.isArray(obj(tables['ranks'])['ranks']) ? obj(tables['ranks'])['ranks'] as unknown[] : []).map(obj);
  const r = ranks.find((x) => {
    const dr = Array.isArray(x['dayRange']) ? x['dayRange'] as unknown[] : [];
    const a = num(dr[0], 1), b = dr[1] === null ? Infinity : num(dr[1], Infinity);
    return day >= a && day <= b;
  }) ?? ranks[ranks.length - 1];
  return typeof r?.['id'] === 'string' ? r['id'] : 'intern';
}

/** 정기 대표님 날(T-291): 데뷔일(days.generator.debuts ceo) 이후이고 정기 순시 요일((d−1) % 5 == scheduledWeekday). 검사기와 같은 식 */
export function ceoScheduledDay(tables: Tables, day: number): boolean {
  const bosses = Array.isArray(obj(tables['bosses'])['bosses']) ? (obj(tables['bosses'])['bosses'] as unknown[]).map(obj) : [];
  const wd = obj(bosses.find((x) => x['id'] === 'ceo')?.['occurrence'])['scheduledWeekday'];
  if (typeof wd !== 'number') return false;
  const debuts = Array.isArray(obj(obj(tables['days'])['generator'])['debuts']) ? (obj(obj(tables['days'])['generator'])['debuts'] as unknown[]).map(obj) : [];
  const debut = num(debuts.find((x) => x['bossId'] === 'ceo')?.['day'], 1);
  return day >= debut && (day - 1) % 5 === wd;
}

/**
 * ② 발생 일정(결정론, 모든 사용자 같은 날). base(d) = fmix32(fnv1a32('waitcall-{d}')) % 10 < onIfModTen[직급(d)],
 * on(d) = base(d) && !ceoScheduled(d) && !on(d−1)(T-291, 검사기와 같음). 무작위 대표님 날은 실행 쪽(buildLocalTension)에서 뺌
 */
export function waitCallScheduled(tables: Tables, b: O, day: number): boolean {
  const from = num(b['fromDay'], 6);
  if (day < from) return false;
  const sch = obj(b['schedule']);
  const fmt = strOr(sch['seedFormat'], 'waitcall-{day}')!;
  const otm = obj(sch['onIfModTen']);
  const noConsec = sch['noConsecutiveDays'] === true;
  const skipCeo = sch['skipOnCeoDay'] !== false;
  const base = (d: number) => fmix32(fnv1a32(fmt.replace('{day}', String(d)))) % 10 < num(otm[rankIdFor(tables, d)], 0) && !(skipCeo && ceoScheduledDay(tables, d));
  if (!noConsec) return base(day);
  // 연속 금지: 앞에서부터 고정 길이로 계산(직전 꺼짐이 확실한 날부터 시작해도 같지만 단순하게 fromDay부터)
  let prev = false;
  for (let d = from; d <= day; d++) { const on: boolean = base(d) && !prev; if (d === day) return on; prev = on; }
  return false;
}

/** QA·검사기 대조용: [from, to] 중 일정상 켜진 날(런타임 생략 전) */
export function waitCallDays(tables: Tables, from: number, to: number): number[] {
  const t = tensionSource(tables);
  const b = obj(t?.['waitCall']);
  const out: number[] = [];
  for (let d = from; d <= to; d++) if (waitCallScheduled(tables, b, d)) out.push(d);
  return out;
}

const round05 = (x: number) => Math.round(x * 2) / 2;

function overtimeOf(b: O, c: DayContent, fair: TensionFairness, rules: O, warn: Warn): OvertimeReturnDef | undefined {
  const start = hhmm(strOr(b['startClock'], '18:00')!);
  const br = obj(obj(b['byRank'])[c.rankId]);
  const s0 = obj(br['start']), s1 = obj(br['end']);
  const t = c.t;
  const max = Math.max(0, Math.floor(num((t < 0.5 ? s0 : s1)['max'], 0)));
  if (max === 0) return undefined;
  const first = round05(num(s0['firstAtLateSec'], 0) + (num(s1['firstAtLateSec'], 0) - num(s0['firstAtLateSec'], 0)) * t);
  const gap = round05(num(s0['intervalSec'], 0) + (num(s1['intervalSec'], 0) - num(s0['intervalSec'], 0)) * t);
  const sp = obj(b['spawn']);
  const seq = seededSeq(strOr(sp['seed'], 'day-{day}-overtime')!.replace('{day}', String(c.day)));
  const slots: OvertimeSlot[] = [];
  for (let k = 0; k < max; k++) slots.push({ lateSec: first + k * gap, entryPick: seq(), destPick: seq() });
  const forbid = strList(sp['forbidZones']);
  const inZone = (x: number, y: number) => c.zones.some((z) => forbid.includes(z.id) && x >= z.rect[0] && x < z.rect[0] + z.rect[2] && y >= z.rect[1] && y < z.rect[1] + z.rect[3]);
  const entries = strList(sp['entries']).flatMap((id) => { const s = c.spots[id]; return s && !inZone(s.tile.x, s.tile.y) ? [{ id, tile: s.tile }] : []; });
  const destinations = strList(b['destinations']).flatMap((id) => { const s = c.spots[id]; return s && !inZone(s.tile.x, s.tile.y) ? [{ id, tile: s.tile }] : []; });
  if (entries.length === 0 || destinations.length === 0) { warn.push(`tension.overtimeReturn: ${c.day}일차 층에 입구·도착지 없음 → 끔`); return undefined; }
  const wk = obj(b['walker']), cone = obj(wk['cone']), ag = obj(wk['arriveGlance']);
  const speed = num(wk['speedTilesPerSec'], 1.8);
  if (speed >= c.floor.rules.playerSpeedTilesPerSec) warn.push('tension.overtimeReturn.walker: 속도 ≥ 플레이어(사양 위반)');
  const margin = Math.max(1, num(sp['offscreenMarginTiles'], 2));
  const announce = num(b['announceSec'], 1);
  // 화살표 선행 = 예고 + 여유 칸 ÷ 속도 ≥ minNoticeSec
  if (announce + margin / speed < fair.minNoticeSec) { warn.push('tension.overtimeReturn: 화살표 선행 < 예고 하한 → 끔'); return undefined; }
  const act = (Array.isArray(cone['activeIn']) ? cone['activeIn'] as unknown[] : ['walk', 'glance'])
    .map((x) => (x === 'glance' ? 'look' : x)).filter((x): x is ConeState => x === 'walk' || x === 'wait' || x === 'tell' || x === 'look');
  const ch = obj(rules['characters']);
  const fs = obj(b['footsteps']), hud = obj(b['hud']);
  return {
    startClockMin: start, slots, announceSec: announce, entries, offscreenMarginTiles: margin, forbidZones: forbid,
    retrySec: Math.max(1 / 60, num(sp['retrySec'], 0.5)), maxDelaySec: num(sp['maxDelaySec'], 3), destinations,
    walker: {
      speedTilesPerSec: speed, range: num(cone['range'], 2), halfAngleDeg: num(cone['halfAngleDeg'], 25),
      // T-295(T-294 요청): 직급별 배율 walker.cone.gazeMultiplierByRank[rankId]가 있으면 그 값, 없으면 단일 gazeMultiplier
      gazeMultiplier: num(obj(cone['gazeMultiplierByRank'])[c.rankId], num(cone['gazeMultiplier'], 0.5)),
      coneActiveIn: act,
      turnTellSec: Math.max(fair.minTellSec, num(wk['turnTellSec'], 0.5), num(obj(rules['sight'])['cornerTurnTellSec'], 0)),
      returnSec: num(obj(rules['sight'])['returnSec'], 0.3),
      glanceTellSec: Math.max(fair.minTellSec, num(ag['tellSec'], 0.5)), glanceLookSec: num(ag['lookSec'], 0.8),
    },
    maxOnFloor: num(ch['maxOnFloor'], 12), maxOnScreen: num(ch['maxOnScreen'], 8),
    stopAfterGate: b['stopAfterGate'] !== false,
    arrowMinLeadSec: Math.max(fair.minNoticeSec, num(obj(b['offscreenArrow'])['minLeadSec'], 0.6)),
    footSfx: strOr(fs['sfx'], 'sfx_footsteps_1')!, footVolume: Math.min(fair.maxSfxVolume, num(fs['volume'], 0.3)), footPan: fs['panByDirection'] !== false,
    toastKey: strOr(hud['toastKey'], null), toastOnlyFirst: hud['toastOnlyFirst'] !== false, clockTint: strOr(hud['clockTintAfterStart'], null),
    lineKeys: strList(b['lineKeys']), tutorialKey: strOr(b['tutorialKey'], null),
  };
}

function waitCallOf(tables: Tables, b: O, c: DayContent, fair: TensionFairness, warn: Warn): WaitCallDef | undefined {
  if (!waitCallScheduled(tables, b, c.day)) return undefined;
  const sch = obj(b['schedule']);
  if ('skipIfLeaveInterrupts' in sch) warn.push('tension.waitCall.schedule.skipIfLeaveInterrupts: T-291 폐지 키 → 무시(int01Guard 사용)');
  // 무작위 대표님 날(정기 순시 날은 일정에서 이미 빠짐). 정의는 남겨 QA 통계에 생략 사유를 기록
  const skipCeo = sch['skipOnCeoDay'] !== false && !!c.ceoVisit;
  const g01 = obj(b['int01Guard']);
  const tr = obj(b['trigger']), dr = obj(b['decideRule']), dg = obj(b['disguise']), da = obj(b['dash']), hud = obj(b['hud']);
  const band = Array.isArray(tr['pathTilesToGate']) ? (tr['pathTilesToGate'] as unknown[]).map((x) => num(x, 0)) : [4, 5];
  const lo = Math.min(band[0] ?? 4, band[1] ?? 5), hi = Math.max(band[0] ?? 4, band[1] ?? 5);
  // 공정성: 대화 중 의심 0, 돌파 의심 0만 지원(화면 밖 판정 금지)
  if (num(dg['suspicionPerSec'], 0) !== 0) warn.push('tension.waitCall.disguise.suspicionPerSec ≠ 0 → 0으로 처리(D-043)');
  if (num(da['suspicionAdd'], 0) !== 0) warn.push('tension.waitCall.dash.suspicionAdd ≠ 0 → 0으로 처리(화면 밖 판정 금지)');
  const lines = strList(dg['lineKeys']);
  const mul = num(da['gateWindowMul'], 0.75);
  return {
    pathTilesToGate: [lo, hi], requirePlayerMoving: tr['requirePlayerMoving'] !== false,
    requireNoActiveTalkOrInterrupt: tr['requireNoActiveTalkOrInterrupt'] !== false, requireNoTurningThreat: tr['requireNoTurningThreat'] !== false,
    callers: strList(b['callers']).filter((x) => x !== 'ceo'),
    tellSec: Math.max(fair.minNoticeSec, num(b['tellSec'], 0.6)), tellSfx: strOr(b['tellSfx'], 'sfx_hey')!,
    decideSec: num(b['decideSec'], 1), stoppedForSec: num(dr['stoppedForSec'], 0.3), inputDuringTellCounts: dr['inputDuringTellCounts'] !== false,
    talkSec: num(dg['talkSec'], 1.5), turnLineKey: lines.length ? lines[c.day % lines.length]! : null,
    dashSpeedMul: num(da['speedMul'], 1.25), dashSpeedSec: num(da['speedSec'], 1.2),
    gateWindowMul: Math.min(1, Math.max(0.5, mul)), gateWindowAttempts: Math.max(0, Math.floor(num(da['gateWindowAttempts'], 1))),
    dashLineKey: strOr(da['lineKey'], null), dashCallerLineKey: strOr(da['callerLineKey'], null),
    hintKey: strOr(hud['hintKey'], null), callKey: strOr(hud['callKey'], null),
    skipCeo,
    int01: {
      deferWhileActive: g01['deferWhileInt01Active'] !== false,
      afterMinGapSec: num(g01['afterInt01MinGapSec'], 1),
      recentSec: num(g01['recentInt01Sec'], 8),
      recentCallKey: strOr(g01['recentInt01CallKey'], null),
      blockedDuringAndAfterSec: num(g01['int01BlockedDuringAndAfterSec'], 3),
    },
  };
}

function grazeOf(b: O, fair: TensionFairness, warn: Warn): GrazeDef | undefined {
  const cd = obj(b['condition']), zm = obj(b['zoom']), br = obj(b['breath']);
  if (b['judgementUnchanged'] === false || b['scoreUnchanged'] === false) { warn.push('tension.graze: 판정·점수 불변이 아님 → 끔(사양 §3)'); return undefined; }
  const zoom = num(zm['scale'], 1.06);
  if (zoom > fair.maxZoom) warn.push(`tension.graze.zoom.scale ${zoom} > ${fair.maxZoom} → 상한으로 보정`);
  return {
    edgeDistTiles: Math.min(1, Math.max(0, num(cd['edgeDistTiles'], 1))),
    sources: strList(b['sources']),
    slowMoScale: Math.min(1, Math.max(0.1, num(b['slowMoScale'], 0.6))), slowMoSec: Math.max(0, num(b['slowMoSec'], 0.6)),
    zoomScale: Math.min(fair.maxZoom, Math.max(1, zoom)), zoomInSec: num(zm['inSec'], 0.15), zoomOutSec: num(zm['outSec'], 0.3),
    respectReduceMotion: zm['respectReduceMotion'] !== false,
    breathSfx: strOr(br['sfx'], 'sfx_heartbeat')!, breathVolume: Math.min(fair.maxSfxVolume, num(br['volume'], 0.35)),
    breathFadeInSec: Math.max(fair.minSfxFadeInSec, num(br['fadeInSec'], 0.15)), captionKey: strOr(br['captionKey'], null), captionSec: 0.8,
    cooldownSec: num(b['cooldownSec'], 5), maxPerDay: Math.max(0, Math.floor(num(b['maxPerDay'], 5))),
    skipIfFunSafeWithinSec: num(b['skipIfFunSafeWithinSec'], 1.5),
  };
}

const DIRS4: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** 칸 t에서의 통행 거리장. t가 통행 불가(의자 등)면 상하좌우 통행 칸에서 +1 */
function fieldFrom(map: GridMap, t: Tile): Int32Array {
  if (isWalkable(map, t.x, t.y)) return distanceField(map, t);
  const out = new Int32Array(map.width * map.height).fill(-1);
  for (const [dx, dy] of DIRS4) {
    if (!isWalkable(map, t.x + dx, t.y + dy)) continue;
    const f = distanceField(map, { x: t.x + dx, y: t.y + dy });
    for (let i = 0; i < out.length; i++) if (f[i]! >= 0 && (out[i]! < 0 || f[i]! + 1 < out[i]!)) out[i] = f[i]! + 1;
  }
  return out;
}

/** 경로 단절점: 이 칸을 막으면 상하좌우 통행 이웃끼리 끊기는가 */
function cutVertex(map: GridMap, t: Tile): boolean {
  const nb = DIRS4.map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })).filter((q) => isWalkable(map, q.x, q.y));
  if (nb.length <= 1) return false;
  const f = distanceField(map, nb[0]!, (x, y) => x === t.x && y === t.y);
  return nb.some((q) => f[q.y * map.width + q.x]! < 0);
}

/**
 * ④ 숨는 곳 배치(사양 §4-1, 생성기 후처리). 시드 'day-{day}-hide'로 종류 순서·칸을 고름. 플레이어 성별은 입력에 없음(D-087 대칭):
 * 시설(화장실·탈의실·헬스장) 구역과 시설 문 N칸 안은 양쪽 모두 후보에서 뺌. 후보가 모자라면 적게 놓음
 */
function hideSpotsOf(b: O, c: DayContent): { spots: HideSpot[]; short: number } {
  const want = Math.max(0, Math.floor(num(obj(b['spotsByRank'])[c.rankId], 0)));
  if (want === 0) return { spots: [], short: 0 };
  const pl = obj(b['placement']);
  const lv = c.floor.level;
  const map = buildGridMap(lv.rows, lv.legend);
  const W = map.width;
  const range = Array.isArray(pl['tileFromAnchorTiles']) ? (pl['tileFromAnchorTiles'] as unknown[]).map((x) => num(x, 1)) : [1, 2];
  const r0 = Math.max(1, Math.min(range[0] ?? 1, range[1] ?? 2)), r1 = Math.max(range[0] ?? 1, range[1] ?? 2);
  const excl = strList(pl['excludeZones']);
  const inExcl = (x: number, y: number) => excl.includes(zoneAt(map, x, y) ?? '')
    || c.zones.some((z) => excl.includes(z.id) && x >= z.rect[0] && x < z.rect[0] + z.rect[2] && y >= z.rect[1] && y < z.rect[1] + z.rect[3]);
  // 시설 문: 성별 시설 판정 재료(양쪽 모두) + 시설 스팟 이름의 문
  const doors: Tile[] = [];
  const fac = c.facility;
  if (fac) for (const sd of [fac.restroom.mine, fac.restroom.other, fac.locker?.mine, fac.locker?.other]) if (sd) doors.push(sd.door);
  for (const [id, sp] of Object.entries(c.spots)) if (/door/.test(id) && /(restroom|locker|fitness|shower)/.test(id)) doors.push(sp.tile);
  const doorD = Math.max(0, num(pl['minDistFromFacilityDoorTiles'], 2));
  const nearDoor = (x: number, y: number) => doors.some((d) => Math.max(Math.abs(d.x - x), Math.abs(d.y - y)) <= doorD);
  // 쓰는 칸: 모든 이름 있는 스팟 칸 + 미션 사용 칸과 1칸 보정 범위(행동 버튼 '사용'과 겹치지 않게) + 자리
  const used = new Set<number>();
  for (const sp of Object.values(c.spots)) used.add(sp.tile.y * W + sp.tile.x);
  used.add(c.playerSeat.y * W + c.playerSeat.x);
  if (pl['notMissionUseTile'] !== false) {
    for (const m of c.missions) for (const t of [m.spot, ...(m.zoneEntry ? [m.zoneEntry] : [])]) {
      used.add(t.y * W + t.x);
      for (const [dx, dy] of DIRS4) used.add((t.y + dy) * W + t.x + dx);
    }
  }
  const seatReq = obj(pl['minPathFromSeats']);
  const seatF: { f: Int32Array; min: number }[] = [];
  for (const [id, v] of Object.entries(seatReq)) {
    const t = id === 'player_seat' ? c.playerSeat : c.spots[id]?.tile;
    if (t && typeof v === 'number') seatF.push({ f: fieldFrom(map, t), min: v });
  }
  const seq = seededSeq(strOr(pl['seed'], 'day-{day}-hide')!.replace('{day}', String(c.day)));
  const kinds = (Array.isArray(b['kinds']) ? (b['kinds'] as unknown[]) : []).map(obj).filter((k) => typeof k['id'] === 'string' && typeof k['anchorSpot'] === 'string');
  // 종류 순서 섞기(Fisher–Yates, 시드)
  const order = kinds.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(seq() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const spots: HideSpot[] = [];
  for (const k of order) {
    if (spots.length >= want) break;
    const pick = seq();
    const anchor = c.spots[k['anchorSpot'] as string];
    if (!anchor) continue;
    const af = fieldFrom(map, anchor.tile);
    const cands: Tile[] = [];
    for (let y = 0; y < map.height; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, d = af[i]!;
      if (d < r0 || d > r1 || !isWalkable(map, x, y) || isGateOnly(map, x, y) || used.has(i)) continue;
      if (inExcl(x, y) || nearDoor(x, y)) continue;
      if (seatF.some((s) => s.f[i]! >= 0 && s.f[i]! < s.min)) continue;
      if (spots.some((sp) => Math.max(Math.abs(sp.tile.x - x), Math.abs(sp.tile.y - y)) <= 2)) continue;
      if (pl['notCutVertex'] !== false && cutVertex(map, { x, y })) continue;
      cands.push({ x, y });
    }
    if (cands.length === 0) continue;
    const t = cands[Math.min(cands.length - 1, Math.floor(pick * cands.length))]!;
    const nb = DIRS4.map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })).filter((q) => isWalkable(map, q.x, q.y) && !isGateOnly(map, q.x, q.y));
    spots.push({ id: `hide_${k['id'] as string}`, kind: k['id'] as string, nameKey: strOr(k['nameKey'], null), tile: t, entries: [t, ...nb], peeks: nb });
  }
  return { spots, short: want - spots.length };
}

const THREATS: readonly Threat[] = ['seeing', 'turning', 'approaching'];

/** ④ 페이크 패턴(T-302, BUG-062·D-214): fake.mode 'pattern'이면 (dayMul × day + i + offset) % mod == 0. 비율 1/mod가 상한을 넘으면 페이크 없음 */
function fakePatternOf(fk: O, fair: TensionFairness, warn: Warn): { mod: number; dayMul: number; offset: number } | null {
  if (fk['mode'] !== 'pattern') return null;
  const pt = obj(fk['pattern']);
  const mod = Math.floor(num(pt['mod'], 5));
  if (mod < 1) { warn.push('tension.hide.check.fake.pattern.mod < 1 → 페이크 없음'); return { mod: 0, dayMul: 0, offset: 0 }; }
  const cap = Math.min(num(fk['capChance'], 0.3), fair.fakeCap);
  if (1 / mod > cap + 1e-9) { warn.push(`tension.hide.check.fake.pattern: 비율 1/${mod} > 상한 ${cap} → 페이크 없음`); return { mod: 0, dayMul: 0, offset: 0 }; }
  return { mod, dayMul: Math.floor(num(pt['dayMul'], 3)), offset: Math.floor(num(pt['offset'], 0)) };
}

function hideOf(b: O, c: DayContent, fair: TensionFairness, warn: Warn): HideDef | undefined {
  const { spots, short } = hideSpotsOf(b, c);
  if (spots.length === 0) { if (short > 0) warn.push(`tension.hide: ${c.day}일차 층에 숨는 곳 후보 없음 → 그날 기능 없음`); return undefined; }
  const wh = obj(b['whileHidden']), lm = obj(b['limits']), ck = obj(b['check']), tr = obj(ck['triggers']), fk = obj(ck['fake']);
  const em = obj(ck['onEmpty']), fd = obj(ck['onFound']), ui = obj(b['ui']);
  if (wh['workProgress'] === true) warn.push('tension.hide.whileHidden.workProgress true는 지원 안 함 → 업무 멈춤(사양 §4-2)');
  const maxPerDay = Math.max(0, Math.floor(num(ck['maxPerDay'], 3)));
  const rolls = seededSeq(strOr(fk['seed'], 'day-{day}-hidecheck')!.replace('{day}', String(c.day)));
  const fakeRolls: number[] = [];
  for (let i = 0; i < maxPerDay; i++) fakeRolls.push(rolls());
  const add = num(fd['suspicionAdd'], 0.4), clampMax = num(fd['suspicionClampMax'], 0.9);
  // 공정성: 들킴은 즉시 적발이 아님(상한 < 1)
  if (clampMax >= 1) warn.push('tension.hide.check.onFound.suspicionClampMax ≥ 1 → 0.9로 보정(즉시 적발 금지)');
  const tell = Math.max(fair.minNoticeSec, num(ck['tellSec'], 0.8));
  const peekTell = Math.max(fair.minTellSec, num(ck['peekTellSec'], 0.6));
  return {
    spots, placementShort: short,
    enterSec: Math.max(0, num(b['enterSec'], 0.3)), exitSec: Math.max(0, num(b['exitSec'], 0.25)),
    decayPerSec: Math.max(0, num(wh['suspicionDecayPerSec'], 0.05)),
    coneImmune: wh['coneImmune'] !== false, talkCannotStart: wh['talkCannotStart'] !== false, snitchCannotSpot: wh['snitchCannotSpot'] !== false,
    maxHideSec: Math.max(0.5, num(lm['maxHideSec'], 6)), stuffyWarnSec: num(lm['stuffyWarnSec'], 4),
    dailyHideSecCap: Math.max(0, num(lm['dailyHideSecCap'], 15)), dailyEntries: Math.max(0, Math.floor(num(lm['dailyEntries'], 4))),
    dailyExtraDecayCap: Math.max(0, num(lm['dailyExtraDecayCap'], 0.45)), noEnterWhileActivity: lm['noEnterWhileActivity'] !== false,
    check: {
      checkers: strList(ck['checkers']).filter((x) => x !== 'ceo' && x !== 'hr_inspector' && x !== 'security_guard'),
      seenEntering: tr['seenEntering'] !== false,
      seenStages: (Array.isArray(tr['seenEnteringStages']) ? (tr['seenEnteringStages'] as unknown[]) : THREATS).filter((x): x is Threat => (THREATS as readonly unknown[]).includes(x)),
      hiddenOverSec: num(tr['hiddenOverSec'], 3.5), sameSpotWithinSec: num(tr['sameSpotWithinSec'], 20),
      maxPathTiles: Math.max(1, Math.floor(num(ck['maxPathTiles'], 14))),
      tellSec: tell, tellSfx: strOr(ck['tellSfx'], null), walkSpeedMul: Math.max(0.1, num(ck['walkSpeedMul'], 1)),
      peekTellSec: peekTell, peekTellSfx: strOr(ck['peekTellSfx'], null), peekSec: Math.max(0, num(ck['peekSec'], 1)),
      minEscapeSec: Math.max(tell + peekTell, num(ck['minEscapeSec'], 1.6)),
      peekOffscreenNoJudgement: ck['peekOffscreenNoJudgement'] !== false || fair.offscreenNoJudgement,
      fakeChance: Math.max(0, Math.min(num(fk['chance'], 0.2), num(fk['capChance'], 0.3), fair.fakeCap)),
      fakeNoConsecutive: fk['noConsecutive'] !== false, fakeRolls, fakePattern: fakePatternOf(fk, fair, warn),
      maxPerDay, cooldownSec: Math.max(0, num(ck['cooldownSec'], 12)),
      emptyLineKey: strOr(em['lineKey'], null),
      suspicionAdd: Math.max(0, add), suspicionClampMax: Math.min(0.9, Math.max(0, clampMax)),
      forceExit: fd['forceExit'] !== false, marks: fd['marks'] !== false,
      foundLineKey: strOr(fd['lineKey'], null), foundReplyKey: strOr(fd['replyKey'], null),
      foundTalkSec: Math.max(0, num(fd['talkSec'], 0)),
    },
    ui: {
      enterBtnKey: strOr(ui['enterBtnKey'], null), exitBtnKey: strOr(ui['exitBtnKey'], null), stuffyKey: strOr(ui['stuffyKey'], null),
      autoExitKey: strOr(ui['autoExitKey'], null), checkTellKey: strOr(ui['checkTellKey'], null), limitKey: strOr(ui['limitKey'], null),
      timerRing: ui['timerRing'] !== false,
    },
    tutorialKey: strOr(b['tutorialKey'], null),
  };
}

/** QA·검사용: 그날 숨는 곳 배치(기능 켜짐 여부와 무관하게 계산) */
export function hideSpotsForDay(tables: Tables, c: DayContent): HideSpot[] {
  const t = tensionSource(tables);
  return t && isObj(t['hide']) ? hideSpotsOf(t['hide'] as O, c).spots : [];
}

// ── T-302 2차 4종(REQ-042, 사양 §8~11) ──────────────────

/** 일차 해시(검사기와 같은 fnv1a32 + fmix32) % 10 */
const hash10 = (fmt: string, d: number): number => fmix32(fnv1a32(fmt.replace('{day}', String(d)))) % 10;

/**
 * ⑥ 엘리베이터 상사 일정(검사기와 같은 식): base(d) = d ≥ fromDay && hash('elevboss-{d}') % 10 < onIfModTen[직급(d)],
 * on(d) = base && !(잠깐만 일정 날) && !(정기 대표님 날) && !(연속 금지 && on(d−1))
 */
export function elevBossScheduled(tables: Tables, b: O, day: number): boolean {
  const from = num(b['fromDay'], 6);
  if (day < from) return false;
  const sch = obj(b['schedule']);
  const fmt = strOr(sch['seedFormat'], 'elevboss-{day}')!;
  const otm = obj(sch['onIfModTen']);
  const wcb = obj(tensionSource(tables)?.['waitCall']);
  let prev = false;
  for (let d = from; d <= day; d++) {
    const base = hash10(fmt, d) < num(otm[rankIdFor(tables, d)], 0);
    const on: boolean = base && !(sch['skipIfWaitCallDay'] !== false && waitCallScheduled(tables, wcb, d))
      && !(sch['skipOnCeoDay'] !== false && ceoScheduledDay(tables, d)) && !(sch['noConsecutiveDays'] === true && prev);
    if (d === day) return on;
    prev = on;
  }
  return false;
}

/** ⑦ 같이 퇴근 일정(검사기와 같은 식): d ≥ fromDay && hash('cowalk-{d}') % 10 < onIfModTen && !(정기 대표님 날) */
export function coWalkScheduled(tables: Tables, b: O, day: number): boolean {
  if (day < num(b['fromDay'], 7)) return false;
  const sch = obj(b['schedule']);
  return hash10(strOr(sch['seedFormat'], 'cowalk-{day}')!, day) < num(sch['onIfModTen'], 0) && !(sch['skipOnCeoDay'] !== false && ceoScheduledDay(tables, day));
}

/** QA·검사기 대조용: [from, to] 중 ⑥·⑦ 일정상 켜진 날 */
export function elevBossDays(tables: Tables, from: number, to: number): number[] {
  const b = obj(tensionSource(tables)?.['elevatorBoss']);
  const out: number[] = [];
  for (let d = from; d <= to; d++) if (elevBossScheduled(tables, b, d)) out.push(d);
  return out;
}
export function coWalkDays(tables: Tables, from: number, to: number): number[] {
  const b = obj(tensionSource(tables)?.['coWalk']);
  const out: number[] = [];
  for (let d = from; d <= to; d++) if (coWalkScheduled(tables, b, d)) out.push(d);
  return out;
}

function noiseOf(b: O, c: DayContent, fair: TensionFairness, warn: Warn): NoiseGaugeDef | undefined {
  const tr = obj(b['trigger']);
  if (tr['fake'] === true) warn.push('tension.noiseGauge.trigger.fake: 2차 4종은 페이크 없음 → 무시');
  const listeners = strList(tr['listeners']).filter((x) => x !== 'ceo');
  if (listeners.length === 0) { warn.push('tension.noiseGauge: 듣는 상사 없음 → 끔'); return undefined; }
  const lr = Array.isArray(tr['lookSecRange']) ? (tr['lookSecRange'] as unknown[]).map((x) => num(x, 1)) : [1, 1.3];
  const a = Math.max(0.1, Math.min(lr[0] ?? 1, lr[1] ?? 1.3)), z = Math.max(a, lr[0] ?? 1, lr[1] ?? 1.3);
  const maxPerDay = Math.max(0, Math.floor(num(tr['maxPerDay'], 3)));
  const seq = seededSeq(`day-${c.day}-noise`);
  const lookRolls: number[] = [];
  for (let i = 0; i < maxPerDay; i++) lookRolls.push(seq());
  const at = Math.min(1, Math.max(0.1, num(tr['at'], 1)));
  return {
    gainPerTile: Math.max(0, num(b['gainPerTile'], 0.05)), fastMoveMul: Math.max(1, num(b['fastMoveMul'], 2)),
    decayStoppedPerSec: Math.max(0, num(b['decayStoppedPerSec'], 0.35)), decayAfterStoppedSec: Math.max(0, num(b['decayAfterStoppedSec'], 0.15)),
    warnAt: Math.min(at, Math.max(0, num(b['warnAt'], 0.75))), warnFootVolumeMul: Math.max(1, num(b['warnFootstepVolumeMul'], 1.5)),
    at, listeners, listenPathTiles: Math.max(1, Math.floor(num(tr['listenPathTiles'], 7))),
    notWithinSecOfOwnLook: Math.max(0, num(tr['notWithinSecOfOwnLook'], 2)),
    tellSec: Math.max(fair.minTellSec, num(tr['tellSec'], 0.6)), tellSfx: strOr(tr['tellSfx'], null),
    lookSecRange: [a, z], afterTriggerGauge: Math.min(at, Math.max(0, num(tr['afterTriggerGauge'], 0.3))),
    cooldownSec: Math.max(0, num(tr['cooldownSec'], 10)), maxPerDay, lineKey: strOr(tr['lineKey'], null), lookRolls,
  };
}

function elevOf(tables: Tables, b: O, c: DayContent, fair: TensionFairness, warn: Warn): ElevatorBossDef | undefined {
  if (!elevBossScheduled(tables, b, c.day)) return undefined;
  const by = (Array.isArray(b['actorByDay']) ? (b['actorByDay'] as unknown[]) : []).map(obj).filter((x) => typeof x['actor'] === 'string' && x['actor'] !== 'ceo')
    .sort((x, y) => num(x['fromDay'], 0) - num(y['fromDay'], 0));
  const pick = by.filter((x) => num(x['fromDay'], 0) <= c.day).pop();
  if (!pick) return undefined;
  const oc = obj(b['outcomes']), dg = obj(oc['disguise']), sr = obj(oc['stairs']), wi = obj(oc['walkIn']), ch = obj(b['choice']);
  for (const [k, o] of [['disguise', dg], ['stairs', sr], ['walkIn', wi]] as const) if (num(o['suspicionAdd'], 0) !== 0) warn.push(`tension.elevatorBoss.outcomes.${k}.suspicionAdd ≠ 0 → 0(게이트 뒤 로비 안전)`);
  if (ch['disguiseIf'] !== undefined && ch['disguiseIf'] !== 'stopped_at_door_open') warn.push('tension.elevatorBoss.choice.disguiseIf: 멈춤만 지원(정지 = 위장)');
  const tell = Math.max(fair.minNoticeSec, num(b['tellSec'], 0.8));
  return {
    actor: pick['actor'] as string, tellSec: tell, tellSfx: strOr(b['tellSfx'], null),
    disguiseSec: Math.max(tell, num(dg['waitSec'], 2)), disguiseLineKey: strOr(dg['lineKey'], null),
    stairsSec: Math.max(0, num(sr['exitSec'], 2.5)), stairsKey: strOr(ch['stairsButtonKey'], null),
    walkInSec: Math.max(tell, num(wi['talkSec'], 2.5)), walkInLineKey: strOr(wi['lineKey'], null),
    skipIfMissed: obj(b['schedule'])['skipIfElevatorMissed'] !== false,
  };
}

function coWalkOf(tables: Tables, b: O, c: DayContent, fair: TensionFairness, warn: Warn): CoWalkDef | undefined {
  if (!coWalkScheduled(tables, b, c.day)) return undefined;
  const cv = obj(b['cover']), ct = obj(b['chat']), gt = obj(b['gate']);
  const speed = num(b['speedTilesPerSec'], 2.2);
  if (speed >= c.floor.rules.playerSpeedTilesPerSec) warn.push('tension.coWalk: 동료 속도 ≥ 플레이어(사양 위반: 느림이 대가)');
  if (cv['renderEqualsJudgement'] === false) warn.push('tension.coWalk.cover.renderEqualsJudgement false는 지원 안 함(보이는 콘 = 판정)');
  return {
    companion: strOr(b['companion'], 'accomplice')!, startAfterLeaveSec: Math.max(0, num(b['startAfterLeaveSec'], 1)), speedTilesPerSec: Math.max(0.5, speed),
    inviteRadiusTiles: Math.max(0, num(b['inviteRadiusTiles'], 3)), inviteLineKey: strOr(b['inviteLineKey'], null),
    followMaxTiles: Math.min(1.5, Math.max(0.5, num(cv['followMaxTiles'], 1))), countsAsNearCover: cv['countsAsNearCover'] !== false,
    chatEveryTiles: Math.max(0, num(ct['everyTiles'], 8)), chatWarnSec: Math.max(fair.minTellSec, num(ct['warnSec'], 0.4)),
    chatStopSec: Math.max(0, num(ct['stopSec'], 1.2)), chatLineKeys: strList(ct['lineKeys']),
    gateSec: Math.max(0, num(gt['companionGateSec'], 1.5)),
  };
}

function powerOf(t: O, b: O, c: DayContent, warn: Warn): PowerSaveDef | undefined {
  const nh = obj(obj(t['fairness'])['noHorror']);
  const want = Math.max(0, Math.floor(num(obj(b['zonesByRank'])[c.rankId], 0)));
  if (want === 0) return undefined;
  const excl = strList(b['excludeZones']);
  const pool = strList(b['zonePool']).filter((id) => !excl.includes(id) && c.zones.some((z) => z.id === id));
  const seq = seededSeq(strOr(b['seed'], 'day-{day}-powersave')!.replace('{day}', String(c.day)));
  const order = pool.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(seq() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const inRect = (r: readonly number[], x: number, y: number) => x >= r[0]! && x < r[0]! + r[2]! && y >= r[1]! && y < r[1]! + r[3]!;
  const exclRects = c.zones.filter((z) => excl.includes(z.id)).map((z) => z.rect);
  // 성별 시설 칸(양쪽 모두)도 뺌(D-087: 시설 조명은 건드리지 않음)
  const fac = new Set<string>();
  if (c.facility) for (const sd of [c.facility.restroom.mine, c.facility.restroom.other, c.facility.locker?.mine, c.facility.locker?.other]) if (sd) { for (const q of sd.tiles) fac.add(`${q.x},${q.y}`); fac.add(`${sd.door.x},${sd.door.y}`); }
  const zones: { id: string; tiles: Tile[] }[] = [];
  for (const id of order) {
    if (zones.length >= want) break;
    const z = c.zones.find((q) => q.id === id)!;
    const tiles: Tile[] = [];
    for (let y = z.rect[1]; y < z.rect[1] + z.rect[3]; y++) for (let x = z.rect[0]; x < z.rect[0] + z.rect[2]; x++) {
      if (exclRects.some((r) => inRect(r, x, y)) || fac.has(`${x},${y}`)) continue;
      tiles.push({ x, y });
    }
    if (tiles.length) zones.push({ id, tiles });
  }
  if (zones.length === 0) return undefined;
  const maxDim = num(nh['maxDimAlpha'], 0.35);
  const dim = num(b['dimAlpha'], 0.3);
  if (dim > maxDim) warn.push(`tension.powerSave.dimAlpha ${dim} > ${maxDim} → 상한으로 보정`);
  const sn = obj(b['sensor']);
  return {
    startClockMin: hhmm(strOr(b['startClock'], '18:00')!), fadeSec: Math.max(0.5, num(b['fadeSec'], 1)), dimAlpha: Math.min(maxDim, Math.max(0, dim)), zones,
    coneCut: Math.min(1, Math.max(0, num(b['coneRangeReduceTiles'], 1))), minCone: Math.max(2, num(b['minConeRange'], 2)),
    sensorOnAfterSec: Math.max(0.4, num(sn['onAfterMovingSec'], 0.6)), sensorStaySec: Math.max(0, num(sn['stayOnSec'], 5)), sensorSfx: strOr(sn['sfx'], null),
    toastKey: strOr(b['toastKey'], null),
  };
}

/** 하루 로컬 긴장 정의. 켜진 블록이 하나도 없으면 undefined(콘텐츠 불변) */
export function buildLocalTension(tables: Tables, c: DayContent, warn: Warn): LocalTensionDef | undefined {
  const t = tensionSource(tables);
  if (!t || t['enabled'] !== true) return undefined;
  const rules = obj(tables['rules']);
  const fair = fairnessOf(t, rules);
  const ob = blockOn(tables, 'overtimeReturn', c.day);
  const wb = blockOn(tables, 'waitCall', c.day);
  const overtimeReturn = ob ? overtimeOf(ob, c, fair, rules, warn) : undefined;
  const waitCall = wb ? waitCallOf(tables, wb, c, fair, warn) : undefined;
  const gb = blockOn(tables, 'graze', c.day);
  const graze = gb ? grazeOf(gb, fair, warn) : undefined;
  const hb = blockOn(tables, 'hide', c.day);
  const hide = hb ? hideOf(hb, c, fair, warn) : undefined;
  const nb = blockOn(tables, 'noiseGauge', c.day);
  const noiseGauge = nb ? noiseOf(nb, c, fair, warn) : undefined;
  const eb = blockOn(tables, 'elevatorBoss', c.day);
  const elevatorBoss = eb ? elevOf(tables, eb, c, fair, warn) : undefined;
  const cb = blockOn(tables, 'coWalk', c.day);
  const coWalk = cb ? coWalkOf(tables, cb, c, fair, warn) : undefined;
  const pb = blockOn(tables, 'powerSave', c.day);
  const powerSave = pb ? powerOf(t, pb, c, warn) : undefined;
  if (!overtimeReturn && !waitCall && !graze && !hide && !noiseGauge && !elevatorBoss && !coWalk && !powerSave) return undefined;
  return {
    fairness: fair, ...(overtimeReturn ? { overtimeReturn } : {}), ...(waitCall ? { waitCall } : {}), ...(graze ? { graze } : {}), ...(hide ? { hide } : {}),
    ...(noiseGauge ? { noiseGauge } : {}), ...(elevatorBoss ? { elevatorBoss } : {}), ...(coWalk ? { coWalk } : {}), ...(powerSave ? { powerSave } : {}),
  };
}
