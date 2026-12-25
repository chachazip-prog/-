/// <reference types="node" />
/** T-168: 두 데이터 폴더의 일차별 맵·미션·변형 차이(보정안 데이터가 생성 결과를 바꾸는지). bash tests/run-t168.sh mapdiff <데이터 폴더 A> <B> [끝 일=60] */
import { contentV3, fnv, loadTables } from '../lib/t141content';
const [a, b, to = '60'] = process.argv.slice(2);
const A = loadTables(a!), B = loadTables(b!);
let map = 0, mis = 0, mod = 0; const days: string[] = [];
for (let d = 1; d <= Number(to); d++) {
  const x = contentV3(A, d), y = contentV3(B, d);
  const hm = fnv(x.floor.level.rows.join('\n')) !== fnv(y.floor.level.rows.join('\n'));
  const mi = x.missions.map((m) => m.id).join() !== y.missions.map((m) => m.id).join();
  const mo = x.missions.map((m) => (m.modifierTypes ?? []).join('+')).join() !== y.missions.map((m) => (m.modifierTypes ?? []).join('+')).join();
  if (hm) map++; if (mi) mis++; if (mo) mod++;
  if (hm || mi || mo) days.push(`${d}${hm ? 'M' : ''}${mi ? 'I' : ''}${mo ? 'V' : ''}`);
}
console.log(`맵 다름 ${map}일, 미션 구성 다름 ${mis}일, 변형 다름 ${mod}일: ${days.join(' ')}`);
