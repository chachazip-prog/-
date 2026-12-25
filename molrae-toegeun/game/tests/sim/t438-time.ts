/// <reference types="node" />
/**
 * T-438(REQ-055, D-281) '미션 2개 + 업무 할당량을 정시 전에 끝낸 비율' 측정. t430-time.ts 바탕(탭 이동 + 사람 반응 봇). 마감 챙기는 날 제외.
 *   bash tests/run-t438.sh time <출력 mjs> && node time.mjs <일차 a-b> <시드 수> <데이터 폴더> <출력 jsonl> [봇,…]
 * 봇: plan2·plan2N = 지도를 보고 짧은 것부터 2개 + 카운트다운 숫자를 읽음(위장 / 초보 반응 0.65초), two·twoN = 열린 순서대로 2개, one = 필수만, all = 전부. 집계는 t438-time-agg.py
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';

const [range, nS, dir, out, bots] = process.argv.slice(2) as [string, string, string, string, string?];
const [a, b] = range.split('-').map(Number) as [number, number];
const D = { ...BOTS['disguise']!, waitReact: 'stop' as const }, N = { ...BOTS['novice']!, waitReact: 'stop' as const };
const XB: Record<string, object> = {
  one: { ...D, extraMissionProb: 0 }, two: { ...D, extraMissionProb: 1, maxMissions: 2 }, plan2: { ...D, extraMissionProb: 1, maxMissions: 2, planner: true }, plan2N: { ...N, extraMissionProb: 1, maxMissions: 2, planner: true }, twoN: { ...N, extraMissionProb: 1, maxMissions: 2 }, all: { ...D, extraMissionProb: 1 },
  disguise: D, novice: N, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 },
};
const T = loadTables(dir) as Tables;
writeFileSync(out, '');
for (let day = a; day <= b; day++) {
  if (scenarioModeOf(T as never, day) === 'crackdown') continue;
  const c0 = buildDayContent(T, day, [], { playerVariant: 'm' });
  // QA_PLUS=초: 해금·방해 시각표는 그대로 두고 근무 끝만 늘림(그날 필요한 시간 재기)
  const c = { ...c0, dayPhaseSec: c0.dayPhaseSec + Number(process.env['QA_PLUS'] ?? 0) };
  const goal = Math.min(2, c.missions.length);
  for (let i = 0; i < Number(nS); i++) for (const bn of (bots ?? 'plan2,plan2N').split(',')) {
    let ready2: number | null = null, readyReq: number | null = null, workAt: number | null = null;
    const doneAt: number[] = [];
    let peek = 0, pv = 0;
    const r = runDay(c, XB[bn] as never, `qa438-${day}-${i}`, { maxSec: 400, hideBot: 'disguise', coWalkBot: bn !== 'novice' && bn !== 'twoN' && bn !== 'plan2N', departHold: true, excuseAuto: 'correct', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 },
      onStep: (sim) => {
        // 걷는 동료의 예고된 엿보기(화면에 0.4초 이상 먼저 알림)는 하니스가 '원인불명'으로 세므로 따로 집계
        const v = sim.floor.suspicion.value;
        if (v > pv + 1e-12 && !sim.floor.seeing.some((x) => x) && (sim as unknown as { peekGaze(): number }).peekGaze() > 0) peek++;
        pv = v;
        if (sim.phase !== 'day') return;
        const w = sim.work >= c.work.quota - 1e-9, n = sim.missionsDone();
        while (doneAt.length < n) doneAt.push(Math.round(sim.dayTime * 10) / 10);
        if (w && workAt === null) workAt = sim.dayTime;
        if (w && n >= c.missionsRequired && readyReq === null) readyReq = sim.dayTime;
        if (w && n >= goal && ready2 === null) ready2 = sim.dayTime;
      } });
    const f = r.fair;
    appendFileSync(out, JSON.stringify({ day, i, bot: bn, L: c.dayPhaseSec, ceo: !!c.ceoVisit, req: c.missionsRequired, tot: c.missions.length, goal, unlock: c.missions.map((m) => m.unlockAtSec), ids: c.missions.map((m) => m.id), ready2, readyReq, workAt, doneAt,
      o: r.outcome, s: r.stars, sec: r.timeSec, leave: r.leaveSec, ms: r.missionsDone, by: r.caughtBy, fails: r.missions.filter((m) => m.state === 'failed').map((m) => `${m.id}:${m.reason ?? '?'}`), goSec: r.missions.map((m) => [m.id, m.sec, m.goSec, m.backSec]),
      fair: { off: f.offscreenGazeTicks, short: f.lookShortTell, noTell: f.lookWithoutTell, noLead: f.onsetNoLeadArrowLanyard, unexplained: f.unexplainedRiseTicks }, peek, uby: f.unexplainedBy, aud: r.t430.aud }) + '\n');
  }
}
