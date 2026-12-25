/// <reference types="node" />
/** T-390: 출발 전 전조 확인 규칙이 기본(QA_HOLD=0이면 보정 전 봇). T-386(t383 사본 + 후보 층 refs 기록): 주섬주섬 줍기 정책 vs 무시. node t383.mjs [시드=30] [워커=4]; QA_DAYS, QA_OUT, QA_BOTS, QA_POL */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t383';
import { isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { scenarioModeOf } from '../../src/content/scenarioRules';

const ALL_BOTS: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t386');
const DAYS = (process.env['QA_DAYS'] ?? '7,12,20,30,45,63').split(',').map(Number);
const BN = (process.env['QA_BOTS'] ?? 'novice,casual,skilled').split(',');
const POL = (process.env['QA_POL'] ?? 'ignore,grab').split(',') as ('off' | 'ignore' | 'grab' | 'route' | 'late')[];
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const TD = loadTables('data');
  const file = join(OUT, `p-${k}.jsonl`);
  const units: [number, number][] = [];
  for (const d of DAYS) for (let i = 0; i < nS; i++) units.push([d, i]);
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa383-${day}-${i}`;
    for (const pol of POL) {
      const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: pol !== 'off' });
      for (const bn of BN) {
        let row: object;
        try {
          const picks: Record<string, number> = {}; let placed = 0, fb = 0; let refs: string[] = [];
          const r = runDay(c, ALL_BOTS[bn] as never, seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: process.env['QA_HOLD'] !== '0', ...(pol !== 'off' ? { craftK: i % 12, craftPolicy: pol } : {}),
            onEnd: (sim) => { refs = [...(sim.craft?.placement.debug?.refs ?? [])]; for (const e of sim.craft?.log ?? []) { if (e.type === 'craftPlace') placed = e.mats.length; if (e.type === 'craftFallback') fb++; if (e.type === 'craftPick') picks['pick'] = (picks['pick'] ?? 0) + 1; if (e.type === 'craftMake') picks['make'] = (picks['make'] ?? 0) + 1; if (e.type === 'craftUse') picks['u_' + e.recipe] = (picks['u_' + e.recipe] ?? 0) + 1; if (e.type === 'craftBlocked') picks['b_' + e.reason] = (picks['b_' + e.reason] ?? 0) + 1; } } });
          const f = r.fair;
          row = { day, i, pol, bot: bn, ceo: isCeoDay(c), mode: scenarioModeOf(TD, day), craftDay: !!c.craft, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, slack: r.slack, peak: r.peak, work: r.work, cause: r.caughtCause, missions: r.missionsDone,
            ceoVisit: r.ceo.visit, ceoStarted: r.ceo.started, ceoCaught: r.ceo.caughtDuring, onsetNoLead: f.onsetNoLead, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks, unexplained: f.unexplainedRiseTicks, susHash: f.susHash, placed, fb, refs, ...picks };
        } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 500), day, i, pol, bot: bn }; }
        appendFileSync(file, JSON.stringify(row) + '\n');
      }
    }
  }
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 30), Number(args[1] ?? 4)];
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
