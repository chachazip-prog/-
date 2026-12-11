/// <reference types="node" />
/** T-283 디버그: 한 판의 고자질·보고 사건 순서 출력. 인자: 일차 시드 */
import { BOTS, loadTables, runDay } from '../lib/t283';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const [day, seed] = [Number(process.argv[2] ?? 8), process.argv[3] ?? 'qa168-8-0'];
const T = loadTables('data');
const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
const r = runDay(c, BOTS['disguise']!, seed, { maxSec: 260, onStep: (sim, ev) => { for (const e of ev) if (['tattle', 'report', 'interrupt', 'phase'].includes(e.type)) console.log(sim.time.toFixed(2), sim.phase, JSON.stringify(e)); } });
console.log(r.outcome, r.stars, c.fun?.tattle ? 'tattle on' : 'tattle off');
