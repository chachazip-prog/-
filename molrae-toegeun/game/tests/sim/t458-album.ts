/// <reference types="node" />
/** T-458 사진첩 칸이 실제로 나오는지: 눈치 안 보는 봇이 들킨 상황 세기. node x.mjs <시드 수> <일차 1-64/3> */
import { CAMERA_VIEW } from '../../src/config/display';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { DaySim } from '../../src/core';
import { TapBot } from '../../src/dev/tapBot';
import { ALBUM, type CaughtFacts } from '../../src/meta/album';
import { loadTables } from '../lib/t430';
const T = loadTables('data') as Tables, n = Number(process.argv[2] ?? 6), [a, b, s] = (process.argv[3] ?? '1-64').split(/[-/]/).map(Number) as [number, number, number?];
const cnt: Record<string, number> = {}, days: Record<string, number> = {}, by: Record<string, number> = {};
let caught = 0, runs = 0;
for (let d = a; d <= b; d += s ?? 1) {
  if (scenarioModeOf(T, d) === 'crackdown') continue;
  const c = buildDayContent(T, d, []), habit = c.floor.level.npcs.find((x) => x.habit)?.habit ?? '';
  for (let i = 0; i < n; i++) {
    const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|a${i}`), bot = new TapBot(sim, { workBeforeMission: 0.5 });
    let f: CaughtFacts | null = null;
    bot.pilot.pause = () => {};
    for (let k = 0; k < 60 * 200 && sim.phase !== 'ended'; k++) {
      if (sim.phase === 'day' || sim.phase === 'leave') { const p = sim.floor.player.tile; f = { by: null, habit, leaving: sim.phase === 'leave', busy: !!sim.activity, sec: sim.dayTime, nearCover: !sim.onCoverSpot && c.coverSpots.some((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) === 1) }; }
      bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(k);
    }
    runs++;
    if (sim.result?.outcome !== 'caught' || !f) continue;
    caught++;
    const w = sim.result.caughtBy, g = { ...f, by: w };
    by[w ?? 'null'] = (by[w ?? 'null'] ?? 0) + 1;
    for (const x of ALBUM) if (x.ok(g)) { cnt[x.id] = (cnt[x.id] ?? 0) + 1; days[x.id] ??= d; }
  }
}
console.log(JSON.stringify({ runs, caught, by, cnt, days }));
