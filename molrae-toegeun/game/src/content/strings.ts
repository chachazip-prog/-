/**
 * 문자열 조회(strings.ko.json). 화면 문구는 반드시 키로 참조한다(T-132: 기획이 문구·키 수정 중).
 * - 값이 배열이면 변형 대사: variant 인덱스로 고름(표시용, 보상과 무관). 기본 0
 * - {name} {n} {total} {time} {rank} {weekday} 치환
 * - 없는 키는 키 자체를 돌려주고 개발 빌드에서 한 번 경고
 */
import { tapMoveOf } from '../core/tapMove';

export interface StringsTable {
  readonly strings: Readonly<Record<string, string | readonly string[]>>;
  readonly uiIcons?: Readonly<Record<string, string>>;
}

export type Vars = Readonly<Record<string, string | number>>;

export class Strings {
  private readonly warned = new Set<string>();
  /**
   * @param keyVars T-175 키별 기본 변수(copyRules.dataPlaceholders: 데이터 수치 {mult}·{sec}·{max}). 호출 측 vars가 우선
   */
  constructor(private readonly table: StringsTable | undefined, private readonly onMissing?: (key: string) => void, private readonly keyVars: Readonly<Record<string, Vars>> = {}) {}

  has(key: string): boolean { return !!this.table?.strings[key]; }

  /** 배열 변형 개수(없으면 1) */
  variants(key: string): number {
    const v = this.table?.strings[key];
    return Array.isArray(v) ? v.length : 1;
  }

  t(key: string, vars?: Vars, variant = 0): string {
    const raw = this.table?.strings[key];
    let s: string;
    if (raw === undefined) {
      if (!this.warned.has(key)) { this.warned.add(key); this.onMissing?.(key); }
      s = key;
    } else if (typeof raw === 'string') s = raw;
    else s = raw.length > 0 ? raw[((variant % raw.length) + raw.length) % raw.length]! : key;
    const kv = this.keyVars[key];
    const all = kv ? { ...kv, ...(vars ?? {}) } : vars;
    if (all) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (all[k] !== undefined ? String(all[k]) : m));
    return s;
  }

  icon(key: string): string | undefined { return this.table?.uiIcons?.[key]; }
}

/**
 * strings.ko 테이블 + v3 테이블(missions·layout)의 stringsKo(병합 대기 문구, D-082). 같은 키는 strings.ko.json이 우선.
 * 빌드에서는 vite 플러그인이 stringsKo를 strings.ko.json으로 옮기고 원래 자리에서 지우므로(용량) 이 함수는 개발·헤드리스용 보조이자 안전망이다.
 */
const mergedCache = new WeakMap<object, StringsTable>();
const tapCache = new WeakMap<object, StringsTable>();

/**
 * T-428 탭 이동이 켜지면 패드를 말하는 문구 키의 값을 탭 문구로 바꿔 끼움(rules.input.tapMove.stringSwap).
 * 표에 없는 튜토리얼도 같은 이름의 새 문구(tutorial.X → tap.X)가 있으면 그 문구를 씀(예: tut_cover)
 */
function withTapStrings(t: StringsTable, swap: Readonly<Record<string, string>>): StringsTable {
  const s: Record<string, string | readonly string[]> = { ...t.strings };
  for (const k of Object.keys(t.strings)) { const v = k.startsWith('tutorial.') ? t.strings[k.replace('tutorial.', 'tap.')] : undefined; if (v) s[k] = v; }
  for (const [a, b] of Object.entries(swap)) { const v = t.strings[b]; if (v) s[a] = v; }
  return { ...t, strings: s };
}
export function mergedStrings(tables: Readonly<Record<string, unknown>>): StringsTable {
  const base = (tables['strings.ko'] ?? { strings: {} }) as StringsTable;
  const tm = tapMoveOf((tables['rules'] as { input?: { tapMove?: unknown } } | undefined)?.input?.tapMove);
  if (tm) {
    let v = tapCache.get(base);
    if (!v) tapCache.set(base, v = withTapStrings(mergedBase(tables, base), tm.stringSwap));
    return v;
  }
  return mergedBase(tables, base);
}

function mergedBase(tables: Readonly<Record<string, unknown>>, base: StringsTable): StringsTable {
  const hit = mergedCache.get(base);
  if (hit) return hit;
  const extra: Record<string, string | readonly string[]> = {};
  for (const t of ['missions', 'layout']) {
    const sk = (tables[t] as { stringsKo?: Record<string, unknown> } | undefined)?.stringsKo;
    if (sk) for (const [k, v] of Object.entries(sk)) if (!k.startsWith('_') && (typeof v === 'string' || Array.isArray(v))) extra[k] = v as string | readonly string[];
  }
  const out: StringsTable = { ...base, strings: { ...extra, ...base.strings } };
  mergedCache.set(base, out);
  return out;
}

/** 숫자 표기: 끝의 0을 지운 10진수(1.5, 15, 8) */
export function fmtDataNumber(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

/**
 * T-175 데이터 경로 읽기: 'items.items[id=mission_boost].effect.mul' · 'rules.helper.effects.distract_lead.durationSec'.
 * 첫 마디 = 테이블 이름, [k=v] = 배열에서 k가 v인 항목. 없으면 undefined
 */
export function readDataPath(tables: Readonly<Record<string, unknown>>, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = tables[parts[0] ?? ''];
  for (const part of parts.slice(1)) {
    const m = /^(\w+)\[(\w+)=([^\]]+)\]$/.exec(part);
    if (m) {
      const arr = (cur as Record<string, unknown> | undefined)?.[m[1]!];
      cur = Array.isArray(arr) ? arr.find((x) => x && typeof x === 'object' && String((x as Record<string, unknown>)[m[2]!]) === m[3]) : undefined;
    } else cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined;
    if (cur === undefined) return undefined;
  }
  return cur;
}

/** strings.ko.json copyRules.dataPlaceholders.keys → 키별 기본 변수(숫자만) */
export function dataPlaceholderVars(tables: Readonly<Record<string, unknown>>): Record<string, Record<string, string>> {
  const cr = ((tables['strings.ko'] as { copyRules?: { dataPlaceholders?: { keys?: Record<string, Record<string, string>> } } } | undefined)?.copyRules?.dataPlaceholders?.keys) ?? {};
  const out: Record<string, Record<string, string>> = {};
  for (const [key, map] of Object.entries(cr)) {
    if (key.startsWith('_') || !map || typeof map !== 'object') continue;
    for (const [ph, path] of Object.entries(map)) {
      const name = /^\{(\w+)\}$/.exec(ph)?.[1];
      const v = typeof path === 'string' ? readDataPath(tables, path) : undefined;
      if (name && typeof v === 'number') (out[key] ??= {})[name] = fmtDataNumber(v);
    }
  }
  return out;
}

/** copyRules.supersededKeys.keys: 옛 문구 키 → 대체 키(null = 표시 안 함). rules.leaderboard가 켜졌을 때 씀 */
export function supersededKeys(tables: Readonly<Record<string, unknown>>): Record<string, string | null> {
  const k = ((tables['strings.ko'] as { copyRules?: { supersededKeys?: { keys?: Record<string, unknown> } } } | undefined)?.copyRules?.supersededKeys?.keys) ?? {};
  const out: Record<string, string | null> = {};
  for (const [a, b] of Object.entries(k)) if (!a.startsWith('_')) out[a] = typeof b === 'string' ? b : null;
  return out;
}
