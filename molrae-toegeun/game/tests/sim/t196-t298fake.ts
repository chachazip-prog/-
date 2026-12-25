/// <reference types="node" />
/** T-298: ④ 확인 상사 페이크 판정 일정(fakeRolls[0..2] < fakeChance)과 ② 발생표를 6~64일 전부 출력 */
import { loadTables } from '../lib/t298';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const T = loadTables('data'); const out: string[] = []; let fk0 = 0, n = 0; const wc: number[] = [];
for (let d = 6; d <= 64; d++) {
  const c = buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['all'] }) as any;
  const h = c.localTension?.hide; if (c.localTension?.waitCall) wc.push(d);
  if (!h) { out.push(`${d}:-`); continue; }
  const ch = h.check; const f = ch.fakeRolls.slice(0, 3).map((x: number) => (x < ch.fakeChance ? 'F' : '.')).join('');
  n++; if (f[0] === 'F') fk0++; out.push(`${d}:${f}`);
}
console.log(out.join(' ')); console.log('첫 확인 페이크 날', fk0, '/', n, (fk0 / n).toFixed(3), 'fakeChance', 'waitCall 날', wc.join(','), wc.length);
