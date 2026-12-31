/// <reference types="node" />
/** T-355: pacing 켬/끔 x 1~64일 x N시드 x 봇(위장·초보) 측정. QA_OUT=... node t355.mjs [시드=30] [워커=4] */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t303';
import { fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { createLevelProvider } from '../../src/content/levelProvider';

const BOT = { disguise: { ...BOTS['disguise']!, waitReact: 'stop' as const }, novice: { ...BOTS['novice']!, waitReact: 'stop' as const } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t355');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
const d0 = Number(process.env['QA_D0'] ?? 1), d1 = Number(process.env['QA_D1'] ?? 64);
if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const TD = loadTables('data');
  const file = join(OUT, `p-${k}.jsonl`);
  const units: [number, number][] = [];
  for (let d = d0; d <= d1; d++) for (let i = 0; i < nS; i++) units.push([d, i]);
  let buf: string[] = [];
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa355-${day}-${i}`;
    for (const pac of (process.env["QA_PAC"] === "on" ? [true] : [true, false])) {
      const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', pacing: pac });
      for (const bn of ['disguise', 'novice'] as const) {
        let row: object;
        try {
          const run = () => runDay(c, BOT[bn], seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn === 'disguise' });
          const r = run(); const f = r.fair;
          const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause, f.susHash, r.slack]));
          let sig2: string | null = null;
          if (i < 6) { const o = run(); sig2 = fnv(JSON.stringify([o.outcome, o.stars, o.timeSec, o.peak, o.work, o.caughtCause, o.fair.susHash, o.slack])); }
          row = { day, pac, bot: bn, seed, mode: scenarioModeOf(TD, day, true), ceo: isCeoDay(c), rank: r.rank, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, dayPhaseSec: r.dayPhaseSec, leaveSec: r.leaveSec, caughtCause: r.caughtCause,
            missionsDone: r.missionsDone, missionsRequired: r.missionsRequired, gateFails: r.gateFails,
            onsetNoLead: f.onsetNoLead, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks, camMis: f.cameraMismatchTicks, unexplained: f.unexplainedRiseTicks,
            mvDist: r.mv.dist, mvHeld: r.mv.heldSec, mvStuck: r.mv.stuckSec, mvMaxStuck: r.mv.maxStuckSec, mvModeNoDisp: r.mv.modeMovingNoDispSec, mvUnstuck: r.mv.unstuckCount,
            fakes: f.fakes, ceoVisit: r.ceo.visit, ceoCaught: r.ceo.caughtDuring, sig, sig2 };
        } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 400), day, pac, bot: bn, seed }; }
        buf.push(JSON.stringify(row));
        if (buf.length >= 40) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
      }
    }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 30), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^p-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
