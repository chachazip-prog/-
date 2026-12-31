/// <reference types="node" />
/** T-184 순회 뒤돌아보기 확률(D-157) 효과: 같은 시드 위장 봇, 값 0 / 0.03 / 0.08 / 0.2 비교. 순회 콘 의심 비중·순회 NPC 뒤돌아보기 횟수
 *   bash tests/run-t184.sh tourglance [끝 일=120] [시드=3] */
import { BOTS, loadTables, runDay } from '../lib/t184';
import { contentV3 } from '../lib/t141content';
import type { Tables } from '../../src/content/buildDay';
const T = loadTables('data');
const to = Number(process.argv[2] ?? 120), nS = Number(process.argv[3] ?? 3);
for (const g of [0, 0.03, 0.08, 0.2]) {
  const lay = JSON.parse(JSON.stringify(T['layout'])) as { leadRoaming: { walk: { glanceBackChancePerTile: number } } };
  lay.leadRoaming.walk.glanceBackChancePerTile = g;
  const t: Tables = { ...T, layout: lay };
  let tg = 0, all = 0, n = 0, defG = -1;
  for (let d = 6; d <= to; d += 2) {
    const c = contentV3(t, d);
    if (!c.bossTours?.length) continue;
    defG = (c.bossTours[0] as unknown as { glanceBackChancePerTile?: number }).glanceBackChancePerTile ?? -1;
    for (let s = 0; s < nS; s++) { const r = runDay(c, BOTS['disguise']!, `qa184tg-${d}-${s}`, { maxSec: 260 }); tg += r.tourGain; all += Object.values(r.suspGain).reduce((x, y) => x + y, 0); n++; }
  }
  console.log(`glance ${g}: 판 ${n}, bossTours 값 ${defG}, 순회 콘 의심 비중 ${(100 * tg / all).toFixed(1)}%, 순회 의심 판당 ${(tg / n).toFixed(3)}, 전체 의심 판당 ${(all / n).toFixed(3)}`);
}
