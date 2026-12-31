/// <reference types="node" />
/** T-392 진단: 일차·시드별로 안 줍기 vs 할당량 후 결과(미션 상태·readyAt·퇴근 시작·결과) 비교. node t392-diag.mjs 일차 시드수 [late=1] */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const [day, nS, late] = process.argv.slice(2).map(Number) as [number, number, number?];
const TD = loadTables('data');
const bot = { ...BOTS['disguise']!, waitReact: 'stop' };
for (let i = 0; i < nS; i++) for (const pol of ['ignore', 'late'] as const) {
  const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const r = runDay(c, bot as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true, craftK: i % 12, craftPolicy: pol, lateEta: late !== 0, excuseAuto: 'correct' });
  console.log(day, i, pol.padEnd(6), r.outcome.padEnd(8), '★' + r.stars, 'slack', r.slack, 'ready', r.readyAt?.toFixed(1), 'dayLen', r.dayPhaseSec, 'leave', r.leaveStart.toFixed(1), 't', r.timeSec.toFixed(1), 'work', r.work.toFixed(1) + '/' + r.quota, 'req', r.missionsRequired, 'lv', JSON.stringify({ ls: r.leaveSec, tk: r.leaveTalkSec, bl: r.leaveBlockedSec, ints: r.leaveIntsStarted, ga: r.gateAttempts }), r.missions.map((m) => `${m.id}:${m.state}${m.reason ? '/' + m.reason : ''}`).join(' '));
}
