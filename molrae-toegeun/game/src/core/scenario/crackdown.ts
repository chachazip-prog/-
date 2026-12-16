/**
 * T-312 마감 챙기는 날(내부 id crackdown, REQ-044, D-219·D-220·D-221) 판정 — 렌더링 무관 순수 TS, 고정 스텝, 시드 결정론.
 * 플레이어 = 팀장(팀장 콘을 그대로 씀, 그리기 = 판정), 팀원 NPC = 플레이어가 받던 공정성 규칙을 거꾸로 적용:
 *  - 행동 시작 전조 ≥ 0.4초(데이터 tellSec, 하한 보정), 시선이 자기에게 없을 때만 시작
 *  - 화면 밖 팀원은 들킴 게이지 상승 없음, 멈춘(위장·헛기침 얼음) 팀원도 상승 없음
 *  - 콘 안에 들어오면 반응 시간(시드, reactSecRange) 뒤 멈춤 = 위장. 페이크 ≤ capChance(≤ 0.35), 같은 팀원 연속 페이크 없음
 * 점수·별은 데이터 키(scenario.json crackdown.points·stars) 그대로 계산. 들킴은 점수가 아니라 자리 복귀 효과뿐(D-220).
 */
import { CameraModel, type CameraView } from '../camera';
import { buildGridMap, isGateOnly, isWalkable, tileCenter, tileOf, type GridMap, type Tile, type Vec } from '../grid';
import { findPath } from '../pathfinding';
import { PlayerMover } from '../player';
import { createRng } from '../rng';
import { DIR_ANGLE, canSee, type ConeDef, type Dir } from '../vision';
import { MIN_TELL_SEC, type CrackActDef, type CrackdownContent } from '../../content/scenarioRules';

export type CrackPhase = 'intro' | 'day' | 'ended';
/** work 자리 근무 / tell 전조 / out 목적지로 / stay 머묾(커피·로비·자리 딴짓) / back 자리로 / disguise 위장 정지 / frozen 헛기침 정지 / gone 마감까지 안 옴 */
export type MemberState = 'work' | 'tell' | 'out' | 'stay' | 'back' | 'disguise' | 'frozen' | 'gone';
type BackReason = 'act' | 'caught' | 'block';

export interface PlannedAct {
  readonly member: number;
  readonly atSec: number;
  readonly act: CrackActDef;
  readonly fake: boolean;
  status: 'pending' | 'started' | 'dropped';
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
  | { t: number; type: 'end' };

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
  private cnt = { caught: 0, blockReturn: 0, ignoredFake: 0, deterred: 0, aways: 0 };
  private catchLine = 0;

  constructor(readonly content: CrackdownContent, opts: CrackdownOptions, seed: string = content.seed) {
    const c = content;
    this.map = buildGridMap(c.rows, c.legend);
    this.cone = c.def.cone;
    this.player = new PlayerMover(c.playerStart);
    this.player.manual = c.manual;
    this.player.canEnter = (x, y) => isWalkable(this.map, x, y) && !isGateOnly(this.map, x, y) && !this.memberAt(x, y);
    this.facing = DIR_ANGLE[c.playerFacing];
    this.player.facing = this.facing;
    this.camera = new CameraModel(c.camera, opts.view, this.map.height, this.player.y, this.map.width, this.player.x);
    this.introLeft = c.introSec;
    const rng = createRng(seed);
    const [r0, r1] = c.def.reactSecRange;
    this.members = c.members.map((m, i) => {
      const ctr = tileCenter(m.seat);
      return {
        id: m.id, index: i, seat: m.seat, seatFacing: m.seatFacing, reactSec: Math.round(rng.range(r0, r1) * 100) / 100,
        x: ctr.x, y: ctr.y, facing: DIR_ANGLE[m.seatFacing], state: 'work', prev: 'work', act: null,
        tellLeft: 0, tellElapsed: 0, stayLeft: 0, path: [], pathI: 0, backReason: 'act', gauge: 0, reactLeft: null, resumeLeft: 0,
        freezeLeft: 0, blockWait: 0, blocked: false, cooldownUntil: 0, coughedInTell: false, onScreen: true, seen: false,
      };
    });
    this.plan = this.buildPlan(rng);
    const fakes = this.plan.filter((p) => p.fake);
    let consec = 0;
    const lastFake = new Map<number, boolean>();
    for (const p of this.plan) { if (p.fake && lastFake.get(p.member)) consec++; lastFake.set(p.member, p.fake); }
    this.fairness = {
      tellMinSec: null, tellViolations: 0, offscreenGainTicks: 0, stoppedGainTicks: 0, offscreenTells: 0,
      actsPlanned: this.plan.length, fakesPlanned: fakes.length, fakeConsecutiveSameMember: consec, startedWhileSeen: 0,
    };
  }

  /** 행동 일정(시드): 팀원당 actsPerMemberRange회, 근무 구간 windowFrac 안, 서로 minGapSec 이상, 페이크 상한·같은 팀원 연속 금지 */
  private buildPlan(rng: ReturnType<typeof createRng>): PlannedAct[] {
    const d = this.content.def, D = this.content.dayPhaseSec;
    const acts = d.acts;
    if (acts.length === 0) return [];
    const lo = D * d.windowFrac[0], hi = D * d.windowFrac[1];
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
      const fake = roll < d.fake.chance && fakes < cap && !(d.fake.noConsecutiveSameMember && lastFake.get(r.member) === true);
      if (fake) fakes++;
      lastFake.set(r.member, fake);
      return { ...r, fake, status: 'pending' as const };
    });
  }

  // ── 입력 ──

  /** 패드(null = 손 뗌). 누른 방향을 바로 바라봄(벽 쪽이어도) — '보기 = 마지막 이동 방향' */
  setPad(dir: Dir | null): void {
    this.heldDir = dir;
    if (this.phase === 'day') this.player.setHeldDir(dir);
  }

  /** 행동 버튼 = 헛기침. 반환: 'cough' 시작 / 'cooldown' 쿨다운 중 / 'none' 판 밖 */
  pressAction(): 'cough' | 'cooldown' | 'none' {
    if (this.phase !== 'day') return 'none';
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
    // 플레이어
    this.player.step(dt, this.content.manual.speedTilesPerSec);
    this.player.drainManualEvents();
    this.facing = this.heldDir ? DIR_ANGLE[this.heldDir] : this.player.facing;
    this.camera.step(this.player.y, dt * 60, this.player.moveDy, this.player.x);
    if (this.coughCooldown > 0) this.coughCooldown = Math.max(0, this.coughCooldown - dt);
    if (this.coughTell > 0) { this.coughTell -= dt; if (this.coughTell <= 1e-9) { this.coughTell = 0; this.coughHit(); } }
    this.updateSight();
    this.schedule();
    for (const m of this.members) this.stepMember(m, dt);
    this.updateSight();
    this.gaugeStep(dt);
    // 팀 업무 게이지: 자리에서 일하는 팀원 1명당 1/(인원 × 근무초 × sitShareForFull)
    const n = this.members.length;
    const working = this.members.filter((m) => m.state === 'work').length;
    this.work += working * dt / (n * this.content.dayPhaseSec * this.content.def.work.sitShareForFull);
    if (this.dayTime >= this.content.dayPhaseSec - 1e-9) this.finish();
  }

  /** 시계(분): window.startMin → endMin(17:48 팀 마감, 정시 전) */
  get clockMin(): number {
    const w = this.content.def.window;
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
    for (const p of this.plan) {
      if (p.status !== 'pending' || p.atSec > this.dayTime) continue;
      if (this.dayTime > D - p.act.tellSec - 1) { p.status = 'dropped'; continue; }
      const m = this.members[p.member]!;
      if (m.state !== 'work' || this.dayTime < m.cooldownUntil) continue;
      if (this.activeCount() >= this.content.def.maxConcurrent) continue;
      // 플레이어 시선이 자기에게 없을 때만(플레이어 쪽 '상사 idle'과 대칭)
      if (canSee(this.map, this.eye, this.facing, this.cone, { x: m.x, y: m.y })) continue;
      if (m.seen) this.fairness.startedWhileSeen++;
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
        const speed = m.act?.act.speedTilesPerSec ?? this.content.def.acts.find((a) => a.speedTilesPerSec)?.speedTilesPerSec ?? 2.2;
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
    const ct = this.content.def.catch;
    for (const m of this.members) {
      const acting = m.state === 'out' || (m.state === 'stay' && !!m.act);
      if (!m.seen || !acting) continue;
      if (!m.onScreen) this.fairness.offscreenGainTicks++;
      m.gauge = Math.min(1, m.gauge + ct.gainPerSecInCone * dt);
      if (m.gauge < 1 - 1e-9) continue;
      this.cnt.caught++;
      const keys = ct.lineKeys;
      const lineKey = keys.length > 0 ? keys[this.catchLine++ % keys.length]! : null;
      this.events.push({ t: this.t, type: 'caught', member: m.id, lineKey });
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

  /** 17:48 팀 마감: 별·점수(데이터 키 그대로) */
  private finish(): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const d = this.content.def;
    const work = this.work;
    const allAtSeat = this.members.every((m) => Math.floor(m.x) === m.seat.x && Math.floor(m.y) === m.seat.y && m.state !== 'gone');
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
    };
    this.events.push({ t: this.t, type: 'end' });
  }

  /** 결정론 지문(QA) */
  fingerprint(): string {
    return JSON.stringify([this.result, this.members.map((m) => [m.state, +m.x.toFixed(3), +m.y.toFixed(3)]), +this.player.x.toFixed(3), +this.player.y.toFixed(3), this.fairness]);
  }
}
