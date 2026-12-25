/// <reference types="node" />
// T-319 QA: 마감 챙기는 날 40시드 × 마감 봇/자리 고정 봇, 직급별, 공정성·남녀·결정론
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { crackdownDays, scenarioModeOf } from '../../src/content/scenarioRules';
import { runCrackdown } from '../../src/dev/crackdownRun';
const ROOT = process.env.QA_ROOT!;
const T: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) T[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
const tables = T as Tables;
const N = Number(process.env.QA_N ?? 40);
const days = [...crackdownDays(tables, 28, 64, true), 65, 67];
const modes: Record<number, string> = {};
for (const d of [...days, 66, 68, 69, 70]) modes[d] = scenarioModeOf(tables, d, true) + '/' + scenarioModeOf(tables, d, false);
console.log('days', days.join(','), JSON.stringify(modes));
type A = { n: number; s2: number; s3: number; s1: number; s0: number; score: number; work: number; caught: number; time: number };
const z = (): A => ({ n: 0, s2: 0, s3: 0, s1: 0, s0: 0, score: 0, work: 0, caught: 0, time: 0 });
const agg: Record<string, A> = {};
const add = (k: string, r: any) => { const a = agg[k] ??= z(); a.n++; a.score += r.score; a.work += r.work; a.caught += r.caught; a.time += r.timeSec; if (r.stars >= 2) a.s2++; if (r.stars >= 3) a.s3++; if (r.stars === 1) a.s1++; if (r.stars === 0) a.s0++; };
let fairBad = 0, fairN = 0, gDiff = 0, gN = 0, detBad = 0, detN = 0, tellMin = 99, offTells = 0;
const fairSamples: string[] = [];
for (const d of days) {
  const rank = runCrackdown(tables, d, { policy: 'idle' }).sim.content.rankId;
  for (let i = 0; i < N; i++) {
    const seed = `qa319-${d}-${i}`;
    for (const policy of ['active', 'idle'] as const) {
      const r = runCrackdown(tables, d, { policy, seed, playerVariant: 'm' });
      const res = r.sim.result!, f = r.sim.fairness;
      add(`${policy}|all`, res); add(`${policy}|${rank}`, res); add(`${policy}|d${d}`, res);
      fairN++;
      if (f.tellMinSec !== null) tellMin = Math.min(tellMin, f.tellMinSec);
      offTells += f.offscreenTells;
      const ok = (f.tellMinSec === null || f.tellMinSec >= 0.4 - 1e-6) && f.tellViolations === 0 && f.offscreenGainTicks === 0 && f.stoppedGainTicks === 0 && f.startedWhileSeen === 0 && f.fakeConsecutiveSameMember === 0 && f.fakesPlanned <= Math.floor(0.3 * f.actsPlanned + 1e-9);
      if (!ok) { fairBad++; if (fairSamples.length < 5) fairSamples.push(`${d}/${i}/${policy} ${JSON.stringify(f)}`); }
      const fv = runCrackdown(tables, d, { policy, seed, playerVariant: 'f' });
      gN++; if (fv.sim.fingerprint() !== r.sim.fingerprint()) gDiff++;
      if (i < 10) { const again = runCrackdown(tables, d, { policy, seed, playerVariant: 'm' }); detN++; if (again.sim.fingerprint() !== r.sim.fingerprint()) detBad++; }
    }
  }
}
const pct = (x: number, n: number) => (100 * x / n).toFixed(1);
for (const [k, a] of Object.entries(agg)) console.log(k.padEnd(18), `n${a.n} ★3 ${pct(a.s3, a.n)} ★2+ ${pct(a.s2, a.n)} ★1 ${pct(a.s1, a.n)} ★0 ${pct(a.s0, a.n)} 점수 ${(a.score / a.n).toFixed(0)} 업무 ${(a.work / a.n).toFixed(2)} 들킴 ${(a.caught / a.n).toFixed(2)} 시간 ${(a.time / a.n).toFixed(1)}`);
console.log(`fair bad ${fairBad}/${fairN} tellMin ${tellMin.toFixed(2)} offscreenTells ${offTells}`, fairSamples.join('\n'));
console.log(`gender diff ${gDiff}/${gN} det mismatch ${detBad}/${detN}`);
