/// <reference types="node" />
/** T-248 (4) note.p.door 후보가 시설(화장실·탈의실) 출입문 옆 칸에서 뜨는지. 3~200일 x 남/여 층. 실행: bash tests/run-t248.sh door */
import { contentV3, loadTables } from '../lib/t141content';
import { noteFloorOf } from '../../src/social/floor';
import { phrasesFor, zonesAt } from '../../src/social/notes';
import { socialConfig } from '../../src/social/config';

const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
const cfg = socialConfig(T, true).notes;
let viaFacDoor = 0; const facDoorKinds: Record<string, number> = {};
let anySpots = 0, floorsHit1 = 0, floorsHit2 = 0, floors = 0, doorSpots = 0, facAdj1 = 0, facAdj2 = 0, facTile = 0; const ex: string[] = [];
const doorKinds = new Set<string>();
for (let d = 3; d <= 200; d++) for (const pv of ['m', 'f'] as const) {
  const c = contentV3(T, d, pv); const F = noteFloorOf(c); floors++;
  let h1 = 0, h2 = 0; const fac = c.facility; const doors: [number, number][] = [];
  for (const s of [fac?.restroom.mine, fac?.restroom.other, fac?.locker?.mine, fac?.locker?.other]) if (s) doors.push([s.door.x, s.door.y]);
  for (let y = 0; y < F.height; y++) for (let x = 0; x < F.width; x++) {
    if (phrasesFor(cfg, F, x, y).length) anySpots++;
    const ph = phrasesFor(cfg, F, x, y).filter((p) => p.id === 'door');
    if (!ph.length) continue; doorSpots++;
    const zs = zonesAt(F, x, y);
    const k = Math.min(99, ...doors.map(([dx, dy]) => Math.max(Math.abs(dx - x), Math.abs(dy - y))));
    if (zs.some((z) => /restroom|locker/.test(z))) facTile++;
    for (const [dx, dy] of doors) if (Math.max(Math.abs(dx - x), Math.abs(dy - y)) <= 1 && F.kinds[dy * F.width + dx] === 'door') { viaFacDoor++; break; }
    if (k <= 1) { facAdj1++; h1++; if (ex.length < 5) ex.push(`d${d}${pv} (${x},${y}) kind=${F.kinds[y * F.width + x]} zones=${zs}`); }
    if (k <= 2) { facAdj2++; h2++; }
  }
  if (h1) floorsHit1++; if (h2) floorsHit2++;
  for (const [dx, dy] of doors) { const kk = F.kinds[dy * F.width + dx]!; facDoorKinds[kk] = (facDoorKinds[kk] ?? 0) + 1; }
  for (let i = 0; i < F.kinds.length; i++) if (/door/.test(F.kinds[i]!)) doorKinds.add(F.kinds[i]!);
}
console.log(JSON.stringify({ floors, anySpots, doorSpots, inFacilityZone: facTile, withinCheb1OfFacilityDoor: facAdj1, withinCheb2OfFacilityDoor: facAdj2, viaFacilityDoorTileKindDoor: viaFacDoor, facDoorKinds, floorsWithHitCheb1: floorsHit1, floorsWithHitCheb2: floorsHit2, examples: ex, doorKinds: [...doorKinds] }, null, 1));
