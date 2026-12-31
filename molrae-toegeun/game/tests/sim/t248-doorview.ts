/// <reference types="node" />
/** T-248 보조: 일차 d(인자) 남성 층에서 door 문구 후보 칸 표시(D), 시설 문(F), 쪽지 금지 칸(x) */
import { contentV3, loadTables } from '../lib/t141content';
import { noteFloorOf } from '../../src/social/floor';
import { phrasesFor } from '../../src/social/notes';
import { socialConfig } from '../../src/social/config';
const T = loadTables('data'); const cfg = socialConfig(T, true).notes;
const d = Number(process.argv[2] ?? 3); const c = contentV3(T, d, 'm'); const F = noteFloorOf(c); const fac = c.facility;
const doors = new Set<string>(); for (const s of [fac?.restroom.mine, fac?.restroom.other, fac?.locker?.mine, fac?.locker?.other]) if (s) doors.add(`${s.door.x},${s.door.y}`);
for (let y = 0; y < F.height; y++) { let l = ''; for (let x = 0; x < F.width; x++) { const k = F.kinds[y * F.width + x]!; l += doors.has(`${x},${y}`) ? 'F' : phrasesFor(cfg, F, x, y).some((p) => p.id === 'door') ? 'D' : k === 'door' ? 'd' : !F.walkable[y * F.width + x] ? '#' : '.'; } console.log(l); }
