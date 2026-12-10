/// <reference types="node" />
/**
 * T-168 재현: 화면·화살표 선행 0.4초 미달(시선 시작 직전 0.4초 동안 그 인물이 화면 안이거나 화살표였나).
 *   bash tests/run-t168.sh lead <일차> <시드> <시작초> <끝초> [인물=director] [봇=disguise]
 * 틱마다 인물 y·카메라 보이는 행·선행 오프셋·위협·화살표 조건·시선을 출력
 */
import { DaySim } from '../../src/core';
import { BOTS, Bot, loadTables, VIEW, ARROW_LANYARDS, lanyardOf } from '../lib/t168';
import { contentV3 } from '../lib/t141content';
const T = loadTables('data');
const [dayS, seed, a0, a1, actor = 'director', b = 'disguise'] = process.argv.slice(2);
const c = contentV3(T, Number(dayS));
const sim = new DaySim(c, { view: VIEW }, seed);
const bot = new Bot(BOTS[b]!, sim, seed!);
for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
  bot.act(); sim.step(); sim.drainEvents(); sim.drainFloorEvents();
  const f = sim.floor, t = f.time;
  if (t < Number(a0) || t > Number(a1)) continue;
  for (const [k, n] of f.npcs.entries()) {
    if (n.def.actorId !== actor) continue;
    const cam = f.camera!;
    const th = f.threatOfNpc(n);
    const arrow = !f.isOnScreen(n) && ARROW_LANYARDS.has(lanyardOf(sim, n)) && (th === 'turning' || th === 'approaching');
    console.log(`t=${t.toFixed(2)} ${actor} (${n.x.toFixed(2)},${n.y.toFixed(2)}) mode=${n.mode} 줄=${lanyardOf(sim, n)} 화면=[${cam.visibleTop.toFixed(2)},${cam.visibleBottom.toFixed(2)}] 안=${f.isOnScreen(n)} 위협=${th} 화살표=${arrow} 시선=${f.seeing[k]} | 플레이어 (${f.player.x.toFixed(2)},${f.player.y.toFixed(2)}) ${f.player.mode} dy=${f.player.moveDy} 선행=${cam.lookOffset.toFixed(2)}`);
  }
}
