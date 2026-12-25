/// <reference types="node" />
/** T-303: 6~64일 일정 출력 — ④ 페이크 패턴(그날 0·1·2번째 확인), ⑥ 엘리베이터 상사 날, ⑦ 같이 퇴근 날, ② 잠깐만 날, ⑧ 절전 구역·⑤ 정의 유무 */
import { loadTables } from '../lib/t303';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const T = loadTables('data'); const out: string[] = []; let fk0 = 0, n = 0, fkAll = 0, nAll = 0; const eb: number[] = [], cw: number[] = [], wc: number[] = [], ps: string[] = [];
for (let d = 6; d <= 64; d++) {
  const c = buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['all8'] }) as any;
  const lt = c.localTension ?? {};
  if (lt.elevatorBoss) eb.push(d); if (lt.coWalk) cw.push(d); if (lt.waitCall) wc.push(d);
  if (lt.powerSave) ps.push(`${d}:${lt.powerSave.zones.map((z: any) => z.id).join('+')}`);
  const ch = lt.hide?.check; if (!ch) continue;
  const p = ch.fakePattern ?? ch.fake?.pattern ?? null;
  const isF = (i: number) => p && p.mod > 0 ? (p.dayMul * d + i + p.offset) % p.mod === 0 : (ch.fakeRolls?.[i] ?? 1) < ch.fakeChance;
  const f = [0, 1, 2].map((i) => (isF(i) ? 'F' : '.')).join(''); n++; if (f[0] === 'F') fk0++; for (const x of f) { nAll++; if (x === 'F') fkAll++; } out.push(`${d}:${f}`);
}
console.log('④ 페이크(그날 0·1·2번째)', out.join(' '));
console.log('첫 확인 페이크 날', fk0, '/', n, (fk0 / n).toFixed(3), '전체 슬롯', fkAll, '/', nAll, (fkAll / nAll).toFixed(3));
console.log('⑥ 엘리베이터 상사 날', eb.join(','), eb.length); console.log('⑦ 같이 퇴근 날', cw.join(','), cw.length); console.log('② 잠깐만 날', wc.join(','), wc.length);
console.log('⑧ 절전 구역(6~15일)', ps.slice(0, 10).join(' '));
