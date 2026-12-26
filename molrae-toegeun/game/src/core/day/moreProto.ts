/**
 * T-443(D-277 R3) 두 번째 재도전 시험판 '한 건만 더' 규칙(design/replay-spec.md §3). 렌더링 무관·난수 미사용.
 * DaySim이 content.more가 있고 protoHooks.moreMake가 등록됐을 때만 만든다(없으면 기존 판과 같음).
 * - 필수 할 일을 끝내면 남은 미션이 잠기고 [퇴근 준비]/[한 건 더]를 고른다. 판은 멈추지 않고, 고르지 않아도 벌이 없다.
 * - [한 건 더]를 고를 때마다 재킷 막대가 짧아지고, 추가분은 따로 쌓였다가 제시간에 퇴근해야 점수가 된다.
 */
import type { MissionRuntime } from './daySim';

export interface MoreDef {
  /** 추가 업무를 n건 끝냈을 때 추가분 전체 배율 */
  readonly mul: readonly number[];
  /** n번째 [한 건 더]의 재킷 막대 감소(초, 누적이 아닌 그때의 값) */
  readonly barSub: readonly number[];
  readonly minBarSec: number;
  readonly marginSec: number;
  readonly fastForward: number;
  /** 미션 행동 예상 시간(mechanic별, 초) */
  readonly actSec: Readonly<Record<string, number>>;
  readonly actDefaultSec: number;
}

export type MoreState = 'off' | 'choose' | 'extra' | 'prep';
export interface MoreEvent { readonly stage: 'open' | 'pick' | 'done' | 'fail' | 'prep' | 'target' | 'short'; readonly id?: string; readonly n?: number }
export interface MoreResult { readonly picked: number; readonly done: number; readonly mul: number; readonly points: number; readonly lost: boolean }

export interface MoreHost {
  readonly missions: readonly MissionRuntime[];
  readonly phase: string;
  readonly dayLeft: number;
  missionsDone(): number;
  readonly required: number;
  readonly baseBarSec: number | null;
  /** 이동(가는 길 + 들고 돌아오는 길) 예상 시간. 갈 수 없으면 Infinity */
  travelSec(m: MissionRuntime): number;
  /** 회의 등 다른 이유로 지금 못 하는가 */
  otherBlocked(id: string): boolean;
  setBar(sec: number): void;
  push(e: MoreEvent): void;
}

const at = (a: readonly number[], n: number, d: number): number => (n <= 0 || !a.length ? d : a[Math.min(n, a.length) - 1]!);

export class MoreRun {
  picked = 0;
  done = 0;
  private base = 0;
  private cur: string | null = null;
  private want: string | null = null;
  private prep = false;
  private opened = false;
  /** 필수를 끝낸 순간 남은 미션이 있었는가(없으면 기존 ★3 조건) */
  private hadExtra = false;

  constructor(readonly def: MoreDef, private readonly h: MoreHost) {}

  private get met(): boolean { return this.h.missionsDone() >= this.h.required; }
  private left(m: MissionRuntime): boolean { return m.state !== 'done' && m.state !== 'failed'; }

  get state(): MoreState {
    if (this.h.phase !== 'day' || !this.met || !this.hadExtra) return 'off';
    return this.prep ? 'prep' : this.cur !== null ? 'extra' : 'choose';
  }
  get mul(): number { return at(this.def.mul, this.done, 1); }
  /** 확정 대기 중인 추가분 점수 */
  get pending(): number { return Math.round(this.base * this.mul); }
  /** 다음 [한 건 더]의 조건(버튼 둘째 줄) */
  get next(): { mul: number; barSub: number } { return { mul: at(this.def.mul, this.done + 1, 1), barSub: at(this.def.barSub, this.picked + 1, 0) }; }
  get current(): string | null { return this.cur; }

  step(): void {
    if (this.opened || !this.met || this.h.phase !== 'day') return;
    this.opened = true;
    // 필수를 끝낼 때 이미 하던 미션은 평소대로(추가분 아님)
    this.hadExtra = this.h.missions.some((m) => this.left(m) && m.startedAt === null);
    if (this.hadExtra) this.h.push({ stage: 'open' });
  }

  /** 필수를 끝낸 뒤 고르지 않은 미션은 잠김 */
  blocks(m: MissionRuntime): boolean {
    if (!this.met || !this.left(m) || m.def.id === this.cur) return false;
    return m.startedAt === null;
  }

  private fits(m: MissionRuntime): boolean {
    if (m.state !== 'open' || m.startedAt !== null || this.h.otherBlocked(m.def.id)) return false;
    const act = this.def.actSec[m.def.mechanic] ?? this.def.actDefaultSec;
    return this.h.travelSec(m) + act + this.def.marginSec <= this.h.dayLeft;
  }
  /** 지금 고르면 할 미션(없으면 [한 건 더] 숨김) */
  target(): MissionRuntime | null {
    if (this.state !== 'choose') return null;
    const L = this.h.missions.filter((m) => this.fits(m));
    return L.find((m) => m.def.id === this.want) ?? L[0] ?? null;
  }
  /** 잠긴 미션 칩 톡 */
  want_(id: string): void {
    if (this.state !== 'choose') return;
    this.want = id;
    this.h.push({ stage: this.target()?.def.id === id ? 'target' : 'short', id });
  }

  pick(): MissionRuntime | null {
    const m = this.target();
    if (!m) return null;
    this.cur = m.def.id; this.want = null;
    const b = this.h.baseBarSec;
    if (b !== null) this.h.setBar(Math.max(Math.min(b, this.def.minBarSec), b - this.next.barSub));
    this.picked++;
    this.h.push({ stage: 'pick', id: m.def.id, n: this.picked });
    return m;
  }
  goPrep(): boolean {
    if (this.state !== 'choose') return false;
    this.prep = true;
    this.h.push({ stage: 'prep' });
    return true;
  }

  /** 미션 완료. true = 추가분으로 받음(일반 점수에 더하지 않음) */
  onDone(id: string, basePoints: number): boolean {
    if (id !== this.cur) return false;
    this.cur = null; this.done++; this.base += basePoints;
    this.h.push({ stage: 'done', id, n: this.done });
    return true;
  }
  onFail(id: string): void { if (id === this.cur) { this.cur = null; this.h.push({ stage: 'fail', id }); } }

  /** 판 끝: 별 덮어쓰기와 추가분. null = 기존 규칙 그대로 */
  resolve(outcome: string, stars: number): { stars: number; result: MoreResult } | null {
    if (!this.hadExtra) return null;
    const ok = outcome === 'leave' && stars >= 2, r = { picked: this.picked, done: this.done, mul: this.mul };
    if (ok) return { stars: this.done > 0 ? 3 : 2, result: { ...r, points: this.pending, lost: false } };
    if (this.picked === 0) return null;
    return { stars: 1, result: { ...r, points: this.pending, lost: true } };
  }
}
