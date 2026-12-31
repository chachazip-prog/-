/// <reference types="node" />
/** T-292 보조: 자리에서 가만히 있는 플레이어(퇴근 구간까지 방치)로 복귀자 화살표 선행·시선 기여를 비공허하게 측정 */
import { loadTables, VIEW } from '../lib/t193';
import { DaySim } from '../../src/core/day/daySim';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const T = loadTables('data');
const N = Number(process.argv[2] ?? 10);
const agg = { runs: 0, spawned: 0, onscreen: 0, leads: [] as number[], gaze: 0, top: 0, inside: 0, cap: 0, arrived: 0, ends: {} as Record<string, number>, otEnd: 0 };
const byRank: Record<string, { runs: number; spawned: number; onscreen: number; skip: number; planned: number }> = {};
for (let day = 6; day <= 30; day++) for (let i = 0; i < N; i++) {
  const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['overtimeReturn'] });
  const sim = new DaySim(c, { view: VIEW }, `qa168-${day}-${i}`);
  for (let k = 0; k < 400 * 60 && sim.phase !== 'ended'; k++) sim.step();
  const s = sim.localTensionStats?.overtime; if (!s) continue;
  agg.runs++; agg.spawned += s.spawned; agg.onscreen += s.leads.length; agg.leads.push(...s.leads); agg.gaze += s.gazeSec; agg.top += s.gazeTopSec; agg.inside += s.spawnInsideMargin; agg.cap += s.capViolations; agg.arrived += s.arrived;
  const o = sim.result?.outcome ?? 'none'; agg.ends[o] = (agg.ends[o] ?? 0) + 1;
  const b = (byRank[c.rankId] ??= { runs: 0, spawned: 0, onscreen: 0, skip: 0, planned: 0 }); b.runs++; b.spawned += s.spawned; b.onscreen += s.leads.length; b.planned += s.planned; b.skip += s.skipCapFloor + s.skipCapScreen + s.skipOnscreen + s.skipNoDest + s.skipGate;
}
const L = agg.leads.sort((a, b) => a - b);
console.log(JSON.stringify({ ...agg, leads: undefined, leadN: L.length, leadMin: L[0], leadP5: L[Math.floor(L.length * 0.05)], leadMed: L[Math.floor(L.length / 2)], lead_lt_0_6: L.filter((x) => x < 0.6).length, byRank }, null, 1));
