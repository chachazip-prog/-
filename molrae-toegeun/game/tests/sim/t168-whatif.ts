/// <reference types="node" />
/**
 * T-168 보정안 가정 실험: 같은 시드로 위장(캐주얼) 봇을 두 데이터 폴더에서 돌려 비교(§7-4 보정 판단 근거).
 *   QA_DATA_DIR=<폴더> bash tests/run-t168.sh whatif <이름> [1~15일 시드=40] [16~60일 시드=12] [워커=4]
 * 원자료: $QA_OUT/whatif-<이름>-*.jsonl
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t168';
import { contentV3 } from '../lib/t141content';
const DATA = process.env['QA_DATA_DIR'] ?? 'data';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t168';
const a = process.argv.slice(2);
const wi = a.indexOf('--worker');
const name = a[0] ?? 'base', nA = Number(a[1] ?? 40), nG = Number(a[2] ?? 12), W = Number(a[3] ?? 4);
const jobs: [number, number][] = [];
for (let d = 1; d <= 60; d++) for (let s = 0; s < (d <= 15 ? nA : nG); s++) jobs.push([d, s]);
if (wi >= 0) {
  const k = Number(a[wi + 1]);
  const T = loadTables(DATA);
  const file = `${OUT}/whatif-${name}-${k}.jsonl`;
  let last = -1; let c = null as ReturnType<typeof contentV3> | null;
  for (let j = k; j < jobs.length; j += W) {
    const [d, s] = jobs[j]!;
    if (d !== last) { c = contentV3(T, d); last = d; }
    const r = runDay(c!, BOTS['disguise']!, `qa168-${d}-${s}`, { maxSec: 260 });
    appendFileSync(file, JSON.stringify({ day: d, seed: r.seed, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, leaveSec: r.leaveSec, readyAt: r.readyAt, dayPhaseSec: r.dayPhaseSec, missions: r.missions, gateFails: r.gateFails, work: r.work, quota: r.quota, req: r.missionsRequired, eta: r.pad.eta }) + '\n');
  }
  process.exit(0);
} else {
  for (let k = 0; k < W; k++) { const f = `${OUT}/whatif-${name}-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, [name, String(nA), String(nG), String(W), '--worker', String(k)], { env: process.env });
}
