import type { BossParams } from './params';
import type { Rng } from './rng';
import type { SimEvent } from './types';

/**
 * 상사 1명 상태 기계. 통로(왼쪽) 끝 거리 1 → 내 자리 옆 거리 0.
 * away → approach(예고: 발소리·가장자리) → inspect(판정) → [scold] → leave → away
 * pass 변형: approach 도중 passStopDist에서 되돌아감(판정 없음, 페이크).
 * 공정성: 판정은 warnAt(첫 예고) 이후 minWarnSec가 지난 뒤에만 한다.
 */
export type BossState = 'away' | 'approach' | 'inspect' | 'scold' | 'leave';

export class Boss {
  state: BossState = 'away';
  /** 0(내 자리 옆) ~ 1(통로 끝). away일 때 1 이상 */
  dist = 1.2;
  /** 현재 상태 경과·길이 */
  private tIn = 0;
  private dur: number;
  private approachDur = 3;
  private isPass = false;
  private nextStep = 0;
  private coughed = false;
  /** 마지막 예고 시각(-1 = 없음) */
  warnAt = -1;
  /** 이번 방문에서 판정이 끝났는가 */
  judged = false;

  constructor(private readonly p: BossParams, private readonly rng: Rng) {
    this.dur = rng.range(p.firstIdleMin, p.idleMax);
  }

  get passing(): boolean { return this.isPass; }

  /** 상태 갱신. camouflaged = 지금 모니터를 보고 있는가 */
  step(dt: number, now: number, camouflaged: boolean, out: SimEvent[]): 'caught' | null {
    const p = this.p;
    this.tIn += dt;
    let result: 'caught' | null = null;
    switch (this.state) {
      case 'away':
        if (this.tIn >= this.dur) {
          this.enter('approach');
          this.approachDur = this.rng.range(p.approachMin, p.approachMax);
          this.dur = this.approachDur;
          this.isPass = this.rng.chance(p.passChance);
          this.coughed = false;
          this.judged = false;
          this.warnAt = now;
          this.dist = 1;
          this.nextStep = 0;
          out.push({ t: now, type: 'boss_warn' });
        }
        break;
      case 'approach': {
        const k = Math.min(1, this.tIn / this.approachDur);
        this.dist = 1 - k;
        this.nextStep -= dt;
        if (this.nextStep <= 0) {
          out.push({ t: now, type: 'boss_step', dist: this.dist });
          this.nextStep = p.stepIntervalNear + (p.stepIntervalFar - p.stepIntervalNear) * this.dist;
        }
        if (this.isPass && this.dist <= 0.35) {
          out.push({ t: now, type: 'boss_pass' });
          this.enter('leave'); this.dur = p.leaveSec * 0.65;
          break;
        }
        if (!this.isPass && !this.coughed && this.dist <= p.coughAtDist) {
          this.coughed = true;
          out.push({ t: now, type: 'boss_cough', dist: this.dist });
        }
        if (k >= 1) {
          this.dist = 0;
          this.enter('inspect'); this.dur = p.inspectSec;
          out.push({ t: now, type: 'boss_inspect' });
        }
        break;
      }
      case 'inspect':
        // 예고 후 minWarnSec 전에는 판정 보류(파라미터 검증상 도달 불가지만 불변식으로 둔다)
        if (!this.judged && now - this.warnAt >= p.minWarnSec) {
          if (!camouflaged) {
            this.judged = true;
            result = 'caught';
            this.enter('scold'); this.dur = p.scoldSec;
            break;
          }
        }
        if (this.tIn >= this.dur) {
          if (!this.judged) { this.judged = true; out.push({ t: now, type: 'safe' }); }
          this.enter('leave'); this.dur = p.leaveSec;
          out.push({ t: now, type: 'boss_leave' });
        }
        break;
      case 'scold':
        if (this.tIn >= this.dur) {
          this.enter('leave'); this.dur = p.leaveSec;
          out.push({ t: now, type: 'boss_leave' });
        }
        break;
      case 'leave': {
        const start = this.isPass ? 0.35 : 0;
        this.dist = start + (1.2 - start) * Math.min(1, this.tIn / this.dur);
        if (this.tIn >= this.dur) {
          this.enter('away'); this.dur = this.rng.range(p.idleMin, p.idleMax);
          this.dist = 1.2; this.warnAt = -1; this.isPass = false;
        }
        break;
      }
    }
    return result;
  }

  /** 지금 예고 중(가장자리 표시·발소리 대상)인가 */
  get warning(): boolean { return this.state === 'approach' || this.state === 'inspect'; }

  private enter(s: BossState): void { this.state = s; this.tIn = 0; }
}
