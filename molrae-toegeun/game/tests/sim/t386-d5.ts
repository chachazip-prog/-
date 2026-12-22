/** T-386 5일: 자리→화장실 최단 경로 전부 중 재료를 지나는 비율 */
import { loadTables } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { DaySim } from '../../src/core';
import { distanceField } from '../../src/core/pathfinding';
import { CAMERA_VIEW } from '../../src/config/display';
const c = buildDayContent(loadTables('data'), 5, [], { craft: true } as never);
const s: any = new DaySim(c, { view: CAMERA_VIEW } as never);
const m = s.floor.map, W = m.width, seat = c.playerSeat;
const goal = s.missionStartTile(s.missions.find((x: any) => x.def.id === 'restroom'));
const f = distanceField(m, goal, s.floor.blockedForPlayer);
const mats = s.craft.placement.mats;
let total = 0; const cnt: Record<string, number> = {};
const go = (x: number, y: number, got: string[]) => {
  const h = mats.find((t: any) => t.x === x && t.y === y); if (h) got = [...got, h.id];
  if (x === goal.x && y === goal.y) { total++; const k = got.sort().join('+') || '없음'; cnt[k] = (cnt[k] ?? 0) + 1; return; }
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) { const nx = x + dx, ny = y + dy; if (f[ny * W + nx] === f[y * W + x]! - 1) go(nx, ny, got); }
};
go(seat.x, seat.y, []);
console.log('자리', seat, '목표', goal, '거리', f[seat.y * W + seat.x], '최단 경로', total, cnt);
for (let y = 22; y <= 34; y++) console.log(String(y).padStart(3), Array.from({ length: 12 }, (_, x) => mats.some((t: any) => t.x === x && t.y === y) ? 'M' : x === seat.x && y === seat.y ? 'S' : x === goal.x && y === goal.y ? 'G' : !m.walkable[y * W + x] ? '#' : s.floor.blockedForPlayer(x, y) ? 'x' : '.').join(''));
