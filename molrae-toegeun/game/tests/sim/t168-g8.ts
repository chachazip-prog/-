/// <reference types="node" />
/** T-168 G8 분해: 화면 노출 시간(틱)을 역할(액터)·성별로 나눔. bash tests/run-t168.sh g8 [끝 일=60] [시드=2] */
import { DaySim } from '../../src/core';
import { BOTS, Bot, VIEW } from '../lib/t168';
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
const to = Number(process.argv[2] ?? 60), nS = Number(process.argv[3] ?? 2);
const g = (k: string) => k.match(/_(m|f)(?:\/|$)/)?.[1] ?? '?';
const by: Record<string, { m: number; f: number }> = {};
const stat: Record<string, { m: number; f: number }> = {};
for (let d = 3; d <= to; d++) {
  const c = contentV3(T, d, 'm');
  const s = c.skins as unknown as { byActor: Record<string, string>; byPatrol: Record<string, string>; background: Record<string, string>; buddy?: string };
  for (const [a, k] of Object.entries(s.byActor)) { const x = (stat[a] ??= { m: 0, f: 0 }); const gg = g(k); if (gg === 'm' || gg === 'f') x[gg]++; }
  for (let i = 0; i < nS; i++) {
    const sim = new DaySim(c, { view: VIEW }, `g8-${d}-${i}`);
    const bot = new Bot(BOTS['disguise']!, sim, `g8-${d}-${i}`);
    for (let t = 0; t < 60 * 200 && sim.phase !== 'ended'; t++) {
      bot.act(); sim.step(); sim.drainEvents(); sim.drainFloorEvents();
      for (const n of sim.floor.npcs) {
        if (!sim.floor.isOnScreen(n)) continue;
        const a = n.def.actorId ?? '';
        const k = a.startsWith('background:') ? s.background[a.slice(11)] ?? '' : a === 'buddy' ? s.buddy ?? '' : (n.def.patrolId && s.byPatrol[n.def.patrolId]) || s.byActor[a] || '';
        const role = a.startsWith('background:') ? 'background' : a;
        const gg = g(k);
        const x = (by[role] ??= { m: 0, f: 0 });
        if (gg === 'm' || gg === 'f') x[gg]++;
      }
    }
  }
}
const tot = Object.values(by).reduce((a, x) => ({ m: a.m + x.m, f: a.f + x.f }), { m: 0, f: 0 });
console.log(`전체 여성 비율 ${(tot.f / (tot.f + tot.m)).toFixed(3)}`);
for (const [r, x] of Object.entries(by).sort((a, b) => b[1].m + b[1].f - a[1].m - a[1].f)) console.log(`${r.padEnd(16)} 노출 ${(100 * (x.m + x.f) / (tot.m + tot.f)).toFixed(1)}% 여성 ${(x.f / Math.max(1, x.m + x.f)).toFixed(2)}`);
console.log('배정(3~' + to + '일, 플레이어 남) 액터별 m/f 일수: ' + Object.entries(stat).map(([a, x]) => `${a} ${x.m}/${x.f}`).join(' · '));
