/// <reference types="node" />
/**
 * T-298 REQ-041 로컬 긴장 4종 통합 QA: 6~30일 x N시드 x 봇(위장·대충) x 설정(off·ot·wc·gz·hd·all [+ hdf = ④ 여성 플레이어, offf]).
 *   QA_LIVE=1 QA_OUT=tests/.out/t298 bash tests/run-t196.sh t298 [시드=40] [워커=4]
 *   QA_CFGS=off,ot,... 로 설정 제한. 집계: python3 -I tests/sim/t196-t298.py tests/.out/t298
 * 봇: 위장 = waitReact stop + hideBot 'disguise', 대충 = 위협 50% 무시 + waitReact none + hideBot 'none'.
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t298';
import { fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import type { LtStats } from '../../src/core/day/localTension';

const BOT = {
  disguise: { ...BOTS['disguise']!, waitReact: 'stop' as const },
  careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5, waitReact: 'none' as const },
};
const HIDEBOT = { disguise: 'disguise', careless: 'none' } as const;
const CFG: Record<string, { lt: string[]; pv: 'm' | 'f' }> = {
  off: { lt: [], pv: 'm' }, ot: { lt: ['overtimeReturn'], pv: 'm' }, wc: { lt: ['waitCall'], pv: 'm' }, gz: { lt: ['graze'], pv: 'm' },
  hd: { lt: ['hide'], pv: 'm' }, all: { lt: ['all'], pv: 'm' }, hdf: { lt: ['hide'], pv: 'f' }, offf: { lt: [], pv: 'f' },
};
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t298');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
const d0 = Number(process.env['QA_D0'] ?? 6), d1 = Number(process.env['QA_D1'] ?? 30);

if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const file = join(OUT, `t298-${k}.jsonl`);
  const cfgs = (process.env['QA_CFGS'] ?? 'off,ot,wc,gz,hd,all').split(',');
  const units: [number, number][] = [];
  for (let d = d0; d <= d1; d++) for (let i = 0; i < nS; i++) units.push([d, i]);
  let buf: string[] = [];
  const build = (day: number, c: string) => buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: CFG[c]!.pv, tours: 'auto', ...(CFG[c]!.lt.length ? { localTension: CFG[c]!.lt } : {}) });
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa168-${day}-${i}`;
    for (const cfg of cfgs) {
      const c = build(day, cfg);
      for (const bn of ['disguise', 'careless'] as const) {
        let row: object;
        try {
          const runOnce = () => { let st: LtStats | null = null; const r = runDay(c, BOT[bn], seed, { maxSec: 260, hideBot: HIDEBOT[bn], onSim: (s) => { st = s.localTensionStats; } }); return { r, st: st as LtStats | null }; };
          const { r, st } = runOnce(); const f = r.fair;
          const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause]));
          const sigFull = fnv(JSON.stringify([sig, f.susHash, r.slack]));
          let sig2: string | null = null;
          if (cfg === 'all' && i < 8) { const o = runOnce(); sig2 = fnv(JSON.stringify([fnv(JSON.stringify([o.r.outcome, o.r.stars, o.r.timeSec, o.r.peak, o.r.work, o.r.caughtCause])), o.r.fair.susHash, o.r.slack, o.st])); }
          row = { day, cfg, bot: bn, seed, rank: r.rank, ceo: isCeoDay(c), outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, caughtCause: r.caughtCause, slack: r.slack,
            peak: r.peak, onsetNoLead: f.onsetNoLead, onsets: f.onsets, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks,
            fakes: f.fakes, unexplained: f.unexplainedRiseTicks, unexplainedBy: f.unexplainedBy, uxs: f.unexplainedSamples,
            ceoVisit: r.ceo.visit, ceoCaught: r.ceo.caughtDuring, elevAttempts: r.gateAttempts,
            hasLt: !!(c as any).localTension, hidePlan: ((c as any).localTension?.hide?.spots ?? null)?.map((s: any) => `${s.kind ?? s.id}@${s.tile?.x ?? s.x},${s.tile?.y ?? s.y}`) ?? null,
            st, sig, sigFull, sigLt: cfg === 'all' ? fnv(JSON.stringify([fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause])), f.susHash, r.slack, st])) : null, sig2 };
        } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 400), day, cfg, bot: bn, seed }; }
        buf.push(JSON.stringify(row));
        if (buf.length >= 40) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
      }
    }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 40), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^t298-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
