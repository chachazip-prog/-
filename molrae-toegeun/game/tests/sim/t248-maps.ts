/// <reference types="node" />
/** T-248 (6) 맵 해시 3~200일(남/여/성별시설 끔). 출력 JSON을 QA_OUT/maps.json에 씀. 비교는 python으로. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { contentV3, fnv, loadTables } from '../lib/t141content';
const T = loadTables('data');
const off = (d: number) => buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: false, tours: 'auto' });
const out: Record<string, { on: string; off: string; f: string }> = {};
for (let d = 3; d <= 200; d++) out[d] = { on: fnv(contentV3(T, d, 'm').floor.level.rows.join('\n')), f: fnv(contentV3(T, d, 'f').floor.level.rows.join('\n')), off: fnv(off(d).floor.level.rows.join('\n')) };
mkdirSync(process.env['QA_OUT'] ?? 'tests/.out/t248', { recursive: true });
writeFileSync((process.env['QA_OUT'] ?? 'tests/.out/t248') + '/maps.json', JSON.stringify(out));
console.log('ok', Object.keys(out).length);
