/**
 * T-288 tension.json 로더(4종 공용, REQ-041·D-211, design/data-schema.md §28).
 * - 켜지는 조건: tension.enabled && 블록.enabled && day ≥ 블록.fromDay. 둘 다 기본 false → undefined(기존 판과 완전히 같음)
 * - 공용: tensionSource·blockOn·fairnessOf·forceTension(개발·QA 강제). ③ graze·④ hide 파서는 다음 단계(지금은 blockOn으로 켜짐 여부만 읽을 수 있음)
 * - 1단계 파서: ① overtimeReturn ② waitCall. 판정 수치는 데이터에만 있고, 공정성 하한(fairness)은 여기서 강제(어기면 경고 + 보정·끔)
 * - 시드: 'day-{day}-overtime'(회차 추첨), 'waitcall-{day}'(발생 해시, 검사기와 같은 fnv1a32 + fmix32). 판 RNG 미사용
 */
import type { LocalTensionDef, OvertimeReturnDef, OvertimeSlot, TensionFairness, WaitCallDef } from '../core/day/localTension';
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

export const TENSION_BLOCKS = ['overtimeReturn', 'waitCall', 'graze', 'hide'] as const;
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
 * 게임 빌드는 개발 URL ?lt=…(content/index.ts)로만 부름. 앱인토스 환경에는 URL 파라미터가 없음
 */
export function forceTension(tables: Tables, list: readonly string[]): Tables {
  const t = tensionSource(tables);
  if (!t) return tables;
  const names = list.includes('all') ? ['overtimeReturn', 'waitCall'] : list.filter((x) => (TENSION_BLOCKS as readonly string[]).includes(x));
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

/**
 * ② 발생 일정(결정론, 모든 사용자 같은 날). base(d) = fmix32(fnv1a32('waitcall-{d}')) % 10 < onIfModTen[직급(d)],
 * on(d) = base(d) && !on(d−1). 연속 판정은 생략(방해·대표님) 전 값으로(검사기와 같음)
 */
export function waitCallScheduled(tables: Tables, b: O, day: number): boolean {
  const from = num(b['fromDay'], 6);
  if (day < from) return false;
  const sch = obj(b['schedule']);
  const fmt = strOr(sch['seedFormat'], 'waitcall-{day}')!;
  const otm = obj(sch['onIfModTen']);
  const noConsec = sch['noConsecutiveDays'] === true;
  const base = (d: number) => fmix32(fnv1a32(fmt.replace('{day}', String(d)))) % 10 < num(otm[rankIdFor(tables, d)], 0);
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
      speedTilesPerSec: speed, range: num(cone['range'], 2), halfAngleDeg: num(cone['halfAngleDeg'], 25), gazeMultiplier: num(cone['gazeMultiplier'], 0.5),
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
  const skipInts = strList(sch['skipIfLeaveInterrupts']);
  if (c.interrupts.some((i) => i.phase === 'leave' && skipInts.includes(i.id))) return undefined;
  if (sch['skipOnCeoDay'] !== false && (c.ceoVisit || c.ceoElevator)) return undefined;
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
  if (!overtimeReturn && !waitCall) return undefined;
  return { fairness: fair, ...(overtimeReturn ? { overtimeReturn } : {}), ...(waitCall ? { waitCall } : {}) };
}
