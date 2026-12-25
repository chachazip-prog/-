/**
 * T-428(design/req053-spec.md §3-7) 헤드리스 '목적지 → 화면 톡' 어댑터(QA 봇·스모크용). 렌더링 무관.
 * 사람과 같은 입력(DaySim.tapWorld·tapChip)만 쓴다. 반응 시간은 rules.input.tapMove.bot:
 *  - 위협을 본 뒤(pause 호출) N(reactSec) + fingerSec초에 정지 톡, 멈춘 뒤 다음 톡까지 N(nextTapSec)초
 * 봇 전용 시드 RNG라 판 난수열을 건드리지 않는다(같은 시드 = 같은 판).
 */
import { createRng, type Rng } from '../rng';
import type { Tile } from '../grid';
import { PadPilot } from './padPilot';
import type { DaySim } from './daySim';

/** 봇이 쓰는 이동 어댑터 공통 모양(패드·탭) */
export interface MovePilot {
  goal: Tile | null;
  readonly paused: boolean;
  readonly arrived: boolean;
  readonly busy: boolean;
  /** chip = 그 미션 칩으로 이동(도착하면 자동 시작). 패드 모드에서는 무시 */
  goTo(goal: Tile, chip?: string): void;
  stop(): void;
  pause(): void;
  resume(): void;
  drive(): void;
}

/** 정규분포(박스-뮬러), 하한 lo */
export function normal(rng: Rng, [mean, sd]: readonly [number, number], lo = 0.05): number {
  const u = Math.max(1e-9, rng.next()), v = rng.next();
  return Math.max(lo, mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
}

export class TapPilot implements MovePilot {
  goal: Tile | null = null;
  paused = false;
  /** 보낸 톡 수(진단용) */
  taps = 0;
  private chip: string | null = null;
  private stopAt: number | null = null;
  private nextAt = 0;
  private wasArrived = false;
  /** 이 봇이 마지막으로 보낸 목적지(다른 봇 정책·자동 연출의 이동과 구분) */
  private sent: Tile | null = null;
  private readonly rng: Rng;

  constructor(private readonly sim: DaySim) { this.rng = createRng(`tapPilot|${sim.content.day}|${sim.seed}`); }

  goTo(goal: Tile, chip?: string): void {
    if (!this.goal || !same(this.goal, goal) || (chip ?? null) !== this.chip) { this.goal = goal; this.chip = chip ?? null; this.wasArrived = false; }
    this.paused = false;
  }

  stop(): void { this.goal = null; this.paused = false; this.chip = null; if (this.moving) this.planStop(); }
  pause(): void { this.paused = true; if (this.moving) this.planStop(); }
  resume(): void { this.paused = false; }

  private get moving(): boolean { const p = this.sim.floor.player; return p.mode === 'moving' || p.paused; }
  private planStop(): void { const b = this.sim.floor.tm!.bot; this.stopAt ??= this.sim.time + normal(this.rng, b.reactSec) + b.fingerSec; }
  private planNext(): void { this.nextAt = this.sim.time + normal(this.rng, this.sim.floor.tm!.bot.nextTapSec); }

  get arrived(): boolean {
    const p = this.sim.floor.player, g = this.goal;
    return !!g && same(p.tile, g) && p.stoppedAtCenter && !p.paused;
  }

  get busy(): boolean { return !!this.goal && !this.paused && !this.arrived; }

  drive(): void {
    const sim = this.sim, f = sim.floor, p = f.player;
    if (sim.phase === 'ended' || p.mode === 'talked') return;
    if (this.stopAt !== null) {
      if (!this.moving) this.stopAt = null;
      else {
        if (sim.time < this.stopAt - 1e-9) return;
        this.stopAt = null;
        this.tap(p.tile);
        this.planNext();
        return;
      }
    }
    // 칩 목적지에 닿아 행동이 시작됐거나 그 미션이 끝났으면 목표를 비움(봇 정책이 다음 일을 고름)
    if (this.chip && (sim.activity || sim.phase !== 'day' || !sim.missions.some((m) => m.def.id === this.chip && m.state === 'open' && !m.blocked))) { this.goal = null; this.chip = null; this.planNext(); }
    const g = this.goal;
    if (!g || this.paused) return;
    if (this.arrived) {
      if (!this.wasArrived) { this.wasArrived = true; this.planNext(); return; }
      // 이미 시작 칸에 서 있음: 칩 톡 = 바로 시작
      if (this.chip && !sim.activity && sim.time >= this.nextAt - 1e-9) { this.taps++; sim.tapChip(this.chip); this.planNext(); }
      return;
    }
    this.wasArrived = false;
    if (this.moving) {
      const d = f.destination;
      if (d && this.sent && same(d, this.sent) && !same(d, g)) this.planStop(); // 목적지 바꾸기 = 톡(정지) → 새 곳 톡
      return;
    }
    if (sim.time < this.nextAt - 1e-9 || sim.gateOpen) return;
    const r = f.resumeDestination;
    this.sent = g;
    if (this.chip) { this.taps++; sim.tapChip(this.chip); }
    else if (r && same(r, g)) this.tap(p.tile);
    else this.tap(g);
    this.planNext();
  }

  private tap(t: Tile): void { this.taps++; this.sim.tapWorld(t.x, t.y); }
}

function same(a: Tile, b: Tile): boolean { return a.x === b.x && a.y === b.y; }

/** 지금 조작 방식에 맞는 어댑터(탭 이동 켬 = TapPilot, 끔 = PadPilot) */
export function createPilot(sim: DaySim): MovePilot { return sim.floor.tm ? new TapPilot(sim) : new PadPilot(sim); }
