/// <reference types="node" />
/** T-392: 안 줍는 봇 기준선 한 줄씩(전후 비교용). node t392-pair.mjs 일차목록 봇(novice|casual|skilled|all) 시드시작 시드끝 → JSON 줄 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const ALL: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
const [ds, bs, a, b] = process.argv.slice(2) as [string, string, string, string];
const TD = loadTables('data');
const bots = bs === 'all' ? Object.keys(ALL) : bs.split(',');
const ex = (process.env['T392_EXCUSE'] ?? 'correct') as 'none' | 'correct';
for (const day of ds.split(',').map(Number)) for (let i = Number(a); i < Number(b); i++) for (const bn of bots) {
  const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const r = runDay(c, ALL[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, craftK: i % 12, craftPolicy: 'ignore', ...(ex !== 'none' ? { excuseAuto: ex } : {}) });
  console.log(JSON.stringify({ day, i, bot: bn, outcome: r.outcome, stars: r.stars, t: +r.timeSec.toFixed(2), by: r.caughtBy, ls: r.leaveStart }));
}
