/// <reference types="node" />
/** T-419 D1: 슬쩍 퇴근(17:48 전 퇴근 단계 시작) 판에서 불금이 17:48 전에 시작하지 않는지. 10·15·20·25일 × 시드 N × 위장 봇, 가능해지는 즉시 sneakLeave() */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';
const TD = loadTables('data') as Record<string, unknown>;
const fun = JSON.parse(JSON.stringify(TD['fun'])); fun.fridayLead.enabled = true;
const T = { ...TD, fun } as Tables;
let R: { sneakAt: number; tell: number; leaveMin: number } = { sneakAt: -1, tell: -1, leaveMin: 0 };
const o = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  const me = this as any;
  if (this.phase === 'day' && R.sneakAt < 0 && this.canSneakLeave() && this.sneakLeave()) R.sneakAt = this.clockMin;
  o.call(this);
  if (me.fri && me.fri.st !== 'wait' && me.fri.st !== 'off' && R.tell < 0) R.tell = this.clockMin;
};
const N = Number(process.argv[2] ?? 10);
let sneaks = 0, early = 0, told = 0, after = 0; const tells: number[] = [];
for (const day of [10, 15, 20, 25]) for (let i = 0; i < N; i++) {
  const c = buildDayContent(T, day, [], { playerVariant: 'm' });
  R = { sneakAt: -1, tell: -1, leaveMin: c.clock.leaveStartMin };
  const r = runDay(c, BOTS['disguise']!, `qa419d1-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true });
  if (R.sneakAt < 0) continue;
  sneaks++;
  if (R.tell >= 0) { told++; tells.push(+(R.tell - R.leaveMin).toFixed(2)); if (R.tell < R.leaveMin) early++; }
  if (R.tell < 0 && r.outcome !== 'caught') after++;
  console.log(day, i, 'sneak', R.sneakAt.toFixed(1), 'tell', R.tell.toFixed(1), r.outcome, r.stars);
}
console.log(JSON.stringify({ sneaks, told, early, notStarted: sneaks - told, tellMinusLeaveStart: tells }));
