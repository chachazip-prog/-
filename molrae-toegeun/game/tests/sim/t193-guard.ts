/// <reference types="node" />
/**
 * T-184 경비(INT-07 18시 전 접근) 말걸기 성립·취소(gdd-v3 §3-6, T-183 경비 반경 조정).
 *   bash tests/run-t193.sh guard [끝 일=60] [시드=30] [워커=4]
 * 봇: 직진(무반응) = 성립률 ≥ 75%, 0.3초 반응 위장 봇(talkReactSec 0.3) = 취소율 ≥ 35%, 참고로 캐주얼 위장 봇(0.38초)
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t193';
const a = process.argv.slice(2); const wi = a.indexOf('--worker');
const to = Number(a[0] ?? 60), nS = Number(a[1] ?? 30), W = Number(a[2] ?? 4);
const T = loadTables('data');
const days: number[] = []; for (let d = 1; d <= to; d++) if (contentV3(T, d).interrupts.some((i) => i.id === 'INT-07')) days.push(d);
const BV: Record<string, typeof BOTS[string]> = { none: BOTS['straight']!, react03: { ...BOTS['disguise']!, name: '반응0.3', talkReactSec: 0.3 }, casual: BOTS['disguise']! };
const jobs: [number, number, string][] = []; for (const d of days) for (let s = 0; s < nS; s++) for (const b of Object.keys(BV)) jobs.push([d, s, b]);
if (wi >= 0) {
  const k = Number(a[wi + 1]);
  for (let j = k; j < jobs.length; j += W) {
    const [d, s, b] = jobs[j]!;
    const r = runDay(contentV3(T, d), BV[b]!, `qa184guard-${d}-${s}`, { maxSec: 260 });
    const g = r.talk['security_guard'] ?? { warn: 0, talk: 0, cancel: {}, cancelPad: {} };
    appendFileSync(`${OUT}/guard-${k}.jsonl`, JSON.stringify({ day: d, s, b, warn: g.warn, talk: g.talk, cancel: g.cancel, cancelPad: g.cancelPad, stars: r.stars, outcome: r.outcome }) + '\n');
  }
  process.exit(0);
} else if (a[0] === 'sum') {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => existsSync(`${OUT}/guard-${k}.jsonl`) ? readFileSync(`${OUT}/guard-${k}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  for (const b of Object.keys(BV)) {
    const rs = rows.filter((r) => r.b === b);
    const w = rs.reduce((s, r) => s + r.warn, 0), t = rs.reduce((s, r) => s + r.talk, 0);
    const c: Record<string, number> = {}; for (const r of rs) for (const [k, v] of Object.entries(r.cancel as Record<string, number>)) c[k] = (c[k] ?? 0) + v;
    const cs = Object.values(c).reduce((s, v) => s + v, 0);
    const cp: Record<string, number> = {}; for (const r of rs) for (const [k, v] of Object.entries((r.cancelPad ?? {}) as Record<string, number>)) cp[k] = (cp[k] ?? 0) + v;
    const relDis = cp['disguised:released:leave'] ?? 0;
    console.log(`  ${b} 취소 패드 상태: ${JSON.stringify(cp)} → '손 뗀 위장(퇴근)' 분리 시 성립률 ${(100 * t / Math.max(1, w - relDis)).toFixed(1)}%`);
    for (const [lo, hi] of [[1, 13], [14, 60]]) { const q = rs.filter((r) => r.day >= lo && r.day <= hi); const ww = q.reduce((s2, r) => s2 + r.warn, 0), tt = q.reduce((s2, r) => s2 + r.talk, 0); console.log(`  ${b} ${lo}~${hi}일: 전조 ${ww} 성립 ${tt} (${(100 * tt / Math.max(1, ww)).toFixed(1)}%)`); }
    console.log(`${b}: 판 ${rs.length}, 전조 ${w}, 성립 ${t} (${(100 * t / Math.max(1, w)).toFixed(1)}%), 취소 ${cs} (${(100 * cs / Math.max(1, w)).toFixed(1)}%) ${JSON.stringify(c)}, 칼퇴 ${(100 * rs.filter((r) => r.stars >= 2).length / rs.length).toFixed(1)}%`);
  }
} else {
  console.log(`INT-07 날 ${days.length}일: ${days.join(',')}`);
  for (let k = 0; k < W; k++) { const f = `${OUT}/guard-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url); let left = W;
  for (let k = 0; k < W; k++) fork(self, [String(to), String(nS), String(W), '--worker', String(k)], { env: process.env }).on('exit', () => { if (--left === 0) console.log('완료'); });
}
