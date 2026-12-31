/**
 * T-430 QA 탭 봇 층(TapDriver). PadDriver와 같은 모양(goTo·stop·pause·resume·arrived·busy·held·drive)이라 봇 정책(t430.ts Bot)은 하나를 같이 쓴다.
 *  - 입력은 사람과 같은 DaySim.tapWorld(화면 톡)·tapChip(칩)뿐. 화면에 안 보이는 칸은 톡하지 못하므로 경로에서 보이는 가장 먼 칸을 톡하고, 도착하면 다시 톡한다(경유 톡).
 *  - 위험 반응 지연은 PadDriver와 똑같이 위 봇(react) 몫. TapModel은 그 위에 얹는 '탭 고유 비용'(손가락 이동·다음 톡까지)만 가진다. 0이면 패드 봇과 반응 조건이 같음
 */
import type { DaySim, Rng, Tile } from '../../src/core';
import { gauss, type PadDriverStats } from './padDriver';

export interface TapModel { readonly fingerSec: number; readonly nextMu: number; readonly nextSd: number }

export class TapDriver {
  goal: Tile | null = null;
  paused = false;
  readonly st: PadDriverStats = { turns: 0, turnDelaySum: 0, overshoots: 0, earlies: 0, slips: 0, realBumpPress: 0, presses: 0, releases: 0 };
  readonly tapSt = { moves: 0, vias: 0, chips: 0, stops: 0, freezeFirst: 0, unreachable: 0, retarget: 0 };
  unstuckCount = 0; stuckSec = 0;
  /** 마지막 정지 톡 시각 */
  lastStopAt = -1;
  private chip: string | null = null;
  private sent: { dest: string; goal: string } | null = null;
  private stopAt: number | null = null;
  private nextAt = 0;
  private wasMoving = false;
  constructor(private readonly sim: DaySim, private readonly m: TapModel, private readonly r: Rng, private readonly log: (k: string) => void) {}

  private get moving(): boolean { const p = this.sim.floor.player; return p.mode === 'moving' || p.paused; }
  /** 내가 보낸 이동인가(숨기·같이 퇴근 봇이나 자동 연출이 보낸 이동은 건드리지 않음 = 패드의 onPath와 같은 취급) */
  get own(): boolean { const d = this.sim.floor.destination; return this.moving && !!d && !!this.sent && this.sent.dest === `${d.x},${d.y}`; }
  get held(): 'right' | null { return this.moving ? 'right' : null; }

  goTo(goal: Tile, chip?: string): void { this.goal = { x: goal.x, y: goal.y }; this.chip = chip ?? null; this.paused = false; }
  stop(): void { this.goal = null; this.chip = null; this.paused = false; this.stopTap(); }
  pause(): void { this.paused = true; this.stopTap(); }
  resume(): void { this.paused = false; }
  get arrived(): boolean {
    const p = this.sim.floor.player, g = this.goal;
    return !!g && p.tile.x === g.x && p.tile.y === g.y && p.stoppedAtCenter && !p.paused;
  }
  get busy(): boolean { return !!this.goal && !this.paused && !this.arrived; }

  private next(): void { this.nextAt = this.sim.floor.time + Math.max(0, this.m.nextMu + this.m.nextSd * gauss(this.r)); }
  private blockedInput(): boolean {
    const s = this.sim as unknown as { playfieldFocus: boolean; gateOpen: boolean; localTension?: { hideView: unknown } | null };
    return s.playfieldFocus || s.gateOpen || !!s.localTension?.hideView || this.sim.floor.player.mode === 'talked';
  }
  private stopTap(): void {
    if (!this.own || this.blockedInput()) { this.stopAt = null; return; }
    const now = this.sim.floor.time;
    this.stopAt ??= now + this.m.fingerSec;
    if (now < this.stopAt - 1e-9) return;
    this.stopAt = null;
    const t = this.sim.floor.player.tile;
    this.tapSt.stops++; this.st.releases++; this.lastStopAt = now; this.log('stop');
    this.sim.tapWorld(t.x, t.y);
    this.next();
  }

  private visible(t: Tile): boolean {
    const c = this.sim.floor.camera;
    if (!c) return true;
    const cx = t.x + 0.5, cy = t.y + 0.5;
    return cy >= c.visibleTop && cy <= c.visibleBottom && c.isOnScreen(cy, cx);
  }

  drive(): void {
    const sim = this.sim, f = sim.floor, p = f.player, now = f.time;
    if (sim.phase === 'intro' || sim.phase === 'ended') return;
    const mv = this.moving;
    if (this.wasMoving && !mv) this.nextAt = Math.max(this.nextAt, now + Math.max(0, this.m.nextMu + this.m.nextSd * gauss(this.r)) * (this.m.nextMu > 0 ? 1 : 0));
    this.wasMoving = mv;
    if (this.stopAt !== null) { this.stopTap(); return; }
    const g = this.goal;
    if (!g || this.paused) { if (mv) this.stopTap(); return; }
    const v = sim.activityView();
    if (v && v.kind !== 'restroom') return;
    if (!v && this.blockedInput()) return;
    if (this.arrived) return;
    const gk = `${g.x},${g.y}`;
    if (mv) {
      if (this.own && this.sent!.goal !== gk) {
        if (this.chip) this.send(gk); // 칩은 HUD라 걷는 중에도 바로 바뀜
        else { this.tapSt.retarget++; this.stopTap(); }
      }
      return;
    }
    if (now < this.nextAt - 1e-9) return;
    this.send(gk);
  }

  private send(gk: string): void {
    const sim = this.sim, f = sim.floor, g = this.goal!;
    let r: string;
    if (this.chip) { r = sim.tapChip(this.chip) ? 'moving' : 'unreachable'; if (sim.activity) r = 'here'; this.tapSt.chips++; }
    else if (sim.phase === 'leave' && gk === key(sim.content.leave.gate.spot) && !this.visible(g)) { r = sim.tapChip('leave') ? 'moving' : 'unreachable'; this.tapSt.chips++; } // 퇴근 아이콘
    else {
      let t = g;
      if (!this.visible(g)) {
        const path = f.pathTo(g);
        if (!path || !path.length) { this.tapSt.unreachable++; this.nextAt = f.time + 0.3; return; }
        for (const c of path) if (this.visible(c)) t = c;
        this.tapSt.vias++;
      }
      r = sim.tapWorld(t.x, t.y);
    }
    this.log(r === 'moving' ? 'go' : 'miss');
    if (r === 'moving') { this.tapSt.moves++; this.st.presses++; const d = f.destination; this.sent = d ? { dest: key(d), goal: gk } : null; }
    else if (r === 'freeze') { this.tapSt.freezeFirst++; this.nextAt = f.time + 0.7; return; }
    else { this.tapSt.unreachable++; this.nextAt = f.time + 0.3; return; }
    this.next();
  }
}
function key(t: Tile): string { return `${t.x},${t.y}`; }
