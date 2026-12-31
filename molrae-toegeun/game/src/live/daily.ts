/**
 * T-271(REQ-040 1단계, D-206·D-207) ②감사 주간 + ⑤오늘의 상사 성격 — 순수 함수(렌더링·통신 없음, QA 헤드리스 재사용).
 * 데이터: game/data/live.json `dailyVariants`(기획 소유). 사양: design/server-tension-spec.md §1.
 *
 * - 서버는 '오늘의 변형 id'(audit·bossMood)만 내려준다. 수치는 전부 이 데이터에서 읽고, 모르는 id는 none 처리.
 * - 켜지는 조건 = server.enabled(cloud on) && social.enabled && live.enabled && dailyVariants.enabled (+ audit/bossMood 각각 enabled).
 * - 적용 순서(_knobsNote): 직급 보간값 → 감사 → 상사 성격 → 손잡이별 1개 범위(min~max)로 자름 → combined 범위로 자름 → clampTo로 자름.
 * - 공정성 불변(코드 수준 보장): 전조는 늘리기만 하고 rules.tell.minSec(0.4초) 아래로 내려가지 않음, 페이크는 min(capChance, rules.fake.absoluteCapProb) 이하,
 *   연속 보기는 capChance 이하, 보기 시간은 팀장 직급별 lookSecRange 전체 범위 안.
 */

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' && v !== '' ? v : d);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** 부동소수 잡음 제거(0.1 + 0.2 같은 값이 판 서명에 섞이지 않게) */
const r4 = (v: number): number => Math.round(v * 10000) / 10000;

export const KNOB_IDS = ['idleMul', 'lookSecAdd', 'tellSecAdd', 'fakeChanceAdd', 'doubleLookChanceAdd', 'longLookExtra', 'roamingExtra'] as const;
export type KnobId = typeof KNOB_IDS[number];
export type Ops = Partial<Record<KnobId, number>>;

export interface Knob {
  readonly op: 'mul' | 'add';
  readonly min: number;
  readonly max: number;
  readonly combinedMin?: number;
  readonly combinedMax?: number;
  /** 결과 하한(길게 보기 횟수 0) */
  readonly floor?: number;
  readonly clampTo?: string;
  readonly excludeRanks: readonly string[];
}

export type VariantKind = 'normal' | 'easy' | 'hard';

export interface VariantDef {
  readonly id: string;
  readonly kind: VariantKind;
  readonly weight: number;
  readonly nameKey?: string;
  readonly lineKey?: string;
  readonly icon?: string;
  readonly ops: Ops;
}

export interface LiveDailyConfig {
  /** 모든 상위 스위치가 켜졌는가(서버 연결 성공 여부와 무관 — 그건 받은 id 유무로 판단) */
  readonly on: boolean;
  readonly auditOn: boolean;
  readonly moodOn: boolean;
  readonly appliesFromDay: number;
  readonly actor: string;
  readonly knobs: Readonly<Partial<Record<KnobId, Knob>>>;
  readonly auditVariants: readonly VariantDef[];
  readonly moodPool: readonly VariantDef[];
  readonly titleKey: string;
  readonly noneKey: string;
}

function variantOf(v: unknown): VariantDef | null {
  const o = obj(v);
  const id = o['id'];
  if (typeof id !== 'string' || !/^[a-z][a-z0-9_]{0,31}$/.test(id)) return null;
  const kind: VariantKind = o['kind'] === 'easy' || o['kind'] === 'hard' ? o['kind'] : 'normal';
  const ops: Ops = {};
  for (const k of KNOB_IDS) { const x = obj(o['ops'])[k]; if (fin(x)) ops[k] = x; }
  return {
    id, kind, weight: fin(o['weight']) && o['weight'] > 0 ? o['weight'] : 1, ops,
    ...(typeof o['nameKey'] === 'string' ? { nameKey: o['nameKey'] } : {}),
    ...(typeof o['lineKey'] === 'string' ? { lineKey: o['lineKey'] } : {}),
    ...(typeof o['icon'] === 'string' ? { icon: o['icon'] } : {}),
  };
}

function knobOf(v: unknown): Knob | null {
  const o = obj(v);
  if ((o['op'] !== 'mul' && o['op'] !== 'add') || !fin(o['min']) || !fin(o['max']) || o['min'] > o['max']) return null;
  return {
    op: o['op'], min: o['min'], max: o['max'],
    ...(fin(o['combinedMin']) ? { combinedMin: o['combinedMin'] } : {}),
    ...(fin(o['combinedMax']) ? { combinedMax: o['combinedMax'] } : {}),
    ...(fin(o['floor']) ? { floor: o['floor'] } : {}),
    ...(typeof o['clampTo'] === 'string' ? { clampTo: o['clampTo'] } : {}),
    excludeRanks: arr(o['excludeRanks']).filter((x): x is string => typeof x === 'string'),
  };
}

/** cloudOn = cloud().on(server.enabled && 주소). 데이터가 없거나 꺼져 있으면 on false(= 기본 난이도) */
export function liveDailyConfig(tables: Readonly<Record<string, unknown>>, cloudOn: boolean): LiveDailyConfig {
  const live = obj(tables['live']);
  const dv = obj(live['dailyVariants']);
  const on = cloudOn && obj(tables['social'])['enabled'] === true && live['enabled'] === true && dv['enabled'] === true;
  const audit = obj(dv['audit']), mood = obj(dv['bossMood']);
  const knobs: Partial<Record<KnobId, Knob>> = {};
  for (const k of KNOB_IDS) { const kb = knobOf(obj(dv['knobs'])[k]); if (kb) knobs[k] = kb; }
  const display = obj(dv['display']);
  return {
    on,
    auditOn: on && audit['enabled'] === true,
    moodOn: on && mood['enabled'] === true,
    appliesFromDay: fin(dv['appliesFromDay']) ? dv['appliesFromDay'] : 6,
    actor: str(obj(dv['scope'])['actor'], 'team_lead'),
    knobs,
    auditVariants: arr(audit['variants']).map(variantOf).filter((x): x is VariantDef => !!x),
    moodPool: arr(mood['pool']).map(variantOf).filter((x): x is VariantDef => !!x),
    titleKey: str(display['titleKey'], 'live.today_title'),
    noneKey: str(display['noneKey'], 'live.today_none'),
  };
}

/** 서버가 내려준 오늘 값 */
export interface DailyIds { readonly date: string; readonly audit: string; readonly bossMood: string }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[a-z][a-z0-9_]{0,31}$/;

/** /v1/config 응답의 daily 블록(또는 기기 Storage 값) 모양 검사. 틀리면 null */
export function parseDailyIds(v: unknown): DailyIds | null {
  const o = obj(v);
  const date = o['date'], audit = o['audit'], mood = o['bossMood'];
  if (typeof date !== 'string' || !DATE_RE.test(date)) return null;
  if (typeof audit !== 'string' || !ID_RE.test(audit) || typeof mood !== 'string' || !ID_RE.test(mood)) return null;
  return { date, audit, bossMood: mood };
}

/** 판 하나에 고정되는 변형(판 시작 때 1회 계산, lockAt run_start) */
export interface DailyVariant {
  /** 캐시 키(같은 id 조합 = 같은 판 콘텐츠) */
  readonly key: string;
  readonly audit: VariantDef | null;
  readonly mood: VariantDef | null;
  /** 손잡이별 합산·자름 후 값. 없는 손잡이 = 영향 없음 */
  readonly ops: Readonly<Ops>;
  readonly appliesFromDay: number;
  readonly actor: string;
  readonly knobs: Readonly<Partial<Record<KnobId, Knob>>>;
  /** 수치 영향이 하나도 없음(평소 날 + 평소 팀장님) */
  readonly neutral: boolean;
}

const NEUTRAL: Readonly<Record<'mul' | 'add', number>> = { mul: 1, add: 0 };

/**
 * id → 변형. 모르는 id·꺼진 하위 기능 = none. 감사·성격 둘 다 없으면 null(표시할 것도 없음).
 * 1개 변형 값은 [min, max]로, 합친 값은 [combinedMin, combinedMax]로 자른다.
 */
export function resolveDaily(cfg: LiveDailyConfig, ids: DailyIds): DailyVariant | null {
  if (!cfg.on) return null;
  const a = cfg.auditOn ? cfg.auditVariants.find((v) => v.id === ids.audit) ?? null : null;
  const audit = a && a.id !== 'none' ? a : null;
  const mood = cfg.moodOn ? cfg.moodPool.find((v) => v.id === ids.bossMood) ?? null : null;
  if (!audit && !mood) return null;
  const ops: Ops = {};
  let neutral = true;
  for (const k of KNOB_IDS) {
    const kb = cfg.knobs[k];
    if (!kb) continue; // 정의 없는 손잡이는 쓰지 않음(안전)
    let v = NEUTRAL[kb.op];
    let used = false;
    for (const src of [audit, mood]) {
      const x = src?.ops[k];
      if (x === undefined) continue;
      used = true;
      const one = clamp(x, kb.min, kb.max);
      v = kb.op === 'mul' ? v * one : v + one;
    }
    if (!used) continue;
    v = clamp(v, kb.combinedMin ?? -Infinity, kb.combinedMax ?? Infinity);
    // 합산 범위가 없는 손잡이도 '변형 1개 범위'의 바깥 방향 끝은 넘지 않게(전조 0~+0.1처럼 한쪽 방향만 허용된 손잡이 보호)
    if (kb.op === 'add' && kb.min >= 0) v = Math.max(0, v);
    if (kb.op === 'add' && kb.max <= 0) v = Math.min(0, v);
    v = r4(v);
    if (v !== NEUTRAL[kb.op]) { ops[k] = v; neutral = false; }
  }
  return {
    key: `${audit?.id ?? 'none'}+${mood?.id ?? 'none'}`, audit, mood, ops,
    appliesFromDay: cfg.appliesFromDay, actor: cfg.actor, knobs: cfg.knobs, neutral,
  };
}

/** 이 일차·이 판에 변형을 적용하는가. 1~5일(인턴 주간)·대표님 날·팀장이 없는 날은 기본 난이도 */
export function variantAppliesTo(dv: DailyVariant | null | undefined, day: number, ceoDay: boolean, castHasLead: boolean): dv is DailyVariant {
  return !!dv && !dv.neutral && day >= dv.appliesFromDay && !ceoDay && castHasLead;
}

/** 팀장 직급별 lookSecRange 전체 최소~최대(clampTo rankEnvelope). 기본 sim + 모든 직급 start/end */
export function lookEnvelope(actorRaw: O): readonly [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  const take = (v: unknown) => {
    const a = arr(v);
    if (a.length === 2 && fin(a[0]) && fin(a[1])) { lo = Math.min(lo, a[0], a[1]); hi = Math.max(hi, a[0], a[1]); }
  };
  take(obj(actorRaw['sim'])['lookSecRange']);
  for (const rs of Object.values(obj(actorRaw['rankScaling']))) for (const side of ['start', 'end']) take(obj(obj(rs)[side])['sim.lookSecRange']);
  return lo <= hi ? [lo, hi] : null;
}

export interface LeadApplyCtx {
  readonly rankId: string;
  /** rules.tell.minSec(전조 최소, 0.4초) */
  readonly tellMinSec: number;
  /** rules.fake.absoluteCapProb(페이크 전역 상한, 0.35) */
  readonly fakeAbsoluteCap: number;
  /** lookEnvelope(직급 보간 전 원본 액터) */
  readonly lookEnv: readonly [number, number] | null;
}

const range2 = (v: unknown): [number, number] | null => {
  const a = arr(v);
  return a.length === 2 && fin(a[0]) && fin(a[1]) ? [a[0], a[1]] : null;
};

/**
 * 전조 최소 보장(코드 수준 클램프): 변형 뒤 전조 범위는 원래 값보다 짧지 않고, 최소 tellMinSec 이상.
 * QA·검사기가 따로 불러 확인할 수 있게 공개한다.
 */
export function clampTellRange(orig: readonly [number, number], add: number, tellMinSec: number): [number, number] {
  const a = Math.max(0, add);
  return [r4(Math.max(orig[0] + a, orig[0], tellMinSec)), r4(Math.max(orig[1] + a, orig[1], tellMinSec))];
}

/**
 * 직급 보간이 끝난 팀장 액터 사본에 변형을 적용한 새 객체(원본 불변).
 * sim.idleSecRange·lookSecRange·tellSecRange·fake.chance·doubleLook.chance·longLook.perDayByRank[직급]만 바꾼다.
 */
export function applyLeadVariant(actor: O, dv: DailyVariant, ctx: LeadApplyCtx): O {
  const sim0 = obj(actor['sim']);
  const sim: O = { ...sim0 };
  const ops = dv.ops;
  const ex = (k: KnobId) => dv.knobs[k]?.excludeRanks.includes(ctx.rankId) === true;
  if (ops.idleMul !== undefined && !ex('idleMul')) {
    const r = range2(sim0['idleSecRange']);
    if (r) sim['idleSecRange'] = [r4(r[0] * ops.idleMul), r4(r[1] * ops.idleMul)];
  }
  if (ops.lookSecAdd !== undefined && !ex('lookSecAdd')) {
    const r = range2(sim0['lookSecRange']);
    if (r) {
      const env = dv.knobs.lookSecAdd?.clampTo === 'rankEnvelope' && ctx.lookEnv ? ctx.lookEnv : [0, Infinity] as const;
      const lo = r4(clamp(r[0] + ops.lookSecAdd, env[0], env[1])), hi = r4(clamp(r[1] + ops.lookSecAdd, env[0], env[1]));
      sim['lookSecRange'] = [Math.min(lo, hi), Math.max(lo, hi)];
    }
  }
  {
    // 전조: 늘리기만. 변형이 전조를 건드리지 않아도 최소 보장은 그대로(원래 값이 이미 최소 이상이면 변화 없음)
    const r = range2(sim0['tellSecRange']);
    const add = ops.tellSecAdd !== undefined && !ex('tellSecAdd') ? ops.tellSecAdd : 0;
    if (r && add > 0) sim['tellSecRange'] = clampTellRange(r, add, ctx.tellMinSec);
  }
  if (ops.fakeChanceAdd !== undefined && !ex('fakeChanceAdd')) {
    const f = obj(sim0['fake']);
    if (fin(f['chance']) && f['type'] !== 'recheck') {
      const cap = Math.min(fin(f['capChance']) ? f['capChance'] : 1, ctx.fakeAbsoluteCap);
      sim['fake'] = { ...f, chance: r4(clamp(f['chance'] + ops.fakeChanceAdd, 0, Math.max(0, cap))) };
    }
  }
  if (ops.doubleLookChanceAdd !== undefined && !ex('doubleLookChanceAdd')) {
    const d = obj(sim0['doubleLook']);
    if (fin(d['chance'])) {
      const cap = fin(d['capChance']) ? d['capChance'] : 1;
      sim['doubleLook'] = { ...d, chance: r4(clamp(d['chance'] + ops.doubleLookChanceAdd, 0, Math.max(0, cap))) };
    }
  }
  if (ops.longLookExtra !== undefined && !ex('longLookExtra')) {
    const ll = obj(sim0['longLook']);
    const per = obj(ll['perDayByRank']);
    const n = per[ctx.rankId];
    if (fin(n)) {
      const floor = dv.knobs.longLookExtra?.floor ?? 0;
      sim['longLook'] = { ...ll, perDayByRank: { ...per, [ctx.rankId]: Math.max(floor, Math.round(n + ops.longLookExtra)) } };
    }
  }
  return { ...actor, sim };
}

/** 팀장 순회 횟수(layout.leadRoaming.byRank[직급].countRange)에 roamingExtra를 더한 사본. 제외 직급(사원)·값 없음이면 그대로 */
export function applyRoamingVariant(leadRoaming: O, dv: DailyVariant, rankId: string): O {
  const extra = dv.ops.roamingExtra;
  if (extra === undefined || extra <= 0 || dv.knobs.roamingExtra?.excludeRanks.includes(rankId)) return leadRoaming;
  const byRank = obj(leadRoaming['byRank']);
  const b = obj(byRank[rankId]);
  const cr = range2(b['countRange']);
  if (!cr) return leadRoaming;
  const n = Math.round(extra);
  return { ...leadRoaming, byRank: { ...byRank, [rankId]: { ...b, countRange: [cr[0] + n, cr[1] + n] } } };
}

/** 이 변형이 순회를 바꾸는가(같은 직급에서) */
export function roamingChanges(dv: DailyVariant, rankId: string): boolean {
  const e = dv.ops.roamingExtra;
  return e !== undefined && e > 0 && dv.knobs.roamingExtra?.excludeRanks.includes(rankId) !== true;
}
