/** T-349 순수 검증: 짧은 판 still 장면, 같은 그룹 연속 금지, 들킴 원인별 번갈아 */
import { readFileSync } from 'node:fs';
import { cinematicsOf, cutsFor, introFacts, pickVariant, type CineFacts } from '../../src/content/cinematics';
import { replaceTables } from '../../src/data/loader';
const raw = JSON.parse(readFileSync(new URL('../../data/cinematics.json', import.meta.url), 'utf8'));
const T: any = { cinematics: raw }; replaceTables(T);
const def = cinematicsOf(T as any)!;
const out: any = { shortCard: [], off: {}, dur: {} };
for (const slot of ['intro', 'outro'] as const) for (const v of (slot === 'intro' ? def.intro : def.outro)) {
  for (const mode of ['short', 'off', 'full'] as const) {
    const { cuts, sec } = cutsFor(def, v, mode);
    out.dur[`${slot}:${mode}`] = [...(out.dur[`${slot}:${mode}`] ?? []), sec];
    if (mode === 'short' && !(cuts.length === 1 && cuts[0]!.scene !== 'card')) out.shortCard.push(v.id);
    if (mode === 'off' && !(cuts.length === 1 && cuts[0]!.scene === 'card' && cuts[0]!.board === 'off')) out.off[v.id] = 'bad';
  }
}
for (const k of Object.keys(out.dur)) { const a = out.dur[k] as number[]; out.dur[k] = [Math.min(...a), Math.max(...a)]; }
// 결과 슬롯 연속: 같은 사실이 매일 반복되는 경우 + 사실이 섞이는 경우(무작위 결과열)
const base = (d: number): CineFacts => ({ ...introFacts(T as any, d, () => 'normal', () => false) });
const outs: Array<[string, Partial<CineFacts>]> = [
  ['caught_boss', { outcome: 'caught', stars: 0, caughtBy: 'team_lead' }], ['caught_peer', { outcome: 'caught', stars: 0, caughtBy: 'senior' }], ['caught_other', { outcome: 'caught', stars: 0, caughtBy: 'guard' }],
  ['leave', { outcome: 'leave', stars: 2 }], ['short', { outcome: 'leave_short', stars: 1 }], ['overtime', { outcome: 'overtime', stars: 1 }], ['perfect', { outcome: 'leave', stars: 3 }],
];
out.alt = {};
for (const [name, f] of outs) {
  const seq: string[] = [];
  for (let d = 2; d <= 64; d++) { const v = pickVariant(def, 'outro', d, (x) => ({ ...base(x), ...f }) as CineFacts); seq.push(v ? v.id : 'null'); }
  let rep = 0; for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]) rep++;
  out.alt[name] = { ids: [...new Set(seq)], sameAsPrev: rep, first8: seq.slice(0, 8).join(',') };
}
// 인트로 연속
const iseq: string[] = []; for (let d = 1; d <= 64; d++) { const v = pickVariant(def, 'intro', d, base); iseq.push(v ? v.id : 'null'); }
let wr = 0; const lastG = new Map<string, string>(); const grp = (id: string) => def.intro.find((v) => v.id === id)!.group;
for (let d = 0; d < iseq.length; d++) { const g = grp(iseq[d]!); if (lastG.get(g) === iseq[d]) wr++; lastG.set(g, iseq[d]!); }
out.introSameGroupRepeat = wr;
console.log(JSON.stringify(out, null, 1));
