/**
 * T-199 재미 1차 데이터 읽기(D-168). 키 위치: game/data/fun.json(전체) 또는 rules.json "fun" 블록 — 먼저 찾은 것.
 * 블록이 없거나 enabled === false면 그 기능은 꺼짐. 판정 수치(상한·배율·보너스)는 데이터에만 있고, 빠지면 경고 후 기능 끔.
 * 표시 전용 값(말풍선·도장 시간 등)만 표시 기본값을 둔다.
 * [제안 스키마 — 기획 T-198과 키 이름 합의 필요] 각 필드 설명은 src/core/day/fun.ts 참고.
 */
import type {
  FunDef, HighlightRule, HighlightsDef, SafeDef, ShrugDef, SneakDef, StatCond, TitleDef, TitlesDef,
} from '../core/day/fun';
import { hhmm } from './time';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const clock = (v: unknown): number | null => (typeof v === 'string' && /^\d+:\d+$/.test(v) ? hhmm(v) : null);

/** 표시 전용 기본값(게임플레이 수치 아님) */
const VIEW = { bubbleSec: 1.6, markSec: 1.2, stampSec: 0.9 } as const;

interface Warn { push(msg: string): void }

/** 데이터 표에서 fun 블록 찾기 */
export function funSource(tables: Readonly<Record<string, unknown>>): O | null {
  if (isObj(tables['fun'])) return tables['fun'];
  const r = obj(tables['rules']);
  return isObj(r['fun']) ? r['fun'] : null;
}

function on(b: unknown, day: number): b is O {
  if (!isObj(b) || b['enabled'] === false) return false;
  return day >= num(b['fromDay'], 1);
}

function need(b: O, key: string, where: string, warn: Warn): number | null {
  const v = b[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  warn.push(`fun.${where}.${key} 숫자 없음 → ${where} 끔`);
  return null;
}

function strList(v: unknown): string[] { return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []; }

function lineMap(v: unknown): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const [k, x] of Object.entries(obj(v))) { const l = typeof x === 'string' ? [x] : strList(x); if (l.length) out[k] = l; }
  return out;
}

function shrugOf(b: O, warn: Warn): ShrugDef | undefined {
  const cap = need(b, 'maxPerActorPerDay', 'shrug', warn);
  if (cap === null) return undefined;
  const sfx: Record<string, string> = {};
  for (const [k, x] of Object.entries(obj(b['sfx']))) if (typeof x === 'string') sfx[k] = x;
  if (typeof b['sfx'] === 'string') sfx['default'] = b['sfx'];
  const actors = strList(b['actors']);
  return {
    fromDay: num(b['fromDay'], 1),
    maxPerActorPerDay: cap,
    maxPerDay: num(b['maxPerDay'], Infinity),
    minSeenSec: num(b['minSeenSec'], 0),
    cooldownSec: num(b['cooldownSec'], 0),
    bubbleSec: num(b['bubbleSec'], VIEW.bubbleSec),
    markSec: num(b['markSec'], VIEW.markSec),
    lineKeys: lineMap(b['lineKeys']),
    sfx,
    actors: actors.length ? actors : null,
    iconFrame: str(b['iconFrame'], 'fx/huh'),
    sweatFrame: str(b['sweatFrame'], 'fx/sweat/drop'),
  };
}

function safeOf(b: O, warn: Warn): SafeDef | undefined {
  const scale = need(b, 'slowMoScale', 'safe', warn);
  const sec = need(b, 'slowMoSec', 'safe', warn);
  if (scale === null || sec === null) return undefined;
  return {
    slowMoScale: Math.min(1, Math.max(0.05, scale)), slowMoSec: Math.max(0, sec),
    stampSec: num(b['stampSec'], VIEW.stampSec),
    stampFrame: str(b['stampFrame'], 'ui/safe_stamp'),
    textKey: str(b['textKey'], 'hud.safe'),
    countTextKey: str(b['countTextKey'], 'hud.safe_count'),
    sfx: str(b['sfx'], 'sfx_safe'),
    vibrate: b['vibrate'] === true,
  };
}

function sneakOf(b: O, dayRules: O, warn: Warn): SneakDef | undefined {
  const minClock = clock(b['minClock']);
  if (minClock === null) { warn.push('fun.sneakLeave.minClock(HH:MM) 없음 → 슬쩍 퇴근 끔'); return undefined; }
  const per = need(b, 'bonusPerMin', 'sneakLeave', warn);
  const max = need(b, 'bonusMax', 'sneakLeave', warn);
  if (per === null || max === null) return undefined;
  // 보너스 기준 시각: 데이터 bonusBeforeClock, 없으면 rules.day.earlyLeaveBefore(같은 '칼퇴' 기준)
  const before = clock(b['bonusBeforeClock']) ?? clock(dayRules['earlyLeaveBefore']);
  if (before === null) { warn.push('fun.sneakLeave.bonusBeforeClock 없음 → 슬쩍 퇴근 끔'); return undefined; }
  const cps = b['clockMinPerSecBeforeLeaveClock'];
  return {
    fromDay: num(b['fromDay'], 1),
    minClockMin: minClock,
    workQuotaRatio: num(b['workQuotaRatio'], 1),
    requireRequiredMissions: b['requireRequiredMissions'] !== false,
    requireAtSeat: b['requireAtSeat'] !== false,
    suspicionMulBeforeLeaveClock: num(b['suspicionMulBeforeLeaveClock'], 1),
    clockMinPerSecBeforeLeaveClock: typeof cps === 'number' && cps > 0 ? cps : null,
    bonusPerMin: per, bonusBeforeMin: before, bonusMax: max,
    labelKey: str(b['labelKey'], 'action.sneak_leave'),
    icon: str(b['icon'], 'sneak_out'),
    startToastKey: strOrNull(b['startToastKey']),
    bonusToastKey: strOrNull(b['bonusToastKey']),
    caughtReactionKey: strOrNull(b['caughtReactionKey']),
    caughtTitleKey: strOrNull(b['caughtTitleKey']),
    successSfx: str(b['successSfx'], 'sfx_clockout_slip'),
  };
}

function condsOf(v: unknown): StatCond[] {
  const list = Array.isArray(v) ? v : isObj(v) ? [v] : [];
  const out: StatCond[] = [];
  for (const c of list) {
    if (!isObj(c) || typeof c['stat'] !== 'string') continue;
    const e: { stat: string; gte?: number; lte?: number; eq?: number | string | boolean; in?: (number | string)[] } = { stat: c['stat'] };
    if (typeof c['gte'] === 'number') e.gte = c['gte'];
    if (typeof c['lte'] === 'number') e.lte = c['lte'];
    if (typeof c['eq'] === 'number' || typeof c['eq'] === 'string' || typeof c['eq'] === 'boolean') e.eq = c['eq'];
    if (Array.isArray(c['in'])) e.in = c['in'].filter((x): x is number | string => typeof x === 'number' || typeof x === 'string');
    out.push(e);
  }
  return out;
}

function highlightsOf(b: O): HighlightsDef {
  const rules: HighlightRule[] = [];
  for (const r of Array.isArray(b['rules']) ? b['rules'] : []) {
    if (!isObj(r) || typeof r['textKey'] !== 'string') continue;
    rules.push({
      id: str(r['id'], r['textKey']), textKey: r['textKey'], priority: num(r['priority'], 0), when: condsOf(r['when']),
      ...(typeof r['nStat'] === 'string' ? { nStat: r['nStat'] } : {}),
    });
  }
  return { rules, fallbackKey: strOrNull(b['fallbackKey']) };
}

function titlesOf(b: O): TitlesDef {
  const list: TitleDef[] = [];
  for (const t of Array.isArray(b['list']) ? b['list'] : []) {
    if (!isObj(t) || typeof t['id'] !== 'string' || typeof t['nameKey'] !== 'string') continue;
    list.push({
      id: t['id'], nameKey: t['nameKey'], priority: num(t['priority'], 0), when: condsOf(t['when']),
      ...(typeof t['descKey'] === 'string' ? { descKey: t['descKey'] } : {}),
    });
  }
  return { list, maxShown: Math.max(1, Math.floor(num(b['maxShown'], 1))), badgeFrame: str(b['badgeFrame'], 'ui/title_ribbon') };
}

/** 이 날 재미 규칙. 켜진 기능이 하나도 없으면 undefined(= 지금까지와 같은 판) */
export function buildFun(tables: Readonly<Record<string, unknown>>, day: number, warn: Warn = { push: () => {} }): FunDef | undefined {
  const src = funSource(tables);
  if (!src) return undefined;
  const dayRules = obj(obj(tables['rules'])['day']);
  const out: { -readonly [K in keyof FunDef]: FunDef[K] } = {};
  if (on(src['shrug'], day)) { const d = shrugOf(src['shrug'], warn); if (d) out.shrug = d; }
  if (on(src['safe'], day)) { const d = safeOf(src['safe'], warn); if (d) out.safe = d; }
  if (on(src['sneakLeave'], day)) { const d = sneakOf(src['sneakLeave'], dayRules, warn); if (d) out.sneakLeave = d; }
  if (on(src['highlights'], day)) out.highlights = highlightsOf(src['highlights']);
  if (on(src['titles'], day)) out.titles = titlesOf(src['titles']);
  return Object.keys(out).length > 0 ? out : undefined;
}
