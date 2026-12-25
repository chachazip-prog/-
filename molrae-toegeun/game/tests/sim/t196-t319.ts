/// <reference types="node" />
/**
 * T-319: t196-t303 사본 + son/soff/sonf(시나리오 강제 켬/끔). 원래: T-303 REQ-041·042 로컬 긴장 8종 통합 QA: 6~30일 x N시드 x 봇 x 설정(off = 표 전부 끔, rel = 데이터 그대로(출시 ①②③), ng·eb·cw·ps = 2차 단독, a2 = 2차 4종, a8 = 8종, a8f·offf = 여성).
 *   QA_LIVE=1 QA_OUT=tests/.out/t303 bash tests/run-t196.sh t303 [시드=40] [워커=4]
 *   QA_CFGS=off,ot,... 로 설정 제한. 집계: python3 -I tests/sim/t196-t303.py tests/.out/t303
 * 봇: 위장 = waitReact stop + hideBot 'disguise', 대충 = 위협 50% 무시 + waitReact none + hideBot 'none'.
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t303';
import { fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { createLevelProvider } from '../../src/content/levelProvider';
import type { LtStats } from '../../src/core/day/localTension';

const BOT = {
  disguise: { ...BOTS['disguise']!, waitReact: 'stop' as const },
  careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5, waitReact: 'none' as const },
};
const HIDEBOT = { disguise: 'disguise', careless: 'none' } as const;
const HF = process.env['QA_FOLLOW'] === 'harness';
const COWALK = { disguise: !HF, careless: false } as const;
if (HF) (BOT.disguise as any).coFollow = true;
const CFG: Record<string, { lt: string[]; pv: 'm' | 'f'; base: 'off' | 'data'; sc?: boolean }> = {
  son: { lt: [], pv: 'm', base: 'data', sc: true }, soff: { lt: [], pv: 'm', base: 'data', sc: false }, sonf: { lt: [], pv: 'f', base: 'data', sc: true },
  off: { lt: [], pv: 'm', base: 'off' }, rel: { lt: [], pv: 'm', base: 'data' }, relf: { lt: [], pv: 'f', base: 'data' },
  ng: { lt: ['noiseGauge'], pv: 'm', base: 'off' }, eb: { lt: ['elevatorBoss'], pv: 'm', base: 'off' }, cw: { lt: ['coWalk'], pv: 'm', base: 'off' }, ps: { lt: ['powerSave'], pv: 'm', base: 'off' },
  a2: { lt: ['all2'], pv: 'm', base: 'off' }, a8: { lt: ['all8'], pv: 'm', base: 'off' }, a8f: { lt: ['all8'], pv: 'f', base: 'off' }, offf: { lt: [], pv: 'f', base: 'off' },
  hd: { lt: ['hide'], pv: 'm', base: 'off' },
  r8: { lt: ['powerSave'], pv: 'm', base: 'data' }, r4: { lt: ['hide'], pv: 'm', base: 'data' }, r7c: { lt: ['coWalk'], pv: 'm', base: 'data' }, rall: { lt: ['hide', 'coWalk', 'powerSave'], pv: 'm', base: 'data' }, rallf: { lt: ['hide', 'coWalk', 'powerSave'], pv: 'f', base: 'data' },
  r6: { lt: ['noiseGauge', 'elevatorBoss', 'powerSave'], pv: 'm', base: 'data' }, r7: { lt: ['noiseGauge', 'elevatorBoss', 'powerSave', 'hide'], pv: 'm', base: 'data' },
};
/** 표의 tension 전역·모든 블록 enabled false 사본(진짜 끔) */
function offTables(T: any): any { const t = T['tension']; if (!t) return T; const n: any = { ...t, enabled: false }; for (const k of Object.keys(t)) if (t[k] && typeof t[k] === 'object' && 'enabled' in t[k]) n[k] = { ...t[k], enabled: false }; return { ...T, tension: n }; }
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t303');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
const d0 = Number(process.env['QA_D0'] ?? 6), d1 = Number(process.env['QA_D1'] ?? 30);

if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const TD = loadTables(process.env['QA_DATA_DIR'] ?? 'data'); const TO = offTables(TD);
  const file = join(OUT, `t303-${k}.jsonl`);
  const cfgs = (process.env['QA_CFGS'] ?? 'off,rel,ng,eb,cw,ps,a2,a8,a8f,offf').split(',');
  const units: [number, number][] = [];
  for (let d = d0; d <= d1; d++) for (let i = 0; i < nS; i++) units.push([d, i]);
  let buf: string[] = [];
  const build = (day: number, c: string) => buildDayContent(CFG[c]!.base === 'off' ? TO : TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: CFG[c]!.pv, tours: 'auto', ...(CFG[c]!.sc !== undefined ? { scenario: CFG[c]!.sc } : {}), ...(CFG[c]!.lt.length ? { localTension: CFG[c]!.lt } : {}) });
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa168-${day}-${i}`;
    for (const cfg of cfgs) {
      const c = build(day, cfg);
      for (const bn of ['disguise', 'careless'] as const) {
        let row: object;
        try {
          let eb: string | null = null; let fw: any = null; const runOnce = () => { let st: LtStats | null = null; const r = runDay(c, BOT[bn], seed, { maxSec: 260, hideBot: HIDEBOT[bn], coWalkBot: COWALK[bn], onSim: (s) => { st = s.localTensionStats; eb = (s as any).elevatorBoarding ?? null; fw = (s as any).farewellStats ?? null; } }); return { r, st: st as LtStats | null, eb }; };
          const { r, st } = runOnce(); const f = r.fair; const elevB = eb;
          const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause]));
          const sigFull = fnv(JSON.stringify([sig, f.susHash, r.slack]));
          let sig2: string | null = null;
          if ((cfg === 'a8' || cfg === 'rall' || cfg === 'rel' || cfg === 'son') && i < 8) { const o = runOnce(); sig2 = fnv(JSON.stringify([fnv(JSON.stringify([o.r.outcome, o.r.stars, o.r.timeSec, o.r.peak, o.r.work, o.r.caughtCause])), o.r.fair.susHash, o.r.slack, o.st])); }
          row = { day, cfg, bot: bn, seed, mode: scenarioModeOf(TD, day, true), sneak: !!(c as any).scenario, rank: r.rank, ceo: isCeoDay(c), outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, caughtCause: r.caughtCause, slack: r.slack,
            peak: r.peak, onsetNoLead: f.onsetNoLead, onsets: f.onsets, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks,
            fakes: f.fakes, unexplained: f.unexplainedRiseTicks, unexplainedBy: f.unexplainedBy, uxs: f.unexplainedSamples,
            ceoVisit: r.ceo.visit, ceoCaught: r.ceo.caughtDuring, elevAttempts: r.gateAttempts,
            hasLt: !!(c as any).localTension, hidePlan: ((c as any).localTension?.hide?.spots ?? null)?.map((s: any) => `${s.kind ?? s.id}@${s.tile?.x ?? s.x},${s.tile?.y ?? s.y}`) ?? null,
            st, elevB, fw: fw ? { n: fw.triggered, tell: Number.isFinite(fw.tellMinSec) ? fw.tellMinSec : null } : null, cone: f.coneCheck, leaveSec: r.leaveSec, sig, sigFull, sigLt: (cfg === 'a8' || cfg === 'rall' || cfg === 'rel' || cfg === 'son') ? fnv(JSON.stringify([fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause])), f.susHash, r.slack, st])) : null, sig2 };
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
  for (const f of readdirSync(OUT)) if (/^t303-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
