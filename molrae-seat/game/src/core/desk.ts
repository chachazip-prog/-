import { Boss } from './boss';
import type { DeskParams } from './params';
import type { Rng } from './rng';
import { VIEW_YAW, type Input, type SimEvent, type View } from './types';

/** 자리 단계(50초): 고개 방향·게이지·상사 판정. 렌더링 없음 */
export class DeskSim {
  t = 0;
  work = 0;
  pack = 0;
  suspicion = 0;
  caughtCount = 0;
  /** 목표 방향 */
  view: View = 'front';
  /** 현재 연출용 yaw(-1~1). 전환 중엔 사이값 */
  yaw = 0;
  private yawFrom = 0;
  private turnT = 1;
  readonly boss: Boss;
  done: null | 'time' | 'suspicion' = null;

  constructor(readonly p: DeskParams, rng: Rng) { this.boss = new Boss(p.boss, rng); }

  get turning(): boolean { return this.turnT < 1; }
  /** 위장 = 모니터(정면)를 보기로 한 상태. 전환 중이라도 목표가 정면이면 위장(관대 판정) */
  get camouflaged(): boolean { return this.view === 'front'; }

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
    // 게이지: 전환이 끝난 상태에서만
    if (!this.turning) {
      if (this.view === 'front') {
        this.work = Math.min(100, this.work + this.p.workPerSec * dt);
        this.suspicion = Math.max(0, this.suspicion - this.p.suspicionDecayPerSec * dt);
      } else if (this.view === 'right') {
        this.pack = Math.min(100, this.pack + this.p.packPerSec * dt);
      }
    }
    if (this.boss.step(dt, this.t, this.camouflaged, out) === 'caught') {
      this.caughtCount++;
      this.suspicion = Math.min(this.p.suspicionMax, this.suspicion + this.p.caughtSuspicion * (this.view === 'left' ? this.p.leftLookMul : 1));
      out.push({ t: this.t, type: 'caught', warnLead: this.t - this.boss.warnAt, view: this.view });
    }
    if (this.suspicion >= this.p.suspicionMax) this.done = 'suspicion';
    else if (this.t >= this.p.roundSec - 1e-6) this.done = 'time';
    if (this.done) out.push({ t: this.t, type: 'desk_end', reason: this.done });
  }
}
