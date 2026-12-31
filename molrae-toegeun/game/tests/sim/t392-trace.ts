/// <reference types="node" />
/** T-392 진단: 한 판 퇴근 단계 1초 간격 추적. node t392-trace.mjs 일차 시드번호 정책 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { DaySim } from '../../src/core/day';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const [ds, is, pol] = process.argv.slice(2) as [string, string, 'ignore' | 'late' | 'route'];
const day = Number(ds), i = Number(is);
const TD = loadTables('data');
const proto = DaySim.prototype as unknown as { step: (dt: number) => unknown };
const orig = proto.step; let last = -1;
proto.step = function (this: DaySim, dt: number) {
  const s = this as unknown as { phase: string; leaveStage: string; floor: { time: number; player: { tile: { x: number; y: number }; mode: string } }; craft: { floorMats: { x: number; y: number }[]; bag: unknown[] } | null; dayTime: number; work: number; clockMin: number };
  const t = s.floor.time;
  if (Math.floor(t) !== last && s.phase !== 'intro') { last = Math.floor(t); console.log(t.toFixed(1), s.phase, s.leaveStage, `p=${s.floor.player.tile.x},${s.floor.player.tile.y}`, s.floor.player.mode, 'work', s.work.toFixed(2), 'clock', s.clockMin?.toFixed?.(1), 'mats', JSON.stringify(s.craft?.floorMats.map((m) => [m.x, m.y])), 'bag', s.craft?.bag.filter(Boolean).length); }
  return orig.call(this, dt);
};
const bot = { ...BOTS['disguise']!, waitReact: 'stop' };
const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
const r = runDay(c, bot as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true, craftK: i % 12, craftPolicy: pol, lateEta: true, excuseAuto: 'correct' });
console.log(r.outcome, r.stars, 'gate', JSON.stringify(c.leave.gate.spot), 'seat', JSON.stringify(c.playerSeat));
