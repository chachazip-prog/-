/// <reference types="node" />
/**
 * T-430 QA(REQ-055) 근무 시간 배율 측정. 원본 데이터는 그대로, 메모리에서만 바꿈. 탭 이동 + 사람 반응 봇(t430-r1의 D 팔). 마감 날(CrackdownSim) 제외.
 *   node time.mjs <일차 a-b> <시드 수> <조건,…> <출력 jsonl>
 * 조건: m1·m1.25… = 비율 환산(pacing 곡선 × m, 대표님 날은 직급 근무·감소 × m. 미션 해금·방해 시각도 같이 늘어남) / e1.5 = 끝만 늘림(시각표 그대로) / need = 끝만 +90초(필요한 시간 재기)
 * 봇: disguise·novice·careless(기본 욕심), all = 위장 봇이 미션을 전부 하려고 함(extraMissionProb 1), chain = all + 자리에 안 돌아오고 이어서 함(QA_BOTS=chain)
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import type { DayContent } from '../../src/core/day/types';

const [range, nS, conds, out] = process.argv.slice(2) as [string, string, string, string];
const [a, b] = range.split('-').map(Number) as [number, number];
const D = { ...BOTS['disguise']!, waitReact: 'stop' as const };
const XB: Record<string, object> = { disguise: D, novice: { ...BOTS['novice']!, waitReact: 'stop' }, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 }, all: { ...D, extraMissionProb: 1 }, chain: { ...D, extraMissionProb: 1, chain: true } };
const base = loadTables('data') as Record<string, any>;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const isCeo = new Map<number, boolean>();
function content(day: number, cond: string): DayContent {
  const m = cond.startsWith('m') ? Number(cond.slice(1)) : 1;
  let t: Record<string, any> = base;
  if (m !== 1) {
    t = { ...base };
    const c0 = buildDayContent(base as Tables, day, [], { playerVariant: 'm' });
    const ceo = !!(c0 as unknown as { ceoVisit?: unknown }).ceoVisit; isCeo.set(day, ceo);
    if (ceo) { t['ranks'] = clone(base['ranks']); for (const r of t['ranks'].ranks) { r.dayPhaseSec *= m; if (r.ceoDayPhaseReductionSec) r.ceoDayPhaseReductionSec *= m; } }
    else { t['days'] = clone(base['days']); const p = t['days'].pacing.dayPhaseSec; for (const k of p.knots) k[1] *= m; p.endlessSec *= m; }
  }
  const c = buildDayContent(t as Tables, day, [], { playerVariant: 'm' });
  if (cond.startsWith('e')) return { ...c, dayPhaseSec: Math.round(c.dayPhaseSec * Number(cond.slice(1)) * 10) / 10 };
  if (cond === 'need') return { ...c, dayPhaseSec: c.dayPhaseSec + 90 };
  return c;
}
const gapSum = (ts: number[], s: number, e: number): number => { let g = 0, p = s; for (const t of [...ts, e]) { if (t - p > 3) g += t - p; p = Math.max(p, t); } return g; };
writeFileSync(out, '');
for (let day = a; day <= b; day++) {
  if (scenarioModeOf(base as never, day) === 'crackdown') continue;
  for (const cond of conds.split(',')) {
    const c = content(day, cond);
    const bots = process.env['QA_BOTS'] ? process.env['QA_BOTS'].split(',') : cond === 'need' ? ['disguise', 'all'] : ['disguise', 'novice', 'careless', 'all'];
    for (let i = 0; i < Number(nS); i++) for (const bn of bots) {
      try {
        const L = c.dayPhaseSec, q4 = () => [0, 0, 0, 0];
        const ev = { thr: q4(), int: q4(), gaze: q4(), sec: q4(), idleAfterAll: 0 };
        let readyReq: number | null = null, readyAll: number | null = null, dayStart = -1, dayEnd = -1, caughtAt: number | null = null, resolved: number | null = null, workAt: number | null = null, misAt: number | null = null;
        const see = new Set<string>();
        const r = runDay(c, XB[bn] as never, `qa430-${day}-${i}`, { maxSec: 400, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 },
          onStep: (sim, de) => {
            const f = sim.floor;
            if (sim.phase === 'ended' && sim.result?.outcome === 'caught') caughtAt = sim.dayTime;
            if (sim.phase !== 'day') return;
            if (dayStart < 0) dayStart = f.time; dayEnd = f.time;
            const k = Math.min(3, Math.floor((sim.dayTime / L) * 4)); const H = 1 / 60;
            ev.sec[k]! += H;
            let t = false, g = false;
            f.npcs.forEach((n, j) => { const th = f.threatOfNpc(n); if (f.isOnScreen(n) && (n.def.actorId ?? '').startsWith('background:') === false && (th === 'turning' || th === 'seeing')) t = true; if (f.seeing[j]) g = true; });
            if (t) ev.thr[k]! += H; if (g) ev.gaze[k]! += H;
            for (const e of de) if (e.type === 'interrupt') { const id = (e as { id: string }).id; if (!see.has(id)) { see.add(id); ev.int[k]!++; } }
            const w = sim.work >= c.work.quota - 1e-9;
            if (w && workAt === null) workAt = sim.dayTime;
            if (sim.missionsDone() >= c.missionsRequired && misAt === null) misAt = sim.dayTime;
            if (w && sim.missionsDone() >= c.missionsRequired && readyReq === null) readyReq = sim.dayTime;
            if (w && sim.missionsDone() >= c.missions.length && readyAll === null) readyAll = sim.dayTime;
            if (w && resolved === null && sim.missions.every((m) => m.state === 'done' || m.state === 'failed')) resolved = sim.dayTime;
          } });
        const q = r.t430, ts = q.inputs.filter((x) => x.k !== 'miss').map((x) => x.t);
        const dts = ts.filter((x) => x >= dayStart && x <= dayEnd), inQ = q4();
        for (const x of dts) inQ[Math.min(3, Math.floor(((x - dayStart) / Math.max(1e-6, dayEnd - dayStart)) * 4))]!++;
        appendFileSync(out, JSON.stringify({ day, i, bot: bn, cond, L, ceo: !!(c as unknown as { ceoVisit?: unknown }).ceoVisit, req: c.missionsRequired, tot: c.missions.length, unlock: c.missions.map((m) => m.unlockAtSec), quotaSec: c.work.quota / c.work.fillPerSec,
          o: r.outcome, s: r.stars, sec: r.timeSec, leave: r.leaveSec, ms: r.missionsDone, work: r.work / r.quota, readyReq, readyAll, resolved, workAt, misAt, caughtAt, cause: r.caughtCause, by: r.caughtBy, peak: r.peak,
          dur: q.endT - q.startT, gap: gapSum(ts, q.startT, q.endT), dDur: dayEnd - dayStart, dGap: dayStart < 0 ? 0 : gapSum(dts, dayStart, dayEnd), nIn: ts.length, inQ, ev, fails: r.missions.filter((m) => m.state === 'failed').map((m) => `${m.id}:${m.reason ?? '?'}`) }) + '\n');
      } catch (e) { appendFileSync(out, JSON.stringify({ day, i, bot: bn, cond, err: String((e as Error).stack).slice(0, 400) }) + '\n'); }
    }
  }
}
