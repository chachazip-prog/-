/// <reference types="node" />
/**
 * T-292 REQ-041 ① 조여오는 퇴근 시간 측정: 6~30일 x N시드 x 봇(위장·대충) x (끔·켬[overtimeReturn]).
 *   QA_LIVE=1 bash tests/run-t196.sh t292 [시드=40] [워커=4]
 * 원자료 tests/.out/t196/t292-*.jsonl, 집계 python3 -I tests/sim/t196-t292.py tests/.out/t196
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import type { LtStats } from '../../src/core/day/localTension';

const BOT = { disguise: BOTS['disguise']!, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');

if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const file = join(OUT, `t292-${k}.jsonl`);
  const units: [number, number][] = [];
  for (let d = 6; d <= 30; d++) for (let i = 0; i < nS; i++) units.push([d, i]);
  let buf: string[] = [];
  const build = (day: number, on: boolean) => buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', ...(on ? { localTension: ['overtimeReturn'] } : {}) });
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa168-${day}-${i}`;
    const cOff = build(day, false), cOn = build(day, true);
    for (const cfg of (process.env['QA_CFGS'] ?? 'off,on').split(',') as ('off' | 'on')[]) for (const bn of ['disguise', 'careless'] as const) {
      let row: object;
      try {
        const c = cfg === 'on' ? cOn : cOff;
        const runOnce = () => { let st: LtStats | null = null; const r = runDay(c, BOT[bn], seed, { maxSec: 260, onSim: (s) => { st = s.localTensionStats; } }); return { r, st: st as LtStats | null }; };
        const { r, st } = runOnce(); const f = r.fair;
        const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause]));
        let sig2: string | null = null;
        if (cfg === 'on' && i < 5) { const o = runOnce(); sig2 = fnv(JSON.stringify([fnv(JSON.stringify([o.r.outcome, o.r.stars, o.r.timeSec, o.r.peak, o.r.work, o.r.caughtCause])), o.st])); }
        row = { day, cfg, bot: bn, seed, rank: r.rank, ceo: isCeoDay(c), outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, caughtCause: r.caughtCause,
          onsetNoLead: f.onsetNoLead, onsets: f.onsets, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks, unexplained: f.unexplainedRiseTicks,
          hasLt: !!(c as any).localTension, ot: st?.overtime ?? null, sig, sigLt: cfg === 'on' ? fnv(JSON.stringify([sig, st])) : null, sig2 };
      } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 400), day, cfg, bot: bn, seed }; }
      buf.push(JSON.stringify(row));
      if (buf.length >= 40) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
    }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 40), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^t292-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
