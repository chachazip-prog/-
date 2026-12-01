/// <reference types="node" />
/**
 * T-168 브라우저 광고 장면 선정: 기본 시드에서 패드만으로 적발되는 입력 순서(스텝 번호 → 방향)를 찾는다.
 *   bash tests/run-t168.sh caughtplan [일차들=8,6,9]
 * 대상 상사 옆 칸까지 PadPilot으로 걷고 그 자리에 서 있음 → 적발되면 setPad 변화 목록을 JSON으로 출력(브라우저에서 같은 프레임에 재생)
 */
import { DaySim, PadPilot } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
const days = (process.argv[2] ?? '8,6,9').split(',').map(Number);
for (const day of days) {
  const c = contentV3(T, day);
  for (const actor of ['team_lead', 'senior', 'snitch', 'hr']) {
    for (const startSec of [0.5, 2, 5]) {
      const sim = new DaySim(c, { view: CAMERA_VIEW });
      const pp = new PadPilot(sim);
      const seq: [number, string | null][] = [];
      let prev: string | null = null, step = 0, goal = null as null | { x: number; y: number };
      for (; step < 60 * 90 && sim.phase !== 'ended'; step++) {
        if (sim.phase === 'day' && sim.dayTime >= startSec && !goal) {
          const n = sim.floor.npcs.find((x) => x.def.actorId === actor);
          if (!n) break;
          const t = { x: Math.floor(n.x), y: Math.floor(n.y) };
          for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [0, 2], [2, 0], [-2, 0]]) { const g = { x: t.x + dx!, y: t.y + dy! }; if (sim.floor.pathTo(g)) { goal = g; break; } }
          if (!goal) break;
          pp.goTo(goal);
        }
        if (goal && pp.arrived) { const alt = { x: goal.x + (step % 2 ? 1 : -1), y: goal.y }; if (sim.floor.pathTo(alt)) pp.goTo(alt); else pp.goTo({ x: goal.x, y: goal.y + 1 }); goal = pp.goal; }
        if (sim.qteActive && sim.qte!.phase === 'window') sim.tapAction(0.1);
        pp.drive();
        const d = sim.padInput;
        if (d !== prev) { seq.push([step, d]); prev = d; }
        sim.step(); sim.drainEvents(); sim.drainFloorEvents();
      }
      if (sim.result?.outcome === 'caught') { console.log(JSON.stringify({ day, actor, startSec, caughtStep: step, caughtSec: sim.time, seq })); break; }
    }
  }
}
