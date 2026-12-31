/// <reference types="node" />
/** T-168 진단: 패드 봇 범프가 어디서 나는지(일차·시드 하나) */
import { DaySim } from '../../src/core';
import { BOTS, Bot, loadTables, VIEW } from '../lib/t168';
import { contentV3 } from '../lib/t141content';
const T = loadTables('data');
const day = Number(process.argv[2] ?? 8), seed = process.argv[3] ?? 'qa168-8-0';
const c = contentV3(T, day);
const sim = new DaySim(c, { view: VIEW }, seed);
const bot = new Bot(BOTS['disguise']!, sim, seed);
const cnt: Record<string, number> = {};
for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
  bot.act(); sim.step(); sim.drainEvents();
  for (const e of sim.drainFloorEvents()) if (e.type === 'bump') {
    const p = sim.floor.player; const st = sim.actionState();
    const k = `${sim.phase}/${sim.leaveStage} held=${bot.drv.held} goal=${JSON.stringify(bot.drv.goal)} tile=${p.tile.x},${p.tile.y} act=${!!sim.activity} mode=${p.mode} st=${st.kind}`;
    cnt[k] = (cnt[k] ?? 0) + 1;
  }
}
console.log(Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${v} ${k}`).join('\n'), sim.result?.outcome);
