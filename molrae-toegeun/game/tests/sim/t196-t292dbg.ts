/// <reference types="node" />
import { BOTS, loadTables, runDay } from '../lib/t193';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const T = loadTables('data');
for (const [day, i] of [[20, 0], [20, 1], [25, 2], [12, 3]] as const) {
  const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['overtimeReturn'] });
  runDay(c, BOTS['disguise']!, `qa168-${day}-${i}`, { maxSec: 260, onSim: (s) => {
    const rt = s.localTension as any; const f = s.floor;
    console.log(day, i, 'clock', s.clockMin, 'player', f.player.x.toFixed(1), f.player.y.toFixed(1), 'cam', f.camera?.visibleTop, f.camera?.visibleBottom, JSON.stringify(rt.stats.overtime));
    for (const r of rt.returnees) console.log('  returnee', r.slot, r.stage, 'seen', r.seen, 'pos', r.npc.x.toFixed(1), r.npc.y.toFixed(1), 'onscreen', f.isOnScreen(r.npc), 'arrowFrom', r.arrowFrom);
  } });
}
