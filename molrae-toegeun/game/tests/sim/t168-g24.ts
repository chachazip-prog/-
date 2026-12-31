/// <reference types="node" />
/**
 * T-168 G2·G4 표본 확대: 화장실 미션이 있는 3~200일만, 위장(캐주얼) 봇 × 시드 N. 화장실 시도·결과만 기록.
 *   bash tests/run-t168.sh g24 [시드=40] [워커=4]  → $QA_OUT/g24-*.jsonl (집계는 facility.json·missionmeta.json과 결합)
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t168';
import { contentV3 } from '../lib/t141content';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t168';
const a = process.argv.slice(2); const wi = a.indexOf('--worker');
const nS = Number(a[0] ?? 40), W = Number(a[1] ?? 4);
const meta = JSON.parse(readFileSync(`${OUT}/missionmeta.json`, 'utf8')) as { day: number; id: string }[];
const days = [...new Set(meta.filter((x) => x.id === 'restroom' && x.day >= 3).map((x) => x.day))];
const jobs: [number, number][] = []; for (const d of days) for (let s = 0; s < nS; s++) jobs.push([d, s]);
if (wi >= 0) {
  const k = Number(a[wi + 1]); const T = loadTables('data'); let last = -1; let c = null as ReturnType<typeof contentV3> | null;
  for (let j = k; j < jobs.length; j += W) {
    const [d, s] = jobs[j]!; if (d !== last) { c = contentV3(T, d); last = d; }
    const r = runDay(c!, BOTS['disguise']!, `qa168g24-${d}-${s}`, { maxSec: 260 });
    const m = r.missions.find((x) => x.id === 'restroom');
    appendFileSync(`${OUT}/g24-${k}.jsonl`, JSON.stringify({ day: d, s, started: m?.started, state: m?.state, reason: m?.reason, caught: r.outcome === 'caught' }) + '\n');
  }
  process.exit(0);
} else {
  for (let k = 0; k < W; k++) { const f = `${OUT}/g24-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, [String(nS), String(W), '--worker', String(k)], { env: process.env });
}
