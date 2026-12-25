/// <reference types="node" />
/** T-419: 불금 20일 진단. PadBot(smoke와 같은 봇)·하니스 봇으로 퇴근 단계 팀장 상태를 0.5초마다 찍음. node fri20.mjs [day=20] [seed] */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CAMERA_VIEW } from '../../src/config/display';
import { PadBot } from '../../src/dev/padBot';
import { DaySim } from '../../src/core';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { tileOf } from '../../src/core/grid';
const base: Record<string, unknown> = {};
for (const f of readdirSync('data')) if (f.endsWith('.json')) base[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join('data', f), 'utf8'));
const fun = JSON.parse(JSON.stringify(base['fun'])); fun.fridayLead.enabled = true;
const T = { ...base, fun } as Tables;
const day = Number(process.argv[2] ?? 20);
const c = buildDayContent(T, day);
const sim = new DaySim(c, { view: CAMERA_VIEW }, process.argv[3] ?? c.seed);
const bot = new PadBot(sim, { workBeforeMission: 0.5 });
console.log('exitSpot', JSON.stringify(c.leave.exitSpot), 'leaveStartMin', c.clock.leaveStartMin, 'ints', c.interrupts.filter((i) => i.phase === 'leave').map((i) => i.id).join(','));
let last = '';
for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
  bot.beforeStep(); sim.step();
  for (const e of sim.drainEvents()) if (e.type === 'fri' || e.type === 'phase' || e.type === 'interrupt') console.log('EV', (sim as any).leaveTime?.toFixed(2), JSON.stringify(e));
  sim.drainFloorEvents(); bot.afterStep(i);
  if (sim.phase === 'leave' && i % 30 === 0) {
    const L = sim.floor.findNpc((x) => x.def.actorId === 'team_lead'); const F = (sim as any).fri;
    const s = `lt=${(sim as any).leaveTime.toFixed(1)} clock=${sim.clockMin.toFixed(1)} st=${F.st} t=${F.t.toFixed(2)} L=${L ? `${L.def.id} seated=${L.def.seated} mode=${L.mode} pos=${JSON.stringify(tileOf(L))} talking=${sim.floor.talkingNpc === L} lt=${(sim as any).lt?.holdsNpc(L)}` : 'none'} frozenAll=${(sim as any).frozenAll} pts=${F.pts.length} i=${F.i} P=${JSON.stringify(tileOf(sim.floor.player))}`;
    if (s !== last) console.log(s); last = s;
  }
}
console.log('result', JSON.stringify(sim.result), 'fri', (sim as any).fri.st);
