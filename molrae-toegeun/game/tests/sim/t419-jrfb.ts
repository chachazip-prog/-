/// <reference types="node" />
/** T-419: 일지 우회 0칸 판이 폴백(A)인지 확인. node jrfb.mjs day:k ... */
import { loadTables } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';
import { CAMERA_VIEW } from '../../src/config/display';
import { placeCraft } from '../../src/core/day/craft';
const TD = loadTables('data') as Record<string, unknown>;
const fun = JSON.parse(JSON.stringify(TD['fun'])); fun.journal.enabled = true;
const T = { ...TD, fun } as Tables;
for (const a of process.argv.slice(2)) {
  const [day, k] = a.split(':').map(Number) as [number, number];
  const c = buildDayContent(T, day, [], { playerVariant: 'm' });
  const sim = new DaySim(c, { view: CAMERA_VIEW, craftK: k }, `qa419jr-${day}-${k}`) as any;
  const j = c.jr!, inp = sim.craftInput(j.def), W = sim.floor.map.width, r = 1;
  for (const m of sim.craft?.placement.mats ?? []) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (m.x + dx >= 0 && m.x + dx < W) inp.forbidTiles[(m.y + dy) * W + m.x + dx] = 1;
  const p = placeCraft(j.def, inp, `day-${day}-journal`);
  const t = p.mats[0]!;
  console.log(day, k, JSON.stringify(t), 'fallbacks', JSON.stringify(p.fallbacks), 'debug.det', p.debug?.det[t.y * W + t.x], 'jr', JSON.stringify(sim.jr));
}
// 경로별 우회 칸수(독립 계산)
import { findPath } from '../../src/core/pathfinding';
for (const a of process.argv.slice(2)) {
  const [day, k] = a.split(':').map(Number) as [number, number];
  const c = buildDayContent(T, day, [], { playerVariant: 'm' });
  const sim = new DaySim(c, { view: CAMERA_VIEW, craftK: k }, `qa419jr-${day}-${k}`) as any;
  const J = sim.jr, inp = sim.craftInput(c.jr!.def), seat = c.playerSeat;
  const d = (p: any, q: any) => (findPath(sim.floor.map, p, q, inp.blocked) ?? { length: Infinity }).length;
  const routes: [string, any][] = [...sim.missions.map((m: any) => [`mission:${m.def.id}`, sim.missionStartTile(m)] as [string, any]), ['gate', c.leave.gate.spot]];
  console.log(day, k, routes.map(([n, e]) => `${n}=${d(seat, J) + d(J, e) - d(seat, e)}`).join(' '));
}
