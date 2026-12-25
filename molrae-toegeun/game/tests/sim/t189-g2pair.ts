/// <reference types="node" />
/**
 * T-189 G2·G3 같은 맵 짝 비교(D-158 QA 훅 BuildOptions.relationOverride): 본부장 화장실 들름이 있는 날(3~200일, 화장실 미션 있는 날)을
 * director 관계 same / other로 강제해 같은 일차·같은 맵(행 해시 동일 확인)·같은 시드로 위장 봇을 돌린다.
 *   bash tests/run-t189.sh g2pair [시드=30] [워커=4]  → $QA_OUT/g2pair-*.jsonl, 집계: g2pair sum
 * G2: 화장실 성공률 same vs other(차 ≤ 8%p, same ≥ 70%), G3: 판 적발률 차 ≤ 3%p
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t189';
import { fnv } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t189';
const a = process.argv.slice(2); const wi = a.indexOf('--worker');
const T = loadTables('data');
const build = (d: number, rel: 'same' | 'other') => buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', relationOverride: { director: rel } });
if (a[0] === 'sum') {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => existsSync(`${OUT}/g2pair-${k}.jsonl`) ? readFileSync(`${OUT}/g2pair-${k}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const meta = JSON.parse(readFileSync(`${OUT}/g2pair-days.json`, 'utf8'));
  console.log(`짝 날 ${meta.days.length}일(맵 다른 날 ${meta.diff.length}: ${meta.diff.join(',') || '없음'}, 들름 대상 안 바뀐 날 ${meta.same.length}: ${meta.same.join(',') || '없음'})`);
  for (const rel of ['same', 'other']) {
    const rs = rows.filter((r) => r.rel === rel); const st = rs.filter((r) => r.started);
    console.log(`${rel}: 판 ${rs.length}, 화장실 시도 ${st.length} 성공 ${(100 * st.filter((r) => r.state === 'done').length / st.length).toFixed(1)}% (시간 초과 ${(100 * st.filter((r) => r.reason === 'timeout').length / st.length).toFixed(1)}%, 실패 ${(100 * st.filter((r) => r.reason === 'fail').length / st.length).toFixed(1)}%), 적발 ${(100 * rs.filter((r) => r.caught).length / rs.length).toFixed(1)}%, 들름 마주침 ${rs.filter((r) => r.seen).length}, 칼퇴 ${(100 * rs.filter((r) => r.stars >= 2).length / rs.length).toFixed(1)}%`);
  }
  const by = new Map<string, Record<string, { state: string; started: boolean; caught: boolean }>>();
  for (const r of rows) { const k = `${r.day}|${r.s}`; const o = by.get(k) ?? {}; o[r.rel] = r; by.set(k, o); }
  let sOnly = 0, oOnly = 0, cS = 0, cO = 0;
  for (const o of by.values()) { const s = o['same'], t = o['other']; if (!s || !t) continue; if (s.state === 'done' && t.state !== 'done') sOnly++; if (t.state === 'done' && s.state !== 'done') oOnly++; if (s.caught && !t.caught) cS++; if (t.caught && !s.caught) cO++; }
  console.log(`짝 ${by.size}: same만 성공 ${sOnly}, other만 성공 ${oOnly}; same만 적발 ${cS}, other만 적발 ${cO}`);
  const per = new Map<number, Record<string, [number, number]>>();
  for (const r of rows) { if (!r.started) continue; const o = per.get(r.day) ?? { same: [0, 0], other: [0, 0] }; o[r.rel]![0]++; if (r.state === 'done') o[r.rel]![1]++; per.set(r.day, o); }
  console.log('날별(same/other 성공): ' + [...per].map(([d, o]) => `${d}:${o['same']![1]}/${o['same']![0]}·${o['other']![1]}/${o['other']![0]}`).join(' '));
} else if (wi >= 0) {
  const k = Number(a[wi + 1]), W = Number(a[wi + 2]), nS = Number(a[wi + 3]);
  const days = JSON.parse(readFileSync(`${OUT}/g2pair-days.json`, 'utf8')).days as number[];
  let j = 0;
  for (const d of days) for (const rel of ['same', 'other'] as const) {
    const c = build(d, rel);
    for (let s = 0; s < nS; s++, j++) {
      if (j % W !== k) continue;
      const r = runDay(c, BOTS['disguise']!, `qa189g2-${d}-${s}`, { maxSec: 260 });
      const m = r.missions.find((x) => x.id === 'restroom');
      appendFileSync(`${OUT}/g2pair-${k}.jsonl`, JSON.stringify({ day: d, s, rel, started: !!m?.started, state: m?.state, reason: m?.reason, caught: r.outcome === 'caught', stars: r.stars, seen: r.facilitySeen }) + '\n');
    }
  }
  process.exit(0);
} else {
  const nS = Number(a[0] ?? 30), W = Number(a[1] ?? 4);
  const days: number[] = [], diff: number[] = [], same: number[] = [];
  for (let d = 3; d <= 200; d++) {
    const s = build(d, 'same'), o = build(d, 'other');
    if (!s.facility?.stop || !s.missions.some((m) => m.id === 'restroom')) continue;
    if (fnv(s.floor.level.rows.join('\n')) !== fnv(o.floor.level.rows.join('\n'))) { diff.push(d); continue; }
    if (s.facility.stop.relation === o.facility?.stop?.relation) { same.push(d); continue; }
    days.push(d);
  }
  writeFileSync(`${OUT}/g2pair-days.json`, JSON.stringify({ days, diff, same }));
  console.log(`짝 날 ${days.length}: ${days.join(',')} / 맵 다름 ${diff.join(',')} / 관계 안 바뀜 ${same.join(',')}`);
  for (let k = 0; k < 8; k++) { const f = `${OUT}/g2pair-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url); let left = W; const t0 = Date.now();
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
