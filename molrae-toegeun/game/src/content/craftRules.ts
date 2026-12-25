/**
 * T-376(REQ-049) 주섬주섬 데이터(craft.json) → 그날 정의(CraftDayDef). 렌더링 무관, 확률 없음(일차로만 결정).
 * 꺼짐(enabled false·강제 끔·꺼진 날) = null → content.craft 키 자체가 없음(판 콘텐츠·결과 불변).
 * 개발·QA 강제: forceCraft(true|false) 또는 BuildOptions.craft. 프로덕션은 main.ts가 DEBUG_QUERY일 때만 ?craft=로 부름
 */
import type { CraftCls, CraftDayDef, CraftFxType, CraftRecipe } from '../core/day/craft';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');
const FX: readonly CraftFxType[] = ['work_add', 'unlock_next', 'susp_sub', 'tell_add', 'grace', 'score'];

let forced: boolean | null = null;
/** 개발·QA 강제(?craft=1|0, 헤드리스). null = 데이터 */
export function forceCraft(v: boolean | null): void { forced = v; }

export function craftOn(tables: Tables, force: boolean | null | undefined = forced): boolean {
  const c = obj(tables['craft']);
  if (Object.keys(c).length === 0) return false;
  if (force === true || force === false) return force;
  return c['enabled'] === true;
}

export interface CraftDayCtx {
  readonly day: number;
  readonly rankId: string;
  /** 대표님 날(순시·엘리베이터) */
  readonly ceoDay: boolean;
  /** 시나리오 모드(crackdown = 마감 챙기는 날) */
  readonly mode: string;
}

/**
 * 그날 place. placeByDay: [{ days: [from, to], ...place 필드 일부 }]에서 day를 포함하는(양끝 포함) 첫 항목을 덮어씀.
 * 적은 필드만 교체(cls는 A/B 각각, 배열은 통째로). 키가 없거나 맞는 구간이 없으면 place 그대로
 */
function placeOf(c: O, day: number): O {
  const base = obj(c['place']);
  const hit = arr(c['placeByDay']).map(obj).find((e) => {
    const [from, to] = arr(e['days']);
    return typeof from === 'number' && typeof to === 'number' && day >= from && day <= to;
  });
  if (!hit) return base;
  return { ...base, ...hit, cls: { ...obj(base['cls']), ...obj(hit['cls']) } };
}

function placeRules(c: O, day: number, B?: unknown): CraftDayDef['place'] {
  const p = placeOf(c, day), cls = obj((B ? obj(c['place']) : p)['cls']);
  const rng2 = (v: unknown, d: [number, number]): [number, number] => { const a = arr(v); return [num(a[0], d[0]), num(a[1], d[1])]; };
  return {
    clsA: rng2(cls['A'], [0, 1]), clsB: rng2(B ?? cls['B'], [2, 4]),
    minFromSeat: num(p['minFromSeat'], 3), minGap: num(p['minGap'], 3), pairGap: num(p['pairGap'], 4), deskGap: num(p['deskGap'], 2),
    tries: Math.max(1, num(p['tries'], 64)), noCone: strs(p['noCone']), noTiles: strs(p['noTiles']), fallback: typeof p['fallback'] === 'string' ? p['fallback'] : 'other_cls',
  };
}

/**
 * T-418 P1 관찰 일지 배치용 정의: craft.place(placeByDay 병합)의 금지 규칙 그대로, 등급은 B(journal.place.detour) 1칸 고정(cls 덮어쓰기 무시),
 * 없으면 A. 주섬주섬이 꺼진 날도 씀. 시드 'craft:day-{day}-journal'(별도 스트림). T-420(BUG-101): 우회는 자리↔게이트 경로까지 넣어 판정(withGate)
 */
export function journalDef(tables: Tables, day: number, detour: unknown): CraftDayDef {
  const c = obj(tables['craft']), p = placeRules(c, day, detour);
  return { day, mode: 'seed', kit: ['jr'], slots: ['B'], bag: 1, cycle: 1, seedFormat: '', tutPathIdx: [], recipes: [], place: { ...p, fallback: 'other_cls', withGate: true }, fullToastGapSec: 0, endWarnSec: 0, blocked: [], blockedFx: {}, noticeDay: 0 };
}

/** 그날 정의. 꺼진 날이면 null */
export function craftDayOf(tables: Tables, ctx: CraftDayCtx, force?: boolean | null): CraftDayDef | null {
  if (!craftOn(tables, force === undefined ? forced : force)) return null;
  const c = obj(tables['craft']);
  if (strs(c['offModes']).includes(ctx.mode)) return null;
  if (arr(c['offDays']).includes(ctx.day)) return null;
  const tut = obj(c['tut']);
  const fromDay = num(c['fromDay'], 7);
  let mode: 'tut' | 'seed';
  let kit: string[];
  if (ctx.day === num(tut['day'], -1)) { mode = 'tut'; kit = strs(tut['kit']); }
  else if (ctx.day >= fromDay) {
    mode = 'seed';
    const size = obj(c['size']);
    let n = num(size[ctx.rankId], 0);
    if (n <= 0) return null;
    const base = n;
    if (ctx.ceoDay) n -= num(size['ceoDayMinus'], 0);
    const kits = arr(c[`kits${base}`]).map(strs);
    if (kits.length === 0) return null;
    kit = (kits[(ctx.day - 1) % kits.length] ?? []).slice(0, n);
  } else return null;
  if (kit.length === 0) return null;
  const slots = obj(c['slots']);
  const sl = strs(slots[String(kit.length)]).map((s) => (s === 'B' ? 'B' : 'A') as CraftCls);
  const recipes: CraftRecipe[] = arr(c['recipes']).map(obj).flatMap((r) => {
    const ins = strs(r['in']);
    const fx = obj(r['fx']);
    const t = fx['t'] as CraftFxType;
    if (typeof r['id'] !== 'string' || ins.length !== 2 || !FX.includes(t)) return [];
    return [{
      id: r['id'], in: [ins[0]!, ins[1]!] as const,
      fx: { t, v: num(fx['v'], 0), alt: num(fx['alt'], 0), sec: num(fx['sec'], 0), ex: strs(fx['ex']), perReq: num(fx['perReq'], 0), cap: num(fx['cap'], Infinity), once: fx['once'] === true },
    }];
  });
  const use = obj(c['use']);
  const bfx = obj(use['blockedFx']);
  const blockedFx: Partial<Record<CraftFxType, string[]>> = {};
  for (const k of FX) if (bfx[k]) blockedFx[k] = strs(bfx[k]);
  return {
    day: ctx.day, mode, kit, slots: sl.length >= kit.length ? sl : kit.map((_, i) => (i % 2 === 0 ? 'A' : 'B')),
    bag: Math.max(1, num(c['bag'], 4)), cycle: Math.max(1, num(c['cycle'], 12)),
    seedFormat: typeof c['seed'] === 'string' ? c['seed'] : 'day-{day}-craft#a{k}',
    tutPathIdx: arr(tut['pathIdx']).map((x) => num(x, 3)),
    recipes,
    place: placeRules(c, ctx.day),
    fullToastGapSec: num(obj(c['pick'])['fullToastGapSec'], 4),
    endWarnSec: num(use['endWarnSec'], 2),
    blocked: strs(use['blocked']), blockedFx,
    noticeDay: fromDay,
  };
}

/** 그림·소리·문구 키(표시 전용) */
export interface CraftView {
  readonly fxSprite: string;
  readonly sfx: Readonly<Record<string, string>>;
  readonly str: { readonly mat: string; readonly name: string; readonly desc: string; readonly line: string; readonly ph: Readonly<Record<string, Readonly<Record<string, string>>>> };
}

export function craftViewOf(tables: Tables): CraftView {
  const c = obj(tables['craft']);
  const s = obj(c['str']);
  const sfx: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(c['sfx']))) if (typeof v === 'string' && !k.startsWith('_')) sfx[k] = v;
  const ph: Record<string, Record<string, string>> = {};
  for (const [k, v] of Object.entries(obj(s['ph']))) { ph[k] = {}; for (const [a, b] of Object.entries(obj(v))) if (typeof b === 'string') ph[k]![a] = b; }
  const st = (k: string, d: string) => (typeof s[k] === 'string' ? s[k] as string : d);
  return {
    fxSprite: typeof c['fxSprite'] === 'string' ? c['fxSprite'] : 'fx_mat_glint',
    sfx,
    str: { mat: st('mat', 'craft.m.{id}'), name: st('name', 'craft.i.{id}.name'), desc: st('desc', 'craft.i.{id}.desc'), line: st('line', 'craft.i.{id}.line'), ph },
  };
}

/** desc 자리표시자 값(`v*100`·`sec`·`perReq` 식) */
export function craftPhVars(view: CraftView, r: CraftRecipe): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [name, expr] of Object.entries(view.str.ph[r.id] ?? {})) {
    const m = /^(\w+)(?:\*(\d+(?:\.\d+)?))?$/.exec(expr.trim());
    if (!m) continue;
    const base = num((r.fx as unknown as O)[m[1]!], 0);
    out[name] = Math.round(base * (m[2] ? Number(m[2]) : 1) * 100) / 100;
  }
  return out;
}

// ── T-429(REQ-053 ②) 판 전 조합 안내 ──

export interface CraftGuide {
  /** 출근 준비 탭 */
  readonly prep: { readonly autoOpen: boolean; readonly maxRecipes: number; readonly showMats: boolean; readonly footerKey: string; readonly footerFirstN: number };
  /** 판 중 '?' 띠(일시정지 없음) */
  readonly inPlay: { readonly button: boolean; readonly stripSec: number; readonly matTapHint: boolean };
  readonly seenKey: string;
  readonly tutAutoOpen: boolean;
}

/** 켜짐이면 정의(craft.guide), 아니면 null */
export function craftGuideOf(tables: Tables): CraftGuide | null {
  const g = obj(obj(tables['craft'])['guide']);
  if (g['enabled'] !== true) return null;
  const p = obj(g['prep']), i = obj(g['inPlay']);
  return {
    prep: {
      autoOpen: p['autoOpen'] === 'new_recipe', maxRecipes: num(p['maxRecipes'], 4), showMats: p['showMats'] !== false,
      footerKey: typeof p['footerKey'] === 'string' ? p['footerKey'] : 'craft.guide.foot', footerFirstN: num(p['footerFirstN'], 3),
    },
    inPlay: { button: i['button'] === true, stripSec: num(i['stripSec'], 3), matTapHint: i['matTapHint'] === true },
    seenKey: typeof g['seenStorage'] === 'string' ? g['seenStorage'] : 'mt.craft.seen',
    tutAutoOpen: obj(g['tutDay'])['autoOpen'] === true,
  };
}

/** 그날 재료(배치와 같은 정의)로 만들 수 있는 레시피 */
export function craftableToday(def: CraftDayDef): readonly CraftRecipe[] {
  return def.recipes.filter((r) => r.in.every((m) => def.kit.includes(m)));
}
