/// <reference types="node" />
/**
 * T-439 QA(REQ-055) 독립 측정. t438-time.ts 바탕, 새 시드(qa439-…)와 사람 오차. 마감 챙기는 날 제외. 집계 t439-agg.py
 *   bash tests/run-t439.sh time <출력 mjs> && node time.mjs <일차 a-b> <시드 수> <데이터 폴더> <출력 jsonl> <봇,…> [시드 머리말]
 * 봇: P·PN = 지도 보고 고르는 봇(위장·초보 반응), O·ON = 열린 순서대로 — 모두 사람 오차 / P0·P0N·O0·O0N = 개발 봇 그대로(오차 없음)
 *     R1 = 필수만 하는 위장(오차 있음), D·N·C = 정책 그대로 욕심(위장 0.5·초보 0·대충)
 * QA_PATCH = days.json 등에 덮어쓸 JSON: {"파일.경로.키": 값} (메모리에서만)
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { createRng } from '../../src/core';

const [range, nS, dir, out, bots, head = 'qa439'] = process.argv.slice(2) as [string, string, string, string, string, string?];
const [a, b] = range.split('-').map(Number) as [number, number];
const D = { ...BOTS['disguise']!, waitReact: 'stop' as const }, N = { ...BOTS['novice']!, waitReact: 'stop' as const };
const H = { human: { estSd: 0.25, thinkMu: 0.9, thinkSd: 0.35, honestSpot: true, dareSec: 3 } }, HN = { human: { estSd: 0.35, thinkMu: 1.3, thinkSd: 0.5, honestSpot: true, dareSec: 3 } };
const h = (o: object) => ({ human: { ...H.human, ...o } });
const two = { extraMissionProb: 1, maxMissions: 2 };
const XB: Record<string, object> = {
  P: { ...D, ...two, planner: true, ...H }, PN: { ...N, ...two, planner: true, ...HN }, O: { ...D, ...two, ...H }, ON: { ...N, ...two, ...HN },
  P0: { ...D, ...two, planner: true }, P0N: { ...N, ...two, planner: true }, O0: { ...D, ...two }, O0N: { ...N, ...two },
  // 진단용(오차 하나씩)
  Ps: { ...D, ...two, planner: true, ...h({ dareSec: 0 }) },
  Pk: { ...D, ...two, planner: true, ...h({ packPause: true }) }, PkN: { ...N, ...two, planner: true, human: { ...HN.human, packPause: true } },
  R1N: { ...N, extraMissionProb: 0, ...HN }, R1: { ...D, extraMissionProb: 0, ...H }, D, N, C: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 },
};
const T = loadTables(dir) as Record<string, any>;
for (const [k, v] of Object.entries(JSON.parse(process.env['QA_PATCH'] ?? '{}') as Record<string, unknown>)) { const ps = k.split('.'); let o: any = T; for (const p of ps.slice(0, -1)) o = o[p] ??= {}; if (v === null) delete o[ps.at(-1)!]; else o[ps.at(-1)!] = v; }
const PLUS = Number(process.env['QA_PLUS'] ?? 0);
writeFileSync(out, '');
for (let day = a; day <= b; day++) {
  if (scenarioModeOf(T as never, day) === 'crackdown') continue;
  const c0 = buildDayContent(T as Tables, day, [], { playerVariant: 'm' }), c = PLUS ? { ...c0, dayPhaseSec: c0.dayPhaseSec + PLUS } : c0;
  const goal = Math.min(2, c.missions.length), th = c.scoring.star3PeakBelow;
  for (let i = 0; i < Number(nS); i++) for (const bn of bots.split(',')) {
    const seed = `${head}-${day}-${i}`, bp = XB[bn] as { human?: object; name: string }, nov = bn.endsWith('N');
    let ready2: number | null = null, readyReq: number | null = null, workAt: number | null = null, pv = 0, t3: number | null = null;
    const doneAt: number[] = [], rise: Record<string, number> = {}; let peek = 0, peekBad = 0, r3: string | null = null, hrAt: number | null = null;
    const ex = bp.human ? (createRng(`ex-${seed}-${bn}`).chance(nov ? 0.7 : 0.85) ? 'correct' : 'wrong') : 'correct';
    try {
      const r = runDay(c, bp as never, seed, { maxSec: 400, hideBot: 'disguise', coWalkBot: !nov, departHold: true, excuseAuto: ex, tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 },
        onStep: (sim) => {
          const f = sim.floor, v = f.suspicion.value;
          if (v > pv + 1e-12) { // 의심이 오른 순간의 단계·보는 사람
            const who = f.npcs.filter((n, j) => f.seeing[j]).map((n) => n.def.actorId ?? n.def.id).sort().join('+') || (sim.activity ? 'act' : 'other');
            // 걷는 동료의 엿보기: 0.4초 이상 먼저 알리고, 알린 사람이 화면 안에 있었는가
            const sm = sim as unknown as { peekGaze(): number; peekWarn: Map<(typeof f.npcs)[number], number> };
            if (who === 'other' || who === 'act') if (sm.peekGaze() > 0) { peek++; if (![...sm.peekWarn].some(([n, sec]) => sec >= 0.4 - 1e-9 && f.isOnScreen(n))) peekBad++; }
            const k = `${sim.phase}:${who}`; rise[k] = (rise[k] ?? 0) + v - pv;
            if (v >= th && t3 === null) { t3 = sim.dayTime; r3 = `${sim.phase}/${sim.leaveStage ?? ''}/m${sim.missionsDone()}/${who}/${sim.playerAtSeat ? 'seat' : sim.activity ? 'act' : 'walk'}`; }
          }
          pv = v;
          if (sim.phase !== 'day') return;
          if (hrAt === null && sim.hrCountdown !== null) hrAt = sim.dayTime;
          const w = sim.work >= c.work.quota - 1e-9, n = sim.missionsDone();
          while (doneAt.length < n) doneAt.push(Math.round(sim.dayTime * 10) / 10);
          if (w && workAt === null) workAt = sim.dayTime;
          if (w && n >= c.missionsRequired && readyReq === null) readyReq = sim.dayTime;
          if (w && n >= goal && ready2 === null) ready2 = sim.dayTime;
        } });
      const f = r.fair;
      appendFileSync(out, JSON.stringify({ day, i, bot: bn, L: c.dayPhaseSec, ceo: !!c.ceoVisit, req: c.missionsRequired, tot: c.missions.length, goal, unlock: c.missions.map((m) => m.unlockAtSec), ids: c.missions.map((m) => m.id), hid: c.missions.filter((m) => m.zoneEntry).map((m) => m.id), ints: c.interrupts.map((x) => x.id), ready2, readyReq, workAt, doneAt, hrAt,
        o: r.outcome, s: r.stars, sec: r.timeSec, leave: r.leaveSec, ms: r.missionsDone, pts: r.slack, xw: r.extraWork, by: r.caughtBy, cause: r.caughtCause, ph3: r3, t3, peak: r.peak, rise, leaveStart: r.leaveStart, ex, fails: r.missions.filter((m) => m.state === 'failed').map((m) => `${m.id}:${m.reason ?? '?'}`), done: r.missions.filter((m) => m.state === 'done').map((m) => m.id),
        fair: { off: f.offscreenGazeTicks, short: f.lookShortTell, noTell: f.lookWithoutTell, noLead: f.onsetNoLeadArrowLanyard, unexplained: f.unexplainedRiseTicks }, peek, peekBad, uby: f.unexplainedBy, ssam: f.lookSamples.slice(0, 2), aud: { stopRise: r.t430.aud['stopRise'] } }) + '\n');
    } catch (e) { appendFileSync(out, JSON.stringify({ day, i, bot: bn, err: String((e as Error).stack).slice(0, 400) }) + '\n'); }
  }
}
