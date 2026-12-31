/// <reference types="node" />
// T-407 보조: A 켬일 때 막판 계획 행동 중 '마지막 시작 한계(D − 전조 − 1초)'를 넘는 비율(헤드리스, 봇 없음)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Tables } from '../../src/content/buildDay';
import { buildDayContent } from '../../src/content/buildDay';
import { buildCrackdown, crackdownDays } from '../../src/content/scenarioRules';
import { CAMERA_VIEW } from '../../src/config/display';
import { CrackdownSim } from '../../src/core/scenario/crackdown';
const T: Record<string, unknown> = {};
for (const f of readdirSync('data')) if (f.endsWith('.json')) T[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join('data', f), 'utf8'));
const sc = JSON.parse(JSON.stringify(T['scenario'])); for (const k of (process.argv[2] ?? 'finale').split(',')) sc.crackdown[k].enabled = true;
const TT = { ...T, scenario: sc } as Tables;
let fin = 0, late = 0, all = 0, allLate = 0;
const byDay: string[] = [];
for (const d of [...crackdownDays(TT, 28, 64, true), 65, 67]) {
  let dl = 0, df = 0;
  for (let i = 0; i < 40; i++) {
    const c = buildDayContent(TT, d, [], { playerVariant: 'm' });
    const sim = new CrackdownSim(buildCrackdown(TT, c, [], `qa407-${d}-${i}`)!, { view: CAMERA_VIEW });
    const D = sim.content.dayPhaseSec;
    for (const p of sim.plan) { all++; const over = p.atSec > D - p.act.tellSec - 1 + 1e-9; if (over) allLate++; if (p.fin) { fin++; df++; if (over) { late++; dl++; } } }
  }
  byDay.push(`${d}:${dl}/${df}`);
}
console.log(`막판 계획 ${fin}건 중 시작 한계 초과 ${late}건(${(100 * late / fin).toFixed(1)}%), 전체 계획 ${all}건 중 ${allLate}건`);
console.log(byDay.join(' '));
