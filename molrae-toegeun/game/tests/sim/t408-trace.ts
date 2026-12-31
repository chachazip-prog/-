/// <reference types="node" />
/**
 * T-408 추적: 한 판(일차·시드 번호·봇)의 주요 이벤트(hide·tour·interrupt·say·leaveStage·phase)와 팀장 상태(1초마다)를 시각순 출력.
 * node tests/.out/t408-trace.mjs 60 0 novice
 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { DaySim } from '../../src/core/day';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const day = Number(process.argv[2]), i = Number(process.argv[3] ?? 0), bn = process.argv[4] ?? 'novice';
const TD = loadTables('data');
const ALL: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
type NP = { def: { id: string; actorId?: string; seated?: boolean }; suppressed: boolean; mode: string; x: number; y: number };
type S = { time: number; phase: string; dayTime: number; floor: { npcs: NP[]; player: { tile: { x: number; y: number } }; suspicion: { value: number } } };
const P = DaySim.prototype as unknown as { push: (e: { type: string }) => void; step: () => unknown };
const op = P.push, os = P.step; let lastSec = -1;
P.push = function (this: DaySim, e: { type: string }) {
  if (['hide', 'tour', 'interrupt', 'say', 'leaveStage', 'phase', 'caught', 'facility', 'v5'].includes(e.type)) console.log((this as unknown as S).time.toFixed(2), JSON.stringify(e));
  return op.call(this, e);
};
P.step = function (this: DaySim) {
  const r = os.call(this);
  const s = this as unknown as S;
  const sec = Math.floor(s.time * 2);
  if (sec !== lastSec && s.time > 25) {
    lastSec = sec;
    const tl = s.floor.npcs.find((n) => n.def.actorId === 'team_lead');
    const dr = s.floor.npcs.find((n) => n.def.actorId === 'director');
    const p = s.floor.player.tile;
    console.log(s.time.toFixed(2), s.phase, 'left', (60 - s.dayTime).toFixed(1), 'P', p.x, p.y, 'sus', s.floor.suspicion.value.toFixed(1), 'TL', tl ? `${tl.def.id} ${tl.mode} ${tl.x.toFixed(1)},${tl.y.toFixed(1)}${tl.suppressed ? ' S' : ''}` : '-', 'DR', dr ? `${dr.mode} ${dr.x.toFixed(1)},${dr.y.toFixed(1)}` : '-');
  }
  return r;
};
const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
const r = runDay(c, ALL[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', craftK: i % 12, craftPolicy: 'ignore' });
console.log('RESULT', r.outcome, r.stars, r.caughtBy, r.leaveSec, 'dayPhaseSec', c.dayPhaseSec);
