import { DirectorActor, GlanceActor, NoiseActor, ThreatToken, type ActorCtx } from './actors';
import type { DeskParams } from './params';
import type { Rng } from './rng';
import { VIEW_YAW, type Input, type SimEvent, type View } from './types';

/** 근무 구간(34초): 고개 방향·게이지·행위자 판정. 렌더링 없음 */
export class DeskSim {
  t = 0;
  work = 0;
  pack = 0;
  suspicion = 0;
  caughtCount = 0;
  /** 목표 방향 */
  view: View = 'front';
  /** 연출용 yaw(-1~1). 전환 중엔 사이값 */
  yaw = 0;
  private yawFrom = 0;
  private turnT = 1;
  readonly token: ThreatToken;
  readonly glance: GlanceActor[];
  readonly director: DirectorActor | null;
  readonly noise: NoiseActor[];
  done: null | 'time' | 'suspicion' = null;
  /** 페이크 집계(F5) */
  threatStarts = 0;
  fakes = 0;
  private readonly consecFakes = new Map<string, number>();

  constructor(readonly p: DeskParams, private readonly rng: Rng) {
    this.token = new ThreatToken(p.tokenGapSec);
    this.glance = p.glance.map((g) => new GlanceActor(g, rng));
    this.director = p.director ? new DirectorActor(p.director, rng) : null;
    this.noise = p.noise.map((n) => new NoiseActor(n, rng));
  }

  get turning(): boolean { return this.turnT < 1; }
  /** 위장 = 모니터(정면)를 보기로 한 상태. 전환 시작 순간부터 위장(proto-data desk.camouflageOnTurnStart) */
  get camouflaged(): boolean { return this.p.caughtMul[this.view] === 0; }

  private fakeGate = (actor: string, chance: number): boolean => {
    const want = this.rng.chance(chance);
    const consec = this.consecFakes.get(actor) ?? 0;
    const ok = want && consec < this.p.maxConsecutiveFakes && (this.fakes + 1) / (this.threatStarts + 1) <= this.p.fakeCapGlobal;
    this.threatStarts++;
    if (ok) { this.fakes++; this.consecFakes.set(actor, consec + 1); } else this.consecFakes.set(actor, 0);
    return ok;
  };

  step(dt: number, input: Input, out: SimEvent[]): void {
    if (this.done) return;
    this.t += dt;
    if (input.look && input.look !== this.view) {
      this.yawFrom = this.yaw;
      this.view = input.look;
      this.turnT = 0;
      out.push({ t: this.t, type: 'turn', view: this.view });
    }
    if (this.turnT < 1) {
      this.turnT = Math.min(1, this.turnT + dt / this.p.turnSec);
      const e = 1 - Math.pow(1 - this.turnT, 3); // easeOutCubic
      this.yaw = this.yawFrom + (VIEW_YAW[this.view] - this.yawFrom) * e;
    }
    if (!this.turning) {
      if (this.view === 'front') {
        this.work = Math.min(100, this.work + this.p.workPerSec * dt);
        this.suspicion = Math.max(0, this.suspicion - this.p.suspicionDecayPerSec * dt);
      } else if (this.view === 'right') {
        this.pack = Math.min(100, this.pack + this.p.packPerSec * dt);
      }
    }
    const c: ActorCtx = { now: this.t, dt, camouflaged: this.camouflaged, token: this.token, rng: this.rng, fakeGate: this.fakeGate, out };
    const judges: { id: string; base: number; warnAt: number }[] = [];
    for (const g of this.glance) { const j = g.step(c); if (j) judges.push({ id: j, base: g.p.caughtSuspicion, warnAt: g.tellAt }); }
    if (this.director) { const j = this.director.step(c); if (j) judges.push({ id: j, base: this.director.p.caughtSuspicion, warnAt: this.director.warnAt }); }
    for (const n of this.noise) n.step(c);
    for (const j of judges) {
      const add = j.base * this.p.caughtMul[this.view];
      this.caughtCount++;
      this.suspicion = Math.min(this.p.suspicionMax, this.suspicion + add);
      out.push({ t: this.t, type: 'caught', actor: j.id, warnLead: this.t - j.warnAt, view: this.view, add });
    }
    if (this.suspicion >= this.p.suspicionMax - 1e-9) this.done = 'suspicion';
    else if (this.t >= this.p.roundSec - 1e-6) this.done = 'time';
    if (this.done) out.push({ t: this.t, type: 'desk_end', reason: this.done });
  }
}
