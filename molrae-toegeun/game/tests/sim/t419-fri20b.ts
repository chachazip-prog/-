/// <reference types="node" />
/** T-419: 불금 진단(하니스 봇). node fri20b.mjs <day> <seed> [bot] — 퇴근 단계 팀장 상태 0.5초마다 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';
import { tileOf } from '../../src/core/grid';
const TD = loadTables('data') as Record<string, unknown>;
const fun = JSON.parse(JSON.stringify(TD['fun'])); fun.fridayLead.enabled = process.env.OFF !== "1";
const T = { ...TD, fun } as Tables;
const day = Number(process.argv[2] ?? 20), seed = process.argv[3] ?? `qa419-${day}-0`;
let k = 0, last = '';
const o = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  o.call(this); const me = this as any;
  if (this.phase !== "leave" || k++ % (me.leaveTime > Number(process.env.FINE ?? 999) ? 3 : 30)) return;
  const F = me.fri ?? { st: "-", t: 0, pts: [], i: 0 }, L = F.n ?? this.floor.findNpc((x) => x.def.actorId === 'team_lead');
  const s = `lt=${me.leaveTime.toFixed(1)} st=${F.st} t=${F.t.toFixed(2)} L=${L ? `${L.def.id} mode=${L.mode} xy=${L.x.toFixed(2)},${L.y.toFixed(2)} inFloor=${this.floor.npcs.includes(L)} spd=${L.def.speedTilesPerSec}` : 'none'} pts=${F.pts.length} i=${F.i} next=${JSON.stringify(F.pts[F.i])} P=${this.floor.player.x.toFixed(2)},${this.floor.player.y.toFixed(2)} pm=${this.floor.player.mode} pad=${(this as any).padInput} stage=${(this as any).leaveStage} sus=${this.floor.suspicion.value.toFixed(2)}`;
  if (s !== last) console.log(s); last = s;
};
const c = buildDayContent(T, day, [], { playerVariant: 'm' });
console.log('exit', JSON.stringify(c.leave.exitSpot));
const r = runDay(c, BOTS[process.argv[4] ?? 'disguise']!, seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true });
console.log(r.outcome, r.stars);
