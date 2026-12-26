/// <reference types="node" />
/** T-440 퇴근 구간 흐름: 2초마다 위치·보는 사람. node trace.mjs <일차> <시드 머리말> <시드 번호> */
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
const [d, head, i] = process.argv.slice(2) as [string, string, string];
const c = buildDayContent(loadTables('data') as Tables, Number(d), [], { playerVariant: 'm' }) as any;
let nx = 0;
console.log('NPC', c.floor.level.npcs.map((n: any) => n.actorId ?? n.id).join(' '), '| exits', JSON.stringify(c.floor.level.exits ?? c.floor.level.gate ?? null).slice(0, 200));
const r = runDay(c, { ...BOTS['disguise']!, waitReact: 'stop', extraMissionProb: 1, maxMissions: 2, planner: true, human: { estSd: 0.25, thinkMu: 0.9, thinkSd: 0.35, honestSpot: true, dareSec: 3 } } as never, `${head}-${d}-${i}`, { maxSec: 400, hideBot: 'disguise', coWalkBot: true, departHold: true, excuseAuto: 'correct', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 },
  onStep: (sim: any) => { if (sim.phase !== 'leave') return; const t = sim.leaveTime ?? sim.elapsed ?? 0; if (nx++ % 90) return; const f = sim.floor; const p = f.playerPos ?? f.player ?? {}; console.log((nx / 60).toFixed(1), sim.leaveStage, JSON.stringify(p.tile ?? { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }).slice(0, 60), f.playerStill ? '멈춤' : '이동', '의심', f.suspicion.value.toFixed(2), '봄', f.npcs.filter((_: any, j: number) => f.seeing[j]).map((n: any) => n.def.actorId ?? n.def.id).join(',')); } } as never);
console.log(r.outcome, r.stars, r.timeSec);
