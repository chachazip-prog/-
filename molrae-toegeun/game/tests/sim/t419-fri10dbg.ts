/// <reference types="node" />
/** T-419: 10일 qa419-10-2 위장 봇 켬 판, 퇴근 9~14초 플레이어 막힘 진단 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';
const TD = loadTables('data') as Record<string, unknown>;
const fun = JSON.parse(JSON.stringify(TD['fun'])); fun.fridayLead.enabled = process.env.OFF !== '1';
const T = { ...TD, fun } as Tables;
let k = 0;
const o = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  o.call(this); const me = this as any, f = this.floor;
  if (this.phase !== 'leave' || me.leaveTime < 8 || me.leaveTime > 14 || k++ % 15) return;
  const W = f.map.width, P = f.player;
  const near = f.npcs.filter((n) => Math.abs(n.x - P.x) < 3 && Math.abs(n.y - P.y) < 3).map((n) => `${n.def.id}@${n.x.toFixed(1)},${n.y.toFixed(1)}:${n.mode}`);
  const tile = (x: number, y: number) => `${f.map.kinds[y * W + x] ?? ''}/${(f.map as any).walkable?.[y * W + x] ?? (f.map as any).blocked?.[y * W + x] ?? '?'}`;
  console.log(`lt=${me.leaveTime.toFixed(2)} P=${P.x.toFixed(2)},${P.y.toFixed(2)} ${P.mode} pad=${me.padInput} up=${tile(5, 35)} near=${near.join(' ')} stage=${me.leaveStage} int=${me.leaveTalkNpc ?? ''} talking=${f.talkingNpc?.def.id ?? ''}`);
};
const c = buildDayContent(T, 10, [], { playerVariant: 'm' });
const r = runDay(c, BOTS['disguise']!, 'qa419-10-2', { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true });
console.log(r.outcome, r.stars, JSON.stringify(r.mv), JSON.stringify(r.pad.drv));
