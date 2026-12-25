/// <reference types="node" />
/** T-189 I-7 재현: 아이템 측정에서 운동화(move·all) 판 선행 0.4초 미달이 있던 판을 다시 돌려 위치 관계·표본 출력 */
import { readFileSync, readdirSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
import { dayItemsFromArg } from '../../src/content/items';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t193';
const T = loadTables('data');
const CFG: Record<string, string> = { move: 'move', all: 'mission,move,cloak' };
const rows = readdirSync(OUT).filter((f) => /^items-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(`${OUT}/${f}`, 'utf8').trim().split('\n').map((l) => JSON.parse(l))).filter((r) => r.noLead > 0 && CFG[r.cfg]);
const rel: Record<string, number> = {};
for (const r of rows) {
  const x = runDay(contentV3(T, r.day), BOTS[r.bot]!, r.seed, { maxSec: 260, items: dayItemsFromArg(T, CFG[r.cfg])! });
  for (const [k, v] of Object.entries(x.fair.leadRel)) rel[k] = (rel[k] ?? 0) + v;
  console.log(`${r.cfg} ${r.bot} ${x.fair.leadRelSamples.join(' / ')} | ${JSON.stringify(x.fair.onsetNoLeadBy)}`);
}
console.log(JSON.stringify(rel));
