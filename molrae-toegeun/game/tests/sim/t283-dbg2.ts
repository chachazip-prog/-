/// <reference types="node" />
/** T-283 디버그: 고자질 동료(snitch 액터) 인원 변화와 방해 사건 출력. 인자: 일차 시드 */
import { BOTS, loadTables, runDay } from '../lib/t283';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const [day, seed] = [Number(process.argv[2] ?? 11), process.argv[3] ?? 'qa168-11-0'];
const T = loadTables('data');
const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
let last = '';
runDay(c, BOTS['disguise']!, seed, { maxSec: 260, onStep: (sim, ev) => {
  for (const e of ev) if (['tattle', 'report', 'interrupt', 'phase'].includes(e.type)) console.log(sim.time.toFixed(2), sim.phase, JSON.stringify(e));
  const s = sim.floor.npcs.filter((n) => n.def.actorId === 'snitch').map((n) => `${n.def.id}/${n.def.patrolId}/${n.def.seated ? 'S' : '-'}/${n.mode}`).join(' ; ');
  if (s !== last) { console.log(sim.time.toFixed(2), 'SNITCH', s); last = s; }
} });
