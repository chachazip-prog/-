/// <reference types="node" />
/** T-267 대표님 순시 흐름: 28·32·33·36일 × 봇 3종 × 시드. ceo 단계열(tell>freeze>…)과 QTE를 DaySim.push 후킹으로 수집. QA_LIVE=1 bash tests/run-t196.sh t267ceo [시드=20] */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
import { DaySim } from '../../src/core/day/daySim';
let ST: string[] = [];
const orig = (DaySim.prototype as any).push;
(DaySim.prototype as any).push = function (this: any, e: any) {
  if (e.type === 'ceo') ST.push(`${e.stage}@${e.t.toFixed(1)}`);
  else if (e.type === 'qte' && e.source === 'ceo') ST.push(`qte:${e.stage}${e.result ? '=' + e.result : ''}@${e.t.toFixed(1)}`);
  return orig.call(this, e);
};
const n = Number(process.argv[2] ?? 20);
const t = loadTables('data');
const out: any[] = [];
const days = [28, 31, 32, 33, 34, 36, 37, 38, 39, 40];
for (const day of days) {
  const c = contentV3(t, day);
  const has = !!(c as any).ceoVisit;
  const sum: Record<string, number> = {}; const seqs: Record<string, number> = {}; const ex: Record<string, string> = {};
  let runs = 0;
  if (has) for (const bot of Object.keys(BOTS)) for (let s = 0; s < n; s++) {
    ST = [];
    const r = runDay(c, BOTS[bot]!, `qa168-${day}-${s}`, { maxSec: 260 });
    runs++;
    const seq = ST.map((x) => x.split('@')[0]).join('>');
    seqs[seq] = (seqs[seq] ?? 0) + 1; ex[seq] ??= `${bot} qa168-${day}-${s} ${ST.join(' ')} -> ${r.outcome}`;
    const k = `${r.ceo.visit}/${r.outcome}`; sum[k] = (sum[k] ?? 0) + 1;
  }
  out.push({ day, has, runs, visit_outcome: sum, seqs, ex });
}
writeFileSync(resolve(process.env['QA_OUT'] ?? 'tests/.out/t267', 't267ceo.json'), JSON.stringify(out, null, 1));
for (const o of out) console.log(o.day, o.has, o.runs, JSON.stringify(o.visit_outcome), '\n   ', JSON.stringify(o.seqs));
