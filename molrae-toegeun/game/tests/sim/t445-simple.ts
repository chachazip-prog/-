/// <reference types="node" />
/** T-445 쉬운 판과 지금 판 비교: node x.mjs <시드 수> — 단순 봇(TapBot), 1~5일차. 층 높이·자리→출구·할 일 시간·결과 */
import { loadTables } from '../lib/t430';
import { CAMERA_VIEW } from '../../src/config/display';
import { TapBot } from '../../src/dev/tapBot';
import { DaySim } from '../../src/core';
import { findPath } from '../../src/core/pathfinding';
import { protoHooks } from '../../src/core/day/protoHooks';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { protoSimpleTables } from '../../src/content/protoSimple';
const n = Number(process.argv[2] ?? 40), T = loadTables('data') as Tables;
for (const on of process.argv[3] === "new" ? [true] : [false, true]) {
  if (on) protoHooks.dayTables = protoSimpleTables; else delete protoHooks.dayTables;
  for (let day = 1; day <= 5; day++) {
    const warns: unknown[] = [], c = buildDayContent(T, day, { push: (w: unknown) => { warns.push(w); return 0; } } as never);
    let s2 = 0, first = 0, fn = 0, sec = 0; const oc: Record<string, number> = {};
    const map = new DaySim(c, { view: CAMERA_VIEW }).floor.map, dist = (a: { x: number; y: number }) => findPath(map, c.playerSeat, a)?.length ?? -1;
    for (let i = 0; i < n; i++) {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|q${i}`), bot = new TapBot(sim, { workBeforeMission: 0.5 });
      let done = -1;
      for (let k = 0; k < 60 * 260 && sim.phase !== 'ended'; k++) { bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(k); if (done < 0 && sim.missions.filter((m) => m.state === 'done').length >= c.missionsRequired) done = sim.dayTime; }
      if ((sim.result?.stars ?? 0) >= 2) s2++;
      const o = sim.result?.outcome ?? '?'; oc[o] = (oc[o] ?? 0) + 1; sec += sim.result?.timeSec ?? 0;
      if (done >= 0) { first += done; fn++; }
    }
    console.log(on ? '쉬운' : '지금', `${day}일`, `층 ${c.floor.level.rows.length}칸`, `출구 ${dist(c.leave.gate.spot)}칸`, c.missions.map((m) => `${m.id} ${dist(m.spot)}칸`).join('·'), `근무 ${c.dayPhaseSec}초`, `필수 끝 ${(first / Math.max(1, fn)).toFixed(1)}초(${fn})`, `★2+ ${Math.round(100 * s2 / n)}%`, JSON.stringify(oc), `판 ${(sec / n).toFixed(0)}초`, warns.length ? JSON.stringify(warns).slice(0, 300) : '');
  }
}
