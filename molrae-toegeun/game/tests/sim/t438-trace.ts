/// <reference types="node" />
/** T-438 한 판 추적(1초마다): node trace.mjs <일차> <시드> <데이터 폴더> [추가 초] [two|twoN] */
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
const [d, i, dir, plus, bn] = process.argv.slice(2) as [string, string, string, string?, string?];
const c0 = buildDayContent(loadTables(dir) as Tables, Number(d), [], { playerVariant: 'm' });
const c = { ...c0, dayPhaseSec: c0.dayPhaseSec + Number(plus ?? 0) };
console.log('방해', JSON.stringify(c.interrupts.map((x) => [x.id, (x as { atSec?: number }).atSec])), 'L', c.dayPhaseSec, '자리', c.playerSeat, c.missions.map((m) => [m.id, m.spot, m.unlockAtSec]));
let next = 0;
const r = runDay(c, { ...BOTS[bn === 'twoN' ? 'novice' : 'disguise']!, waitReact: 'stop', extraMissionProb: 1, maxMissions: 2 } as never, `qa438-${d}-${i}`, { maxSec: 400, hideBot: 'disguise', coWalkBot: bn !== 'twoN', departHold: true, excuseAuto: 'correct', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 }, onStep: (s, de) => {
  for (const e of de) if (!['toast', 'hint'].includes(e.type)) console.log('  ', s.dayTime.toFixed(1), JSON.stringify(e).slice(0, 160));
  if (s.phase === 'day' && s.dayTime >= next) { next = s.dayTime + 1; const p = s.floor.player; console.log(s.dayTime.toFixed(1), `(${p.x.toFixed(1)},${p.y.toFixed(1)})`, p.mode, s.playerAtSeat ? '자리' : '', 'w', s.work.toFixed(2), s.missions.map((m) => `${m.def.id}:${m.state}${m.blocked ? '(막힘)' : ''}`).join(' '), s.floor.npcs.filter((n) => s.floor.isOnScreen(n)).map((n) => `${n.def.actorId}:${n.mode}/${s.floor.threatOfNpc(n)}`).filter((x) => !x.startsWith('background')).join(' ')); }
} });
console.log(r.outcome, r.stars, r.caughtBy, r.timeSec);
