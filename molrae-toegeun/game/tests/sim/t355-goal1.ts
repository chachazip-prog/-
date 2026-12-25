/// <reference types="node" />
/** T-355 4): 1일차(필수 0) 목표 보드 줄·별 판정(헤드리스). pacing 켬/끔, 위장·초보 봇 N시드 */
import { BOTS, loadTables, runDay } from '../lib/t303';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { ceoScheduledDay } from '../../src/content/tensionRules';
import { introFacts } from '../../src/content/cinematics';
import { ceoTodayOf, dayGoals, goalBoardOf, goalDone } from '../../src/content/goals';
const T = loadTables('data'); const gd = goalBoardOf(T)!;
const strings = JSON.parse(require('node:fs').readFileSync('data/strings.ko.json', 'utf8'));
for (const day of [1, 2]) for (const pac of [true, false]) {
  const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', pacing: pac });
  const facts = { ...introFacts(T, day, (d) => scenarioModeOf(T, d), (d) => ceoScheduledDay(T, d)), ceoToday: ceoTodayOf(T, day, !!c.ceoVisit) };
  const g = dayGoals(T, gd, { day, rankId: c.rankId, facts, quota: c.work.quota, missionsRequired: c.missionsRequired, mission0: c.missions[0]?.id ?? null })!;
  console.log(`day${day} pac=${pac} dayPhase=${c.dayPhaseSec ?? '?'} missionsRequired=${c.missionsRequired} quota=${c.work.quota} lines=${g.lines.length}: ${g.lines.map((l) => l.id + '/' + l.labelKey + JSON.stringify(l.args)).join(' | ')} special=${g.special?.id ?? '-'}`);
  for (const bn of ['disguise', 'novice'] as const) {
    const tally: Record<string, number> = {}; let lineCnt = 0, n = 30, inconsistent = 0;
    for (let i = 0; i < n; i++) {
      const r = runDay(c, { ...BOTS[bn]!, waitReact: 'stop' as const }, `qa355g-${day}-${i}`, { maxSec: 260, hideBot: 'disguise' });
      const done = g.lines.map((l) => goalDone(l, { outcome: r.outcome, work: r.work, quota: r.quota, missionsDone: r.missionsDone, missionsRequired: r.missionsRequired, caughtBy: r.caughtBy }));
      const key = `${r.outcome}/★${r.stars}/done=${done.map(Number).join('')}`; tally[key] = (tally[key] ?? 0) + 1; lineCnt += g.lines.length;
      // 별 판정 정합: leave이고 필수 0 -> 별은 peak<star3PeakBelow ? 3 : 2 (업무량 충족 시)
      if (r.outcome === 'leave' && r.work >= r.quota && !(r.stars === 2 || r.stars === 3)) inconsistent++;
      if (r.outcome === 'leave' && r.work < r.quota) inconsistent++;
    }
    console.log(`  ${bn}: ${JSON.stringify(tally)} 별판정불일치=${inconsistent}`);
  }
}
