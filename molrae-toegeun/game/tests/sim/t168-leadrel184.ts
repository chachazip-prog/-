/// <reference types="node" />
/** (T-184 비교용 사본: run-t168.sh로 T-168 스냅샷·원자료에서 같은 분류) */
/** T-184: 밸런스 원자료에서 선행 0.4초 미달이 있던 판만 같은 조건으로 다시 돌려 인물·플레이어 위치 관계(위/아래)·화면·이동 방향으로 분류 */
import { readFileSync, readdirSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t184';
import { PAD_NOISE } from '../lib/padDriver';
import { contentV3 } from '../lib/t141content';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t184';
const T = loadTables('data');
const rows = readdirSync(OUT).filter((f) => /^bal-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(`${OUT}/${f}`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)))
  .filter((r) => !r.error && r.fair.onsetNoLead > 0);
const rel: Record<string, number> = {}; const smp: string[] = []; let tot = 0, orig = 0;
for (const r of rows) {
  orig += r.fair.onsetNoLead;
  const c0 = contentV3(T, r.day, r.pv);
  const c = r.strip ? { ...c0, interrupts: c0.interrupts.filter((i) => i.phase !== 'leave' || i.id === 'INT-01') } : c0;
  const bp = r.botKey === 'ideal' ? { ...BOTS['disguise']!, noise: PAD_NOISE['none']! } : BOTS[r.botKey]!;
  const x = runDay(c, bp, r.seed, { maxSec: 260 });
  tot += x.fair.onsetNoLead;
  for (const [k, v] of Object.entries(x.fair.leadRel)) rel[k] = (rel[k] ?? 0) + v;
  smp.push(...x.fair.leadRelSamples.slice(0, 1));
}
console.log(`판 ${rows.length}, 원래 미달 ${orig}, 재실행 미달 ${tot}`);
for (const [k, v] of Object.entries(rel).sort((a, b) => b[1] - a[1])) console.log(`${v}\t${k}`);
console.log(smp.slice(0, 12).join('\n'));
