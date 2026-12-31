/// <reference types="node" />
/** T-392 (3): 팀장 순회 회차별 출발 여유(latestStartByTour − atSec)와 실제 복귀(seated) 시각 점검. node t392-tour.mjs 일차목록 시드수 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { DaySim } from '../../src/core/day';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const days = process.argv[2]!.split(',').map(Number), nS = Number(process.argv[3] ?? 10);
const TD = loadTables('data');
type Ev = { type: string; stage?: string; index?: number };
let log: { d: number; e: Ev }[] = [];
const P = DaySim.prototype as unknown as { push: (e: Ev) => void };
const orig = P.push;
P.push = function (this: DaySim, e: Ev) { if (e.type === 'tour' || e.type === 'tourEndTell') log.push({ d: (this as unknown as { dayTime: number }).dayTime, e }); return orig.call(this, e); };
const bot = { ...BOTS['disguise']!, waitReact: 'stop' };
for (const day of days) {
  const mk = () => buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const c0 = mk(); const bt = c0.bossTours?.[0];
  if (!bt) { console.log(day, '순회 없음'); continue; }
  const slack = bt.atSec.map((a, k) => ((bt.latestStartByTour?.[k] ?? NaN) - a).toFixed(1));
  console.log(`${day}일 근무 ${c0.dayPhaseSec}s 출발 ${JSON.stringify(bt.atSec)} 마감 ${JSON.stringify(bt.latestStartByTour)} 여유 ${slack.join('/')} 자리비움 ${JSON.stringify(bt.awaySec)} mustSeated ${bt.mustBeSeatedBeforeLeaveSec}`);
  const agg: Record<string, number> = {};
  let worst = Infinity;
  for (let i = 0; i < nS; i++) {
    log = [];
    const r = runDay(mk(), bot as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true, excuseAuto: 'correct' });
    const stands = log.filter((x) => x.e.type === 'tour' && x.e.stage === 'stand');
    for (const s of stands) {
      const back = log.find((x) => x.e.type === 'tour' && x.e.stage === 'seated' && x.e.index === s.e.index);
      const k = `회차${s.e.index}`;
      if (process.env['V']) console.log(`    시드${i} ${k} 출발 ${s.d.toFixed(1)} 복귀 ${back ? back.d.toFixed(1) : '-'} (근무 끝 ${c0.dayPhaseSec}, 결과 ${r.outcome}, 퇴근시작 ${r.leaveStart.toFixed(1)})`);
      agg[k + ' 출발'] = (agg[k + ' 출발'] ?? 0) + 1;
      if (back) { agg[k + ' 복귀'] = (agg[k + ' 복귀'] ?? 0) + 1; if (back.d <= c0.dayPhaseSec + 1e-6) { agg[k + ' 근무 안 복귀'] = (agg[k + ' 근무 안 복귀'] ?? 0) + 1; worst = Math.min(worst, c0.dayPhaseSec - back.d); } }
      else if (r.outcome !== 'caught' || (r.leaveStart >= 0)) agg[k + ' 미복귀(판 끝까지)'] = (agg[k + ' 미복귀(판 끝까지)'] ?? 0) + 1;
    }
    for (const s of log.filter((x) => x.e.stage === 'skipped')) agg[`회차${s.e.index} 취소`] = (agg[`회차${s.e.index} 취소`] ?? 0) + 1;
  }
  console.log('  ', JSON.stringify(agg), '근무 끝 − 마지막 복귀 최소', worst.toFixed(2) + 's');
}
