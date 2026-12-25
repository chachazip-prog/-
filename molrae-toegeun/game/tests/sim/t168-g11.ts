/// <reference types="node" />
/** T-168 G11: 같은 성별 날 바닥 체류 → 마주침(seen) 순간 머리 위 '!'(cue)·시설 안 콘 꺼짐(suppressed) 확인. bash tests/run-t168.sh g11 */
import { DaySim, PadPilot } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
let seen = 0, cue = 0, inside = 0, coneOn = 0, days = 0;
for (let day = 16; day <= 200; day++) {
  const c = contentV3(T, day, 'f');
  const st = c.facility?.stop;
  if (!st || st.relation !== 'same') continue;
  const tgt = st.target;
  const floorT = tgt.tiles.filter((t) => !(t.x === tgt.stall.x && t.y === tgt.stall.y) && !(t.x === tgt.door.x && t.y === tgt.door.y));
  const sink = tgt.sink ?? floorT[0]!;
  const stay = floorT.sort((a, b) => Math.hypot(a.x - sink.x, a.y - sink.y) - Math.hypot(b.x - sink.x, b.y - sink.y))[0];
  if (!stay) continue;
  const sim = new DaySim(c, { view: CAMERA_VIEW }, 'qa168-g11');
  const pp = new PadPilot(sim);
  days++;
  for (let i = 0; i < 60 * 160 && sim.phase !== 'ended'; i++) {
    if (sim.qteActive && sim.qte!.phase === 'window') sim.tapAction(0.1);
    if (sim.phase === 'day' && sim.dayTime > 1) { pp.goTo(stay); pp.drive(); }
    sim.step();
    const v = sim.facilityStopView();
    if (v && v.stage === 'inside') { inside++; if (v.npc.coneActive && !v.npc.suppressed) coneOn++; }
    for (const e of sim.drainEvents()) if (e.type === 'facility' && e.stage === 'seen') { seen++; if (sim.facilityStopView()?.cue) cue++; }
    sim.drainFloorEvents();
  }
}
console.log(`G11(플레이어 여, same ${days}일): 시설 안 틱 ${inside}, 콘 켜짐 ${coneOn} · 마주침 ${seen}, '!' 표시 ${cue}`);
