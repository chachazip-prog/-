import type { RunParams } from './params';
import type { Rng } from './rng';
import type { Input, SimEvent } from './types';

/** 감시 동료: calm → warn(고개 돌리는 예고) → look(판정) → calm */
export interface Watcher {
  readonly id: number;
  /** 레일 위 위치(m) */
  readonly pos: number;
  /** 화면 좌우(-1 왼쪽 자리, 1 오른쪽 자리) */
  readonly side: -1 | 1;
  state: 'idle' | 'calm' | 'warn' | 'look';
  timer: number;
  warnAt: number;
  spottedThisLook: boolean;
}

/** 퇴근 레일 질주: 자동 전진, 누르고 있으면 멈춤·숨기 */
export class RunSim {
  t = 0;
  pos = 0;
  hidden = false;
  readonly speed: number;
  readonly watchers: Watcher[] = [];
  done: null | 'escaped' | 'caught_run' | 'timeout_run' = null;

  constructor(readonly p: RunParams, private readonly rng: Rng, pack: number, public suspicion: number, private readonly suspicionMax: number) {
    this.speed = p.speed * (p.unpackedSpeedMul + (1 - p.unpackedSpeedMul) * Math.min(1, pack / 100));
    const n = Math.min(p.watchersMax, Math.floor(rng.range(p.watchersMin, p.watchersMax + 1)));
    const seg = (p.length - 16) / n;
    for (let i = 0; i < n; i++) {
      this.watchers.push({
        id: i, pos: 12 + seg * i + rng.range(0, seg * 0.6), side: rng.chance(0.5) ? -1 : 1,
        state: 'idle', timer: 0, warnAt: -1, spottedThisLook: false,
      });
    }
  }

  /** 활성화 거리: 이 안에 들어오면 동료가 calm부터 주기를 시작(멀리서 이미 보고 있는 상태로 들어오는 일 없음) */
  private get activateDist(): number { return this.p.sightRange + this.p.speed * 1.5; }

  step(dt: number, input: Input, out: SimEvent[]): void {
    if (this.done) return;
    this.t += dt;
    this.hidden = !!input.hold;
    if (!this.hidden) this.pos = Math.min(this.p.length, this.pos + this.speed * dt);
    const p = this.p;
    for (const w of this.watchers) {
      const ahead = w.pos - this.pos;
      switch (w.state) {
        case 'idle':
          if (ahead <= this.activateDist) { w.state = 'calm'; w.timer = this.rng.range(p.calmSecMin * 0.5, p.calmSecMax * 0.6); }
          break;
        case 'calm':
          w.timer -= dt;
          if (w.timer <= 0 && ahead > 0) { w.state = 'warn'; w.timer = p.turnWarnSec; w.warnAt = this.t; out.push({ t: this.t, type: 'watch_warn', id: w.id }); }
          break;
        case 'warn':
          w.timer -= dt;
          if (w.timer <= 0) { w.state = 'look'; w.timer = this.rng.range(p.lookSecMin, p.lookSecMax); w.spottedThisLook = false; out.push({ t: this.t, type: 'watch_look', id: w.id }); }
          break;
        case 'look':
          w.timer -= dt;
          if (!w.spottedThisLook && !this.hidden && ahead > 0 && ahead <= p.sightRange && this.t - w.warnAt >= p.minWarnSec) {
            w.spottedThisLook = true;
            this.suspicion = Math.min(this.suspicionMax, this.suspicion + p.spottedSuspicion);
            out.push({ t: this.t, type: 'spotted', id: w.id, warnLead: this.t - w.warnAt });
          }
          if (w.timer <= 0) { w.state = 'calm'; w.timer = this.rng.range(p.calmSecMin, p.calmSecMax); out.push({ t: this.t, type: 'watch_calm', id: w.id }); }
          break;
      }
    }
    if (this.suspicion >= this.suspicionMax) this.done = 'caught_run';
    else if (this.pos >= p.length) this.done = 'escaped';
    else if (this.t >= p.timeLimitSec - 1e-6) this.done = 'timeout_run';
    if (this.done) out.push({ t: this.t, type: 'run_end', outcome: this.done });
  }
}
