/**
 * T-312 마감 챙기는 날(내부 id crackdown, REQ-044, D-219·D-220·D-221) 판정 — 렌더링 무관 순수 TS, 고정 스텝, 시드 결정론.
 * 플레이어 = 팀장(팀장 콘을 그대로 씀, 그리기 = 판정), 팀원 NPC = 플레이어가 받던 공정성 규칙을 거꾸로 적용:
 *  - 행동 시작 전조 ≥ 0.4초(데이터 tellSec, 하한 보정), 시선이 자기에게 없을 때만 시작
 *  - 화면 밖 팀원은 들킴 게이지 상승 없음, 멈춘(위장·헛기침 얼음) 팀원도 상승 없음
 *  - 콘 안에 들어오면 반응 시간(시드, reactSecRange) 뒤 멈춤 = 위장. 페이크 ≤ capChance(≤ 0.35), 같은 팀원 연속 페이크 없음
 * 점수·별은 데이터 키(scenario.json crackdown.points·stars) 그대로 계산. 들킴은 점수가 아니라 자리 복귀 효과뿐(D-220).
 */
import { CameraModel, type CameraView } from '../camera';
import { buildGridMap, isGateOnly, isWalkable, nearestWalkable, tileCenter, tileOf, type GridMap, type Tile, type Vec } from '../grid';
import { findPath } from '../pathfinding';
import { PlayerMover } from '../player';
import { createRng } from '../rng';
import { DIR_ANGLE, canSee, type ConeDef, type Dir } from '../vision';
import { MIN_TELL_SEC, crackClock, type CrackActDef, type CrackdownContent } from '../../content/scenarioRules';

export type CrackPhase = 'intro' | 'day' | 'ended';
/** work 자리 근무 / tell 전조 / out 목적지로 / stay 머묾(커피·로비·자리 딴짓) / back 자리로 / disguise 위장 정지 / frozen 헛기침 정지 / gone 마감까지 안 옴 */
export type MemberState = 'work' | 'tell' | 'out' | 'stay' | 'back' | 'disguise' | 'frozen' | 'gone';
type BackReason = 'act' | 'caught' | 'block';

export interface PlannedAct {
  readonly member: number;
  atSec: number;
  act: CrackActDef;
  fake: boolean;
  status: 'pending' | 'started' | 'dropped';
  /** T-406: 막판 구간 행동 / 분위기로 옮긴 행동(mood)·해방 러시(rush) = 전조 시작 간격 적용 */
  fin?: boolean;
  tag?: 'mood' | 'rush' | 'sneak';
  /** 짝꿍: 앞 팀원 행동(pair = 뒤 팀원 행동), 뒤 팀원 행동(buddyOf) */
  pair?: PlannedAct | undefined;
  buddyOf?: PlannedAct | undefined;
}

/** T-406 B 본부장 점검 상태(그리기·QA). wait → tell → in → lookTell → look → (out 중간 lookTell → look) → out → gone → done */
export interface CrackInspRt {
  st: 'wait' | 'tell' | 'in' | 'lookTell' | 'look' | 'out' | 'gone' | 'done';
  x: number; y: number; facing: number; door: Tile; path: Tile[]; pathI: number; left: number; looks: number; back: boolean;
  tellT: number; enterT: number; exitT: number; rushAt: number; cone: boolean; cut: boolean; on: boolean;
  gauge: number; brink: boolean; talk: number; talks: number; nodded: boolean;
  /** T-409(BUG-091) 그리기: 층 밖(화면 밖 칸 또는 출입구)에서 걸어 들어오고 걸어 나감. 판정 무관(콘 꺼짐, 층 위 시간 제외) */
  vis: boolean; moving: boolean; route: Tile[]; trail: Tile[]; trailI: number;
}

/** T-406 공정성 카운터(QA, 기능이 하나라도 켜졌을 때만 fairness.fun에 붙음) */
export interface CrackFunFairness {
  inspTellMinSec: number | null; inspGainWhileStoppedTicks: number; inspGainOffscreenTicks: number; inspJudgeAfterLeaveByTicks: number;
  inspOnFloorAfterLeaveByTicks: number; inspTalkAfterLeaveBy: number; inspTalkNoTell: number; inspCutoffs: number; tellStartGapViolations: number;
  maxActive: number; finaleActs: number; inspCount: number;
  /** T-411 몰래 행동: 시작 수 / 가드 위반(본부장 층 밖·본부장 콘 안·플레이어 시선·17:20 − 전조 이후·동시 상한 초과에서 시작) / 가장 짧은 전조(초) */
  sneakStarts?: number; sneakBad?: number; sneakTellMinSec?: number | null;
}

export interface CrackMemberRt {
  readonly id: string;
  readonly index: number;
  readonly seat: Tile;
  readonly seatFacing: Dir;
  /** 반응 시간(시드 고정) */
  readonly reactSec: number;
  x: number;
  y: number;
  facing: number;
  state: MemberState;
  /** disguise·frozen 직전 상태 */
  prev: MemberState;
  act: PlannedAct | null;
  tellLeft: number;
  tellElapsed: number;
  stayLeft: number;
  path: Tile[];
  pathI: number;
  backReason: BackReason;
  gauge: number;
  reactLeft: number | null;
  resumeLeft: number;
  freezeLeft: number;
  blockWait: number;
  blocked: boolean;
  cooldownUntil: number;
  coughedInTell: boolean;
  /** T-406 업무 스타일 id(C), 짝꿍 상대 순번 */
  trait?: string;
  mate?: number | undefined;
  /** 이번 스텝 판정(그리기·QA): 화면 안 / 플레이어 콘에 보임 */
  onScreen: boolean;
  seen: boolean;
}

export type CrackEvent =
  | { t: number; type: 'phase'; phase: CrackPhase }
  | { t: number; type: 'tell'; member: string; act: string; fake: boolean; offscreen: boolean }
  | { t: number; type: 'fakeEnd'; member: string; ignored: boolean }
  | { t: number; type: 'deterred'; member: string }
  | { t: number; type: 'actStart'; member: string; act: string }
  | { t: number; type: 'disguise'; member: string }
  | { t: number; type: 'caught'; member: string; lineKey: string | null }
  | { t: number; type: 'blocked'; member: string }
  | { t: number; type: 'blockReturn'; member: string; lineKey: string }
  | { t: number; type: 'arrive'; member: string; where: 'lobby' | 'coffee' | 'seat' }
  | { t: number; type: 'cough'; stage: 'tell' | 'hit'; members: readonly string[] }
  | { t: number; type: 'end' }
  | { t: number; type: 'finale' }
  | { t: number; type: 'tellCancel'; member: string }
  | { t: number; type: 'insp'; stage: 'tell' | 'enter' | 'lookTell' | 'look' | 'exit' | 'cutoff' }
  | { t: number; type: 'inspGauge'; level: 'brink' }
  | { t: number; type: 'inspTalk'; stage: 'start' | 'nod' | 'end'; lineKey: string | null }
  | { t: number; type: 'rush'; members: string[] }
  | { t: number; type: 'mood'; id: string }
  /** T-428 탭 이동: 팀원에게 길이 막혀 멈춤 */
  | { t: number; type: 'blockedStop' }
  | { t: number; type: 'buddy'; stage: 'tell' | 'caught' | 'revert'; members: [string, string] };

export interface CrackFairness {
  /** 관측한 가장 짧은 전조(초). 행동이 없으면 null */
  tellMinSec: number | null;
  tellViolations: number;
  /** 화면 밖·멈춤 상태에서 게이지가 오른 스텝 수(0이어야 함) */
  offscreenGainTicks: number;
  stoppedGainTicks: number;
  /** 화면 밖에서 시작한 전조 수(가장자리 화살표가 전조 내내 = ≥ 0.4초) */
  offscreenTells: number;
  actsPlanned: number;
  fakesPlanned: number;
  fakeConsecutiveSameMember: number;
  /** 시선이 있는데 전조를 시작한 경우(0이어야 함) */
  startedWhileSeen: number;
  fun?: CrackFunFairness;
}

export interface CrackdownResult {
  readonly stars: number;
  readonly score: number;
  readonly titleKey: string;
  readonly work: number;
  readonly allTogether: boolean;
  readonly allAtSeat: boolean;
  readonly coughs: number;
  /** 점수 집계(데이터 points 키 → 건수) */
  readonly counts: Readonly<Record<string, number>>;
  readonly caught: number;
  readonly blockReturns: number;
  readonly ignoredFakes: number;
  readonly deterred: number;
  readonly aways: number;
  readonly timeSec: number;
  readonly clockMin: number;
  /** T-406 QA 통계(점수·별 무관, 화면 노출 없음). 기능이 모두 꺼지면 없음 */
  readonly stats?: { finaleActs: number; actsTotal: number; inspTalks: number; inspSneaks: number; inspStartSec: number | null; inspExitSec: number | null; moodId: string | null; traits: string[] };
}

export interface CrackdownOptions {
  readonly view: CameraView;
}

/** 걷기 우회 허용(경로 +칸). [임시] 데이터 rules.movement.rerouteMaxExtraTiles가 없을 때 */
const REROUTE_EXTRA = 6;

export class CrackdownSim {
  readonly map: GridMap;
  readonly player: PlayerMover;
  readonly camera: CameraModel;
  readonly cone: ConeDef;
  readonly members: CrackMemberRt[];
  readonly plan: PlannedAct[];
  readonly fairness: CrackFairness;
  phase: CrackPhase = 'intro';
  t = 0;
  dayTime = 0;
  work = 0;
  facing: number;
  coughs = 0;
  coughCooldown = 0;
  coughTell = 0;
  result: CrackdownResult | null = null;
  private acc = 0;
  private introLeft: number;
  private events: CrackEvent[] = [];
  private heldDir: Dir | null = null;
  /** T-428 탭 이동: 목적지, 정지할 때 기억한 목적지, 도착하면 바라볼 방향, 길막 남은 시간 */
  destination: Tile | null = null;
  private resumeTo: { goal: Tile; face: number | null } | null = null;
  private faceOnArrive: number | null = null;
  private blockLeft = -1;
  private cnt = { caught: 0, blockReturn: 0, ignoredFake: 0, deterred: 0, aways: 0 };
  private catchLine = 0;
  /** T-406 */
  finale = false;
  readonly ins: CrackInspRt | null;
  private lastTell = -1e9;
  private lastTellEv = -1e9;
  private moodFired = false;
  private sneakDone = false;
  private readonly tr: any[];

  constructor(readonly content: CrackdownContent, opts: CrackdownOptions, seed: string = content.seed) {
    const c = content;
    this.map = buildGridMap(c.rows, c.legend);
    this.cone = c.def.cone;
    this.player = new PlayerMover(c.playerStart);
    if (c.tap) this.player.tapSnapSec = c.tap.releaseSnapMaxSec;
    else this.player.manual = c.manual;
    this.player.canEnter = (x, y) => isWalkable(this.map, x, y) && !isGateOnly(this.map, x, y) && !this.memberAt(x, y);
    this.facing = DIR_ANGLE[c.playerFacing];
    this.player.facing = this.facing;
    this.camera = new CameraModel(c.camera, opts.view, this.map.height, this.player.y, this.map.width, this.player.x);
    this.introLeft = c.introSec;
    const rng = createRng(seed);
    const [r0, r1] = c.def.reactSecRange;
    const tl = c.mood?.traitRaw?.list ?? {};
    this.tr = c.members.map((_m, i) => tl[c.mood?.traits[i] ?? ''] ?? {});
    this.members = c.members.map((m, i) => {
      const ctr = tileCenter(m.seat);
      let react = Math.round(rng.range(r0, r1) * 100) / 100;
      const q = this.tr[i].reactSecRange;
      // 칼답형: 기본 뽑기 값을 좁은 범위로 선형 변환(추가 난수 없음)
      if (Array.isArray(q)) react = Math.round((q[0] + (react - r0) / (r1 - r0) * (q[1] - q[0])) * 100) / 100;
      return {
        ...(c.mood ? { trait: c.mood.traits[i] } : {}),
        id: m.id, index: i, seat: m.seat, seatFacing: m.seatFacing, reactSec: react,
        x: ctr.x, y: ctr.y, facing: DIR_ANGLE[m.seatFacing], state: 'work', prev: 'work', act: null,
        tellLeft: 0, tellElapsed: 0, stayLeft: 0, path: [], pathI: 0, backReason: 'act', gauge: 0, reactLeft: null, resumeLeft: 0,
        freezeLeft: 0, blockWait: 0, blocked: false, cooldownUntil: 0, coughedInTell: false, onScreen: true, seen: false,
      };
    });
    this.plan = this.arrange(this.buildPlan(rng));
    const I = c.insp;
    this.ins = I ? { st: 'wait', x: 0, y: 0, facing: 0, door: c.lobby, path: [], pathI: 0, left: 0, looks: 0, back: false, tellT: -1, enterT: 0, exitT: -1, rushAt: 0, cone: false, cut: false, on: false, gauge: 0, brink: false, talk: 0, talks: 0, nodded: false, vis: false, moving: false, route: [], trail: [], trailI: 0 } : null;
    const fakes = this.plan.filter((p) => p.fake);
    let consec = 0;
    const lastFake = new Map<number, boolean>();
    for (const p of this.plan) { if (p.fake && lastFake.get(p.member)) consec++; lastFake.set(p.member, p.fake); }
    this.fairness = {
      tellMinSec: null, tellViolations: 0, offscreenGainTicks: 0, stoppedGainTicks: 0, offscreenTells: 0,
      actsPlanned: this.plan.length, fakesPlanned: fakes.length, fakeConsecutiveSameMember: consec, startedWhileSeen: 0,
      ...(c.fin || I || c.mood ? { fun: {
        inspTellMinSec: null, inspGainWhileStoppedTicks: 0, inspGainOffscreenTicks: 0, inspJudgeAfterLeaveByTicks: 0, inspOnFloorAfterLeaveByTicks: 0,
        inspTalkAfterLeaveBy: 0, inspTalkNoTell: 0, inspCutoffs: 0, tellStartGapViolations: 0, maxActive: 0, finaleActs: 0, inspCount: 0,
        ...(I?.sneak ? { sneakStarts: 0, sneakBad: 0, sneakTellMinSec: null } : {}),
      } } : {}),
    };
  }

  /** 행동 일정(시드): 팀원당 actsPerMemberRange회, 근무 구간 windowFrac 안, 서로 minGapSec 이상, 페이크 상한·같은 팀원 연속 금지 */
  private buildPlan(rng: ReturnType<typeof createRng>): PlannedAct[] {
    const d = this.content.def, D = this.content.dayPhaseSec;
    const acts = d.acts;
    if (acts.length === 0) return [];
    const wf = this.content.fin?.windowFrac ?? d.windowFrac;
    const lo = D * wf[0], hi = D * wf[1];
    const raw: { member: number; atSec: number; act: CrackActDef }[] = [];
    const times: number[] = [];
    for (let m = 0; m < this.members.length; m++) {
      const n = rng.int(Math.round(d.actsPerMemberRange[0]), Math.round(d.actsPerMemberRange[1]));
      for (let k = 0; k < n; k++) {
        let at = -1;
        for (let tries = 0; tries < 64; tries++) {
          const c = Math.round(rng.range(lo, hi) * 100) / 100;
          if (times.every((x) => Math.abs(x - c) >= d.minGapSec - 1e-9)) { at = c; break; }
        }
        const act = acts[Math.floor(rng.next() * acts.length) % acts.length]!;
        if (at < 0) continue;
        times.push(at);
        raw.push({ member: m, atSec: at, act });
      }
    }
    raw.sort((a, b) => a.atSec - b.atSec || a.member - b.member);
    const cap = Math.floor(d.fake.capChance * raw.length + 1e-9);
    let fakes = 0;
    const lastFake = new Map<number, boolean>();
    return raw.map((r) => {
      const roll = rng.next();
      const fp = this.tr[r.member].fakeChance;
      const fake = roll < (typeof fp === 'number' ? fp : d.fake.chance) && fakes < cap && !(d.fake.noConsecutiveSameMember && lastFake.get(r.member) === true);
      if (fake) fakes++;
      lastFake.set(r.member, fake);
      return { ...r, fake, status: 'pending' as const };
    });
  }

  /** T-406 계획 재배치(추가 난수 없음): A 막판 몫 → C 분위기 옮기기 → 시각순 정렬·같은 팀원 연속 페이크 해제 */
  private arrange(plan: PlannedAct[]): PlannedAct[] {
    const { fin, mood, dayPhaseSec: D, def } = this.content;
    const actOf = (id: unknown) => def.acts.find((a) => a.id === id);
    if (fin) {
      const nF = Math.round(plan.length * fin.share), late = plan.slice(plan.length - nF);
      const seg = (a: PlannedAct[], lo: number, hi: number) => {
        const t0 = a[0]?.atSec ?? 0, t1 = a[a.length - 1]?.atSec ?? 0;
        for (const p of a) p.atSec = Math.round((t1 > t0 ? lo + (p.atSec - t0) / (t1 - t0) * (hi - lo) : lo) * 100) / 100;
      };
      seg(plan.slice(0, plan.length - nF), D * fin.windowFrac[0], D - fin.F - 0.5);
      // 막판 로비 행동 = 정시 직전 '퇴근'으로 읽힘 → 막판 허용 행동 마지막(커피)으로
      const alt = actOf(fin.acts[fin.acts.length - 1]);
      for (const p of late) { p.fin = true; if (!fin.acts.includes(p.act.id) && alt) p.act = alt; }
      // BUG-090: 끝 = min(D × windowFrac[1], 시작 한계 D − 전조 − 1초 − 1스텝). 한계 밖에 놓여 버려지는 행동 0(행동 수 불변)
      const lim = Math.min(...late.map((p) => D - p.act.tellSec - 1 - this.content.fixedStepSec));
      seg(late, D - fin.F, Math.max(D - fin.F, Math.floor(Math.min(D * fin.windowFrac[1], lim) * 100) / 100));
    }
    const md = mood?.raw, T = mood?.atSec;
    if (md && T != null) {
      // 목표 시각과 가장 가까운 행동부터(동률 = 팀원 번호 작은 것), 서로 다른 팀원
      const pick = (at: number, n: number, only?: number) => {
        const out: PlannedAct[] = [];
        for (const p of plan.filter((q) => !q.fin && !q.tag && (only === undefined || q.member === only)).sort((a, b) => Math.abs(a.atSec - at) - Math.abs(b.atSec - at) || a.member - b.member)) {
          if (out.length < n && !out.some((q) => q.member === p.member)) out.push(p);
        }
        return out;
      };
      const put = (p: PlannedAct, at: number, act: unknown) => { p.atSec = Math.round(at * 100) / 100; p.act = actOf(act) ?? p.act; p.fake = false; p.tag = 'mood'; };
      const ev = md.event, pl = md.pull ?? {};
      if (md.window) {
        // 나른한 오후: 창 안 행동은 모두 자리 딴짓, 모자라면 가까운 행동을 창으로
        const we = T + this.clockSpan(md.window);
        const inW = plan.filter((p) => !p.fin && p.atSec >= T && p.atSec <= we);
        for (const p of inW) { p.act = actOf(md.forceAct) ?? p.act; p.tag = 'mood'; }
        pick(T, Math.max(0, (pl.n ?? 2) - inW.length)).forEach((p, i) => put(p, T + (pl.offsetsSec?.[i] ?? 0), md.forceAct));
      } else if (ev?.pair) {
        // 짝꿍: 자리가 가장 가까운 두 팀원(동률 = 낮은 번호)
        let a = -1, b = -1, best = Infinity;
        const ms = this.members;
        for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
          const k = Math.hypot(ms[i]!.seat.x - ms[j]!.seat.x, ms[i]!.seat.y - ms[j]!.seat.y);
          if (k < best - 1e-9) { best = k; a = i; b = j; }
        }
        const pa = a >= 0 ? pick(T, 1, a)[0] : undefined, pb = b >= 0 ? pick(T, 1, b)[0] : undefined;
        if (pa && pb) { put(pa, T, ev.act); put(pb, T, ev.act); pa.pair = pb; pb.buddyOf = pa; }
      } else if (ev) pick(T + Math.max(MIN_TELL_SEC, ev.tellSec ?? 1), pl.n ?? 2).forEach((p, i) => put(p, T + (ev.tellSec ?? 1) + (pl.offsetsSec?.[i] ?? 0), pl.act));
    }
    if (!fin && !md) return plan;
    plan.sort((a, b) => a.atSec - b.atSec || a.member - b.member);
    const last = new Map<number, boolean>();
    for (const p of plan) { if (p.fake && last.get(p.member)) p.fake = false; last.set(p.member, p.fake); }
    return plan;
  }

  /** 분위기 창 길이(초): [시작, 끝] 시각 */
  private clockSpan(w: readonly string[]): number {
    const m = (v: string | undefined) => { const [h, mm] = (v ?? '0:0').split(':').map(Number); return h! * 60 + mm!; };
    const c = crackClock(this.content.dayPhaseSec, this.content.def.window, this.content.fin);
    return c.sec(m(w[1])) - c.sec(m(w[0]));
  }

  // ── 입력 ──

  /** 패드(null = 손 뗌). 누른 방향을 바로 바라봄(벽 쪽이어도) — '보기 = 마지막 이동 방향' */
  setPad(dir: Dir | null): void {
    if (this.content.tap) return;
    this.heldDir = dir;
    if (this.phase === 'day' && !this.ins?.talk) this.player.setHeldDir(dir);
  }

  /**
   * T-428 화면 톡(design/req053-spec.md §3-5). 걷는 중 = 정지, 바닥 = 그 칸으로, 팀원 = 톡한 순간 위치의 옆 칸까지 걸어가 그쪽을 봄(따라가지 않음),
   * 내 옆 1칸 = 그쪽으로 돌아보기만, 나 = 가던 곳으로 이어 가기, 본부장 말걸기 중 = '네네'
   */
  tapWorld(tx: number, ty: number): 'moving' | 'member' | 'stopped' | 'turn' | 'here' | 'unreachable' | 'nod' | 'none' {
    const tm = this.content.tap, p = this.player;
    if (!tm || this.phase !== 'day') return 'none';
    if (this.ins && this.ins.talk > 0) { this.pressAction(); return 'nod'; }
    if (p.mode === 'moving' || p.paused) {
      this.resumeTo = this.destination ? { goal: this.destination, face: this.faceOnArrive } : null;
      p.stop(); this.destination = null; this.faceOnArrive = null; this.blockLeft = -1;
      return 'stopped';
    }
    const me = p.tile, near = Math.abs(tx - me.x) + Math.abs(ty - me.y);
    if (near === 0) { const r = this.resumeTo; return r ? this.walkTo(r.goal, r.face) : 'here'; }
    if (near <= tm.crackNearSelfTiles) { p.facing = this.facing = Math.atan2(ty - me.y, tx - me.x); this.updateSight(); return 'turn'; }
    // 팀원 톡: 발 칸 또는 머리(한 칸 위)
    const at = (y: number) => this.members.find((m) => m.state !== 'gone' && Math.floor(m.x) === tx && Math.floor(m.y) === y);
    const m = at(ty) ?? at(ty + 1);
    if (m) {
      const mt = tileOf(m);
      let best: { t: Tile; n: number } | null = null;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        const t = { x: mt.x + dx, y: mt.y + dy };
        const n = t.x === me.x && t.y === me.y ? 0 : p.canEnter(t.x, t.y) ? this.pathFor(t)?.length : undefined;
        if (n !== undefined && (!best || n < best.n)) best = { t, n };
      }
      if (!best) return 'unreachable';
      const face = Math.atan2(mt.y - best.t.y, mt.x - best.t.x);
      if (best.n === 0) { p.facing = this.facing = face; this.updateSight(); return 'turn'; }
      return this.walkTo(best.t, face) === 'moving' ? 'member' : 'unreachable';
    }
    const goal = nearestWalkable(this.map, tx, ty, tm.snapRadius, (x, y) => !p.canEnter(x, y));
    return goal ? this.walkTo(goal, null) : 'unreachable';
  }

  private pathFor(goal: Tile): Tile[] | null { return findPath(this.map, this.player.tile, goal, (x, y) => !this.player.canEnter(x, y)); }

  private walkTo(goal: Tile, face: number | null): 'moving' | 'here' | 'unreachable' {
    const path = this.pathFor(goal);
    if (!path) return 'unreachable';
    this.resumeTo = null;
    if (!this.player.move(path)) return 'here';
    this.destination = goal; this.faceOnArrive = face; this.blockLeft = -1;
    return 'moving';
  }

  /** 탭 이동 한 스텝: 앞 칸에 팀원이 있으면 waitSec 기다렸다가 멈춤(자동 우회 없음), 도착하면 팀원 쪽을 봄 */
  private tapStep(dt: number): void {
    const p = this.player, me = p.tile, n = p.remainingPath()[0];
    const nt = n ? tileOf(n) : null;
    const blocked = !!nt && (nt.x !== me.x || nt.y !== me.y) && !p.canEnter(nt.x, nt.y);
    if (p.mode === 'moving' && blocked) { p.pauseFor(Infinity); this.blockLeft = this.content.tap!.blocked.waitSec; }
    else if (p.paused && !blocked) { this.blockLeft = -1; p.resumePaused(); }
    else if (p.paused && (this.blockLeft -= dt) <= 0) {
      this.resumeTo = this.destination ? { goal: this.destination, face: this.faceOnArrive } : null;
      p.stop(); this.destination = null; this.faceOnArrive = null; this.blockLeft = -1;
      this.events.push({ t: this.t, type: 'blockedStop' });
    }
    p.step(dt, this.content.manual.speedTilesPerSec);
    if (this.destination && p.mode !== 'moving' && !p.paused) {
      if (this.faceOnArrive !== null) p.facing = this.faceOnArrive;
      this.destination = null; this.faceOnArrive = null;
    }
    this.facing = p.facing;
  }

  /** 행동 버튼 = 헛기침. 반환: 'cough' 시작 / 'cooldown' 쿨다운 중 / 'none' 판 밖 */
  pressAction(): 'cough' | 'cooldown' | 'none' | 'nod' {
    if (this.phase !== 'day') return 'none';
    const s = this.ins;
    if (s && s.talk > 0) {
      // 본부장 말걸기 중 = '네네'(점검당 1회 −nodShortenSec)
      if (!s.nodded) { s.nodded = true; s.talk = Math.max(1e-6, s.talk - (this.content.insp!.raw.player?.nodShortenSec ?? 0.5)); this.events.push({ t: this.t, type: 'inspTalk', stage: 'nod', lineKey: null }); }
      return 'nod';
    }
    if (this.coughCooldown > 0 || this.coughTell > 0) return 'cooldown';
    const cg = this.content.def.cough;
    this.coughs++;
    this.coughCooldown = cg.cooldownSec;
    this.coughTell = cg.tellSec;
    this.events.push({ t: this.t, type: 'cough', stage: 'tell', members: [] });
    if (cg.tellSec <= 0) this.coughHit();
    return 'cough';
  }

  drainEvents(): CrackEvent[] { const e = this.events; this.events = []; return e; }

  // ── 진행 ──

  advance(dt: number): void {
    const step = this.content.fixedStepSec;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= step - 1e-9 && this.phase !== 'ended') { this.acc -= step; this.step(); }
  }

  step(): void {
    const dt = this.content.fixedStepSec;
    if (this.phase === 'ended') return;
    this.t += dt;
    if (this.phase === 'intro') {
      this.introLeft -= dt;
      this.updateSight();
      if (this.introLeft <= 1e-9) {
        this.phase = 'day';
        this.events.push({ t: this.t, type: 'phase', phase: 'day' });
        if (this.heldDir) this.player.setHeldDir(this.heldDir);
      }
      return;
    }
    this.dayTime += dt;
    const fin = this.content.fin;
    if (fin && !this.finale && this.dayTime >= this.content.dayPhaseSec - fin.F - 1e-9) { this.finale = true; this.events.push({ t: this.t, type: 'finale' }); }
    const mo = this.content.mood;
    if (mo && mo.atSec !== null && !this.moodFired && this.dayTime >= mo.atSec - 1e-9) { this.moodFired = true; this.events.push({ t: this.t, type: 'mood', id: mo.id }); }
    // 플레이어(본부장 말걸기 중에는 묶임)
    if (!this.ins?.talk && this.content.tap) this.tapStep(dt);
    else if (!this.ins?.talk) {
      this.player.step(dt, this.content.manual.speedTilesPerSec);
      this.player.drainManualEvents();
      this.facing = this.heldDir ? DIR_ANGLE[this.heldDir] : this.player.facing;
    }
    this.camera.step(this.player.y, dt * 60, this.player.moveDy, this.player.x);
    if (this.coughCooldown > 0) this.coughCooldown = Math.max(0, this.coughCooldown - dt);
    if (this.coughTell > 0) { this.coughTell -= dt; if (this.coughTell <= 1e-9) { this.coughTell = 0; this.coughHit(); } }
    this.updateSight();
    if (this.ins) this.inspStep(dt);
    this.schedule();
    for (const m of this.members) this.stepMember(m, dt);
    this.updateSight();
    this.gaugeStep(dt);
    // 팀 업무 게이지: 자리에서 일하는 팀원 1명당 1/(인원 × 근무초 × sitShareForFull)
    const n = this.members.length;
    const working = this.members.filter((m) => m.state === 'work').length;
    if (!fin) this.work += working * dt / (n * this.content.dayPhaseSec * this.content.def.work.sitShareForFull);
    // A: 막판 자리 기여 ×workMul, 분모 정규화(모두 끝까지 자리면 최종값 같음)
    else this.work += working * (this.finale ? fin.workMul : 1) * dt / (n * (fin.normalize ? this.content.dayPhaseSec - fin.F + fin.F * fin.workMul : this.content.dayPhaseSec) * this.content.def.work.sitShareForFull);
    const fu = this.fairness.fun;
    // QA: 동시 행동 수(헛기침 얼음·위장은 직전 상태로, 들킴 복귀는 제외)
    if (fu) fu.maxActive = Math.max(fu.maxActive, this.members.filter((m) => { const st = m.state === 'frozen' || m.state === 'disguise' ? m.prev : m.state; return st !== 'work' && st !== 'gone' && !(st === 'back' && m.backReason !== 'act'); }).length);
    if (this.dayTime >= this.content.dayPhaseSec - 1e-9) this.finish();
  }

  /** 시계(분): window.startMin → endMin(17:48 팀 마감, 정시 전) */
  get clockMin(): number {
    const w = this.content.def.window;
    if (this.content.fin) return crackClock(this.content.dayPhaseSec, w, this.content.fin).min(this.dayTime);
    return w.startMin + (w.endMin - w.startMin) * Math.min(1, this.dayTime / this.content.dayPhaseSec);
  }

  get introRemaining(): number { return this.phase === 'intro' ? Math.max(0, this.introLeft) : 0; }

  /** 플레이어 위치(타일 연속 좌표) */
  get eye(): Vec { return { x: this.player.x, y: this.player.y }; }

  private memberAt(x: number, y: number): boolean {
    for (const m of this.members) if (m.state !== 'gone' && Math.floor(m.x) === x && Math.floor(m.y) === y) return true;
    return false;
  }

  /** 시선 판정(그리기와 같은 함수: canSee + 카메라 화면 안) */
  private updateSight(): void {
    const eye = this.eye;
    for (const m of this.members) {
      m.onScreen = this.camera.isOnScreen(m.y, m.x);
      const vis = m.state !== 'gone' && canSee(this.map, eye, this.facing, this.cone, { x: m.x, y: m.y });
      m.seen = vis && (m.onScreen || !this.content.def.catch.offscreenNoGain);
    }
  }

  private activeCount(): number {
    return this.members.filter((m) => m.state !== 'work' && m.state !== 'gone' && !(m.state === 'back' && m.backReason !== 'act')).length;
  }

  private schedule(): void {
    const D = this.content.dayPhaseSec;
    // B: 점검 전조 ~ 해방 러시 시작까지 새 전조 없음(시각이 지난 행동은 대기)
    const s = this.ins;
    if (s && s.st !== 'wait' && s.st !== 'done') return;
    const fin = this.content.fin, fu = this.fairness?.fun;
    const maxC = this.finale ? fin!.maxConcurrent : this.content.def.maxConcurrent;
    const gap = fin?.gapSec ?? (this.content.insp?.raw.rush?.gapSec ?? 0.8);
    for (const p of this.plan) {
      if (p.buddyOf || p.status !== 'pending' || p.atSec > this.dayTime) continue;
      if (this.dayTime > D - p.act.tellSec - 1) { p.status = 'dropped'; continue; }
      const m = this.members[p.member]!;
      if (m.state !== 'work' || this.dayTime < m.cooldownUntil) continue;
      const mt = p.pair ? this.members[p.pair.member]! : null;
      if (this.activeCount() + (mt ? 1 : 0) >= maxC) { this.revert(p); continue; }
      // 막판·러시·분위기 행동은 전조 시작 간격 ≥ gap
      const gapOn = !!fu && (this.finale || !!p.tag);
      if (gapOn && this.t - this.lastTell < gap - 1e-9) continue;
      // 플레이어 시선이 자기에게 없을 때만(플레이어 쪽 '상사 idle'과 대칭)
      if (canSee(this.map, this.eye, this.facing, this.cone, { x: m.x, y: m.y })) continue;
      if (mt && (mt.state !== 'work' || this.dayTime < mt.cooldownUntil || canSee(this.map, this.eye, this.facing, this.cone, { x: mt.x, y: mt.y }))) { this.revert(p); continue; }
      if (fu && this.finale) fu.finaleActs++;
      this.lastTell = this.t;
      // 막판에 늦게 시작하는 로비 행동도 커피로(정시 직전 로비 = 퇴근 오독 방지)
      if (this.finale && !fin!.acts.includes(p.act.id)) p.act = this.content.def.acts.find((a) => a.id === fin!.acts[fin!.acts.length - 1]) ?? p.act;
      this.startTell(m, p);
      if (mt) {
        this.startTell(mt, p.pair!);
        m.mate = mt.index; mt.mate = m.index;
        m.tellLeft = mt.tellLeft = Math.max(MIN_TELL_SEC, this.content.mood!.raw.event.tellSec ?? 0.6);
        this.events.push({ t: this.t, type: 'buddy', stage: 'tell', members: [m.id, mt.id] });
      }
    }
  }

  private startTell(m: CrackMemberRt, p: PlannedAct): void {
    if (m.seen) this.fairness.startedWhileSeen++;
    // QA(독립 측정): 실제 전조 시작 시각끼리 비교. 막판·러시·분위기 행동이 직전 전조와 gap 미만이면 위반(짝꿍 뒤 팀원 동시 시작 제외)
    const fu = this.fairness?.fun;
    if (fu) {
      const gap = this.content.fin?.gapSec ?? (this.content.insp?.raw.rush?.gapSec ?? 0.8);
      if ((this.finale || !!p.tag) && !p.buddyOf && this.t - this.lastTellEv < gap - 1e-6) fu.tellStartGapViolations++;
      this.lastTellEv = this.t;
    }
    p.status = 'started';
    m.act = p;
    m.state = 'tell';
    m.tellLeft = Math.max(MIN_TELL_SEC, p.act.tellSec);
    m.tellElapsed = 0;
    m.gauge = 0;
    m.coughedInTell = false;
    if (!m.onScreen) this.fairness.offscreenTells++;
    this.events.push({ t: this.t, type: 'tell', member: m.id, act: p.act.id, fake: p.fake, offscreen: !m.onScreen });
  }

  /** 짝꿍: 빈 동시 칸 2개가 deferMaxSec 안에 안 나면 개별 행동 2건으로 되돌림 */
  private revert(p: PlannedAct): void {
    const q = p.pair;
    if (!q || this.dayTime < p.atSec + (this.content.mood!.raw.deferMaxSec ?? 3) - 1e-9) return;
    p.pair = q.buddyOf = undefined;
    this.events.push({ t: this.t, type: 'buddy', stage: 'revert', members: [this.members[p.member]!.id, this.members[q.member]!.id] });
  }

  // ── B 본부장 점검(기존 본부장 콘·속도, 경로만 로비 ↔ 팀 통로) ──

  private inspStep(dt: number): void {
    const I = this.content.insp!, s = this.ins!, R = I.raw, P = R.player ?? {}, fu = this.fairness.fun!;
    const ev = (stage: 'tell' | 'enter' | 'lookTell' | 'look' | 'exit' | 'cutoff') => this.events.push({ t: this.t, type: 'insp', stage });
    const onFloor = s.st === 'in' || s.st === 'lookTell' || s.st === 'look' || s.st === 'out';
    if (s.talk > 0) {
      s.talk -= dt;
      if (s.talk <= 1e-9) {
        s.talk = 0;
        this.events.push({ t: this.t, type: 'inspTalk', stage: 'end', lineKey: P.afterLineKey ?? null });
        if (this.heldDir) this.player.setHeldDir(this.heldDir);
      }
    }
    if (onFloor && this.dayTime >= I.leaveBySec - 1e-9) fu.inspOnFloorAfterLeaveByTicks++;
    if (onFloor && !s.cut && (this.dayTime - s.enterT > I.maxOnFloor + 1e-9 || this.dayTime >= I.leaveBySec - 1e-9)) {
      // 안전장치: 콘 끄고 가장 짧은 길로 퇴장
      s.cut = true; s.cone = false; s.looks = I.looks; fu.inspCutoffs++; ev('cutoff');
      s.path = findPath(this.map, tileOf(s), s.door) ?? []; s.pathI = 0; s.st = 'out'; s.back = true;
    }
    if ((s.st === 'gone' || s.st === 'done') && s.vis) { this.inspWalk(s, 'trail', dt, null); if (s.trailI >= s.trail.length) { s.vis = false; s.moving = false; } }
    if (!s.route.length) {
      // [사양 차이] 로비 → 팀 통로가 12~18칸이라 maxOnFloor(8~10초) 안에 왕복 불가 → 같은 경로의 팀 통로 쪽 k칸만 걸음
      // (층 위 = 왕복 + 둘러보기 + 여유 0.5초 ≤ maxOnFloor). 들어오고 나가는 칸 = 그 경로 위(로비 쪽 화면 끝 화살표 방향 그대로)
      const k = Math.max(1, Math.floor((I.maxOnFloor - I.looks * (I.stopTellSec + I.lookSec) - 0.5) * I.speed / 2));
      // T-409(BUG-091): 플레이어 시작 칸을 피하는 길이 +2칸 안에 있으면 그 길(시작 칸에 서 있는 팀장과 등장 칸이 겹치지 않게)
      const ps = this.content.playerStart, base = findPath(this.map, this.content.lobby, I.anchor) ?? [];
      const alt = findPath(this.map, this.content.lobby, I.anchor, (x, y) => x === ps.x && y === ps.y);
      const full = alt && alt.length <= base.length + 2 ? alt : base;
      s.door = full[full.length - 1 - k] ?? this.content.lobby;
      s.path = full.slice(Math.max(0, full.length - k));
      // T-409(BUG-091): 문 칸 앞 구간(로비 → 문 칸) = 층 밖 접근로. 판정·시각(전조 시작·등장·퇴장)은 그대로 두고 그림만 걸어 들어옴
      s.route = [this.content.lobby, ...full.slice(0, Math.max(0, full.length - k))];
    }
    if (!s.vis && (s.st === 'wait' || s.st === 'tell')) {
      // 로비 쪽으로 거슬러 첫 '화면 밖' 칸(없으면 로비 = 출입구)에서, 등장 시각(전조 끝)에 문 칸에 닿도록 미리 걷기 시작.
      // 걷는 동안 콘 없음·판정 없음·층 위 시간 제외. 화면에 보이기 시작하는 때가 전조보다 앞설 수 있음 = 예고가 더 길어질 뿐
      const i0 = this.offIndex(s.route, s.route.length - 1), n = s.route.length - 1 - i0;
      if (this.dayTime >= I.startSec + I.tellSec - n / I.speed - 1e-9) {
        const sp = tileCenter(s.route[i0]!);
        s.x = sp.x; s.y = sp.y; s.trail = s.route.slice(i0 + 1); s.trailI = 0; s.vis = true;
        if (s.trail[0]) s.facing = Math.atan2(s.trail[0].y + 0.5 - sp.y, s.trail[0].x + 0.5 - sp.x);
      }
    }
    // 팀 통로 중심 쪽을 봄. 이미 중심 가까이(1.5칸 안)면 걸어온 통로 쪽으로 돌아봄
    const toCenter = () => { s.facing = Math.hypot(I.center.y - s.y, I.center.x - s.x) < 1.5 ? s.facing + Math.PI : Math.atan2(I.center.y - s.y, I.center.x - s.x); };
    switch (s.st) {
      case 'wait':
        if (s.vis) this.inspWalk(s, 'trail', dt, I.startSec + I.tellSec - this.dayTime);
        if (this.dayTime < I.startSec - 1e-9) break;
        s.st = 'tell'; s.left = I.tellSec; s.tellT = this.dayTime; fu.inspCount++;
        ev('tell');
        // 전조 중이던 팀원은 앉고 그 행동은 대기열로(페이크·기세 꺾기로 세지 않음)
        for (const m of this.members) {
          if (m.state !== 'tell' && !(m.state === 'frozen' && m.prev === 'tell')) continue;
          m.act!.status = 'pending';
          this.events.push({ t: this.t, type: 'tellCancel', member: m.id });
          this.sit(m);
        }
        break;
      case 'tell': {
        s.left -= dt;
        if (s.vis) this.inspWalk(s, 'trail', dt, s.left);
        if (s.left > 1e-9) break;
        fu.inspTellMinSec = Math.min(fu.inspTellMinSec ?? 1e9, this.dayTime - s.tellT);
        const c = tileCenter(s.door);
        s.x = c.x; s.y = c.y; s.pathI = 0; s.moving = false;
        s.st = 'in'; s.enterT = this.dayTime; s.cone = true; ev('enter');
        break;
      }
      case 'lookTell': s.left -= dt; if (s.left <= 1e-9) { s.st = 'look'; s.left = I.lookSec; toCenter(); ev('look'); } break;
      case 'look':
        s.left -= dt;
        if (s.left > 1e-9) break;
        if (!s.back) { s.back = true; s.path = findPath(this.map, tileOf(s), s.door) ?? []; s.pathI = 0; }
        s.st = 'out';
        break;
      case 'in': case 'out': {
        // 부장·임원: 나가는 길 중간에서 한 번 더 멈춰 둘러보기 [추측: 사양에 두 번째 위치 없음]
        if (s.st === 'out' && s.looks < I.looks && s.pathI >= s.path.length >> 1) { s.looks++; s.st = 'lookTell'; s.left = I.stopTellSec; ev('lookTell'); break; }
        this.inspWalk(s, 'path', dt, null);
        if (s.pathI < s.path.length) break;
        s.moving = false;
        if (s.st === 'in') { s.looks++; s.st = 'lookTell'; s.left = I.stopTellSec; ev('lookTell'); break; }
        s.st = 'gone'; s.cone = false; s.exitT = this.dayTime; s.rushAt = this.dayTime + (R.rush?.delaySec ?? 0.3); ev('exit');
        {
          // T-409(BUG-091): 문 칸에서 로비 쪽으로 첫 '화면 밖' 칸(없으면 로비 = 출입구)까지 걸어 나간 뒤 사라짐(그리기 전용, 판정·러시 시각 불변)
          const r = s.route, j = this.offIndex(r, r.length - 1);
          s.trail = r.slice(j, r.length - 1).reverse(); s.trailI = 0;
          if (s.trail.length === 0) s.vis = false;
        }
        break;
      }
      case 'gone': {
        if (this.dayTime < s.rushAt - 1e-9) break;
        s.st = 'done';
        // 해방 러시: 밀린 행동(오래된 순) 최대 maxActs건, 모자라면 pullAheadSec 안의 다음 행동을 당김. 새 행동 없음
        const rs = R.rush ?? {}, mx = rs.maxActs ?? 2;
        const ok = (p: PlannedAct) => p.status === 'pending' && !p.pair && !p.buddyOf && p.tag !== 'mood';
        const due = this.plan.filter((p) => ok(p) && p.atSec <= this.dayTime).slice(0, mx);
        due.push(...this.plan.filter((p) => ok(p) && p.atSec > this.dayTime && p.atSec <= this.dayTime + (rs.pullAheadSec ?? 6)).slice(0, mx - due.length));
        due.forEach((p, i) => { p.atSec = this.dayTime + i * (rs.gapSec ?? 0.8); p.tag = 'rush'; });
        this.events.push({ t: this.t, type: 'rush', members: this.members.filter((m) => m.state === 'work').map((m) => m.id) });
        break;
      }
      default: break;
    }
    s.on = (s.st === 'in' || s.st === 'lookTell' || s.st === 'look' || s.st === 'out') && this.camera.isOnScreen(s.y, s.x);
    if (I.sneak && !this.sneakDone && s.enterT > 0) this.sneakStep(I, s);
    // 플레이어 게이지: 콘 안 + 본부장 화면 안 + 방향 입력 중일 때만 상승. 멈춤 = 위장
    if (!s.cone || s.talk > 0) return;
    const seen = s.on && canSee(this.map, s, s.facing, I.cone, this.eye);
    if (seen && this.heldDir) {
      if (!s.on) fu.inspGainOffscreenTicks++;
      if (this.dayTime >= I.leaveBySec - 1e-9) fu.inspJudgeAfterLeaveByTicks++;
      s.gauge = Math.min(1, s.gauge + (P.gainPerSecMovingInCone ?? 1) * dt);
    } else if (!seen) s.gauge = Math.max(0, s.gauge - (P.decayPerSec ?? 0.6) * dt);
    if (!s.brink && s.gauge >= (P.brinkAt ?? 0.6) - 1e-9) { s.brink = true; this.events.push({ t: this.t, type: 'inspGauge', level: 'brink' }); }
    if (s.gauge < (P.fullAt ?? 1) - 1e-9 || s.talks >= (P.maxTalksPerInspection ?? 1)) return;
    if (s.tellT < 0 || s.enterT - s.tellT < 1 - 1e-6) fu.inspTalkNoTell++;
    if (this.dayTime >= I.leaveBySec - 1e-9) fu.inspTalkAfterLeaveBy++;
    s.talks++; s.talk = P.talkSec ?? 2; s.gauge = 0;
    if (P.coneOffAfterTalk !== false) s.cone = false;
    this.player.setHeldDir(null);
    this.events.push({ t: this.t, type: 'inspTalk', stage: 'start', lineKey: I.talkKey });
  }

  /**
   * T-411(D-266 ①) 점검 중 '몰래 행동' 1건: 본부장이 층 위(콘 켜짐·cutoff 아님)에 있는 동안 등장 + delaySec 이후,
   * 본부장 콘 밖·플레이어 시선 밖의 자리 팀원 1명(시드 roll로 고름)이 전조(≥ 0.4초, 기존 전조 그대로) 뒤 자리 딴짓.
   * 동시 행동 상한·17:20 − 전조 이전만. 그 팀원의 다음 대기 행동을 바꿔 씀(없으면 1건 추가). 본부장이 층을 나가면 포기
   */
  private sneakStep(I: NonNullable<CrackdownContent['insp']>, s: CrackInspRt): void {
    const sn = I.sneak!, fu = this.fairness.fun!;
    const onFloor = s.st === 'in' || s.st === 'lookTell' || s.st === 'look' || s.st === 'out';
    if (!onFloor || s.cut) { if (s.st === 'gone' || s.st === 'done') this.sneakDone = true; return; }
    if (this.dayTime < s.enterT + sn.delaySec - 1e-9) return;
    if (this.dayTime > I.leaveBySec - sn.act.tellSec - 1 - 1e-9) { this.sneakDone = true; return; }
    if (this.activeCount() >= this.content.def.maxConcurrent) return;
    const cands = this.members.filter((m) => m.state === 'work' && this.dayTime >= m.cooldownUntil && !m.seen
      && !canSee(this.map, this.eye, this.facing, this.cone, { x: m.x, y: m.y }) && !canSee(this.map, s, s.facing, I.cone, { x: m.x, y: m.y }));
    if (cands.length === 0) return;
    const m = cands[Math.min(cands.length - 1, Math.floor(sn.roll * cands.length))]!;
    this.sneakDone = true;
    let p = this.plan.find((q) => q.member === m.index && q.status === 'pending' && !q.pair && !q.buddyOf && !q.tag);
    if (!p) { p = { member: m.index, atSec: this.dayTime, act: sn.act, fake: false, status: 'pending' }; this.plan.push(p); }
    p.atSec = Math.round(this.dayTime * 100) / 100; p.act = sn.act; p.fake = false; p.tag = 'sneak';
    if (s.st === 'wait' || s.st === 'tell' || this.activeCount() >= this.content.def.maxConcurrent || this.dayTime >= I.leaveBySec - 1e-9) fu.sneakBad = (fu.sneakBad ?? 0) + 1;
    fu.sneakStarts = (fu.sneakStarts ?? 0) + 1;
    this.lastTell = this.t;
    this.startTell(m, p);
  }

  /**
   * T-409 본부장 걷기(층 위 path / 층 밖 trail). 층 밖 접근로에서 다음 칸에 플레이어가 서 있으면 +2칸 안에서 돌아감(없으면 그대로 지나감). 층 위 경로는 그대로(판정 시각 불변).
   * due(초) = 접근로에서 이 시간 안에 문 칸에 닿아야 함 → 남은 칸이 많으면 그만큼만 빨라짐(보통은 기본 속도 그대로)
   */
  private inspWalk(s: CrackInspRt, which: 'path' | 'trail', dt: number, due: number | null): void {
    const left = which === 'path' ? s.path.length - s.pathI : s.trail.length - s.trailI;
    let budget = Math.max(this.content.insp!.speed, due !== null && left > 0 ? left / Math.max(dt, due) : 0) * dt;
    s.moving = false;
    for (let guard = 0; budget > 1e-12 && guard < 64; guard++) {
      const path = which === 'path' ? s.path : s.trail, i = which === 'path' ? s.pathI : s.trailI;
      if (i >= path.length) break;
      const nt = path[i]!, here = tileOf(s), pt = this.player.tile;
      if (which === 'trail' && (here.x !== nt.x || here.y !== nt.y) && pt.x === nt.x && pt.y === nt.y) {
        const goal = path[path.length - 1]!;
        const alt = goal.x === pt.x && goal.y === pt.y ? null : findPath(this.map, here, goal, (x, y) => x === pt.x && y === pt.y);
        if (alt && alt.length > 0 && alt.length <= path.length - i + 2) {
          s.trail = alt; s.trailI = 0;
          continue;
        }
      }
      const c = tileCenter(nt), dx = c.x - s.x, dy = c.y - s.y, d = Math.hypot(dx, dy);
      if (d > 1e-9) s.facing = Math.atan2(dy, dx);
      s.moving = true;
      if (d <= budget) { s.x = c.x; s.y = c.y; budget -= d; if (which === 'path') s.pathI++; else s.trailI++; } else { s.x += dx / d * budget; s.y += dy / d * budget; budget = 0; }
    }
  }

  /** route[from]에서 로비 쪽(앞 순번)으로 거슬러 본부장 그림이 화면에 안 걸리는 첫 칸 순번. 없으면 0(로비 = 출입구) */
  private offIndex(route: readonly Tile[], from: number): number {
    const cam = this.camera;
    for (let i = Math.min(from, route.length - 1); i > 0; i--) {
      const c = tileCenter(route[i]!);
      // 발(+0.5)·머리(−2, 스프라이트 키) 모두 화면 밖
      if (!cam.isOnScreen(c.y + 0.5, c.x) && !cam.isOnScreen(c.y - 2, c.x) && !cam.isOnScreen(c.y - 0.75, c.x)) return i;
    }
    return 0;
  }

  private setPath(m: CrackMemberRt, goal: Tile): boolean {
    const from = tileOf(m);
    const p = findPath(this.map, from, goal);
    if (!p) return false;
    m.path = p; m.pathI = 0;
    return true;
  }

  private goBack(m: CrackMemberRt, why: BackReason): void {
    m.backReason = why;
    m.reactLeft = null;
    m.blockWait = 0; m.blocked = false;
    if (!this.setPath(m, m.seat) || m.path.length === 0) { this.sit(m); return; }
    m.state = 'back';
  }

  private sit(m: CrackMemberRt): void {
    const c = tileCenter(m.seat);
    m.x = c.x; m.y = c.y; m.facing = DIR_ANGLE[m.seatFacing];
    m.state = 'work'; m.act = null; m.path = []; m.pathI = 0; m.gauge = 0; m.reactLeft = null; m.blocked = false; m.blockWait = 0;
    if (m.mate !== undefined) { const o = this.members[m.mate]!; if (o.mate === m.index) o.mate = undefined; m.mate = undefined; }
  }

  private stepMember(m: CrackMemberRt, dt: number): void {
    switch (m.state) {
      case 'work': case 'gone': return;
      case 'frozen':
        m.freezeLeft -= dt;
        if (m.freezeLeft <= 1e-9) m.state = m.prev;
        return;
      case 'disguise':
        if (m.seen) m.resumeLeft = m.reactSec;
        else { m.resumeLeft -= dt; if (m.resumeLeft <= 1e-9) m.state = m.prev; }
        return;
      case 'tell': {
        m.tellLeft -= dt; m.tellElapsed += dt;
        if (m.tellLeft > 1e-9) return;
        const fs = this.fairness;
        fs.tellMinSec = fs.tellMinSec === null ? m.tellElapsed : Math.min(fs.tellMinSec, m.tellElapsed);
        if (m.tellElapsed < MIN_TELL_SEC - 1e-6) fs.tellViolations++;
        const p = m.act!;
        if (p.tag === 'sneak' && fs.fun) fs.fun.sneakTellMinSec = Math.min(fs.fun.sneakTellMinSec ?? 1e9, m.tellElapsed);
        if (p.fake) {
          const ignored = !m.coughedInTell;
          if (ignored) this.cnt.ignoredFake++;
          this.events.push({ t: this.t, type: 'fakeEnd', member: m.id, ignored });
          this.sit(m);
          return;
        }
        if (m.seen) { this.cnt.deterred++; this.events.push({ t: this.t, type: 'deterred', member: m.id }); this.sit(m); return; }
        this.events.push({ t: this.t, type: 'actStart', member: m.id, act: p.act.id });
        const goal = p.act.id === 'away' ? this.content.lobby : p.act.id === 'coffee' ? this.content.coffee : null;
        if (goal && p.act.speedTilesPerSec && this.setPath(m, goal) && m.path.length > 0) {
          // 짝꿍 뒤 팀원: 앞 팀원 1칸 뒤(같은 목적지 앞 칸)에 멈춤
          if (p.buddyOf && m.mate !== undefined && m.path.length > 1) m.path.pop();
          if (p.act.id === 'away') this.cnt.aways++;
          m.state = 'out';
        } else { m.state = 'stay'; m.stayLeft = p.act.staySec; }
        return;
      }
      case 'stay':
        this.react(m, dt);
        if (m.state !== 'stay') return;
        m.stayLeft -= dt;
        if (m.stayLeft > 1e-9) return;
        if (Math.floor(m.x) === m.seat.x && Math.floor(m.y) === m.seat.y) { this.sit(m); return; }
        if (m.act?.act.returnToSeat === false) { m.state = 'gone'; return; }
        this.goBack(m, 'act');
        return;
      case 'out': case 'back': {
        if (m.state === 'out' || m.backReason === 'act') this.react(m, dt);
        if (m.state !== 'out' && m.state !== 'back') return;
        let speed = m.act?.act.speedTilesPerSec ?? this.content.def.acts.find((a) => a.speedTilesPerSec)?.speedTilesPerSec ?? 2.2;
        if (this.content.mood) speed = Math.min(this.tr[m.index].speedTilesPerSec ?? speed, m.mate !== undefined ? this.tr[m.mate].speedTilesPerSec ?? speed : speed);
        this.move(m, dt, speed);
        return;
      }
    }
  }

  /** 콘 안이면 반응 시간 뒤 멈춤(위장). 사람 반응 범위라 '빠르게 돌아보면 잡힌다' */
  private react(m: CrackMemberRt, dt: number): void {
    if (!m.seen) { m.reactLeft = null; return; }
    m.reactLeft = (m.reactLeft ?? m.reactSec) - dt;
    if (m.reactLeft > 1e-9) return;
    m.reactLeft = null;
    m.prev = m.state;
    m.state = 'disguise';
    m.resumeLeft = m.reactSec;
    this.events.push({ t: this.t, type: 'disguise', member: m.id });
  }

  private move(m: CrackMemberRt, dt: number, speed: number): void {
    let budget = speed * dt;
    const goal = m.path[m.path.length - 1];
    while (budget > 1e-12 && m.pathI < m.path.length) {
      const nt = m.path[m.pathI]!;
      const here = tileOf(m);
      const pt = this.player.tile;
      if ((here.x !== nt.x || here.y !== nt.y) && pt.x === nt.x && pt.y === nt.y) {
        // 길 막기(기존 playerPassesThreatNpc false와 대칭): 우회 경로가 짧으면 돌아가고, 아니면 waitSec 기다린 뒤 자리로
        const alt = goal ? findPath(this.map, here, goal, (x, y) => x === pt.x && y === pt.y) : null;
        if (alt && alt.length > 0 && alt.length <= m.path.length - m.pathI + REROUTE_EXTRA) { m.path = alt; m.pathI = 0; continue; }
        // 칸 중심으로 붙어서 기다림
        const c = tileCenter(here);
        m.x = c.x; m.y = c.y;
        if (!m.blocked) { m.blocked = true; this.events.push({ t: this.t, type: 'blocked', member: m.id }); }
        m.blockWait += dt;
        const bl = this.content.def.block;
        if (m.state === 'out' && bl.thenReturnToSeat && m.blockWait >= bl.waitSec - 1e-9) {
          this.cnt.blockReturn++;
          this.events.push({ t: this.t, type: 'blockReturn', member: m.id, lineKey: bl.lineKey });
          this.goBack(m, 'block');
        }
        return;
      }
      m.blocked = false; m.blockWait = 0;
      const c = tileCenter(nt);
      const dx = c.x - m.x, dy = c.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-9) m.facing = Math.atan2(dy, dx);
      if (d <= budget) { m.x = c.x; m.y = c.y; budget -= d; m.pathI++; }
      else { m.x += (dx / d) * budget; m.y += (dy / d) * budget; budget = 0; }
    }
    if (m.pathI < m.path.length) return;
    // 도착
    if (m.state === 'back') { this.events.push({ t: this.t, type: 'arrive', member: m.id, where: 'seat' }); this.sit(m); return; }
    const p = m.act;
    this.events.push({ t: this.t, type: 'arrive', member: m.id, where: p?.act.id === 'away' ? 'lobby' : 'coffee' });
    m.state = 'stay';
    m.stayLeft = p?.act.staySec ?? 0;
  }

  /** 들킴 게이지: 행동 중(목적지로 걷기·머묾·막혀 기다림)이고 플레이어 콘에 보일 때만. 화면 밖·멈춤 = 0 */
  private gaugeStep(dt: number): void {
    const ct = this.content.def.catch, md = this.content.mood?.raw;
    const acting = (m: CrackMemberRt) => m.state === 'out' || (m.state === 'stay' && !!m.act);
    for (const m of this.members) {
      // 짝꿍: 둘 중 하나라도 보이면 상승(1배, 게이지 공유)
      const mt = m.mate !== undefined ? this.members[m.mate]! : null;
      const by = m.seen ? m : mt && mt.seen && acting(mt) ? mt : null;
      if (!by || !acting(m)) continue;
      if (!by.onScreen) this.fairness.offscreenGainTicks++;
      // 나른한 오후 창 안 자리 딴짓 ×catchGainMul
      const mul = md?.catchGainMul && m.act?.tag === 'mood' && m.act.act.id === md.forceAct ? md.catchGainMul : 1;
      m.gauge = Math.min(1, m.gauge + ct.gainPerSecInCone * mul * dt);
      if (m.gauge < 1 - 1e-9) continue;
      this.cnt.caught++;
      const keys = ct.lineKeys;
      const lineKey = mt ? md.event?.caughtLineKey ?? null : keys.length > 0 ? keys[this.catchLine++ % keys.length]! : null;
      this.events.push({ t: this.t, type: 'caught', member: m.id, lineKey });
      if (mt) {
        this.events.push({ t: this.t, type: 'buddy', stage: 'caught', members: [m.id, mt.id] });
        mt.cooldownUntil = this.dayTime + ct.cooldownAfterCatchSec;
        this.goBack(mt, 'caught');
      }
      m.cooldownUntil = this.dayTime + ct.cooldownAfterCatchSec;
      this.goBack(m, 'caught');
    }
    // QA 불변식: 멈춘 팀원은 이번 스텝에 게이지가 오르지 않았음(위 조건으로 보장, 상태 기준 재확인)
    for (const m of this.members) if ((m.state === 'disguise' || m.state === 'frozen') && m.reactLeft !== null) this.fairness.stoppedGainTicks++;
  }

  private coughHit(): void {
    const cg = this.content.def.cough;
    const e = this.eye;
    const hit: string[] = [];
    for (const m of this.members) {
      if (m.state === 'work' || m.state === 'gone') continue;
      if (Math.hypot(m.x - e.x, m.y - e.y) > cg.radiusTiles + 1e-9) continue;
      if (m.state === 'tell') m.coughedInTell = true;
      hit.push(m.id);
      if (m.state === 'frozen') { m.freezeLeft = Math.max(m.freezeLeft, cg.freezeSec); continue; }
      if (m.state === 'disguise') continue;
      m.prev = m.state;
      m.state = 'frozen';
      m.freezeLeft = cg.freezeSec;
      m.reactLeft = null;
    }
    this.events.push({ t: this.t, type: 'cough', stage: 'hit', members: hit });
  }

  /** ★3 '함께 마감'의 팀원 판정(막판 HUD 자리 점과 같은 함수: 표시 = 판정) */
  atSeat(m: CrackMemberRt): boolean { return Math.floor(m.x) === m.seat.x && Math.floor(m.y) === m.seat.y && m.state !== 'gone'; }

  /** 17:48 팀 마감: 별·점수(데이터 키 그대로) */
  private finish(): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const d = this.content.def;
    const work = this.work;
    const allAtSeat = this.members.every((m) => this.atSeat(m));
    const tNeed = typeof d.stars['s3NeedWork'] === 'number' ? d.stars['s3NeedWork'] as number : 1;
    const allTogether = allAtSeat && work >= tNeed - 1e-9;
    const escaped = this.members.filter((m) => m.state === 'gone').length;
    const lvl = (k: number): boolean => {
      const s = d.stars;
      const w = s[`s${k}NeedWork`], me = s[`s${k}MaxEscaped`], mc = s[`s${k}MaxCoughs`], at = s[`s${k}AllTogether`];
      if (typeof w === 'number' && work < w - 1e-9) return false;
      if (typeof me === 'number' && escaped > me) return false;
      if (typeof mc === 'number' && this.coughs > mc) return false;
      if (at === true && !allTogether) return false;
      return true;
    };
    let stars = 0;
    for (let k = 1; k <= 3 && lvl(k); k++) stars = k;
    const counts: Record<string, number> = {
      workPerTenth: Math.floor(Math.min(1, work) * 10 + 1e-9),
      workDone: work >= 1 - 1e-9 ? 1 : 0,
      togetherAll: allTogether ? 1 : 0,
      ignoredFake: this.cnt.ignoredFake,
      catch: this.cnt.caught,
      blockReturn: this.cnt.blockReturn,
      remainingMember: this.members.length - escaped,
    };
    let score = 0;
    for (const [k, v] of Object.entries(d.points)) score += v * (counts[k] ?? 0);
    const keys = d.ui['resultKeys'];
    const titleKey = Array.isArray(keys) && keys[stars] ? keys[stars]! : `crack.result.s${stars}`;
    this.result = {
      stars, score: Math.max(0, Math.round(score)), titleKey, work, allTogether, allAtSeat, coughs: this.coughs, counts,
      caught: this.cnt.caught, blockReturns: this.cnt.blockReturn, ignoredFakes: this.cnt.ignoredFake, deterred: this.cnt.deterred, aways: this.cnt.aways,
      timeSec: this.content.introSec + this.dayTime, clockMin: this.clockMin,
      ...(this.fairness.fun ? { stats: {
        finaleActs: this.fairness.fun.finaleActs, actsTotal: this.plan.length, inspTalks: this.ins?.talks ?? 0, inspSneaks: this.fairness.fun.sneakStarts ?? 0, inspStartSec: this.ins && this.ins.tellT >= 0 ? this.ins.tellT : null,
        inspExitSec: this.ins && this.ins.exitT >= 0 ? this.ins.exitT : null, moodId: this.content.mood?.id ?? null, traits: [...(this.content.mood?.traits ?? [])],
      } } : {}),
    };
    this.events.push({ t: this.t, type: 'end' });
  }

  /** 결정론 지문(QA) */
  fingerprint(): string {
    return JSON.stringify([this.result, this.members.map((m) => [m.state, +m.x.toFixed(3), +m.y.toFixed(3)]), +this.player.x.toFixed(3), +this.player.y.toFixed(3), this.fairness]);
  }
}
