/**
 * T-312 마감 챙기는 날 QA 봇(헤드리스·브라우저 ?qaBot=crack|idle 공용, 사양 manager-scenario-spec §2-6).
 * - 'active'(마감 봇): 행동 중·전조 중인 팀원 쪽으로 걸어가 콘을 돌림(보이면 멈춤 = 콘 유지), 2명 이상 행동 중이면 헛기침
 * - 'idle'(자리 고정 봇): 아무것도 안 함
 * 매 스텝: bot.beforeStep() → sim.step(). 판 RNG를 쓰지 않음(결정론)
 */
import { tileOf } from '../core/grid';
import { findPath } from '../core/pathfinding';
import { canSee, type Dir } from '../core/vision';
import type { CrackdownSim, CrackMemberRt } from '../core/scenario/crackdown';

export type CrackBotPolicy = 'active' | 'idle';

const PRIO: Readonly<Record<string, number>> = { out: 0, stay: 1, tell: 2 };

export class CrackdownBot {
  private i = 0;
  private dir: Dir | null = null;
  constructor(private readonly sim: CrackdownSim, readonly policy: CrackBotPolicy) {}

  private set(d: Dir | null): void { if (d !== this.dir) { this.dir = d; this.sim.setPad(d); } }

  beforeStep(): void {
    const sim = this.sim;
    if (this.policy === 'idle' || sim.phase !== 'day' || this.i++ % 6 !== 0) return;
    const eye = sim.eye;
    const acting = sim.members.filter((m) => m.state === 'out' || (m.state === 'stay' && !!m.act));
    const r = sim.content.def.cough.radiusTiles;
    if (acting.filter((m) => Math.hypot(m.x - eye.x, m.y - eye.y) <= r).length >= 2) sim.pressAction();
    const cands = sim.members.filter((m): m is CrackMemberRt => m.state in PRIO);
    cands.sort((a, b) => PRIO[a.state]! - PRIO[b.state]! || Math.hypot(a.x - eye.x, a.y - eye.y) - Math.hypot(b.x - eye.x, b.y - eye.y));
    const tg = cands[0];
    if (!tg) {
      // 할 일 없으면 팀장 자리로 돌아가 팀 쪽을 봄
      const st = sim.content.playerStart, pt = tileOf(eye);
      if (pt.x === st.x && pt.y === st.y) { this.set(null); return; }
      const p = findPath(sim.map, pt, st, (x, y) => !sim.player.canEnter(x, y));
      this.set(p && p[0] ? dirTo(pt, p[0]) : null);
      return;
    }
    if (canSee(sim.map, eye, sim.facing, sim.cone, { x: tg.x, y: tg.y })) {
      this.set(null);
      return;
    }
    const pt = tileOf(eye), mt = tileOf(tg);
    const near = Math.hypot(tg.x - eye.x, tg.y - eye.y) <= sim.cone.range - 1;
    if (near) {
      // 가까우면 그쪽을 바라봄(큰 축 방향)
      const dx = tg.x - eye.x, dy = tg.y - eye.y;
      this.set(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      return;
    }
    const p = findPath(sim.map, pt, mt, (x, y) => !(x === mt.x && y === mt.y) && !sim.player.canEnter(x, y));
    this.set(p && p[0] ? dirTo(pt, p[0]) : null);
  }
}

function dirTo(a: { x: number; y: number }, b: { x: number; y: number }): Dir {
  return b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up';
}

