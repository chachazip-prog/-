/// <reference types="node" />
/** T-419: tell 뒤 'team_lead' 적발 판 진단. node dbg25.mjs <day> <seed> <bot> */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';
const TD = loadTables('data') as Record<string, unknown>;
const fun = JSON.parse(JSON.stringify(TD['fun'])); fun.fridayLead.enabled = true;
const T = { ...TD, fun } as Tables;
const [day, seed, bn] = [Number(process.argv[2]), process.argv[3]!, process.argv[4]!];
const XB: Record<string, any> = { disguise: BOTS['disguise'], novice: BOTS['novice'], careless: { ...BOTS['disguise'], missRate: 0.5 } };
let k = 0;
const o = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  o.call(this); const me = this as any, f = this.floor;
  if (this.phase !== 'leave' && this.phase !== 'ended') return;
  if (k++ % 20 && this.phase !== 'ended') return;
  const L = f.npcs.map((n, i) => ({ n, i })).filter(({ n }) => n.def.actorId === 'team_lead').map(({ n, i }) => `${n.def.id}${n === me.fri?.n ? '*' : ''}@${n.x.toFixed(1)},${n.y.toFixed(1)}:${n.mode} sup=${n.suppressed} see=${f.seeing[i]} cone=${n.coneActive}`);
  const S = f.npcs.filter((n, i) => f.seeing[i]).map((n) => `${n.def.id}(${n.def.actorId})`).join(",");
  console.log(`seers=${S} lt=${me.leaveTime.toFixed(2)} fri=${me.fri?.st} sus=${f.suspicion.value.toFixed(2)} ${L.join(' | ')}`);
};
const c = buildDayContent(T, day, [], { playerVariant: 'm' });
const r = runDay(c, XB[bn], seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true });
console.log(r.outcome, r.caughtBy, r.caughtCause);
