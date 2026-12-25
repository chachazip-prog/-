/// <reference types="node" />
/**
 * T-184 G4 '같은 맵 쪽 뒤집기' 짝 비교: 같은 일차·같은 맵(바닥 행 해시 동일)에서 내 화장실 쪽만 a↔b로 바꿔 같은 시드로 돌린다.
 * 뒤집기 방법: 표 사본에서 layout.genderFacilities.mineSide.slot만 다른 슬롯 이름으로 바꿔 그날 relation이 반대가 되게 한다
 * (생성 시드 버전 태그는 groupReplace·fitness·mineMap만 입력이라 슬롯 이름은 맵 시드에 안 들어감 → 맵이 같은 날만 짝으로 씀).
 *   bash tests/run-t184.sh g4flip [시드=30] [워커=4]   → $QA_OUT/g4flip-*.jsonl, 집계: g4flip sum
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t184';
import { contentV3, fnv } from '../lib/t141content';
import { castRelation } from '../../src/content/gender';
import type { Tables } from '../../src/content/buildDay';
import { DaySim, findPath } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t184';
const a = process.argv.slice(2); const wi = a.indexOf('--worker');
const T = loadTables('data');
const variants: { slot: string; t: Tables }[] = [];
for (let q = 0; q < 12; q++) {
  const slot = `restroom_side_q${q}`;
  const lay = JSON.parse(JSON.stringify(T['layout'])) as { genderFacilities: { mineSide: { slot: string } } };
  lay.genderFacilities.mineSide.slot = slot;
  variants.push({ slot, t: { ...T, layout: lay } });
}
function pairFor(day: number) {
  const base = contentV3(T, day);
  if (!base.missions.some((m) => m.id === 'restroom') || !base.facility?.mineSide) return null;
  const r0 = castRelation(T, day, 'restroom_side');
  const v = variants.find((x) => castRelation(x.t, day, x.slot) !== r0);
  if (!v) return null;
  const flip = contentV3(v.t, day);
  const same = fnv(base.floor.level.rows.join('\n')) === fnv(flip.floor.level.rows.join('\n'));
  return { base, flip, same, slot: v.slot };
}
if (a[0] === 'sum') {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => existsSync(`${OUT}/g4flip-${k}.jsonl`) ? readFileSync(`${OUT}/g4flip-${k}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const meta = existsSync(`${OUT}/g4flip-days.json`) ? JSON.parse(readFileSync(`${OUT}/g4flip-days.json`, 'utf8')) : null;
  if (meta) console.log(`짝 후보 ${meta.days.length}일, 맵 다름(제외) ${meta.diff.join(',') || '없음'}`);
  const agg = (fn: (r: { side: string; ow: number }) => boolean) => {
    const g: Record<string, [number, number]> = { a: [0, 0], b: [0, 0] };
    for (const r of rows) if (r.started && fn(r)) { g[r.side]![0]++; if (r.state === 'done') g[r.side]![1]++; }
    return g;
  };
  const show = (lab: string, fn: (r: { side: string; ow: number }) => boolean) => { const g = agg(fn); const pa = 100 * g['a']![1] / Math.max(1, g['a']![0]), pb = 100 * g['b']![1] / Math.max(1, g['b']![0]); console.log(`${lab}: a ${pa.toFixed(1)}%(n=${g['a']![0]}) vs b ${pb.toFixed(1)}%(n=${g['b']![0]}), 차 ${(pa - pb).toFixed(1)}%p`); };
  show('전체(같은 맵 뒤집기 짝)', () => true);
  show('내 쪽 편도 ≤17', (r) => r.ow <= 17);
  show('내 쪽 편도 18+', (r) => r.ow > 17);
  // 짝 단위: 같은 (day, seed)에서 a만 성공 / b만 성공
  const by = new Map<string, Record<string, string>>();
  for (const r of rows) { const k = `${r.day}|${r.s}`; const o = by.get(k) ?? {}; o[r.side] = r.started ? r.state : 'ns'; by.set(k, o); }
  let aOnly = 0, bOnly = 0; for (const o of by.values()) { if (o['a'] === 'done' && o['b'] !== 'done') aOnly++; if (o['b'] === 'done' && o['a'] !== 'done') bOnly++; }
  console.log(`짝 ${by.size}: a만 성공 ${aOnly}, b만 성공 ${bOnly}`);
  const lim: Record<string, number[]> = { a: [], b: [] }; for (const r of rows) if (r.s === 0) lim[r.side]!.push(r.limit - r.ow * 2 / 3);
  console.log(`제한 − 왕복 이론(편도×2/3초) 평균: a ${(lim['a']!.reduce((x, y) => x + y, 0) / lim['a']!.length).toFixed(2)} / b ${(lim['b']!.reduce((x, y) => x + y, 0) / lim['b']!.length).toFixed(2)}`);
} else if (wi >= 0) {
  const k = Number(a[wi + 1]), W = Number(a[wi + 2]), nS = Number(a[wi + 3]);
  const days = JSON.parse(readFileSync(`${OUT}/g4flip-days.json`, 'utf8')).days as number[];
  let j = 0;
  for (const d of days) {
    const p = pairFor(d)!;
    for (const c of [p.base, p.flip]) {
      const rm = c.missions.find((m) => m.id === 'restroom')!;
      const side = c.facility!.mineSide!;
      // 편도(QA A*): 자리 → 내 쪽 화장실 칸
      const ow = (findPath(new DaySim(c, { view: CAMERA_VIEW }).floor.map, c.playerSeat, rm.spot)?.length ?? 1) - 1;
      for (let s = 0; s < nS; s++, j++) {
        if (j % W !== k) continue;
        const r = runDay(c, BOTS['disguise']!, `qa184g4-${d}-${s}`, { maxSec: 260 });
        const m = r.missions.find((x) => x.id === 'restroom');
        appendFileSync(`${OUT}/g4flip-${k}.jsonl`, JSON.stringify({ day: d, s, side, ow, limit: rm.timeLimitSec, started: !!m?.started, state: m?.state, reason: m?.reason, caught: r.outcome === 'caught' }) + '\n');
      }
    }
  }
  process.exit(0);
} else {
  const nS = Number(a[0] ?? 30), W = Number(a[1] ?? 4);
  const days: number[] = [], diff: number[] = [];
  for (let d = 3; d <= 200; d++) { const p = pairFor(d); if (!p) continue; if (p.same) days.push(d); else diff.push(d); }
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${OUT}/g4flip-days.json`, JSON.stringify({ days, diff }));
  console.log(`짝 ${days.length}일, 맵 다른 날 ${diff.length}: ${diff.join(',')}`);
  for (let k = 0; k < 8; k++) { const f = `${OUT}/g4flip-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url); let left = W; const t0 = Date.now();
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
