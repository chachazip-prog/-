/** T-383: 같은 시드 재실행·남녀 짝의 판 결과 일치(줍기 봇) */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const TD = loadTables('data');
let n = 0, det = 0, gen = 0;
for (const day of [5, 7, 12, 20, 30, 44, 63]) for (let i = 0; i < 6; i++) for (const craftPolicy of ['route', 'grab'] as const) {
  const run = (pv: 'm' | 'f') => { let log = ''; const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: pv, tours: 'auto', craft: true });
    const r = runDay(c, { ...BOTS['disguise']!, waitReact: 'stop' }, `qa383-${day}-${i}`, { maxSec: 260, craftK: i, craftPolicy, onEnd: (s) => { log = JSON.stringify(s.craft?.log); } });
    return JSON.stringify([r.outcome, r.stars, r.timeSec, r.slack, r.peak, r.fair.susHash, log]); };
  const a = run('m'); n++; if (run('m') !== a) det++; if (run('f') !== a) gen++;
}
console.log(`판 ${n}: 재실행 불일치 ${det}, 남/여 불일치 ${gen}`);
