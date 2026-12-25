/**
 * T-312 직책자 시나리오(REQ-044, D-218·D-219·D-220·D-221, design/manager-scenario-spec.md, data/scenario.json).
 * - 모드 일정(M1): 28일부터 단속(마감 챙기는 날, 내부 id crackdown) / 몰래 퇴근(leadSneak) 번갈아. 대표님 정기 순시·데뷔 날은 몰래 퇴근 고정
 * - 단속 판 입력(CrackdownContent) 조립: 같은 층(layout 시드 그대로), 팀장 자리 시작, 팀원 자리·목적지, 콘은 bosses.team_lead.sim.cone 복사
 * - 몰래 퇴근하는 날(M5): 팀장 → 본부장 그림·이름, 팀원 2명 = 걷는 동료(같은 약한 콘, 배율 데이터)
 * 렌더링 무관 순수 TS. 수치는 모두 데이터. 데이터가 없거나 enabled false면 모두 'normal'(기존 판 그대로).
 */
import { tapMoveOf, type TapMoveDef } from '../core/tapMove';
import type { CameraRules } from '../core/camera';
import type { DayContent, RenderSkins } from '../core/day/types';
import { buildGridMap, isGateOnly, isWalkable, type GridMap, type Tile } from '../core/grid';
import { createRng } from '../core/rng';
import { distanceField, findPath } from '../core/pathfinding';
import type { ManualMoveRules } from '../core/player';
import type { ConeDef, Dir } from '../core/vision';
import { ceoScheduledDay } from './tensionRules';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): O => (isObj(v) ? v : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const strList = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string' && x !== '');
const pair = (v: unknown, d: readonly [number, number]): [number, number] => {
  const a = arr(v);
  return [num(a[0], d[0]), num(a[1], d[1])];
};

export type ScenarioMode = 'normal' | 'crackdown' | 'leadSneak';

/** 공정성 하한(사양 §0, 플레이어가 받던 규칙 그대로): 전조 ≥ 0.4초, 페이크 상한 0.35 */
export const MIN_TELL_SEC = 0.4;
export const FAKE_CAP_MAX = 0.35;

// ── 개발·QA 강제 켬(데이터 enabled:false여도) ──
let forced: boolean | null = null;
/** 개발·QA: 시나리오 강제 켬/끔(null = 데이터). 로컬 mock ?scenario=1, 헤드리스 스크립트에서만 */
export function forceScenario(v: boolean | null): void { forced = v; }

export function scenarioTable(tables: Tables): O | null {
  const s = tables['scenario'];
  return isObj(s) ? s : null;
}

export function scenarioOn(tables: Tables, force: boolean | null = forced): boolean {
  if (force !== null) return force && !!scenarioTable(tables);
  return scenarioTable(tables)?.['enabled'] === true;
}

/** '(day-28)%2==1' 꼴만 해석(그 외 형식은 사양 기본식) */
function crackdownFormula(expr: unknown, from: number): (day: number) => boolean {
  const m = typeof expr === 'string' ? /^\(day-(\d+)\)%(\d+)==(\d+)$/.exec(expr.replace(/\s+/g, '')) : null;
  const base = m ? Number(m[1]) : from, mod = m ? Math.max(1, Number(m[2])) : 2, eq = m ? Number(m[3]) : 1;
  return (day) => (((day - base) % mod) + mod) % mod === eq;
}

/** 상사 데뷔 날(days.generator.debuts의 모든 항목) */
function debutDays(tables: Tables): Set<number> {
  return new Set(arr(obj(obj(tables['days'])['generator'])['debuts']).map(obj).map((d) => num(d['day'], -1)).filter((d) => d > 0));
}

/** 그날 모드(M1). 시나리오가 꺼져 있으면 'normal' */
export function scenarioModeOf(tables: Tables, day: number, force: boolean | null = forced): ScenarioMode {
  if (!scenarioOn(tables, force)) return 'normal';
  const sc = obj(scenarioTable(tables)!['schedule']);
  const from = num(sc['fromDay'], 28);
  if (day < from) return 'normal';
  const force2 = strList(sc['forceSneakOn']);
  if (force2.includes('ceo_scheduled') && ceoScheduledDay(tables, day)) return 'leadSneak';
  if (force2.includes('debut') && debutDays(tables).has(day)) return 'leadSneak';
  return crackdownFormula(sc['crackdownIf'], from)(day) ? 'crackdown' : 'leadSneak';
}

export function crackdownDays(tables: Tables, from: number, to: number, force: boolean | null = forced): number[] {
  const out: number[] = [];
  for (let d = from; d <= to; d++) if (scenarioModeOf(tables, d, force) === 'crackdown') out.push(d);
  return out;
}

// ── 단속하는 날(마감 챙기는 날) 정의 ──

export interface CrackActDef {
  readonly id: string;
  /** 전조(≥ MIN_TELL_SEC로 보정) */
  readonly tellSec: number;
  readonly tellVisual: string;
  readonly tellKey: string | null;
  /** 걷는 행동만 */
  readonly speedTilesPerSec: number | null;
  /** 머무는 행동(커피·휴대폰) */
  readonly staySec: number;
  /** D-221: 목적지(로비·탕비실)에서 staySec 머문 뒤 같은 속도로 자기 자리 복귀. false = 마감까지 안 돌아옴(D-220 초안) */
  readonly returnToSeat: boolean;
}

export interface CrackdownDef {
  readonly seed: string;
  readonly window: { readonly startMin: number; readonly endMin: number };
  readonly teamSizeByRank: Readonly<Record<string, number>>;
  readonly actsPerMemberRange: readonly [number, number];
  readonly windowFrac: readonly [number, number];
  readonly minGapSec: number;
  readonly maxConcurrent: number;
  readonly acts: readonly CrackActDef[];
  readonly fake: { readonly chance: number; readonly capChance: number; readonly noConsecutiveSameMember: boolean };
  readonly reactSecRange: readonly [number, number];
  readonly catch: { readonly gainPerSecInCone: number; readonly offscreenNoGain: boolean; readonly stoppedIsDisguised: boolean; readonly cooldownAfterCatchSec: number; readonly lineKeys: readonly string[] };
  readonly cone: ConeDef;
  readonly cough: { readonly radiusTiles: number; readonly tellSec: number; readonly freezeSec: number; readonly cooldownSec: number; readonly sfx: string; readonly buttonKey: string; readonly lineKey: string };
  readonly block: { readonly waitSec: number; readonly thenReturnToSeat: boolean; readonly lineKey: string };
  readonly work: { readonly sitShareForFull: number; readonly labelKey: string };
  /** 별 규칙(데이터 키 그대로, 없는 키는 규칙 없음) */
  readonly stars: Readonly<Record<string, number | boolean>>;
  /** 점수 규칙(데이터 키 그대로). 집계 이름은 crackdown.ts POINT_COUNTS */
  readonly points: Readonly<Record<string, number>>;
  readonly ui: Readonly<Record<string, string | readonly string[]>>;
  readonly titles: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly disabled: readonly string[];
}

function hhmmToMin(v: unknown, d: number): number {
  const m = typeof v === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(v) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : d;
}

/** bosses.json 경로 'bosses.team_lead.sim.cone' → 콘 */
function coneFrom(tables: Tables, path: string): ConeDef {
  const parts = path.split('.');
  let v: unknown = undefined;
  if (parts[0] === 'bosses') {
    const b = arr(obj(tables['bosses'])['bosses']).map(obj).find((x) => x['id'] === parts[1]);
    v = b;
    for (const p of parts.slice(2)) v = obj(v)[p];
  } else if (parts[0] === 'npcs') {
    v = tables['npcs'];
    for (const p of parts.slice(1)) v = obj(v)[p];
  }
  const c = obj(v);
  return { range: num(c['range'], 5), halfAngleDeg: num(c['halfAngleDeg'], 30) };
}

/**
 * T-323(D-225) 공정성 가드: byRank로 덮어쓸 수 없는 값(블록 → 키). 전조 ≥ 0.4초·페이크 상한은 읽을 때 따로 묶는다(MIN_TELL_SEC·FAKE_CAP_MAX)
 */
export const BYRANK_GUARDED: Readonly<Record<string, readonly string[]>> = {
  catch: ['offscreenNoGain', 'stoppedIsDisguised'],
  fake: ['capChance', 'noConsecutiveSameMember'],
};

const on = (v: unknown): O | null => (isObj(v) && v['enabled'] === true ? v : null);

/** byRank·byDay 덮어쓰기 한 단계: 같은 이름 블록을 객체면 얕은 병합, 아니면 교체. '_' 키·byRank·byDay 자신·가드 값은 무시(warn) */
function overlayCrackdown(out: O, ov: O, where: string, warn: { push(m: string): void }): void {
  for (const [k, v] of Object.entries(ov)) {
    if (k.startsWith('_') || k === 'byRank' || k === 'byDay') continue;
    const guard = BYRANK_GUARDED[k];
    if (isObj(v) && isObj(out[k])) {
      const merged: O = { ...(out[k] as O) };
      for (const [kk, vv] of Object.entries(v)) {
        if (kk.startsWith('_')) continue;
        if (guard?.includes(kk)) { warn.push(`crackdown.${where}.${k}.${kk}: 공정성 가드 값이라 무시`); continue; }
        merged[kk] = vv;
      }
      out[k] = merged;
    } else if (guard) warn.push(`crackdown.${where}.${k}: 가드 값이 있는 블록은 통째로 바꿀 수 없음(얕은 병합만)`);
    else out[k] = v;
  }
}

/**
 * crackdown 원본에 byRank[rankId] → byDay[일차] 순서로 덮어쓰기(T-323 D-225, T-327 D-227). 같은 규칙·같은 가드
 */
export function crackdownRawFor(tables: Tables, rankId: string | null, warn: { push(m: string): void } = { push: () => {} }, day: number | null = null): O | null {
  const s = scenarioTable(tables);
  if (!s) return null;
  const base = obj(s['crackdown']);
  const out: O = { ...base };
  if (rankId) overlayCrackdown(out, obj(obj(base['byRank'])[rankId]), `byRank.${rankId}`, warn);
  if (day !== null) overlayCrackdown(out, obj(obj(base['byDay'])[String(day)]), `byDay.${day}`, warn);
  // T-411(D-266): A·B·C 중 하나라도 켜면 funStars.byRank → funStars.byDay(같은 얕은 병합). 셋 다 끄면 읽지 않음 = 끔 불변
  if (['finale', 'inspection', 'mood'].some((k) => on(base[k]))) {
    const fs = obj(base['funStars']);
    if (rankId) overlayCrackdown(out, obj(obj(fs['byRank'])[rankId]), `funStars.byRank.${rankId}`, warn);
    if (day !== null) overlayCrackdown(out, obj(obj(fs['byDay'])[String(day)]), `funStars.byDay.${day}`, warn);
  }
  return out;
}

export function crackdownDefOf(tables: Tables, rankId: string | null = null, warn?: { push(m: string): void }, day: number | null = null): CrackdownDef | null {
  const c = crackdownRawFor(tables, rankId, warn, day);
  if (!c) return null;
  const w = obj(c['window']);
  const fk = obj(c['fake']), ct = obj(c['catch']), co = obj(c['cough']), bl = obj(c['block']), wk = obj(c['work']);
  const acts: CrackActDef[] = arr(c['acts']).map(obj).filter((a) => typeof a['id'] === 'string').map((a) => {
    return {
      id: a['id'] as string,
      tellSec: Math.max(MIN_TELL_SEC, num(a['tellSec'], MIN_TELL_SEC)),
      tellVisual: str(a['tellVisual'], ''),
      tellKey: typeof a['tellKey'] === 'string' ? a['tellKey'] : null,
      speedTilesPerSec: typeof a['speedTilesPerSec'] === 'number' ? a['speedTilesPerSec'] : null,
      staySec: num(a['staySec'], 0),
      returnToSeat: a['returnToSeat'] !== false,
    };
  });
  const numRec = (v: unknown): Record<string, number> => Object.fromEntries(Object.entries(obj(v)).filter(([k, x]) => !k.startsWith('_') && typeof x === 'number')) as Record<string, number>;
  const starRec = Object.fromEntries(Object.entries(obj(c['stars'])).filter(([k, x]) => !k.startsWith('_') && (typeof x === 'number' || typeof x === 'boolean'))) as Record<string, number | boolean>;
  const ui = Object.fromEntries(Object.entries(obj(c['ui'])).filter(([k, x]) => !k.startsWith('_') && (typeof x === 'string' || Array.isArray(x))).map(([k, x]) => [k, typeof x === 'string' ? x : strList(x)]));
  const titles = Object.fromEntries(Object.entries(obj(c['titles'])).filter(([k, x]) => !k.startsWith('_') && isObj(x))) as Record<string, O>;
  return {
    seed: str(c['seed'], 'day-{day}-crackdown'),
    window: { startMin: hhmmToMin(w['startClock'], 540), endMin: Math.min(hhmmToMin(w['endClock'], 1068), hhmmToMin(w['mustEndBefore'], 1080) - 1) },
    teamSizeByRank: numRec(c['teamSizeByRank']),
    actsPerMemberRange: pair(c['actsPerMemberRange'], [2, 3]),
    windowFrac: pair(c['windowFrac'], [0.15, 0.9]),
    minGapSec: num(c['minGapSec'], 2),
    maxConcurrent: Math.max(1, Math.floor(num(c['maxConcurrent'], 2))),
    acts,
    fake: { chance: Math.max(0, num(fk['chance'], 0.2)), capChance: Math.min(FAKE_CAP_MAX, Math.max(0, num(fk['capChance'], 0.3))), noConsecutiveSameMember: fk['noConsecutiveSameMember'] !== false },
    reactSecRange: pair(c['reactSecRange'], [0.25, 0.55]),
    catch: {
      gainPerSecInCone: num(ct['gainPerSecInCone'], 0.9), offscreenNoGain: ct['offscreenNoGain'] !== false, stoppedIsDisguised: ct['stoppedIsDisguised'] !== false,
      cooldownAfterCatchSec: num(ct['cooldownAfterCatchSec'], 6), lineKeys: strList(ct['lineKeys']),
    },
    cone: coneFrom(tables, str(obj(c['playerCone'])['copyFrom'], 'bosses.team_lead.sim.cone')),
    cough: {
      radiusTiles: num(co['radiusTiles'], 4), tellSec: Math.max(0, num(co['tellSec'], 0.4)), freezeSec: num(co['freezeSec'], 1.5), cooldownSec: num(co['cooldownSec'], 6),
      sfx: str(co['sfx'], 'sfx_cough'), buttonKey: str(co['buttonKey'], 'crack.cough_btn'), lineKey: str(co['lineKey'], 'crack.cough_line'),
    },
    block: { waitSec: num(bl['waitSec'], 2), thenReturnToSeat: bl['thenReturnToSeat'] !== false, lineKey: str(bl['lineKey'], 'crack.blocked') },
    work: { sitShareForFull: Math.max(0.05, num(wk['sitShareForFull'], 0.75)), labelKey: str(wk['labelKey'], 'crack.work_gauge') },
    stars: starRec,
    points: numRec(c['points']),
    ui,
    titles,
    disabled: strList(c['disabled']),
  };
}

export interface CrackMember {
  /** 판 안 순번 id(m0, m1, …). 그림·성별과 무관(assignIgnore) */
  readonly id: string;
  readonly seat: Tile;
  readonly seatFacing: Dir;
}

/** CrackdownSim 입력(판정 재료만, 그림 없음) */
export interface CrackdownContent {
  readonly day: number;
  readonly rankId: string;
  readonly seed: string;
  readonly rows: readonly string[];
  readonly legend: DayContent['floor']['level']['legend'];
  readonly fixedStepSec: number;
  readonly introSec: number;
  readonly dayPhaseSec: number;
  readonly playerStart: Tile;
  readonly playerFacing: Dir;
  readonly members: readonly CrackMember[];
  /** 자리 비움(away) 목적지 = 로비 쪽(게이트 앞·서비스 엘리베이터 앞 중 가까운 곳) */
  readonly lobby: Tile;
  /** 커피 목적지(없으면 커피 행동은 자리 딴짓으로) */
  readonly coffee: Tile | null;
  readonly camera: CameraRules;
  readonly manual: ManualMoveRules;
  /** T-428 위치 탭 이동(rules.input.tapMove.enabled일 때만, 아니면 null = 패드) */
  readonly tap: TapMoveDef | null;
  readonly def: CrackdownDef;
  /** T-406(REQ-050) A 막판 스퍼트 / B 본부장 점검 / C 팀 분위기·업무 스타일. enabled false = null(기존 판 그대로, 주 시드 소비 불변) */
  readonly fin: CrackFin | null;
  readonly insp: CrackInsp | null;
  readonly mood: CrackMood | null;
}

/** A: F = 막판 길이(초), raw = 데이터 블록(그림·소리 키는 씬이 읽음) */
export interface CrackFin { readonly F: number; readonly startMin: number; readonly windowFrac: readonly [number, number]; readonly share: number; readonly acts: readonly string[]; readonly maxConcurrent: number; readonly gapSec: number; readonly workMul: number; readonly normalize: boolean; readonly raw: any }
/** B: 시작 시각·대사는 별도 시드(#insp)로 미리 정함 */
export interface CrackInsp {
  readonly startSec: number; readonly leaveBySec: number; readonly looks: number; readonly maxOnFloor: number; readonly tellSec: number; readonly stopTellSec: number; readonly lookSec: number;
  readonly speed: number; readonly cone: ConeDef; readonly anchor: Tile; readonly center: { x: number; y: number }; readonly talkKey: string | null; readonly raw: any;
  /** T-411(D-266 ①) 점검 중 '몰래 행동' 1건: 본부장 등장 후 delaySec에 콘 밖 팀원 1명(roll로 고름)이 자리 딴짓. 별도 시드(#insp 계열). 없으면 null */
  readonly sneak: { readonly delaySec: number; readonly roll: number; readonly act: CrackActDef } | null;
}
/** C: 분위기 id·사건 시각(초, 없으면 null)·팀원 순번별 업무 스타일 id */
export interface CrackMood { readonly id: string; readonly label: string; readonly atSec: number | null; readonly traits: readonly string[]; readonly raw: any; readonly traitRaw: any }

/** 시각(분) ↔ 근무 초. 막판(A)이 켜지면 0~D−F = 시작~17:30, D−F~D = 17:30~끝(구간별 선형) */
export function crackClock(D: number, w: { readonly startMin: number; readonly endMin: number }, fin: CrackFin | null): { min(s: number): number; sec(m: number): number } {
  const F = fin?.F ?? 0, pd = D - F, pm = fin ? fin.startMin : w.endMin;
  return {
    min: (s) => (s < pd ? w.startMin + (pm - w.startMin) * s / pd : pm + (w.endMin - pm) * Math.min(1, (s - pd) / F)),
    sec: (m) => (m <= pm ? (m - w.startMin) / (pm - w.startMin) * pd : pd + (m - pm) / (w.endMin - pm) * F),
  };
}


/** T-406 세 기능 조립(꺼진 블록은 읽지 않음). 새 난수는 별도 시드(#insp·#trait)만 */
function crackFun(tables: Tables, raw: O, c: DayContent, D: number, def: CrackdownDef, members: readonly CrackMember[], grid: GridMap, lobby: Tile): { fin: CrackFin | null; insp: CrackInsp | null; mood: CrackMood | null; cough: CrackdownDef['cough'] } {
  const f = on(raw['finale']), ib = on(raw['inspection']), mb = on(raw['mood']);
  const ds = obj(f?.['durSec']), ro = num(ds['roundTo'], 0.5);
  const fin: CrackFin | null = f ? {
    F: Math.max(num(ds['min'], 6), Math.min(num(ds['max'], 8), Math.round(D * num(ds['fracOfDay'], 0.2) / ro) * ro)),
    startMin: hhmmToMin(f['startClock'], 1050), windowFrac: pair(f['windowFrac'], [0.12, 0.97]), share: num(f['planShare'], 0.3), acts: strList(f['acts']),
    maxConcurrent: num(f['maxConcurrent'], 3), gapSec: num(f['tellStartGapSec'], 0.8), workMul: num(f['workMul'], 1.5), normalize: f['workNormalize'] !== false, raw: f,
  } : null;
  const ck = crackClock(D, def.window, fin);
  const seed = (k: unknown) => str(k, '').replace('{day}', String(c.day));
  let mood: CrackMood | null = null, cough = def.cough;
  if (mb) {
    const cyc = strList(mb['endlessCycle']);
    const id = str(obj(mb['byDay'])[String(c.day)], c.day >= 65 && cyc.length ? cyc[Math.floor((c.day - 65) / 2) % cyc.length]! : '');
    const md = obj(obj(mb['list'])[id]), ev = obj(md['event']), tr = obj(mb['traits']);
    const win = arr(md['window']);
    const atSec = isObj(md['event']) ? ck.sec(hhmmToMin(ev['atClock'], 960)) - Math.max(MIN_TELL_SEC, num(ev['tellSec'], 0.6)) : win.length ? ck.sec(hhmmToMin(win[0], 930)) : null;
    const ids = Object.keys(obj(tr['list'])).filter((k) => !k.startsWith('_'));
    const sh = createRng(seed(tr['seed'])).shuffle(ids);
    cough = { ...cough, ...Object.fromEntries(Object.entries(obj(md['cough'])).filter(([, v]) => typeof v === 'number')) };
    mood = { id, label: str(mb['labelKey'], 'crack.mood.label'), atSec, traits: members.map((_m, i) => sh[i % Math.max(1, sh.length)] ?? ''), raw: md, traitRaw: tr };
  }
  let insp: CrackInsp | null = null;
  if (ib) {
    const tl = obj(ib['tell']), sl = obj(ib['stopLook']), act = obj(ib['actor']);
    const looks = Math.max(1, Math.floor(num(obj(ib['looksByRank'])[c.rankId], 1)));
    const maxOn = num(obj(ib['maxOnFloorSecByLooks'])[String(looks)], 8), tell = Math.max(1, num(tl['sec'], 1.5));
    const w = arr(ib['window']);
    const lo = ck.sec(hhmmToMin(w[0], 660)), leaveBy = ck.sec(hhmmToMin(ib['mustLeaveBy'], 1040));
    let hi = Math.min(ck.sec(hhmmToMin(w[1], 840)), leaveBy - tell - maxOn);
    if (mood?.atSec != null) hi = Math.min(hi, mood.atSec - num(ib['gapBeforeMoodSec'], 1) - tell - maxOn);
    const rng = createRng(seed(ib['seed']));
    const keys = strList(obj(ib['player'])['talkLineKeys']);
    const startSec = Math.round((lo + rng.next() * Math.max(0, hi - lo)) * 10) / 10;
    // 팀 통로 기준 칸: 팀원 자리 중심에 가장 가까운 걷기 칸(자리 칸 아님), 동률이면 로비 쪽
    const cx = members.reduce((a, m) => a + m.seat.x, 0) / members.length, cy = members.reduce((a, m) => a + m.seat.y, 0) / members.length;
    const fl = distanceField(grid, lobby);
    let anchor = lobby, best = Infinity;
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
      const dl = fl[y * grid.width + x]!;
      if (dl < 0 || grid.kinds[y * grid.width + x] === 'seat' || isGateOnly(grid, x, y)) continue;
      const k = Math.hypot(x - cx, y - cy) * 1000 + dl;
      if (k < best) { best = k; anchor = { x, y }; }
    }
    const rs = obj(obj(obj(arr(obj(tables['bosses'])['bosses']).map(obj).find((b) => b['id'] === str(act['bossId'], 'director')))['rankScaling'])[c.rankId]);
    insp = {
      startSec, leaveBySec: leaveBy, looks, maxOnFloor: maxOn, tellSec: tell, stopTellSec: Math.max(MIN_TELL_SEC, num(sl['tellSec'], 0.5)), lookSec: num(sl['lookSec'], 1.5),
      speed: num(obj(rs['end'])['sim.speedTilesPerSec'], 2), cone: coneFrom(tables, str(act['cone'], 'bosses.director.sim.cone')), anchor, center: { x: cx + 0.5, y: cy + 0.5 },
      talkKey: keys.length ? keys[Math.floor(rng.next() * keys.length)]! : null, raw: ib, sneak: null,
    };
    // T-411(D-266 ①): 몰래 행동(자리 딴짓만 = 이동 속도 없는 행동). 시드 = inspection.sneak.seed(#insp 계열, 점검 시드와 별개)
    const sn = obj(ib['sneak']), base = def.acts.find((a) => a.id === str(sn['act'], 'phone'));
    if (num(sn['count'], 0) >= 1 && base && base.speedTilesPerSec === null) {
      const r2 = createRng(seed(sn['seed'] ?? `${str(ib['seed'], 'day-{day}-crackdown#insp')}-sneak`));
      const [a0, a1] = pair(sn['afterEnterSec'], [1, 3]);
      insp = {
        ...insp,
        sneak: {
          delaySec: Math.round((a0 + r2.next() * Math.max(0, a1 - a0)) * 100) / 100, roll: r2.next(),
          act: { ...base, tellSec: Math.max(MIN_TELL_SEC, num(sn['tellSec'], base.tellSec)), staySec: num(sn['staySec'], base.staySec) },
        },
      };
    }
  }
  return { fin, insp, mood, cough };
}

const DIRS: readonly Dir[] = ['up', 'down', 'left', 'right'];
const asDir = (v: unknown): Dir | null => (typeof v === 'string' && (DIRS as readonly string[]).includes(v) ? v as Dir : null);

/** 그림 전용: 팀원 순번 → 그림 키 후보(성별 회전 그대로, 판정 무관). 아트가 없으면 씬이 기본 그림으로 */
export function crackMemberSprites(skins: RenderSkins | undefined, n: number): string[] {
  const pool = [skins?.byActor['accomplice'] ?? 'accomplice', skins?.byActor['snitch'] ?? 'snitch', ...Object.values(skins?.background ?? {}), 'bg_a', 'bg_b', 'bg_c'];
  const out: string[] = [];
  for (const k of pool) { if (out.length >= n) break; if (!out.includes(k)) out.push(k); }
  while (out.length < n) out.push('bg_a');
  return out;
}

/**
 * 단속 판 입력 조립. 층·자리는 그날 DayContent(같은 일차 = 같은 층) 그대로.
 * 팀원 자리: player_seat → accomplice_seat → snitch_seat → 그 밖의 의자(내 자리에서 가까운 순, 팀장·임원 자리 제외)
 */
export function buildCrackdown(tables: Tables, c: DayContent, warn: { push(m: string): void } = { push: () => {} }, seedOverride?: string): CrackdownContent | null {
  const def = crackdownDefOf(tables, c.rankId, warn, c.day);
  if (!def) return null;
  // startRule·exitGapTiles도 byRank·byDay 반영값
  const raw = crackdownRawFor(tables, c.rankId, { push: () => {} }, c.day) ?? {};
  const lv = c.floor.level;
  const grid: GridMap = buildGridMap(lv.rows, lv.legend);
  const sp = (k: string) => c.spots[k];
  const tl = sp('tl_seat');
  const start = tl && isWalkable(grid, tl.tile.x, tl.tile.y) ? tl.tile : c.playerSeat;
  const tlLook = asDir(arr((tl as unknown as O | undefined)?.['lookDirs'])[0]) ?? tl?.facing ?? 'down';
  // 자리 비움 목적지 '로비 쪽'(D-220): 게이트 앞·서비스 엘리베이터 앞 중 팀장 자리에서 길이 가장 짧은 곳 [추측: 사양 '로비까지 약 6칸']
  const fromTl = distanceField(grid, start);
  const lobbyCands = ['gate_use', 'elevator_service_spawn'].map((k) => sp(k)?.tile).filter((t): t is Tile => !!t && isWalkable(grid, t.x, t.y) && fromTl[t.y * grid.width + t.x]! >= 0);
  lobbyCands.sort((a, b) => fromTl[a.y * grid.width + a.x]! - fromTl[b.y * grid.width + b.x]!);
  const lobby = lobbyCands[0] ?? c.leave.gate.spot;
  const n = Math.max(1, Math.floor(def.teamSizeByRank[c.rankId] ?? 3));
  const reach = distanceField(grid, lobby);
  const ok = (t: Tile) => isWalkable(grid, t.x, t.y) && reach[t.y * grid.width + t.x]! >= 0;
  const used = new Set<string>([`${start.x},${start.y}`]);
  const members: CrackMember[] = [];
  const push = (t: Tile, f: Dir) => { used.add(`${t.x},${t.y}`); members.push({ id: `m${members.length}`, seat: t, seatFacing: f }); };
  for (const k of ['player_seat', 'accomplice_seat', 'snitch_seat']) {
    const s = sp(k);
    if (members.length < n && s && ok(s.tile) && !used.has(`${s.tile.x},${s.tile.y}`)) push(s.tile, s.facing ?? 'up');
  }
  if (members.length < n) {
    const excl = new Set(['tl_seat', 'tl2_seat', 'exec_seat', 'guard_post', 'bg_next_team_seat', 'buddy_seat'].map((k) => sp(k)).filter((x) => !!x).map((x) => `${x!.tile.x},${x!.tile.y}`));
    const home = sp('player_seat')?.tile ?? start;
    const cands: Tile[] = [];
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
      if (grid.kinds[y * grid.width + x] === 'seat' && !used.has(`${x},${y}`) && !excl.has(`${x},${y}`) && ok({ x, y })) cands.push({ x, y });
    }
    cands.sort((a, b) => (Math.abs(a.x - home.x) + Math.abs(a.y - home.y)) - (Math.abs(b.x - home.x) + Math.abs(b.y - home.y)) || a.y - b.y || a.x - b.x);
    for (const t of cands) { if (members.length >= n) break; push(t, 'up'); }
  }
  if (members.length < n) warn.push(`crackdown: 팀원 자리 ${members.length}/${n}`);
  if (members.length === 0) return null;
  // T-323(D-225) startRule 'teamExit': '첫 팀원 자리 → 로비' 최단 경로 위, 모든 팀원 자리와 체비셰프 거리 exitGapTiles 이상인 첫 칸.
  // 시선 = 팀원 자리 평균 쪽(큰 축, 같으면 세로). 없으면 tl_seat(기존)
  let pStart = start, pLook: Dir = tlLook;
  if (str(raw['startRule'], 'tl_seat') === 'teamExit') {
    const gap = Math.max(0, num(raw['exitGapTiles'], 3));
    const route = findPath(grid, members[0]!.seat, lobby);
    const far = (t: Tile) => members.every((m) => Math.max(Math.abs(m.seat.x - t.x), Math.abs(m.seat.y - t.y)) >= gap);
    const cand = route?.find((t) => isWalkable(grid, t.x, t.y) && far(t));
    if (cand) {
      pStart = cand;
      const dx = members.reduce((a, m) => a + m.seat.x, 0) / members.length - cand.x;
      const dy = members.reduce((a, m) => a + m.seat.y, 0) / members.length - cand.y;
      pLook = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    } else warn.push('crackdown.startRule teamExit: 맞는 칸 없음 → tl_seat');
  }
  let coffee: Tile | null = null;
  for (const k of ['coffee_use', 'tour_pantry', 'cafe_use', 'tour_water']) {
    const s = sp(k);
    if (s && ok(s.tile) && findPath(grid, members[0]!.seat, s.tile)) { coffee = s.tile; break; }
  }
  const r = c.floor.rules;
  const d = r.input?.dpad ?? {};
  const fun = crackFun(tables, raw, c, c.dayPhaseSec, def, members, grid, lobby);
  return {
    day: c.day, rankId: c.rankId,
    seed: seedOverride ?? def.seed.replace('{day}', String(c.day)),
    rows: lv.rows, legend: lv.legend, fixedStepSec: r.fixedStepSec,
    introSec: c.introSec, dayPhaseSec: c.dayPhaseSec,
    playerStart: pStart, playerFacing: pLook,
    members, lobby, coffee, camera: c.camera,
    tap: tapMoveOf(r.input?.tapMove),
    manual: {
      speedTilesPerSec: r.playerSpeedTilesPerSec, firstTileCommit: d.firstTileCommit !== false,
      releaseSnapMaxSec: d.releaseSnapMaxSec ?? r.suspicion.disguiseSettleSec ?? 0.15,
      turnAssistAheadTiles: d.turnAssistAheadTiles ?? 1, heldResumeAfterTalkSec: d.heldResumeAfterTalkSec ?? r.movement?.postTalkHoldSec ?? 0.5,
    },
    def: fun.cough === def.cough ? def : { ...def, cough: fun.cough },
    fin: fun.fin, insp: fun.insp, mood: fun.mood,
  };
}

// ── 몰래 퇴근하는 날(M5) ──

export interface LeadSneakInfo {
  readonly mode: 'leadSneak';
  /** 팀원(아래 눈치) NPC id = 걷는 동료 중 앞에서부터 */
  readonly subordinates: readonly string[];
  readonly lineKey: string;
  readonly tellSec: number;
  /** T-323(D-225) 퇴근 단계 배웅 힐끔(없거나 꺼지면 null). 판정은 DaySim.farewellStep(헤드리스 동일) */
  readonly farewell: FarewellGlanceDef | null;
}

export interface FarewellGlanceDef {
  /** 화면 안(onScreenOnly) 팀원과 거리(타일, 유클리드) ≤ 이 값이면 발동 */
  readonly triggerRangeTiles: number;
  readonly onScreenOnly: boolean;
  /** 전조(≥ 0.4초, 공정성 가드) */
  readonly tellSec: number;
  readonly lookSec: number;
  readonly oncePerSubordinate: boolean;
  readonly tellLineKey: string | null;
  readonly afterLineKey: string | null;
}

function farewellOf(v: unknown): FarewellGlanceDef | null {
  const f = obj(v);
  if (!isObj(v) || f['enabled'] === false || str(f['phase'], 'leave') !== 'leave') return null;
  return {
    triggerRangeTiles: Math.max(0, num(f['triggerRangeTiles'], 3)),
    onScreenOnly: f['onScreenOnly'] !== false,
    tellSec: Math.max(MIN_TELL_SEC, num(f['tellSec'], 0.6)),
    lookSec: Math.max(0, num(f['lookSec'], 0.8)),
    oncePerSubordinate: f['oncePerSubordinate'] !== false,
    tellLineKey: typeof f['tellLineKey'] === 'string' ? f['tellLineKey'] : null,
    afterLineKey: typeof f['afterLineKey'] === 'string' ? f['afterLineKey'] : null,
  };
}

/**
 * 몰래 퇴근하는 날: 팀장 역할 그림·이름만 본부장으로(수치 그대로), 걷는 동료 중 count명을 '팀원'으로(같은 약한 콘, 배율 데이터).
 * 걷는 동료가 count보다 적으면 있는 만큼만(새 판정 없음). 반환 = 바뀐 콘텐츠 + 정보
 */
export function applyLeadSneak(tables: Tables, c: DayContent): { content: DayContent; info: LeadSneakInfo } {
  const ls = obj(scenarioTable(tables)?.['leadSneak']);
  const sub = obj(ls['subordinates']);
  const from = str(ls['upperActorSpriteFrom'], 'director');
  const count = Math.max(0, Math.floor(num(sub['count'], 2)));
  const gm = num(sub['gazeMultiplier'], 0.5);
  const cone = coneFrom(tables, str(sub['coneFrom'], 'npcs.walkerV5.cone'));
  const walkers = c.background.filter((b) => b.npc.role === 'walker').slice(0, count);
  const ids = walkers.map((b) => b.npc.id);
  const background = c.background.map((b) => (ids.includes(b.npc.id) ? { ...b, npc: { ...b.npc, cone: { range: cone.range, halfAngleDeg: cone.halfAngleDeg }, gazeMultiplier: gm } } : b));
  const sk = c.skins;
  const skins = sk && sk.byActor[from] ? { ...sk, byActor: { ...sk.byActor, team_lead: sk.byActor[from]! } } : sk;
  const tlInfo = c.actors['team_lead'], up = c.actors[from];
  const actors = tlInfo && up ? { ...c.actors, team_lead: { ...tlInfo, nameKey: up.nameKey, ...(up.spriteKey ? { spriteKey: up.spriteKey } : {}) } } : c.actors;
  const level = { ...c.floor.level, npcs: c.floor.level.npcs.map((n) => (ids.includes(n.id) ? background.find((b) => b.npc.id === n.id)!.npc : n)) };
  const content: DayContent = { ...c, background, actors, floor: { ...c.floor, level }, ...(skins ? { skins } : {}) };
  return { content, info: { mode: 'leadSneak', subordinates: ids, lineKey: str(sub['lineKey'], 'lead.sub_line'), tellSec: Math.max(MIN_TELL_SEC, num(sub['tellSec'], 0.5)), farewell: ids.length > 0 ? farewellOf(sub['farewellGlance']) : null } };
}

// ── T-335 마감 챙기는 날 칭호(fun.titles source 'scenario.crackdown.titles.<id>') ──

const CRACK_TITLE_SOURCE = 'scenario.crackdown.titles.';

/**
 * 누적(★3 횟수·함께 마감 횟수)으로 해금된 칭호 id. 칭호 목록 = fun.titles 중 source가 위 접두어인 것, 기준 = crackdown.titles[id]
 * (rule 'allTogether' → together 횟수, needStars ≥ 3 → ★3 횟수, count 이상이면 해금). 순수 함수(헤드리스 검사용)
 */
export function crackTitlesEarned(
  funTitles: readonly { readonly id: string; readonly source?: string }[],
  rules: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  tally: { readonly s3: number; readonly together: number },
): string[] {
  const out: string[] = [];
  for (const t of funTitles) {
    if (!t.source?.startsWith(CRACK_TITLE_SOURCE)) continue;
    const rule = rules[t.source.slice(CRACK_TITLE_SOURCE.length)];
    if (!rule) continue;
    const cnt = typeof rule['count'] === 'number' ? rule['count'] : Infinity;
    const n = rule['rule'] === 'allTogether' ? tally.together : typeof rule['needStars'] === 'number' && rule['needStars'] >= 3 ? tally.s3 : -1;
    if (n >= cnt) out.push(t.id);
  }
  return out;
}
