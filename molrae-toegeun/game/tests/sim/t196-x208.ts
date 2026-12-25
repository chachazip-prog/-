/// <reference types="node" />
/**
 * T-208 재미 2차(콤보·등 뒤 지나가기·추궁 타임) 축소 측정. 하니스 lib/t193 재사용(제품 코드 불변).
 *   QA_LIVE=1 bash tests/run-t196.sh x208 [날당 시드=15] [워커=4]   집계: python3 -I tests/sim/t196-x208.py tests/.out/t196
 * 모드: off(fun 끔) / none(추궁 무응답) / correct / wrong. 같은 시드로 모드만 바꿔 비교. rep = 같은 판 재실행(재현성)
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
import { DaySim } from '../../src/core/day/daySim';
import type { DayContent } from '../../src/core/day/types';

const XB = { ...BOTS, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
interface Job { day: number; bot: string; seed: string; mode: string; rep: boolean }
let MODE = 'off', LAST: DaySim | null = null, exTicks = 0, pauseViol = 0, exStarted = 0;
const origStep = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  const me = this as any;
  me.excuseAuto = MODE === 'correct' ? 'correct' : MODE === 'wrong' ? 'wrong' : null;
  const run = !!me.excuseRun;
  const s0 = run ? [me.dayTime, me.floor.time, me.floor.suspicion.value, me.time] : null;
  origStep.call(this);
  LAST = this;
  if (run) { exTicks++; if (s0![0] !== me.dayTime || s0![1] !== me.floor.time || s0![3] !== me.time) pauseViol++; }
};

function jobs(n: number): Job[] {
  const o: Job[] = [];
  for (let d = 1; d <= 30; d++) for (let i = 0; i < n; i++) for (const b of (process.env['X208_BOTS'] ?? 'disguise,careless,novice').split(','))
    for (const m of ['off', 'none', 'correct', 'wrong']) {
      const seed = `qa208-${d}-${i}`;
      o.push({ day: d, bot: b, seed, mode: m, rep: false });
      if (i < 2 && m === 'correct') o.push({ day: d, bot: b, seed, mode: m, rep: true });
    }
  return o;
}
const ceoMemo = new Map<number, boolean>();
function cacheCeo(T: ReturnType<typeof loadTables>, d: number): boolean { let v = ceoMemo.get(d); if (v === undefined) { v = !!(contentV3(T, d, 'm') as any).ceoVisit; ceoMemo.set(d, v); } return v; }
if (wi >= 0) {
  const [k, of, n] = args.slice(wi + 1).map(Number) as [number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const all = jobs(n); const cache = new Map<number, DayContent>();
  const file = join(OUT, `x208-${k}.jsonl`); let buf: string[] = [];
  for (let j = k; j < all.length; j += of) {
    const jb = all[j]!;
    if (process.env['X208_CEO'] && !cacheCeo(T, jb.day)) continue;
    let c = cache.get(jb.day); if (!c) { c = contentV3(T, jb.day, 'm'); cache.set(jb.day, c); }
    const cc: DayContent = jb.mode === 'off' ? { ...c, fun: undefined } as DayContent : c;
    MODE = jb.mode; LAST = null; exTicks = 0; pauseViol = 0;
    let row: object;
    try {
      const r = runDay(cc, XB[jb.bot as keyof typeof XB]!, jb.seed, { maxSec: 300 });
      const res = (LAST as any)?.result; const H = c.floor.rules.fixedStepSec;
      row = { day: jb.day, bot: jb.bot, seed: jb.seed, mode: jb.mode, rep: jb.rep, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, peak: r.peak, work: r.work, slack: r.slack, caughtBy: r.caughtBy, caughtCause: r.caughtCause, missionsDone: r.missionsDone, leaveSec: r.leaveSec, closeCalls: r.closeCalls, gateFails: r.gateFails,
        ceo: r.ceo, fair: { noLead: r.fair.onsetNoLead, lookShort: r.fair.lookShortTell, lookNoTell: (r.fair as any).lookWithoutTell, unexpl: r.fair.unexplainedRiseTicks, offscr: r.fair.offscreenGazeTicks }, stats: res?.stats ?? null, exSec: exTicks * H, pauseViol, hl: res?.highlight?.id ?? null, titles: res?.titles ?? [] };
    } catch (e) { row = { error: String((e as Error).stack ?? e), day: jb.day, bot: jb.bot, seed: jb.seed, mode: jb.mode }; }
    buf.push(JSON.stringify(row));
    if (buf.length >= 50) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [n, W] = [Number(args[0] ?? 15), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (let k = 0; k < 64; k++) { const f = join(OUT, `x208-${k}.jsonl`); if (existsSync(f)) rmSync(f); }
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(n)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
