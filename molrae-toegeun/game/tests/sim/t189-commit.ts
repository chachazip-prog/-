/// <reference types="node" />
/** T-184 재현: 첫 칸 보장(firstTileCommitted) 구간 길이와 그 사이 전조·시선. bash tests/run-t189.sh commit <일> <시드> <시작초> <끝초> [봇=disguise] [인물] */
import { DaySim } from '../../src/core';
import { BOTS, Bot, loadTables, VIEW } from '../lib/t189';
import { contentV3 } from '../lib/t141content';
const T = loadTables('data');
const [dayS, seed, a0, a1, b = 'disguise', actor = ''] = process.argv.slice(2);
const sim = new DaySim(contentV3(T, Number(dayS)), { view: VIEW }, seed);
const bot = new Bot(BOTS[b]!, sim, seed!);
for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
  bot.act(); sim.step(); sim.drainEvents(); sim.drainFloorEvents();
  const f = sim.floor, t = f.time, p = f.player;
  if (t < Number(a0) || t > Number(a1)) continue;
  const n = f.npcs.find((x) => x.def.actorId === actor);
  const k = n ? f.npcs.indexOf(n) : -1;
  console.log(`t=${t.toFixed(2)} pad=${sim.padInput} 보장=${p.firstTileCommitted} 플레이어 (${p.x.toFixed(2)},${p.y.toFixed(2)}) ${p.mode} ${n ? `| ${actor} ${n.mode}${n.mode === 'tell' ? '(' + n.tellKind + ')' : ''} 시선=${f.seeing[k]} 화면=${f.isOnScreen(n)}` : ''}`);
}
