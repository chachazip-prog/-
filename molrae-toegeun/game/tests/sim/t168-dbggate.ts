/// <reference types="node" />
/** T-168 진단: 게이트·퇴근 구간 틱 기록(일차, 시드, 봇) */
import { DaySim } from '../../src/core';
import { BOTS, Bot, loadTables, VIEW } from '../lib/t168';
import { contentV3 } from '../lib/t141content';
const T = loadTables('data');
const day = Number(process.argv[2] ?? 10), seed = process.argv[3] ?? 'qa168-10-0', b = process.argv[4] ?? 'disguise';
const c = contentV3(T, day);
const sim = new DaySim(c, { view: VIEW }, seed);
const bot = new Bot(BOTS[b]!, sim, seed);
let last = '';
for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
  const st0 = sim.actionState().kind;
  bot.act(); sim.step();
  const ev = sim.drainEvents().filter((e) => ['gate', 'leaveStage', 'action', 'phase', 'result'].includes(e.type));
  sim.drainFloorEvents();
  const p = sim.floor.player;
  const s = `${sim.phase}/${sim.leaveStage} tile=${p.tile.x},${p.tile.y} mode=${p.mode} held=${bot.drv.held} goal=${JSON.stringify(bot.drv.goal)} st=${sim.actionState().kind}`;
  if (sim.phase === "leave" && (s !== last || ev.length || (sim.leaveStage === "gate" && i % 3 === 0))) { console.log(sim.time.toFixed(2), s, 'marker', sim.gateMarker.toFixed(2), 'win', sim.gateWindow.toFixed(3), st0, ev.map((e) => JSON.stringify(e)).join(' ')); last = s; }
}
console.log(JSON.stringify(sim.result));
