/// <reference types="node" />
/** T-184: 공과금(자리 미션)에 붙은 avoid 변형이 어느 인물인지(D-156 ⑤: 팀장·정의로운 동료 avoid는 자리 밖 미션만) */
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
for (let d = 1; d <= 200; d++) {
  const c = contentV3(T, d);
  for (const m of c.missions) {
    if (!(m.modifierTypes ?? []).includes('avoid')) continue;
    const keys = Object.keys(m).filter((k) => /avoid|unseen|modifier/i.test(k));
    const pick: Record<string, unknown> = {}; for (const k of keys) pick[k] = (m as unknown as Record<string, unknown>)[k];
    console.log(d, m.id, m.awayFromDesk, JSON.stringify(pick).slice(0, 300));
  }
}
