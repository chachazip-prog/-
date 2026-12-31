/**
 * T-429(REQ-053 ①) 캐릭터 진화 데이터 읽기(렌더링 무관 순수 함수). 표시 전용 — 판 콘텐츠·판정에는 아무것도 넣지 않는다.
 * - rules.characters.evolution(켬/끔·그림 이름 규칙·겹침 위치 표) + ranks[].look.evo(직급별 옷 색·머리 단계·목/손 소품)
 * - 외형 = 지금까지 오른 최고 직급, 능력(perk) = 그날 직급(growthRules, D-180)
 * - 겹침 규칙(art/style-guide.md §29): 머리 = hideHair 밖 모든 포즈, 소품 = gearShow 포즈만(뒷모습 숨김, 왼쪽 = right 반전), 둘 다 headDy만큼 아래로
 */
type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');

export interface EvoLook {
  readonly rankId: string;
  readonly order: number;
  readonly nameKey: string;
  readonly palette: Readonly<Record<string, string>>;
  readonly hair: number;
  readonly neck: string | null;
  readonly hand: string | null;
  readonly promoKey: string | null;
}

export interface EvoDef {
  /** 직급 순 */
  readonly looks: readonly EvoLook[];
  readonly firstDay: Readonly<Record<string, number>>;
  readonly hairFrame: string;
  readonly propFrame: string;
  readonly headDy: Readonly<Record<string, number>>;
  readonly hideHair: readonly string[];
  readonly gearShow: { readonly neck: readonly string[]; readonly hand: readonly string[] };
  readonly seenKey: string;
  readonly catchUpKey: string | null;
  readonly previewRanks: readonly string[];
  readonly noteKey: string;
  readonly promo: { readonly on: boolean; readonly sec: number; readonly lineKey: string };
}

const cache = new WeakMap<object, EvoDef | null>();

/** 켜짐이면 정의, 꺼짐·데이터 없음 = null(지금까지의 look 그대로) */
export function evoOf(tables: Tables): EvoDef | null {
  const rules = obj(tables['rules']);
  const hit = cache.get(rules);
  if (hit !== undefined) return hit;
  const e = obj(obj(rules['characters'])['evolution']);
  let out: EvoDef | null = null;
  if (e['enabled'] === true) {
    const ranks = arr(obj(tables['ranks'])['ranks']).map(obj).sort((a, b) => num(a['order'], 0) - num(b['order'], 0));
    const firstDay: Record<string, number> = {};
    const looks = ranks.map((r, i): EvoLook => {
      const id = str(r['id'], ''), v = obj(obj(r['look'])['evo']);
      firstDay[id] = num(arr(r['dayRange'])[0], 1);
      const palette: Record<string, string> = {};
      for (const [k, c] of Object.entries(obj(v['palette']))) if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) palette[k] = c;
      return {
        rankId: id, order: num(r['order'], i + 1), nameKey: str(r['nameKey'], `rank.${id}.name`), palette, hair: num(v['hair'], 0),
        neck: str(v['neck'], '') || null, hand: str(v['hand'], '') || null, promoKey: str(v['promoKey'], '') || null,
      };
    });
    const ov = obj(e['overlay']), gs = obj(ov['gearShow']), cs = obj(e['charSelect']), pr = obj(e['promo']);
    const dy: Record<string, number> = {};
    for (const [n, px] of Object.entries(obj(ov['headDy']))) dy[n] = num(px, 0);
    if (looks.length) out = {
      looks, firstDay, headDy: dy, hideHair: strs(ov['hideHair']), gearShow: { neck: strs(gs['neck']), hand: strs(gs['hand']) },
      hairFrame: str(e['hairFrame'], 'fx/hair/{v}_h{stage}_{dir}'), propFrame: str(e['propFrame'], 'fx/rank_gear/{id}_{dir}'),
      seenKey: str(e['seenStorage'], 'mt.look.seen'), catchUpKey: e['catchUpCard'] === true ? str(e['catchUpKey'], 'evo.catchup') : null,
      previewRanks: strs(cs['previewRanks']), noteKey: str(cs['noteKey'], 'evo.charsel_note'),
      promo: { on: pr['resultBeforeAfter'] === true, sec: Math.max(0, num(pr['beforeAfterSec'], 1.2)), lineKey: str(pr['lineKey'], 'evo.before_after') },
    };
  }
  cache.set(rules, out);
  return out;
}

/** 일차가 속한 직급의 외형(끝없는 마지막 직급 포함) */
export function evoLookOfDay(def: EvoDef, day: number): EvoLook {
  let out = def.looks[0]!;
  for (const l of def.looks) if (day >= def.firstDay[l.rankId]!) out = l;
  return out;
}
export function evoLookOfRank(def: EvoDef, rankId: string): EvoLook | undefined { return def.looks.find((l) => l.rankId === rankId); }

export interface EvoParts {
  readonly dy: number;
  readonly hair: string | null;
  readonly neck: string | null;
  readonly hand: string | null;
  /** 소품 좌우 반전(왼쪽) */
  readonly flip: boolean;
}

/** 몸 프레임(이름의 '/' 뒤 부분) 위에 겹칠 그림. v = 'm'|'f' */
export function evoParts(def: EvoDef, look: EvoLook, v: string, frame: string): EvoParts {
  // 방향 글자가 없는 포즈(caught·disguise 등)는 정면
  const dir = /_(up|left|right)(?:_|$)/.exec(frame)?.[1] ?? 'down';
  const gear = (slot: 'neck' | 'hand'): string | null => {
    const id = look[slot];
    if (!id || dir === 'up' || !def.gearShow[slot].some((p) => frame === p || frame.startsWith(`${p}_`))) return null;
    return def.propFrame.replace('{id}', id).replace('{dir}', dir === 'left' ? 'right' : dir);
  };
  return {
    dy: def.headDy[frame] ?? 0,
    hair: look.hair > 0 && !def.hideHair.includes(frame) ? def.hairFrame.replace('{v}', v).replace('{stage}', String(look.hair)).replace('{dir}', dir) : null,
    neck: gear('neck'), hand: gear('hand'), flip: dir === 'left',
  };
}
