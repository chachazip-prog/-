/// <reference types="node" />
/** T-298: ④ 숨은 동안 의심 상승(riseWhileHidden) 재현 추적. 인자: 일차 시드 ... */
import { BOTS, Bot, VIEW, loadTables } from '../lib/t298';
import { DaySim } from '../../src/core';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const T = loadTables('data'); const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) {
  const day = Number(a[i]), seed = a[i + 1]!;
  const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['hide'] });
  const sim = new DaySim(c, { view: VIEW, hideBot: 'disguise' } as any, seed); const bot = new Bot({ ...BOTS['disguise']!, waitReact: 'stop' }, sim, seed);
  const f = sim.floor; let prevState: string | null = null;
  for (let k = 0; k < 260 * 60 && sim.phase !== 'ended'; k++) {
    bot.act(); const b = f.suspicion.value; const hv0 = sim.localTension?.hideView?.state ?? null; sim.step();
    const hv = sim.localTension?.hideView?.state ?? null; const ev = sim.drainEvents(); const fe = sim.drainFloorEvents();
    if (hv !== prevState) { console.log(`${day} ${seed} t=${f.time.toFixed(2)} hide ${prevState}->${hv} sus=${f.suspicion.value.toFixed(3)}`); prevState = hv; }
    if ((hv0 === 'in' || hv === 'in') && f.suspicion.value > b + 1e-9) console.log(`  상승 t=${f.time.toFixed(2)} ${b.toFixed(4)}->${f.suspicion.value.toFixed(4)} hv ${hv0}->${hv} seeing=${f.npcs.filter((n, j) => f.seeing[j]).map((n) => n.def.id).join(',')} ev=${ev.map((e) => e.type + ':' + ((e as any).stage ?? (e as any).id ?? (e as any).reason ?? '')).join(',')} fev=${fe.map((e) => e.type).join(',')} posture=${sim.posture} mode=${f.player.mode} chk=${sim.localTension?.checkView?.stage ?? '-'}`);
  }
  console.log(`  끝 ${sim.result?.outcome} st.riseWhileHidden=${sim.localTensionStats?.hide?.riseWhileHidden}`);
}
