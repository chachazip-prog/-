/**
 * T-168 QA 패드 봇 층(PadDriver, design/control-dpad.md §7-5).
 * 경로 계획은 PadPilot과 같은 방식(FloorSim.pathTo = 최단 + 동적 차단 반영)이고, 입력은 사람과 같은 DaySim.setPad만 쓴다.
 * 그 위에 사람다운 노이즈를 얹는다.
 *  - 꺾기 반응 지연: 꺾을 칸 중심을 지난 뒤 τ ~ N(mu, sd)초 뒤에 새 방향을 누름(코너 보정 M5가 흡수하는지 함께 봄)
 *  - 도착 넘어가기(overP): 목적지 칸을 지나 한 칸 더 간 뒤 떼고, fix ~ N(0.25, 0.08)초 뒤 한 칸 되돌아옴
 *  - 일찍 떼기(earlyP): 목적지 한 칸 앞에서 떼고, fix초 뒤 짧게 톡(첫 칸 보장으로 한 칸)
 *  - 범프(bumpP, 꺾기당): 꺾는 순간 bumpSec 동안 손이 미끄러짐(막힌 쪽이면 그 방향을 눌러 실제 범프, 아니면 손 뗌)
 * 위험 반응(떼기)·사용 버튼 지연은 위 봇(t168.ts) 몫이다. noise = NONE이면 PadPilot과 같은 결정적 입력.
 */
import { isWalkable, type DaySim, type Rng, type Tile } from '../../src/core';
import type { Dir } from '../../src/core/vision';

export interface PadNoise {
  readonly name: string;
  readonly turnMu: number; readonly turnSd: number;
  readonly overP: number; readonly earlyP: number;
  readonly bumpP: number; readonly bumpSec: number;
  readonly fixMu: number; readonly fixSd: number;
}

/** §7-5 표 그대로(캐주얼·신중·욕심) + 노이즈 없음 */
export const PAD_NOISE: Record<string, PadNoise> = {
  none: { name: 'none', turnMu: 0, turnSd: 0, overP: 0, earlyP: 0, bumpP: 0, bumpSec: 0, fixMu: 0, fixSd: 0 },
  casual: { name: 'casual', turnMu: 0.10, turnSd: 0.04, overP: 0.20, earlyP: 0.10, bumpP: 0.04, bumpSec: 0.3, fixMu: 0.25, fixSd: 0.08 },
  careful: { name: 'careful', turnMu: 0.08, turnSd: 0.03, overP: 0.10, earlyP: 0.15, bumpP: 0.02, bumpSec: 0.3, fixMu: 0.25, fixSd: 0.08 },
  greedy: { name: 'greedy', turnMu: 0.12, turnSd: 0.05, overP: 0.30, earlyP: 0.05, bumpP: 0.06, bumpSec: 0.3, fixMu: 0.25, fixSd: 0.08 },
};

export function scaleNoise(n: PadNoise, k: number, name = `${n.name}x${k}`): PadNoise {
  return { ...n, name, turnMu: n.turnMu * k, turnSd: n.turnSd * k, overP: Math.min(1, n.overP * k), earlyP: Math.min(1, n.earlyP * k), bumpP: Math.min(1, n.bumpP * k), fixMu: n.fixMu * k };
}

export const LEGACY_PAD = process.env['QA_LEGACY_BOT'] === '1';
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const VEC: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function dirBetween(a: Tile, b: Tile): Dir | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  return dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
}

export function gauss(r: Rng): number {
  const u = Math.max(1e-12, r.next()), v = r.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface PadDriverStats { turns: number; turnDelaySum: number; overshoots: number; earlies: number; slips: number; realBumpPress: number; presses: number; releases: number }

export class PadDriver {
  goal: Tile | null = null;
  paused = false;
  held: Dir | null = null;
  readonly st: PadDriverStats = { turns: 0, turnDelaySum: 0, overshoots: 0, earlies: 0, slips: 0, realBumpPress: 0, presses: 0, releases: 0 };
  private approach: 'none' | 'normal' | 'over' | 'early' | 'done' = 'none';
  private approachKey = '';
  private override: { dir: Dir | null; until: number } | null = null;
  private pending: { tile: string; dir: Dir; at: number; slip: boolean; tau: number } | null = null;
  private wasOnGoal = false;

  constructor(private readonly sim: DaySim, readonly noise: PadNoise, private readonly r: Rng, private readonly mk?: (name: string) => Rng) {}
  /** T-360: 용도별 난수 스트림(mk가 있을 때). 없으면 단일 난수(옛 동작) */
  private streams = new Map<string, Rng>();
  private rs(name: string): Rng {
    if (!this.mk) return this.r;
    let s = this.streams.get(name);
    if (!s) { s = this.mk(name); this.streams.set(name, s); }
    return s;
  }
  /** T-360: 막힘 대응 — 누르는데 위치가 안 바뀐 연속 시간. 경로를 다시 잡는다(손 뗌 → 짧은 대기 → 재계획) */
  private stuckFor = 0; private lastX = NaN; private lastY = NaN;
  unstuckCount = 0;
  /** 막힘으로 본 총 시간(통계) */
  stuckSec = 0;

  private set(d: Dir | null): void {
    if (d === this.held) return;
    if (d) this.st.presses++; else this.st.releases++;
    this.held = d;
    this.sim.setPad(d);
  }

  goTo(goal: Tile): void {
    if (!this.goal || this.goal.x !== goal.x || this.goal.y !== goal.y) {
      this.goal = { x: goal.x, y: goal.y }; this.approach = 'none'; this.approachKey = ''; this.pending = null; this.wasOnGoal = false;
    }
    this.paused = false;
  }

  stop(): void { this.goal = null; this.paused = false; this.pending = null; this.override = null; this.set(null); }
  pause(): void { this.paused = true; this.pending = null; this.override = null; this.set(null); }
  resume(): void { this.paused = false; }

  get arrived(): boolean {
    const p = this.sim.floor.player, g = this.goal;
    return !!g && p.tile.x === g.x && p.tile.y === g.y && p.stoppedAtCenter && this.held === null;
  }
  get busy(): boolean { return !!this.goal && !this.paused && !this.arrived; }

  /** 매 스텝 sim.step() 직전에 호출 */
  drive(): void {
    const sim = this.sim, f = sim.floor, p = f.player, now = f.time, N = this.noise;
    const g = this.goal;
    if (!g || this.paused) { this.set(null); this.stuckFor = 0; return; }
    if (p.onPath) { this.stuckFor = 0; return; }
    // T-360: 막힘 감지 — 방향을 누르는데(모드가 moving이어도) 위치가 그대로면 정지로 본다
    if (this.held && !this.override && p.mode !== 'talked' && Math.abs(p.x - this.lastX) < 1e-6 && Math.abs(p.y - this.lastY) < 1e-6) this.stuckFor += sim.floor.rules.fixedStepSec; else this.stuckFor = 0;
    this.lastX = p.x; this.lastY = p.y;
    if (!LEGACY_PAD && this.stuckFor >= 0.5) {
      this.stuckSec += this.stuckFor; this.stuckFor = 0; this.unstuckCount++;
      // 손을 떼고 잠깐 쉰 뒤 경로 재계획(목표·접근 상태 초기화). 막힌 칸이 NPC 등 동적 차단이면 pathTo가 우회 경로를 준다
      this.pending = null; this.approach = 'none'; this.approachKey = '';
      this.override = { dir: null, until: now + 0.25 };
      this.set(null);
      return;
    }
    if (p.mode === 'talked') return; // 누른 채 → 말걸기 뒤 heldResumeAfterTalkSec에 출발
    if (this.override) {
      if (now < this.override.until) { this.set(this.override.dir); return; }
      this.override = null;
    }
    const here = p.tile;
    const onGoal = here.x === g.x && here.y === g.y;
    const gk = `${g.x},${g.y}`;
    if (onGoal) {
      if (this.approach === 'over' && this.held && !p.stoppedAtCenter) { this.wasOnGoal = true; return; } // 넘어가는 중
      this.wasOnGoal = true;
      if (this.held) { this.set(null); this.approach = 'done'; }
      return;
    }
    if (this.approach === 'over' && this.wasOnGoal) {
      // 한 칸 넘어감 → 떼고 잠시 뒤 되돌아옴
      this.st.overshoots++;
      this.approach = 'done';
      this.set(null);
      this.override = { dir: null, until: now + Math.max(0.08, N.fixMu + N.fixSd * gauss(this.rs('fix'))) };
      return;
    }
    this.wasOnGoal = false;
    const path = f.pathTo(g);
    if (!path || path.length === 0) { this.set(null); return; }
    const want = dirBetween(here, path[0]!);
    if (!want) { this.set(null); return; }
    if (path.length === 1 && this.approachKey !== gk) {
      this.approachKey = gk;
      const x = this.rs(`approach-${gk}`).next();
      this.approach = x < N.overP ? 'over' : x < N.overP + N.earlyP ? 'early' : 'normal';
    }
    if (this.approach === 'early' && path.length === 1 && p.mode === 'moving' && this.held === want) {
      this.st.earlies++;
      this.approach = 'done';
      this.set(null);
      this.override = { dir: null, until: now + Math.max(0.08, N.fixMu + N.fixSd * gauss(this.rs('fix'))) };
      return;
    }
    const h = this.held;
    if (h === null || p.mode !== 'moving' || want === h) { this.pending = null; this.set(want); return; }
    if (want === OPP[h]) { this.pending = null; this.set(want); return; }
    // 꺾기(수직 전환): 꺾을 칸 중심을 지난 뒤 τ초
    const tk = `${here.x},${here.y}`;
    if (!this.pending || this.pending.tile !== tk || this.pending.dir !== want) {
      const [vx, vy] = VEC[h];
      const dist = (here.x + 0.5 - p.x) * vx + (here.y + 0.5 - p.y) * vy;
      const speed = p.manual?.speedTilesPerSec ?? 3;
      const tau = N.turnMu + N.turnSd * gauss(this.rs('turn'));
      this.pending = { tile: tk, dir: want, at: now + Math.max(0, dist) / speed + tau, slip: this.rs('slip').chance(N.bumpP), tau };
    }
    if (now + 1e-9 >= this.pending.at) {
      this.st.turns++; this.st.turnDelaySum += this.pending.tau;
      if (this.pending.slip) {
        this.st.slips++;
        const wrong = OPP[want];
        const [wx, wy] = VEC[wrong];
        const blocked = !isWalkable(f.map, here.x + wx, here.y + wy) || f.blockedForPlayer(here.x + wx, here.y + wy);
        if (blocked) this.st.realBumpPress++;
        this.pending = null;
        this.override = { dir: blocked ? wrong : null, until: now + N.bumpSec };
        this.set(this.override.dir);
        return;
      }
      this.pending = null;
      this.set(want);
    } else this.set(h);
  }
}
