/// <reference types="node" />
/**
 * T-196 재미 1차 측정(대충 봇·슬쩍 봇·갸웃·fun 켬/끔 같은 시드 동일성). 하니스 lib/t193 재사용(제품 코드 불변).
 *   bash tests/run-t196.sh fun [6~15일 시드=100] [1~5일 시드=40] [16~30일 시드=20] [끔 대조 시드=3] [워커=4]
 * 원자료 tests/.out/t196/fun-*.jsonl, 집계 python3 -I tests/sim/t196-fun.py tests/.out/t196
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
import { DaySim } from '../../src/core/day/daySim';
import type { DayContent } from '../../src/core/day/types';

const XB = { ...BOTS, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 }, sneak: { ...BOTS['disguise']!, name: '슬쩍' } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
interface Job { day: number; bot: string; seed: string; funOff: boolean }

let SNEAK = false, LAST: DaySim | null = null, sneakT: number | null = null, readyT: number | null = null, canT: number | null = null;
let SHR: { actor: string; line: string | null; t: number }[] = [];
const origPush = (DaySim.prototype as any).push;
(DaySim.prototype as any).push = function (this: any, e: any) { if (e.type === 'shrug') SHR.push({ actor: e.actor, line: e.lineKey, t: e.t }); return origPush.call(this, e); };
const origStep = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  origStep.call(this);
  LAST = this;
  const me = this as any;
  if (readyT === null && me.phase === 'day' && me.work >= me.content.work.quota && me.missionsDone() >= me.content.missionsRequired) readyT = me.time;
  if (SNEAK && me.canSneakLeave()) { if (canT === null) canT = me.time; sneakT = me.time; me.sneakLeave(); }
};

function jobs(nB: number, nA: number, nC: number, nOff: number): Job[] {
  const o: Job[] = [];
  for (let d = 1; d <= 30; d++) {
    const n = d <= 5 ? nA : d <= 15 ? nB : nC;
    const bots = d <= 5 ? ['disguise', 'sneak'] : ['disguise', 'careless', 'sneak', 'straight'];
    for (let i = 0; i < n; i++) for (const b of bots) o.push({ day: d, bot: b, seed: `qa168-${d}-${i}`, funOff: false });
    for (let i = 0; i < nOff; i++) for (const b of ['straight', 'disguise', 'careless', 'sneak', 'novice']) { o.push({ day: d, bot: b, seed: `qa196-${d}-${i}`, funOff: false }); o.push({ day: d, bot: b, seed: `qa196-${d}-${i}`, funOff: true }); }
  }
  return o;
}

if (wi >= 0) {
  const [k, of, nB, nA, nC, nOff] = args.slice(wi + 1).map(Number) as [number, number, number, number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const all = jobs(nB, nA, nC, nOff);
  const cache = new Map<number, DayContent>();
  const file = join(OUT, `fun-${k}.jsonl`);
  let buf: string[] = [];
  for (let j = k; j < all.length; j += of) {
    const jb = all[j]!;
    let c = cache.get(jb.day); if (!c) { c = contentV3(T, jb.day, 'm'); cache.set(jb.day, c); }
    const cc: DayContent = jb.funOff ? { ...c, fun: undefined } as DayContent : c;
    SNEAK = jb.bot === 'sneak'; LAST = null; sneakT = null; readyT = null; canT = null; SHR = [];
    let row: object;
    try {
      const r = runDay(cc, XB[jb.bot as keyof typeof XB]!, jb.seed, { maxSec: 260 });
      const res = (LAST as any)?.result;
      row = { day: jb.day, bot: jb.bot, seed: jb.seed, off: jb.funOff, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, peak: r.peak, work: r.work, slack: r.slack, caughtBy: r.caughtBy, caughtCause: r.caughtCause, missionsDone: r.missionsDone, readyAt: r.readyAt, leaveStart: r.leaveStart, leaveSec: r.leaveSec, closeCalls: r.closeCalls, gateFails: r.gateFails, earlyBonus: r.earlyBonus,
        stats: res?.stats ?? null, hl: res?.highlight?.id ?? null, titles: res?.titles ?? [], sneak: res?.sneakLeave ?? null, shr: SHR, sneakT, readyT, canT, clockMin: res?.clockMin };
    } catch (e) { row = { error: String((e as Error).stack ?? e), day: jb.day, bot: jb.bot, seed: jb.seed }; }
    buf.push(JSON.stringify(row));
    if (buf.length >= 50) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nB, nA, nC, nOff, W] = [Number(args[0] ?? 100), Number(args[1] ?? 40), Number(args[2] ?? 20), Number(args[3] ?? 3), Number(args[4] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (let k = 0; k < 64; k++) { const f = join(OUT, `fun-${k}.jsonl`); if (existsSync(f)) rmSync(f); }
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nB), String(nA), String(nC), String(nOff)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
