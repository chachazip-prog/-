/// <reference types="node" />
/** T-303: ⑥ 엘리베이터 상사 세 결과 강제 검증. 위장 봇으로 진행하다 예고가 뜨면 mode=stairs(행동 버튼)·walkIn(패드 누름)·disguise(그대로). 인자: 시드 수 */
import { BOTS, Bot, VIEW, loadTables } from '../lib/t303';
import { DaySim } from '../../src/core';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const TD = loadTables('data') as any; const T: any = { ...TD, tension: Object.fromEntries(Object.entries(TD['tension']).map(([k, v]: [string, any]) => [k, v && typeof v === 'object' && 'enabled' in v ? { ...v, enabled: false } : v])) }; T['tension'].enabled = false;
const nS = Number(process.argv[2] ?? 20); const out: Record<string, any> = {};
for (const mode of ['disguise', 'stairs', 'walkIn'] as const) {
  const o = { n: 0, outcome: {} as Record<string, number>, extraMax: 0, extra: [] as number[], susRise: 0, caught: 0, timeMax: 0, actionKind: {} as Record<string, number> };
  for (const d of [8, 18, 20, 30]) for (let i = 0; i < nS; i++) {
    const seed = `qa168-${d}-${i}`;
    const c = buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['elevatorBoss'] });
    const sim = new DaySim(c, { view: VIEW } as any, seed); const bot = new Bot({ ...BOTS['disguise']! }, sim, seed); let acted = false;
    for (let k = 0; k < 260 * 60 && sim.phase !== 'ended'; k++) {
      const lt = sim.localTension as any;
      if (lt?.stairsOffered && !acted) { const ak = sim.actionState().kind; o.actionKind[ak] = (o.actionKind[ak] ?? 0) + 1; if (mode === 'stairs') sim.tapAction(); if (mode === 'walkIn') sim.setPad('up' as any); acted = true; }
      if (mode === 'walkIn' && acted && lt?.elevView?.stage !== 'tell') sim.setPad(null);
      if (!(mode === 'walkIn' && acted && lt?.stairsOffered)) bot.act();
      sim.step(); sim.drainEvents(); sim.drainFloorEvents();
    }
    const e = sim.localTensionStats?.elevBoss; if (!e || !acted) continue; o.n++;
    o.outcome[String(e.outcome)] = (o.outcome[String(e.outcome)] ?? 0) + 1; o.extraMax = Math.max(o.extraMax, e.extraSec ?? 0); o.susRise = Math.max(o.susRise, e.susRise);
    if (sim.result?.outcome === 'caught') o.caught++; o.timeMax = Math.max(o.timeMax, sim.result?.timeSec ?? 0);
  }
  out[mode] = o;
}
console.log(JSON.stringify(out));
