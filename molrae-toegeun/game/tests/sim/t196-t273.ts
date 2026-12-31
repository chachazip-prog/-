/// <reference types="node" />
/**
 * T-273 REQ-040 1단계(감사 주간·오늘의 상사 성격) 축소 측정: 6~30일 x 20시드 x 봇(위장·대충) x (기준 + 변형 9종 + 최악 조합).
 *   QA_LIVE=1 bash tests/run-t196.sh t273 [시드=20] [워커=4]
 * 원자료 tests/.out/t196/t273-*.jsonl, 집계 python3 -I tests/sim/t196-t273.py tests/.out/t196
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3, fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { liveDailyConfig, resolveDaily } from '../../src/live/daily';
import type { DayContent } from '../../src/core/day/types';

const BOT = { disguise: BOTS['disguise']!, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
export const CFGS: [string, string, string][] = [
  ['base', '', ''],
  ['audit_week', 'audit_week', 'plain'], ['on_time_campaign', 'on_time_campaign', 'plain'],
  ['plain', 'none', 'plain'], ['caffeinated', 'none', 'caffeinated'], ['sleepy', 'none', 'sleepy'], ['suspicious', 'none', 'suspicious'],
  ['coughing', 'none', 'coughing'], ['stretching', 'none', 'stretching'], ['meetings', 'none', 'meetings'],
  ['worst:audit_week+stretching', 'audit_week', 'stretching'],
];

function turnOn(T: Record<string, unknown>): Record<string, unknown> {
  const lv = T['live'] as Record<string, any>; const dv = lv['dailyVariants'];
  return { ...T, social: { ...(T['social'] as object), enabled: true }, live: { ...lv, enabled: true, dailyVariants: { ...dv, enabled: true, audit: { ...dv.audit, enabled: true }, bossMood: { ...dv.bossMood, enabled: true } } } };
}

if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const TON = turnOn(T as any);
  const cfg = liveDailyConfig(TON, true);
  const cache = new Map<string, DayContent>();
  const file = join(OUT, `t273-${k}.jsonl`);
  const contentOf = (day: number, name: string, a: string, m: string): DayContent => {
    const key = `${day}|${name}`; const hit = cache.get(key); if (hit) return hit;
    const dv = name === 'base' ? null : resolveDaily(cfg, { date: '2026-12-11', audit: a, bossMood: m });
    const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', ...(dv ? { dailyVariant: dv } : {}) });
    cache.set(key, c); return c;
  };
  const units: [number, number][] = [];
  for (let d = 6; d <= 30; d++) for (let i = 0; i < nS; i++) units.push([d, i]);
  let buf: string[] = [];
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa168-${day}-${i}`;
    for (const [name, a, m] of CFGS) for (const bn of ['disguise', 'careless'] as const) {
      let row: object;
      try {
        const c = contentOf(day, name, a, m);
        const r = runDay(c, BOT[bn], seed, { maxSec: 260 });
        const f = r.fair;
        row = { day, cfg: name, bot: bn, seed, ceo: isCeoDay(c), outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, caughtCause: r.caughtCause,
          onsetNoLead: f.onsetNoLead, onsets: f.onsets, lookShortTell: f.lookShortTell, lookWithoutTell: f.lookWithoutTell, offGaze: f.offscreenGazeTicks, unexplained: f.unexplainedRiseTicks, looks: f.looks,
          sig: fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause])) };
      } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 400), day, cfg: name, bot: bn, seed }; }
      buf.push(JSON.stringify(row));
      if (buf.length >= 40) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
    }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 20), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^t273-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
