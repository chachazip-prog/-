/**
 * T-312 스테이지 인트로·결과 연출(REQ-043, D-218·D-219, design/stage-cinematics-spec.md, data/cinematics.json) — 렌더링 무관 순수 TS.
 * - 조건 평가(when: fun 조건 문법 eq·in·gte·lte), 위에서부터 첫 일치 그룹 → 그룹 안 fmix32(fnv1a32('cine-{slot}-{day}')) % 개수
 * - 같은 그룹 연속 금지(noRepeatPrevDay): 그 그룹이 직전에 쓰인 날(인트로 = 그 그룹이 다시 뽑히는 가장 가까운 앞날, 결과 = 전날)의 변형과 같으면 +1
 * - 재생 판 결정: 전체(처음 본 변형) / 짧게(마지막 card 컷만 shortSec) / 끄기(제목 카드 글자만 OFF_SEC)
 * 판정·시계와 무관(연출 중 시계·의심·입력 판정 없음).
 */
import { fmix32, fnv1a32 } from './gender';

type O = Record<string, unknown>;
type Tables = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): O => (isObj(v) ? v : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);

/** 설정 '끄기' 때 제목 카드 글자만(사양 §1) */
export const OFF_SEC = 0.8;
/** 확대 상한·볼륨 상한(사양 §0: 흔들림·번쩍임 없음, 확대 ≤ 1.1, 볼륨 ≤ 0.6) */
export const MAX_ZOOM = 1.1;
export const MAX_VOLUME = 0.6;

export type CineSlot = 'intro' | 'outro';
export type CineSetting = 'full' | 'short' | 'off';
export type CineScene = 'floor_lobby' | 'floor_seat' | 'street' | 'transit' | 'card';

export interface CineCond { readonly stat: string; readonly eq?: unknown; readonly in?: readonly unknown[]; readonly gte?: number; readonly lte?: number }
export interface CineActor { readonly sprite: string; readonly anim: string; readonly from: readonly [number, number]; readonly to?: readonly [number, number] }
export interface CineCut {
  readonly atSec: number;
  readonly durSec: number;
  readonly scene: CineScene;
  readonly camera?: { readonly focus: string; readonly zoom?: number; readonly panSec?: number };
  readonly actors: readonly CineActor[];
  readonly lineKey?: string;
  readonly sfx?: string;
  readonly volume?: number;
  readonly prop?: string;
  /** v3(T-343): 장면 색조(거리·교통 = 하늘색, 층 = 덮개) */
  readonly tone?: CineTone;
  /** v3: 소품 움직임(prop 필요) */
  readonly propFx?: CinePropFx;
  /** v3: 배우 머리 위 표시(기존 프레임·애니, hz ≤ 2) */
  readonly marks?: readonly CineMark[];
  /** v3: 보드 겹침(card 컷 = 보드 판, 짧은 판 still 컷 = 장면 위 보드). off = 보드만 한 번에(팝·찍기 없음) */
  readonly board?: 'card' | 'over' | 'off';
}
export type CineTone = 'day' | 'sunset' | 'night';
export type CinePropFx = 'drop' | 'bob' | 'slide';
export interface CineMark { readonly f: string; readonly on: number; readonly at: number; readonly hz: number }
export interface CineVariant {
  readonly id: string;
  /** intro·outro 합친 순번(본 적 있음 비트) */
  readonly bit: number;
  readonly slot: CineSlot;
  readonly when: readonly CineCond[];
  readonly group: string;
  readonly fullSec: number;
  readonly cuts: readonly CineCut[];
  /** v3: 짧은 판에 쓸 컷 순번(card 아님). 없으면 v2 짧은 판(card 글자) */
  readonly still?: number;
}
export interface CineDef {
  readonly enabled: boolean;
  readonly ignoreFirstSec: number;
  readonly storageKey: string;
  readonly shortSec: number;
  readonly noRepeatPrevDay: boolean;
  readonly settingDefault: CineSetting;
  readonly seedFormat: string;
  readonly intro: readonly CineVariant[];
  readonly outro: readonly CineVariant[];
  /** v3 짧은 판·끄기 길이(goalBoard.shortSec·offSec, 없으면 shortSec·OFF_SEC) */
  /** T-438: 평소 날 요일 컷을 인트로에 쓰는가(지도 프롤로그가 켜져 있을 때만 봄, 기본 true) */
  readonly introWeekday: boolean;
  readonly boardSec: { readonly intro: number; readonly outro: number; readonly off: number } | null;
}

const TONES: readonly string[] = ['day', 'sunset', 'night'];
const PFX: readonly string[] = ['drop', 'bob', 'slide'];
/** 깜빡임 상한(광과민, 사양 §1) */
export const MAX_MARK_HZ = 2;

const SCENES: readonly string[] = ['floor_lobby', 'floor_seat', 'street', 'transit', 'card'];
const pair = (v: unknown): [number, number] => { const a = arr(v); return [num(a[0], 0), num(a[1], 0)]; };

/** 컷 길이 합(빌드에서 생략된 fullSec·atSec의 기본값) */
const cutsEnd = (v: O): number => arr(v['cuts']).reduce<number>((t, c) => t + Math.max(0, num(obj(c)['durSec'], 1)), 0);

function parseVariants(raw: unknown, slot: CineSlot, bit0: number): CineVariant[] {
  return arr(raw).map(obj).filter((v) => typeof v['id'] === 'string' && Array.isArray(v['cuts'])).map((v, i) => ({
    id: v['id'] as string, bit: bit0 + i, slot,
    when: arr(v['when']).map(obj).filter((c) => typeof c['stat'] === 'string') as unknown as CineCond[],
    group: str(v['group'], v['id'] as string),
    fullSec: num(v['fullSec'], Math.round(cutsEnd(v) * 1000) / 1000),
    ...(typeof v['still'] === 'number' ? { still: v['still'] } : {}),
    cuts: arr(v['cuts']).map(obj).map((c, ci, all) => {
      const cam = obj(c['camera']);
      // atSec 생략 시 앞 컷 durSec 누적(빌드 축소용, 값이 있으면 그대로)
      let at0 = 0;
      for (let k = 0; k < ci; k++) at0 += Math.max(0, num(all[k]!['durSec'], 1));
      return {
        atSec: num(c['atSec'], Math.round(at0 * 1000) / 1000), durSec: Math.max(0, num(c['durSec'], 1)),
        scene: (SCENES.includes(c['scene'] as string) ? c['scene'] : 'card') as CineScene,
        ...(typeof cam['focus'] === 'string' ? { camera: { focus: cam['focus'], ...(typeof cam['zoom'] === 'number' ? { zoom: Math.min(MAX_ZOOM, Math.max(1, cam['zoom'])) } : {}), ...(typeof cam['panSec'] === 'number' ? { panSec: cam['panSec'] } : {}) } } : {}),
        actors: arr(c['actors']).map(obj).filter((a) => typeof a['sprite'] === 'string').map((a) => ({
          sprite: a['sprite'] as string, anim: str(a['anim'], 'idle_down'), from: pair(a['from']), ...(Array.isArray(a['to']) ? { to: pair(a['to']) } : {}),
        })),
        ...(typeof c['lineKey'] === 'string' ? { lineKey: c['lineKey'] } : {}),
        ...(typeof c['sfx'] === 'string' ? { sfx: c['sfx'] } : {}),
        ...(typeof c['volume'] === 'number' ? { volume: Math.min(MAX_VOLUME, Math.max(0, c['volume'])) } : {}),
        ...(typeof c['prop'] === 'string' ? { prop: c['prop'] } : {}),
        ...(TONES.includes(c['tone'] as string) ? { tone: c['tone'] as CineTone } : {}),
        ...(PFX.includes(c['propFx'] as string) ? { propFx: c['propFx'] as CinePropFx } : {}),
        ...(Array.isArray(c['marks']) ? { marks: arr(c['marks']).map(obj).filter((m) => typeof m['f'] === 'string').map((m) => ({
          f: m['f'] as string, on: Math.max(0, Math.floor(num(m['on'], 0))), at: Math.max(0, num(m['at'], 0)), hz: Math.min(MAX_MARK_HZ, Math.max(0, num(m['hz'], 0))),
        })) } : {}),
      };
    }).sort((a, b) => a.atSec - b.atSec),
  }));
}

let forced: boolean | null = null;
/** 개발·QA 강제 켬(로컬 mock ?cine=1, 헤드리스). null = 데이터 */
export function forceCinematics(v: boolean | null): void { forced = v; }

const parsed = new WeakMap<object, CineDef | null>();
export function cinematicsOf(tables: Tables): CineDef | null {
  const raw = tables['cinematics'];
  if (!isObj(raw)) return null;
  if (!parsed.has(raw)) {
    const fat = obj(raw['fatigue']);
    const intro = parseVariants(raw['intro'], 'intro', 0);
    const sd = fat['settingDefault'];
    const gb = obj(raw['goalBoard']), gs = obj(gb['shortSec']);
    parsed.set(raw, {
      enabled: raw['enabled'] === true,
      introWeekday: raw['introWeekday'] !== false,
      ignoreFirstSec: num(obj(raw['skip'])['ignoreFirstSec'], 0.2),
      storageKey: str(fat['storageKey'], 'cine.seen'),
      shortSec: num(fat['shortSec'], 1.2),
      noRepeatPrevDay: fat['noRepeatPrevDay'] !== false,
      settingDefault: sd === 'short' || sd === 'off' ? sd : 'full',
      seedFormat: str(obj(raw['pick'])['seedFormat'], 'cine-{slot}-{day}'),
      intro,
      outro: parseVariants(raw['outro'], 'outro', intro.length),
      boardSec: gb['enabled'] === true ? { intro: num(gs['intro'], 1.4), outro: num(gs['outro'], 1.5), off: num(gb['offSec'], OFF_SEC) } : null,
    });
  }
  const d = parsed.get(raw)!;
  return d && (forced ?? d.enabled) ? d : null;
}

export type CineFacts = Readonly<Record<string, string | number | boolean | null>>;

export function condOk(f: CineFacts, c: CineCond): boolean {
  const v = f[c.stat];
  if (v === undefined || v === null) return false;
  if (c.in && !c.in.includes(v)) return false;
  if (c.eq !== undefined && c.eq !== v) return false;
  if (c.gte !== undefined && !(typeof v === 'number' && v >= c.gte)) return false;
  if (c.lte !== undefined && !(typeof v === 'number' && v <= c.lte)) return false;
  return true;
}

/** 첫 일치 그룹의 변형 목록(없으면 빈 배열) */
export function groupFor(list: readonly CineVariant[], f: CineFacts): CineVariant[] {
  const first = list.find((v) => v.when.every((c) => condOk(f, c)));
  return first ? list.filter((v) => v.group === first.group) : [];
}

function rawIndex(def: CineDef, slot: CineSlot, day: number, n: number): number {
  return fmix32(fnv1a32(def.seedFormat.replace('{slot}', slot).replace('{day}', String(day)))) % n;
}

/**
 * 변형 고르기(결정론). factsOf(d) = 그날 사실(인트로는 일차만으로 정해짐. 결과 슬롯은 앞날도 같은 결과 사실로 본다 → 모든 사용자 같은 변형).
 * 같은 그룹 연속 금지: 1일부터 그날까지 앞에서부터 그룹별 마지막 변형을 따라가며, 해시 결과가 그 그룹 직전 변형과 같으면 +1(재귀 없음, 항상 같은 결과)
 */
export function pickVariant(def: CineDef, slot: CineSlot, day: number, factsOf: (d: number) => CineFacts): CineVariant | null {
  const list = slot === 'intro' ? def.intro : def.outro;
  const g = groupFor(list, factsOf(day));
  if (g.length === 0) return null;
  if (!def.noRepeatPrevDay || g.length < 2) return g[rawIndex(def, slot, day, g.length)]!;
  const last = new Map<string, number>();
  let pick = 0;
  for (let d = 1; d <= day; d++) {
    const gd = d === day ? g : groupFor(list, factsOf(d));
    if (gd.length === 0) continue;
    const key = gd[0]!.group;
    let i = rawIndex(def, slot, d, gd.length);
    if (gd.length > 1 && last.get(key) === i) i = (i + 1) % gd.length;
    last.set(key, i);
    pick = i;
  }
  return g[pick]!;
}

export type CinePlayMode = 'full' | 'short' | 'off';

/** 재생 판: 설정 끄기 → off, 짧게 → short, 전체 → 처음 본 변형만 full(같은 날 다시 하기 인트로는 항상 short) */
export function playModeFor(setting: CineSetting, seen: boolean, replayIntro: boolean): CinePlayMode {
  if (setting === 'off') return 'off';
  if (setting === 'short' || seen || replayIntro) return 'short';
  return 'full';
}

/**
 * 재생할 컷 목록과 길이(초).
 * - v2: short = 마지막 card 컷만 shortSec, off = card 글자만 OFF_SEC
 * - v3(goalBoard 켬, T-343): card 컷 = 보드 판(board 'card'). short = still 컷 1장(장면 그대로, 대사·효과음 없음, 카메라 이동 없음, lineKey = card 문구 = 보드 머리) + 보드 겹침(board 'over'),
 *   길이 goalBoard.shortSec[slot]. still이 없으면 card 보드만. off = 보드만 offSec(board 'off')
 */
export function cutsFor(def: CineDef, v: CineVariant, mode: CinePlayMode): { cuts: CineCut[]; sec: number } {
  const card = [...v.cuts].reverse().find((c) => c.scene === 'card') ?? v.cuts[v.cuts.length - 1];
  const bs = def.boardSec;
  if (mode === 'full') {
    const end = Math.max(v.fullSec, ...v.cuts.map((c) => c.atSec + c.durSec));
    return { cuts: bs ? v.cuts.map((c) => (c === card ? { ...c, board: 'card' as const } : c)) : v.cuts.slice(), sec: end };
  }
  if (!card) return { cuts: [], sec: 0 };
  if (bs) {
    const sec = mode === 'off' ? bs.off : bs[v.slot];
    const st = mode === 'short' && v.still !== undefined ? v.cuts[v.still] : undefined;
    if (st && st.scene !== 'card') {
      const { sfx, volume, lineKey, camera, ...rest } = st;
      void sfx; void volume; void lineKey;
      return { cuts: [{ ...rest, ...(camera ? { camera: { focus: camera.focus, ...(camera.zoom !== undefined ? { zoom: camera.zoom } : {}) } } : {}), ...(card.lineKey ? { lineKey: card.lineKey } : {}), atSec: 0, durSec: sec, board: 'over' }], sec };
    }
    return { cuts: [{ atSec: 0, durSec: sec, scene: 'card', actors: [], ...(card.lineKey ? { lineKey: card.lineKey } : {}), board: mode === 'off' ? 'off' : 'card' }], sec };
  }
  const sec = mode === 'short' ? def.shortSec : OFF_SEC;
  const { sfx, volume, camera, prop, ...rest } = card;
  void camera; void prop;
  const c: CineCut = { ...rest, scene: 'card', atSec: 0, durSec: sec, actors: [], ...(mode === 'short' && sfx ? { sfx, ...(volume !== undefined ? { volume } : {}) } : {}) };
  return { cuts: [c], sec };
}

// ── 본 적 있음 비트셋(기기 Storage, 약 16바이트) ──

export function decodeSeen(s: string | null): Set<number> {
  const out = new Set<number>();
  if (!s) return out;
  for (let i = 0; i < s.length; i++) {
    const v = parseInt(s[i]!, 16);
    if (Number.isNaN(v)) continue;
    for (let b = 0; b < 4; b++) if (v & (1 << b)) out.add(i * 4 + b);
  }
  return out;
}

export function encodeSeen(bits: ReadonlySet<number>): string {
  const max = Math.max(-1, ...bits);
  let s = '';
  for (let i = 0; i * 4 <= max; i++) {
    let v = 0;
    for (let b = 0; b < 4; b++) if (bits.has(i * 4 + b)) v |= 1 << b;
    s += v.toString(16);
  }
  return s;
}

// ── 사실(when 조건 재료) ──

/** 직급 첫날(ranks.dayRange 시작일, 1일 제외 — 1일은 in_first_day) */
const rfdCache = new WeakMap<object, Set<number>>();
export function rankFirstDays(tables: Tables): Set<number> {
  const hit = isObj(tables['ranks']) ? rfdCache.get(tables['ranks']) : undefined;
  if (hit) return hit;
  const out = new Set<number>();
  if (isObj(tables['ranks'])) rfdCache.set(tables['ranks'], out);
  for (const r of arr(obj(tables['ranks'])['ranks']).map(obj)) { const a = num(arr(r['dayRange'])[0], 0); if (a > 1) out.add(a); }
  return out;
}

/** 상사 데뷔(days.generator.debuts type boss_debut, instance ≥ 2면 '{bossId}_{instance}') */
export function debutBossOf(tables: Tables, day: number): string | null {
  const d = arr(obj(obj(tables['days'])['generator'])['debuts']).map(obj).find((x) => x['day'] === day && x['type'] === 'boss_debut' && typeof x['bossId'] === 'string');
  if (!d) return null;
  const inst = num(d['instance'], 1);
  return inst >= 2 ? `${d['bossId'] as string}_${inst}` : d['bossId'] as string;
}

/** 엔드리스 시작일(마지막 직급 dayRange 끝이 null인 직급의 시작일) */
export function endlessStartDay(tables: Tables): number {
  const r = arr(obj(tables['ranks'])['ranks']).map(obj).find((x) => arr(x['dayRange'])[1] === null);
  return num(arr(r?.['dayRange'])[0], 65);
}

/** 인트로 사실(일차만으로 정해짐 → 모든 사용자 같은 변형). weekday 0 = 월((day−1) % 5, buildDay와 같은 식) */
export function introFacts(tables: Tables, day: number, modeOf: (d: number) => string, ceoOf: (d: number) => boolean): Record<string, string | number | boolean | null> {
  return {
    day, weekday: (day - 1) % 5, rankFirstDay: rankFirstDays(tables).has(day), ceoScheduled: ceoOf(day),
    debutBoss: debutBossOf(tables, day), scenarioMode: modeOf(day), firstEndlessResult: false,
  };
}
