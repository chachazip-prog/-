import { DeskSim } from './desk';
import { DEFAULT_PARAMS, validateParams, type Params } from './params';
import { Rng } from './rng';
import { RunSim } from './run';
import type { Input, Outcome, SimEvent } from './types';

export const FIXED_DT = 1 / 60;

export interface RoundResult {
  readonly seed: number;
  readonly outcome: Outcome;
  readonly work: number;
  readonly pack: number;
  readonly suspicion: number;
  readonly caughtCount: number;
  readonly spottedCount: number;
  readonly runTime: number;
  /** 0~3. ★1 퇴근 성공 / ★2 업무 100 / ★3 의심 기준 미만(진행 표시일 뿐, 보상 없음: gdd §8) */
  readonly stars: number;
  readonly score: number;
}

/** 한 판 전체(자리 50초 → 질주 → 결과). 고정 dt로 step하면 같은 시드·같은 입력 = 같은 결과 */
export class GameSim {
  phase: 'desk' | 'run' | 'done' = 'desk';
  readonly desk: DeskSim;
  run: RunSim | null = null;
  result: RoundResult | null = null;
  /** 전체 사건 기록(결정론 검증·QA용) */
  readonly log: SimEvent[] = [];
  private readonly rng: Rng;
  private spotted = 0;

  constructor(readonly seed: number, readonly params: Params = DEFAULT_PARAMS) {
    const errs = validateParams(params);
    if (errs.length) throw new Error('params 검증 실패: ' + errs.join(', '));
    this.rng = new Rng(seed);
    this.desk = new DeskSim(params.desk, this.rng);
  }

  /** 한 틱 진행. 이번 틱 사건을 돌려준다 */
  step(dt: number, input: Input): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.phase === 'desk') {
      this.desk.step(dt, input, out);
      if (this.desk.done === 'suspicion') this.finish('overtime_desk', 0);
      else if (this.desk.done === 'time') {
        this.phase = 'run';
        this.run = new RunSim(this.params.run, this.rng, this.desk.pack, this.desk.suspicion, this.params.desk.suspicionMax);
      }
    } else if (this.phase === 'run' && this.run) {
      this.run.step(dt, input, out);
      for (const e of out) if (e.type === 'spotted') this.spotted++;
      if (this.run.done) this.finish(this.run.done, this.run.t);
    }
    for (const e of out) this.log.push(e);
    return out;
  }

  private finish(outcome: Outcome, runTime: number): void {
    this.phase = 'done';
    const d = this.desk;
    const susp = this.run ? this.run.suspicion : d.suspicion;
    const quotaMet = d.work >= this.params.desk.workQuota - 1e-6;
    const escaped = outcome === 'escaped';
    const stars = escaped ? 1 + (quotaMet ? 1 : 0) + (susp < this.params.run.star3SuspicionBelow ? 1 : 0) : 0;
    // 자리표시 점수식(기획 확정 전)
    let score = Math.round(d.work * 10 + d.pack * 4 - susp * 3);
    if (escaped) score += 500 + Math.round(Math.max(0, this.params.run.timeLimitSec - runTime) * 20) + (quotaMet ? 300 : 0);
    this.result = {
      seed: this.seed, outcome, work: Math.round(d.work), pack: Math.round(d.pack), suspicion: Math.round(susp),
      caughtCount: d.caughtCount, spottedCount: this.spotted, runTime: Math.round(runTime * 100) / 100, stars, score: Math.max(0, score),
    };
  }
}
