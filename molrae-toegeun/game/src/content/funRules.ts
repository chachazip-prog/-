/**
 * T-199 재미 1차 데이터 읽기(D-168). 키 위치: game/data/fun.json(전체) 또는 rules.json "fun" 블록 — 먼저 찾은 것.
 * 블록이 없거나 enabled === false면 그 기능은 꺼짐. 판정 수치(상한·배율·보너스)는 데이터에만 있고, 빠지면 경고 후 기능 끔.
 * 표시 전용 값(말풍선·도장 시간 등)만 표시 기본값을 둔다.
 * [제안 스키마 — 기획 T-198과 키 이름 합의 필요] 각 필드 설명은 src/core/day/fun.ts 참고.
 */
import type {
  ElevatorRushDef, MarkedDef, TattleDef, TensionAudioDef,
  BackPassDef, ComboDef, ExcuseDef, ExcuseOption, ExcuseSituation,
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

export function condsOf(v: unknown): StatCond[] {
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
      ...(typeof t['source'] === 'string' ? { source: t['source'] } : {}),
    });
  }
  return { list, maxShown: Math.max(1, Math.floor(num(b['maxShown'], 1))), badgeFrame: str(b['badgeFrame'], 'ui/title_ribbon') };
}

// ── T-205 재미 2차(F6·F7·F8) ──

function comboOf(b: O, warn: Warn): ComboDef | undefined {
  const mul = Array.isArray(b['multipliers']) ? b['multipliers'].filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0) : [];
  if (mul.length === 0) { warn.push('fun.combo.multipliers 없음 → 콤보 끔'); return undefined; }
  return {
    fromDay: num(b['fromDay'], 1),
    multipliers: mul,
    breakGain: Math.max(0, num(b['breakGain'], 0)),
    breakWhen: b['breakWhen'] === 'any' ? 'any' : 'moving',
    breakOnMissionFail: b['breakOnMissionFail'] !== false,
    breakOnTalked: b['breakOnTalked'] === true,
    showFromStreak: Math.max(1, Math.floor(num(b['showFromStreak'], 2))),
    toastKey: str(b['toastKey'], 'toast.combo'),
    breakToastKey: strOrNull(b['breakToastKey']),
    sfx: str(b['sfx'], 'sfx_combo_up'),
    breakSfx: strOrNull(b['breakSfx']),
  };
}

function numMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof v === 'number' && Number.isFinite(v)) out['default'] = v;
  for (const [k, x] of Object.entries(obj(v))) if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
  return out;
}

function backPassOf(b: O, warn: Warn): BackPassDef | undefined {
  const r = need(b, 'radiusTiles', 'backPass', warn);
  const cap = need(b, 'maxPerActorPerDay', 'backPass', warn);
  if (r === null || cap === null) return undefined;
  const points = numMap(b['points']);
  if (Object.keys(points).length === 0) { warn.push('fun.backPass.points 없음 → 등 뒤 통과 끔'); return undefined; }
  const actors = strList(b['actors']);
  return {
    fromDay: num(b['fromDay'], 1),
    radiusTiles: Math.max(0, r),
    confirmSec: Math.max(0, num(b['confirmSec'], 0)),
    behindMinDeg: Math.min(180, Math.max(0, num(b['behindMinDeg'], 90))),
    requireMoving: b['requireMoving'] !== false,
    maxPerActorPerDay: cap,
    maxPerDay: num(b['maxPerDay'], Infinity),
    points,
    actors: actors.length ? actors : null,
    toastKey: str(b['toastKey'], 'toast.back_pass'),
    sfx: str(b['sfx'], 'sfx_back_pass'),
  };
}

function excuseOf(b: O, warn: Warn): ExcuseDef | undefined {
  const tl = need(b, 'timeLimitSec', 'excuse', warn);
  const relief = need(b, 'okSuspicionRelief', 'excuse', warn);
  const trig = need(b, 'triggerRatio', 'excuse', warn);
  if (tl === null || relief === null || trig === null) return undefined;
  const excuses: ExcuseOption[] = [];
  for (const e of Array.isArray(b['excuses']) ? b['excuses'] : []) {
    if (!isObj(e) || typeof e['id'] !== 'string' || typeof e['textKey'] !== 'string') continue;
    excuses.push({ id: e['id'], textKey: e['textKey'], ...(typeof e['wrongReplyKey'] === 'string' ? { wrongReplyKey: e['wrongReplyKey'] } : {}) });
  }
  const situations: ExcuseSituation[] = [];
  for (const x of Array.isArray(b['situations']) ? b['situations'] : []) {
    if (!isObj(x) || typeof x['answer'] !== 'string') continue;
    const l = (k: string): readonly string[] | undefined => { const v = x[k]; if (typeof v === 'string') return [v]; const a = strList(v); return a.length ? a : undefined; };
    const s: { -readonly [K in keyof ExcuseSituation]: ExcuseSituation[K] } = { id: str(x['id'], x['answer']), answer: x['answer'] };
    const ms = l('missions'), zs = l('zones'), cs = l('carry'), ps = l('phases');
    if (ms) s.missions = ms;
    if (zs) s.zones = zs;
    if (cs) s.carry = cs;
    if (ps) s.phases = ps;
    if (typeof x['atSeat'] === 'boolean') s.atSeat = x['atSeat'];
    if (!excuses.some((e) => e.id === s.answer)) { warn.push(`fun.excuse.situations.${s.id}: 변명 ${s.answer} 없음 → 이 상황 무시`); continue; }
    situations.push(s);
  }
  if (excuses.length < 2 || situations.length === 0) { warn.push('fun.excuse: 변명 2개 이상·상황 1개 이상 필요 → 추궁 끔'); return undefined; }
  const actors = strList(b['actors']);
  const phases = strList(b['phases']);
  return {
    fromDay: num(b['fromDay'], 1),
    maxPerDay: Math.max(0, Math.floor(num(b['maxPerDay'], 1))),
    triggerRatio: Math.min(1, Math.max(0.05, trig)),
    phases: phases.length ? phases : ['day', 'leave'],
    timeLimitSec: Math.max(0.5, tl),
    choices: Math.max(2, Math.min(4, Math.floor(num(b['choices'], 3)))),
    okSuspicionRelief: Math.max(0, relief),
    wrongOutcome: b['wrongOutcome'] === 'continue' ? 'continue' : 'caught',
    wrongSuspicionAdd: Math.max(0, num(b['wrongSuspicionAdd'], 0)),
    actors: actors.length ? actors : null,
    fallbackActor: str(b['fallbackActor'], 'team_lead'),
    askKeys: lineMap(b['askKeys']),
    okReplyKeys: lineMap(b['okReplyKeys']),
    wrongReplyKeys: lineMap(b['wrongReplyKeys']),
    timeoutKey: strOrNull(b['timeoutKey']),
    titleKey: str(b['titleKey'], 'excuse.title'),
    situations, excuses,
    caughtReactionKey: strOrNull(b['caughtReactionKey']),
    caughtTitleKey: strOrNull(b['caughtTitleKey']),
    sfxAsk: str(obj(b['sfx'])['ask'], 'sfx_excuse_ask'),
    sfxOk: str(obj(b['sfx'])['ok'], 'sfx_excuse_ok'),
    sfxWrong: str(obj(b['sfx'])['wrong'], 'sfx_excuse_wrong'),
    bubbleSec: num(b['bubbleSec'], VIEW.bubbleSec),
  };
}

// ── T-228 긴장 요소 4종 ──

function tattleOf(b: O): TattleDef {
  const ic = obj(b['interceptWithoutSnack']), sd = obj(b['seatDisguise']), ar = obj(b['arrival']), ui = obj(b['chaseUi']);
  const mp: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(b['maxPerDayByRank']))) if (typeof v === 'number') mp[k] = v;
  return {
    maxPerDayByRank: mp, cooldownSec: Math.max(0, num(b['cooldownSec'], 15)), tellSec: Math.max(0.4, num(b['tellSec'], 0.6)),
    minRunTiles: Math.max(0, num(b['minRunTiles'], 6)),
    intercept: ic['enabled'] === false || Object.keys(ic).length === 0 ? null
      : { radiusTiles: num(ic['radiusTiles'], 1), holdSec: Math.max(0, num(ic['holdSec'], 0.8)), lineKey: str(ic['lineKey'], 'tattle.intercept_bare') },
    seatDisguiseSec: Math.max(0, num(sd['durationSec'], 0)),
    arrivalSuspicion: typeof ar['suspicionAdd'] === 'number' ? ar['suspicionAdd'] : null,
    marks: ar['marks'] === true, showPath: ui['showPath'] !== false, remainingBar: ui['remainingBar'] !== false,
  };
}

function markedOf(b: O): MarkedDef {
  const e = obj(b['effects']), r = obj(b['recover']), ui = obj(b['ui']);
  return {
    triggerSuspicion: num(b['triggerSuspicion'], 0.6), alsoOnTattleArrival: b['alsoOnTattleArrival'] !== false,
    leadIdleMul: Math.min(1, Math.max(0.3, num(e['leadIdleMul'], 1))), longLookExtraPerDay: Math.max(0, Math.floor(num(e['longLookExtraPerDay'], 0))),
    recoverCalmSec: Math.max(0, num(r['calmSec'], 15)), recoverBelow: num(r['suspicionBelow'], 0.3), maxPerDay: Math.max(0, Math.floor(num(b['maxPerDay'], 2))),
    leadIcon: str(ui['leadIcon'], 'ui/suspect'), hudBadgeKey: str(ui['hudBadgeKey'], 'marked.badge'),
    enterLineKey: strOrNull(ui['enterLineKey']), leaveLineKey: strOrNull(ui['leaveLineKey']), sfxEnter: strOrNull(ui['sfxEnter']),
  };
}

function elevatorRushOf(b: O, tables: Readonly<Record<string, unknown>>): ElevatorRushDef {
  const d = obj(b['departAfterLeaveStart']), m = obj(b['missed']), c = obj(b['caught']), h = obj(b['hud']);
  // T-257: 퇴근 방해 예약분. [임시] 데이터 키 elevatorRush.leaveInterruptSec·leaveInterruptExclude가 없으면 budgetModel 값
  const perBudget = num(obj(obj(tables['ranks'])['budgetModel'])['perLeaveInterruptSec'], 1.7);
  const li = b['leaveInterruptSec'];
  const liObj = typeof li === 'object' && li !== null && !Array.isArray(li) ? obj(li) : null;
  const liDefault = Math.max(0, typeof li === 'number' ? li : liObj ? num(liObj['default'], perBudget) : perBudget);
  const liById: Record<string, number> = {};
  if (liObj) for (const [k, v] of Object.entries(obj(liObj['byId']))) if (typeof v === 'number') liById[k] = Math.max(0, v);
  const ex = b['leaveInterruptExclude'];
  return {
    leaveInterruptSecDefault: liDefault, leaveInterruptSecById: liById,
    leaveInterruptExclude: Array.isArray(ex) ? ex.filter((x): x is string => typeof x === 'string') : ['talk_stop'],
    includePack: d['packSec'] !== false, pathMul: Math.max(1, num(d['pathMul'], 1.35)), extraSec: Math.max(0, num(d['extraSec'], 3)),
    departByRank: Object.fromEntries(Object.entries(obj(b['departByRank'])).map(([k, v]) => {
      const o = obj(v), e: { pathMul?: number; extraSec?: number } = {};
      if (typeof o['pathMul'] === 'number') e.pathMul = Math.max(1, o['pathMul']);
      if (typeof o['extraSec'] === 'number') e.extraSec = Math.max(0, o['extraSec']);
      return [k, e];
    })),
    caughtWaitSec: Math.max(0, num(b['caughtWaitSec'], 0.8)), missedWaitSec: Math.max(0, num(b['missedWaitSec'], 3.5)),
    leadArrivesAtSec: Math.max(0, num(m['leadArrivesAtSec'], 2)), leadTellSec: Math.max(0.4, num(m['leadTellSec'], 0.6)),
    leadTellSfx: str(m['leadTellSfx'], 'sfx_footsteps_1'), missedLineKey: strOrNull(m['lineKey']), noEarlyLeaveBonus: m['noEarlyLeaveBonus'] !== false,
    missedSuspicion: Math.max(0, num(m['suspicionAdd'], 0)), caughtLineKey: strOrNull(c['lineKey']), caughtSfx: str(c['sfx'], 'sfx_elevator_ding'),
    countdownKey: str(h['countdownKey'], 'elevator.countdown'), warnUnderSec: num(h['warnUnderSec'], 5), blinkHz: Math.min(3, Math.max(0.5, num(h['blinkHz'], 2))),
  };
}

function tensionAudioOf(b: O): TensionAudioDef {
  const hb = obj(b['heartbeat']), fs = obj(b['footsteps']);
  const stages = (Array.isArray(hb['stages']) ? hb['stages'] : []).map(obj)
    .map((x) => ({ min: num(x['suspicionMin'], 1), bpm: Math.min(180, Math.max(30, num(x['bpm'], 80))), volume: Math.min(1, Math.max(0, num(x['volume'], 0.4))) }))
    .sort((a, c) => a.min - c.min);
  const vol = (Array.isArray(fs['volumeByPathTiles']) ? fs['volumeByPathTiles'] : [])
    .filter((x): x is [number, number] => Array.isArray(x) && typeof x[0] === 'number' && typeof x[1] === 'number').map((x) => [x[0], x[1]] as const)
    .sort((a, c) => c[0] - a[0]);
  return {
    heartbeat: hb['enabled'] === false || stages.length === 0 ? null : { sfx: str(hb['sfx'], 'sfx_heartbeat'), stages, alsoWhenMarked: hb['alsoWhenMarked'] !== false },
    footsteps: fs['enabled'] === false || Object.keys(fs).length === 0 ? null : {
      sources: strList(fs['sources']), stages: strList(fs['onlyThreatStages']).length ? strList(fs['onlyThreatStages']) : ['approaching', 'turning'],
      offscreenOnly: fs['offscreenOnly'] !== false, sfx: strList(fs['sfx']).length ? strList(fs['sfx']) : ['sfx_footsteps_1'], volumeByPathTiles: vol, pan: fs['panByDirection'] !== false,
    },
  };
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
  if (on(src['combo'], day)) { const d = comboOf(src['combo'], warn); if (d) out.combo = d; }
  if (on(src['backPass'], day)) { const d = backPassOf(src['backPass'], warn); if (d) out.backPass = d; }
  if (on(src['excuse'], day)) { const d = excuseOf(src['excuse'], warn); if (d) out.excuse = d; }
  if (on(src['tattle'], day)) out.tattle = tattleOf(src['tattle']);
  if (on(src['marked'], day)) out.marked = markedOf(src['marked']);
  if (on(src['elevatorRush'], day)) out.elevatorRush = elevatorRushOf(src['elevatorRush'], tables);
  if (on(src['tensionAudio'], day)) out.tensionAudio = tensionAudioOf(src['tensionAudio']);
  return Object.keys(out).length > 0 ? out : undefined;
}
