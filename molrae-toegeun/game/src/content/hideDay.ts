/**
 * T-448(D-290) '숨어서 가기' — 몰래 퇴근하는 날 전부의 기본 규칙. 데이터 data/hide.json. 순수 TS(렌더링 무관), 결정적.
 * - 작은 사무실: 로비·방·팀 자리·탕비실 구역을 날마다 골라 조립(구역마다 좌우 뒤집기). 좌표는 구역 안 상대 좌표
 * - 할 일 3개(1·2일차 2개)가 차례로 열림, 멈춰도 들키고 초록 칸·내 자리만 안전, 상사는 시야를 켠 채 순찰
 * - 기존 요소(말걸기·줍기·수다 길막·본부장)는 하루 하나만 '오늘의 변수'로
 * '마감 챙기는 날'과 hide.json이 없거나 꺼진 표에서는 null(기존 생성 그대로).
 */
import { createRng } from '../core/rng';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;
type P = readonly [number, number, string?];

const MAP = 'office_floor_1', W = 11;
const FLIP: Readonly<Record<string, string>> = { left: 'right', right: 'left' };

interface Section {
  readonly id: string; readonly from?: number; readonly rows: readonly string[]; readonly has?: readonly string[];
  readonly spots: Readonly<Record<string, P>>; readonly hide: readonly (readonly [number, number])[];
  readonly zones?: readonly (readonly [string, number, number, number, number])[]; readonly nodes?: Readonly<Record<string, readonly [number, number]>>;
  readonly tours?: readonly (readonly O[])[]; readonly seatLook?: string; readonly guard?: readonly (readonly [number, number])[]; readonly buddy?: boolean;
}
interface Placed { readonly s: Section; readonly y0: number; readonly flip: boolean }
export interface HidePlan { readonly missions: readonly string[]; readonly twist: string; readonly tour: number; readonly parts: Readonly<Record<'lobby' | 'rooms' | 'team' | 'pantry', Placed>> }

const cache = new WeakMap<object, Map<string, HidePlan>>();

export function hideDef(t: T): O | null { const h = t['hide'] as O | undefined; return h && h['enabled'] === true ? h : null; }

function ramp(h: O, key: string, day: number): number {
  const k = h['ramp'][key] as [number, number][];
  if (day <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) if (day <= k[i]![0]) { const [a, x] = k[i - 1]!, [b, y] = k[i]!; return x + (y - x) * (day - a) / (b - a); }
  return k[k.length - 1]![1];
}

/** 그날 층·할 일·변수(결정적). ceo = 대표님 날(변수 없음) */
export function hidePlanOf(t: T, day: number, ceo: boolean): HidePlan | null {
  const h = hideDef(t);
  if (!h) return null;
  let m = cache.get(h);
  if (!m) cache.set(h, m = new Map());
  const key = `${day}|${ceo}`, hit = m.get(key);
  if (hit) return hit;
  const Q = h['pick'] as O | undefined, salt = (Q?.['salt'] ?? 0) as number, sx = Q ? `-t${salt}` : ''; // T-457 오늘의 사무실: 같은 일차 수치로 다른 층
  const rng = createRng(`hide-day-${day}${sx}`), S = h['sections'] as Record<string, Section[]>, un = h['unlock'] as Record<string, number>;
  const open = (id: string) => day >= (un[id] ?? 1);
  const fixed = Q ? undefined : (h['todo'] as Record<string, string[]>)[String(day)];
  // 오늘 처음 나오는 할 일(마감 챙기는 날에 열린 것은 다음 몰래 퇴근 날에)
  const debut = Q ? [] : Object.keys(un).filter((id) => day - un[id]! >= 0 && day - un[id]! <= 1);
  const rot = (list: readonly Section[], k: number): Section => { const ok = list.filter((s) => day >= (s.from ?? 1)); return ok[Q ? rng.int(0, ok.length - 1) : (day * k + Math.floor(day / ok.length)) % ok.length]!; };
  let rooms = rot(S['rooms']!, 1);
  const need = fixed ? fixed.find((id) => id === 'restroom' || id === 'nap') : debut.find((id) => S['rooms']!.some((s) => s.has?.includes(id)));
  if (need && !rooms.has!.includes(need)) rooms = S['rooms']!.find((s) => s.has!.includes(need))!;
  const pick = { lobby: rot(S['lobby']!, 1), rooms, team: rot(S['team']!, 1), pantry: rot(S['pantry']!, 1) };
  if (day <= 5) { pick.lobby = S['lobby']![0]!; pick.rooms = S['rooms']![0]!; }
  const parts = {} as Record<'lobby' | 'rooms' | 'team' | 'pantry', Placed>;
  let y0 = 0;
  for (const k of ['lobby', 'rooms', 'team', 'pantry'] as const) { parts[k] = { s: pick[k], y0, flip: day > 5 && rng.chance(0.5) }; y0 += pick[k].rows.length; }
  const draw = (d: number, turn: number): string[] => {
    const rr = createRng(`hide-todo-${d}-${turn}${sx}`);
    const first = (l: string[]) => l.find((id) => debut.includes(id)) ?? l[rr.int(0, l.length - 1)]!;
    const room = first(pick.rooms.has!.filter(open));
    const far = first(['coffee', ...(open('parcel') ? ['parcel'] : [])]);
    const seat = first((h['seatTodo'] as string[]).filter(open));
    // 앞 구역이 아직 안 열린 할 일뿐이면 커피 + 자리 2개
    const l = room ? [room, far, seat] : [far, seat, (h['seatTodo'] as string[]).filter((id) => open(id) && id !== seat)[0]!];
    return rr.chance(0.5) ? l : [l[1]!, l[2]!, l[0]!];
  };
  let missions = fixed ?? draw(day, 0);
  // 바로 앞 몰래 퇴근 날과 할 일·순서가 같으면 다시 뽑음
  if (!Q && !fixed && day > 6 && day < 2000) {
    const before = hidePlanOf(t, day - 1, ceo)!.missions.join();
    for (let k = 1; k < 8 && missions.join() === before; k++) missions = draw(day, k);
  }
  const tw = h['twists'] as { id: string; from: number }[], f = (h['first'] as Record<string, string>)[String(day)];
  const pool = ['none', ...tw.filter((x) => day >= x.from).map((x) => x.id)];
  const twist = ceo ? 'ceo' : Q ? 'none' : f ?? (day < tw[0]!.from ? 'none' : pool[(day + Math.floor(day / pool.length)) % pool.length]!);
  const tour = Q ? (Q['tour'] as number) : (h['tour'] as Record<string, number>)[String(day)] ?? (day * 2 + Math.floor(day / 3)) % 3;
  const out: HidePlan = { missions, twist, tour, parts };
  m.set(key, out);
  return out;
}

/** T-453 그날 팀장 버릇(hide.json habits). 아직 안 나온 날·없는 표면 null */
export function hideHabitOf(t: T, day: number): O | null {
  const h = hideDef(t), l = (h?.['habits'] ?? []) as O[];
  if (!h) return null;
  if (h['pick']) return l.find((x) => x['id'] === h['pick']['habit']) ?? null;
  const id = (h['habitFirst'] as Record<string, string> | undefined)?.[String(day)];
  if (id) return l.find((x) => x['id'] === id) ?? null;
  if (day < 10) return null; // 6~8일차는 다른 새 변수가 하나씩 나오는 날
  const last = Math.max(0, ...l.map((x) => x['from'] as number)), pool = day > last ? l : l.filter((x) => day >= (x['from'] as number));
  return pool.length < 2 ? null : pool[(day * 3 + Math.floor(day / pool.length)) % pool.length]!;
}

/** 그날 처음 나오는 버릇이 있는가(시작 안내에서 한 쪽으로 소개) */
export const habitDebut = (t: T, day: number): boolean => !!(hideDef(t)?.['habitFirst'] as Record<string, string> | undefined)?.[String(day)];

/** T-457(D-296) 오늘의 사무실 하나: 층·버릇·난이도 배수(미리 측정해 고른 목록) */
export interface TodayDeck { readonly salt: number; readonly tour: number; readonly habit: string; readonly ease: number }
export interface TodayDef { readonly openAfterDay: number; readonly day: number; readonly decks: readonly TodayDeck[] }
export function todayDef(t: T): TodayDef | null {
  const x = hideDef(t)?.['today'] as O | undefined;
  return x && x['enabled'] === true && x['decks']?.length ? { openAfterDay: x['openAfterDay'], day: x['day'], decks: (x['decks'] as [number, number, string, number][]).map(([salt, tour, habit, ease]) => ({ salt, tour, habit, ease })) } : null;
}
/** 날짜(YYYY-MM-DD, 한국) → 목록 순서대로 하나. 모두가 같은 층 */
export function todayDeckOf(d: TodayDef, ymd: string): { no: number; deck: TodayDeck } {
  const no = Math.max(0, Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86400000)), n = d.decks.length;
  return { no, deck: d.decks[no % n]! };
}
/** 그 층으로 바꾼 표 */
export function todayTables(t: T, d: TodayDef, k: TodayDeck): T {
  const h = t['hide'] as O;
  return { ...t, hide: { ...h, pick: { salt: k.salt, tour: k.tour, habit: k.habit }, ease: { ...h['ease'], [String(d.day)]: k.ease } } };
}

const px = (p: Placed, x: number) => (p.flip ? W - 1 - x : x);
const at = (p: Placed, q: readonly [number, number] | P): [number, number] => [px(p, q[0]), p.y0 + q[1]];
const dirOf = (p: Placed, d: string) => (p.flip ? FLIP[d] ?? d : d);

/** dayPlan 덮어쓰기: 할 일·방해·근무 길이. base = 기존 계획(직급·요일·대표님·출연) */
export function hideDayPlan(t: T, day: number, base: O): O | null {
  const h = hideDef(t), ceo = !!base['ceo'] && base['ceo'] !== 'none', p = hidePlanOf(t, day, ceo);
  if (!h || !p) return null;
  const sec = Math.round(ramp(h, 'sec', day)), day_: O[] = [], leave: O[] = [];
  if (p.twist === 'talk') day_.push({ id: 'INT-01', atSec: 0 });
  if (p.twist === 'gossip') { day_.push({ id: 'INT-04', atSec: 14 }); }
  if (p.twist === 'director') day_.push({ id: 'INT-10', atSec: 16 });
  const { dayPhaseSecRef: _r, budgetRefSec: _b, ...rest } = base;
  return {
    ...rest, mapId: MAP, dayPhaseSec: sec, missions: p.missions.map((eventId, i) => ({ eventId, unlockAtSec: 2 + i })), missionsRequired: p.missions.length,
    missionsRequiredPreBudget: p.missions.length, workQuotaOverride: h['quota'], dayInterrupts: day_, leaveInterrupts: leave,
    scripted: day <= 5 ? [{ type: 'gate_window_scale', scale: 2.5, attempts: 3 }] : [], ...(ceo ? { ceoAtSec: Math.round(sec * 0.3) } : {}),
  };
}

const off = (src: unknown, keys: readonly string[]): O => {
  const n: O = { ...(src as O) };
  for (const k of keys) if (n[k] && typeof n[k] === 'object') n[k] = { ...n[k], enabled: false };
  return n;
};

function mapOf(m: O, legendAdd: O, p: HidePlan): O {
  const all = Object.values(p.parts), rows: string[] = [], spots: O = {}, zones: O[] = [], cover: O[] = [];
  for (const q of all) {
    // 2칸짜리 가구(복합기·택배함 등)는 같은 글자라 뒤집어도 모양이 같음
    for (const r of q.s.rows) rows.push(q.flip ? [...r].reverse().join('') : r);
    for (const [k, v] of Object.entries(q.s.spots)) spots[k] = { tile: at(q, v), ...(v[2] ? { facing: dirOf(q, v[2]) } : {}) };
    for (const c of q.s.hide) cover.push({ tile: at(q, c), by: 'partition', hidesFrom: 'aisle' });
    for (const [id, x, y, w, hh] of q.s.zones ?? []) zones.push({ id, nameKey: `zone.${id}`, rect: [q.flip ? W - x - w : x, q.y0 + y, w, hh] });
  }
  const { lobby, rooms, team } = p.parts;
  // 원래 구역의 이름·표시 속성은 원본 맵 것을 씀
  const src = new Map((m['zones'] as O[]).map((z) => [z['id'], z]));
  zones.push({ id: 'lobby', rect: [1, 1, 9, 3] }, { id: 'gate_hall', rect: [1, 5, 9, 2] }, { id: 'corridor_mid', nameKey: 'zone.corridor_mid', rect: [5, rooms.y0, 1, 6] }, { id: 'team', rect: [1, team.y0, 9, 12] });
  spots['gossip_a'] = { tile: [5, rooms.y0 + 2], facing: 'down' };
  spots['gossip_b'] = { tile: [5, rooms.y0 + 3], facing: 'up' };
  spots['tl2_seat'] = { tile: [5, rooms.y0 + 2], facing: 'up' };
  void lobby;
  return {
    ...m, rows, legend: { ...m['legend'], ...legendAdd }, heightTiles: rows.length, pixelSize: [W * 16, rows.length * 16], spots, routeNodes: {},
    playerStart: { x: spots['player_seat'].tile[0], y: spots['player_seat'].tile[1] },
    zones: zones.map((z) => ({ ...(src.get(z['id']) ?? {}), ...z })), coverSpots: cover, playerRoutes: [], chokepoints: [],
  };
}

function patrolsOf(h: O, list: readonly O[], p: HidePlan, day: number): O[] {
  const { lobby, rooms, team, pantry } = p.parts, T0 = team.s, seat = at(team, T0.spots['tl_seat']!);
  const wp = (q: Placed, w: O): O => ({ ...w, x: px(q, w['x']), y: q.y0 + w['y'], ...(w['lookDirs'] ? { lookDirs: w['lookDirs'].map((d: string) => dirOf(q, d)) } : {}) });
  const pt = (q: Placed, s: string, more: O = {}): O => { const [x, y] = at(q, q.s.spots[s]!); return { x, y, waitSec: 0, lookChance: 0, ...more }; };
  const node = (k: string, more: O = {}): O => { const [x, y] = at(team, T0.nodes![k]!); return { x, y, waitSec: 0, lookChance: 0, ...more }; };
  const mid = (y: number, more: O = {}): O => ({ x: 5, y, waitSec: 0, lookChance: 0, ...more });
  const SEAT: O = { x: seat[0], y: seat[1], waitSec: 0, useActorIdle: true, lookChance: 1, lookDirs: [T0.seatLook], facing: team.s.spots['tl_seat']![2] };
  const habit = hideHabitOf({ hide: h }, day), away = habit?.['away'] as O | undefined;
  const loop = [SEAT, ...T0.tours![p.tour]!.map((w) => wp(team, w)), ...(away ? [{ x: away['x'], y: pantry.y0 + away['y'], waitSec: away['sec'], lookChance: 0, facing: away['facing'], stopId: 'habit_cup' }] : [])];
  const src = (id: string) => (list.find((x) => x['id'] === id)?.['waypoints'] ?? []) as O[];
  /** 원본 정지 지점(stopId)의 나머지 속성은 그대로, 자리만 새 층으로 */
  const keep = (id: string, stopId: string, to: O): O => ({ ...(src(id).find((w) => w['stopId'] === stopId) ?? { stopId }), x: to['x'], y: to['y'] });
  const up = [mid(pantry.y0 + 4), keep('p_director_walkup', 'stop_pantry_coffee', mid(pantry.y0 + 1)), keep('p_director_walkup', 'stop_team_aisle', node('aisle')), mid(team.y0), mid(rooms.y0 + 2), mid(rooms.y0 - 1), pt(lobby, 'gate_use'), mid(2)];
  const W2: Record<string, O[]> = {
    p_senior_seat: loop, p_tl_seat: loop,
    p_tl2_seat: (h['second'][day % 2] as O[]).map((w) => { const q = p.parts[w['at'] as 'rooms']; const { at: _a, ...r } = w; return { ...r, x: r['x'], y: q.y0 + r['y'] }; }),
    p_guard_gatehall: src('p_guard_gatehall').map((w, i) => { const [x, y] = at(lobby, lobby.s.guard![i % 3]!); return { ...w, x, y }; }),
    p_snitch_seat: src('p_snitch_seat').map((w) => ({ ...w, ...xy(at(team, T0.spots['snitch_seat']!)) })),
    p_accomplice_seat: src('p_accomplice_seat').map((w) => ({ ...w, ...xy(at(team, T0.spots['accomplice_seat']!)) })),
    p_director_walkup: up, p_director_walkdown: [...up].reverse(),
    p_gossip_snitch: [pt(team, 'snitch_seat'), keep('p_gossip_snitch', 'stop_gossip', mid(rooms.y0 + 2)), pt(team, 'snitch_seat')],
    p_gossip_accomplice: [pt(team, 'accomplice_seat'), keep('p_gossip_accomplice', 'stop_gossip', mid(rooms.y0 + 3)), pt(team, 'accomplice_seat')],
    p_ceo_visit: [mid(pantry.y0 + 4), node('south'), keep('p_ceo_visit', 'stop_ceo_greet', pt(team, 'ceo_greet_spot')), keep('p_ceo_visit', 'stop_ceo_talk', pt(team, 'ceo_talk_spot')), node('south'), mid(pantry.y0 + 4)],
  };
  for (const id of ['p_ceo_elevator']) W2[id] = src(id);
  return list.filter((x) => W2[x['id']]).map((x) => ({ ...x, ...(['p_senior_seat', 'p_tl_seat', 'p_tl2_seat'].includes(x['id']) ? { kind: 'loop', loop: true } : {}), waypoints: W2[x['id']] }));
}
const xy = (p: readonly [number, number]): O => ({ x: p[0], y: p[1] });

/** 그날 표(맵·순찰·상사·규칙). plan = hidePlanOf 결과 */
export function hideTables(t: T, day: number, plan: O): T | null {
  const h = hideDef(t), p = hidePlanOf(t, day, !!plan['ceo'] && plan['ceo'] !== 'none');
  if (!h || !p) return null;
  const maps = t['maps'] as O, pat = t['patrols'] as O, layout = t['layout'] as O, rules = t['rules'] as O, bosses = t['bosses'] as O, npcs = t['npcs'] as O;
  // 직급이 바뀐 첫 날들은 숨 고르기
  const rank = ((t['ranks'] as O)['ranks'] as O[]).find((r) => r['id'] === plan['rankId']), first = (rank?.['dayRange']?.[0] ?? 1) as number;
  const d = day > 6 && day - first < h['rankEase'].days ? Math.max(5, day - h['rankEase'].back) : day;
  const r2 = (k: string) => Math.round(ramp(h, k, d) * 100) / 100, rate = Math.round(r2('rate') * ((h['ease'] as Record<string, number>)[String(day)] ?? 1) * 100) / 100;
  const habit = hideHabitOf(t, day), hs = (habit?.['sim'] ?? {}) as O;
  const boss = (x: O): O => ({
    ...x, sim: {
      ...x['sim'], cone: { ...x['sim'].cone, range: Math.round(r2('range') * 2) / 2 }, gazeMultiplier: 1, speedTilesPerSec: r2('speed'), tellSec: 0.9, tellSecRange: [0.8, 1], coneActiveIn: ['walk', 'look'],
      idleSecRange: [r2('idleMin'), r2('idleMax')], lookSecRange: [1, r2('lookMax')],
      fake: { ...x['sim'].fake, chance: r2('fake'), capChance: r2('fake') }, doubleLook: { ...x['sim'].doubleLook, chance: r2('double'), capChance: r2('double') },
      ...(habit ? { habit: habit['id'], ...(hs['call'] ? { call: hs['call'] } : {}), ...(hs['glanceBackAfterTiles'] ? { glanceBackAfterTiles: hs['glanceBackAfterTiles'] } : {}), ...(hs['speedMul'] ? { speedTilesPerSec: Math.round(r2('speed') * hs['speedMul'] * 100) / 100 } : {}) } : {}),
    }, rankScaling: undefined,
  });
  const buddy = p.parts.rooms.s.buddy ? [{ ...((npcs['background'] as O[])[0]), id: 'bg_buddy', untilRank: null, seat: { ...xy(at(p.parts.rooms, p.parts.rooms.s.spots['buddy_seat']!)), facing: 'up' } }] : [];
  const graze = (g: unknown): O => JSON.parse(JSON.stringify(g ?? {}).replace('"tension.graze.caption"', '"tension.graze.caption_hide"')) as O; // '숨 참는 중'은 멈추면 안전하다는 뜻으로 읽힘
  return {
    ...t,
    maps: { ...maps, maps: (maps['maps'] as O[]).map((m) => (m['id'] === MAP ? mapOf(m, layout['legendAdd'] as O, p) : m)) },
    patrols: { ...pat, patrols: patrolsOf(h, pat['patrols'] as O[], p, day) },
    layout: { ...layout, authoredMapDays: 1e9, genderFacilities: { ...layout['genderFacilities'], enabled: false } },
    rules: { ...rules, chain: h['chain'], hideRule: { stillPerSec: rate, ...(h['coverRelief'] ? { coverRelief: h['coverRelief'] } : {}), ...(h['rage'] ? { rage: { ...h['rage'], fillSec: (h['rageSec'] as Record<string, number> | undefined)?.[String(day)] ?? r2('rage') } } : {}) }, suspicion: { ...rules['suspicion'], movingPerSec: rate, decayPerSec: Math.round(ramp(h, 'decay', day) * 1000) / 1000 } },
    bosses: { ...bosses, bosses: (bosses['bosses'] as O[]).map((x) => (x['id'] === 'senior' || x['id'] === 'team_lead' ? boss(x) : x)) },
    npcs: { ...npcs, background: buddy, npcs: (npcs['npcs'] as O[]).map((x) => (x['id'] === 'security_guard' ? { ...x, sim: { ...x['sim'], gazeMultiplier: h['guardGaze'] } } : x)) },
    fun: off(t['fun'], h['fun']), tension: { ...off(t['tension'], h['tension']), graze: graze((t['tension'] as O)['graze']) },
    interrupts: { ...(t['interrupts'] as O), interrupts: ((t['interrupts'] as O)['interrupts'] as O[]).map((x) => (x['id'] === 'INT-12' ? { ...x, unlockDay: 1e9 } : x)) }, // 공범 제안 없음(하루 변수 하나)
    ...(p.twist === 'gift' ? {} : { gifts: { ...(t['gifts'] as O | undefined), npcGifts: { enabled: false } } }),
    craft: { ...(t['craft'] as O), enabled: p.twist === 'craft' && (t['craft'] as O)['enabled'] === true, placeByDay: [], place: { ...(t['craft'] as O)['place'], ...h['craftPlace'] } },
  };
}
