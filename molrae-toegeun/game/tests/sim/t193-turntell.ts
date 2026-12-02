/// <reference types="node" />
/**
 * T-193 D-164 확대 판단 실험(QA 전용, 제품 코드 불변): 아이템 없는 판의 콘텐츠 사본에서 floor.rules.below/aboveApproach.includeTurnTell = true로 바꿔
 *  ① 밸런스 선행 미달 판 재실행 → 미달 수 ② 표본 판(1~200일 × 봇 3종 × 시드 2) 분당 화살표 변화
 *   bash tests/run-t193.sh turntell
 */
import { readFileSync, readdirSync } from 'node:fs';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { PAD_NOISE } from '../lib/padDriver';
import { contentV3 } from '../lib/t141content';
import type { DayContent } from '../../src/core/day/types';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t193';
const T = loadTables('data');
const patch = (c: DayContent): DayContent => {
  const r = c.floor.rules as unknown as Record<string, unknown>;
  const b = r['belowApproach'] as object | undefined, a = r['aboveApproach'] as object | undefined;
  return { ...c, floor: { ...c.floor, rules: { ...c.floor.rules, ...(b ? { belowApproach: { ...b, includeTurnTell: true } } : {}), ...(a ? { aboveApproach: { ...a, includeTurnTell: true } } : {}) } } } as DayContent;
};
const rows = readdirSync(OUT).filter((f) => /^bal-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(`${OUT}/${f}`, 'utf8').trim().split('\n').map((l) => JSON.parse(l))).filter((r) => !r.error && r.fair.onsetNoLead > 0);
let before = 0, after = 0, unf0 = 0, unf1 = 0; const left: string[] = [];
for (const r of rows) {
  const c0 = contentV3(T, r.day, r.pv);
  const c1 = r.strip ? { ...c0, interrupts: c0.interrupts.filter((i) => i.phase !== 'leave' || i.id === 'INT-01') } : c0;
  const bp = r.botKey === 'ideal' ? { ...BOTS['disguise']!, noise: PAD_NOISE['none']! } : BOTS[r.botKey]!;
  const x = runDay(patch(c1), bp, r.seed, { maxSec: 260 });
  before += r.fair.onsetNoLead; after += x.fair.onsetNoLead;
  if (r.outcome === 'caught') unf0++; if (x.outcome === 'caught' && x.fair.onsetNoLead > 0) unf1++;
  if (x.fair.onsetNoLead > 0) left.push(...x.fair.leadRelSamples.slice(0, 1), JSON.stringify(x.fair.leadRel));
}
console.log(`미달 판 ${rows.length}: 미달 ${before} → ${after}건(includeTurnTell 켬). 남은 표본: ${left.join(' | ')}`);
let a0 = 0, a1 = 0, p0 = 0, p1 = 0, n0 = 0, n1 = 0;
for (let d = 1; d <= 200; d += 3) for (const b of Object.keys(BOTS)) for (let s = 0; s < 2; s++) {
  const c = contentV3(T, d);
  const x0 = runDay(c, BOTS[b]!, `qa193tt-${d}-${s}`, { maxSec: 260 }), x1 = runDay(patch(c), BOTS[b]!, `qa193tt-${d}-${s}`, { maxSec: 260 });
  a0 += x0.pad.arrowOnsets; a1 += x1.pad.arrowOnsets; p0 += x0.pad.playSec; p1 += x1.pad.playSec; n0 += x0.fair.onsetNoLead; n1 += x1.fair.onsetNoLead;
}
console.log(`표본 ${Math.ceil(200 / 3) * 6}판: 분당 화살표 ${(a0 / (p0 / 60)).toFixed(2)} → ${(a1 / (p1 / 60)).toFixed(2)}회, 선행 미달 ${n0} → ${n1}`);
