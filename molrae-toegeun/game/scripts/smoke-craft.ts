/// <reference types="node" />
/**
 * T-376 주섬주섬 스모크(개발자용, QA 정식 테스트 아님). `npm run smoke:craft [끝 일차=200]`
 * ① 배치: 3~N일 × k 0~11 폴백 비율(목표 0, 허용 ≤1%), 같은 시드 = 같은 배치, 등급별 우회 합 편차 ≤ 4
 * ② 켬 + 쓰지 않음 = 끔과 결과 동일(7~20일, 봇이 지나가며 줍기만 함)
 * ③ 켬 + 다 쓰기 봇 결정성, 이어하기 전후 스냅샷 동일
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { TapBot } from '../src/dev/tapBot';
import { DaySim } from '../src/core';
import { buildDayContent, type Tables } from '../src/content/buildDay';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) { try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); } }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
delete tables['hide']; // T-448: 이 점검은 '숨어서 가기' 이전 규칙(마감 챙기는 날·끔 상태의 바탕)을 봄. 새 규칙은 smoke-hide.ts
const T = tables as Tables;
const END = Number(process.argv[2]) || 200;
let failures = 0;
function check(name: string, ok: boolean, detail = ''): void { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); if (!ok) failures++; }

// ①
let runs = 0, fbRuns = 0, none = 0, nondet = 0, spreadMax = 0;
const fbList: string[] = [];
for (let day = 3; day <= END; day++) {
  const c = buildDayContent(T, day, undefined, { craft: true });
  if (!c.craft) continue;
  const sums: number[] = [];
  for (let k = 0; k < (c.craft.mode === 'tut' ? 1 : c.craft.cycle); k++) {
    const p = new DaySim(c, { view: CAMERA_VIEW, craftK: k }).craft!.placement;
    runs++;
    if (p.fallbacks.length) { fbRuns++; fbList.push(`${day}#a${k}:${p.fallbacks.map((f) => `${f.id}>${f.got}`).join(',')}`); }
    none += p.fallbacks.filter((f) => f.got === 'none').length;
    if (JSON.stringify(new DaySim(c, { view: CAMERA_VIEW, craftK: k }).craft!.placement) !== JSON.stringify(p)) nondet++;
    sums.push(p.mats.reduce((a, m) => a + m.det, 0));
  }
  spreadMax = Math.max(spreadMax, Math.max(...sums) - Math.min(...sums));
}
check(`배치 폴백 비율 ≤ 1% (3~${END}일, ${runs}판)`, fbRuns / Math.max(1, runs) <= 0.01, `${fbRuns}판 ${fbList.slice(0, 6).join(' ')}`);
check('재료 못 놓음 0', none === 0, String(none));
check('같은 시드 같은 배치', nondet === 0, String(nondet));
check('같은 일차 k 0~11 우회 합 편차 ≤ 4', spreadMax <= 4, String(spreadMax));

// ②③
function play(day: number, craft: boolean, k: number, useAll: boolean, cont = false): DaySim {
  const sim = new DaySim(buildDayContent(T, day, undefined, { craft }), { view: CAMERA_VIEW, craftK: k });
  const bot = new TapBot(sim, { workBeforeMission: 0.5 });
  let continued = false;
  for (let i = 0; i < 60 * 260; i++) {
    if (sim.phase === 'ended') {
      if (cont && sim.canContinue && !continued) {
        const before = JSON.stringify(sim.craft?.snapshot());
        sim.continueFromCheckpoint(); continued = true; bot.pilot.stop();
        check(`${day}일차 이어하기 전후 가방·바닥·결재판 동일`, JSON.stringify(sim.craft?.snapshot()) === before);
        continue;
      }
      break;
    }
    bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(i);
    if (useAll && sim.craft && i % 30 === 0) {
      const mk = [...sim.craft.makeable()];
      if (mk.length) { const r = sim.craftTap(mk[0]!); if (r.kind === 'choose') sim.craftChoose(r.slot, r.options[0]!); }
      else { const j = sim.craft.bag.findIndex((s) => s?.k === 'item' && !s.active); if (j >= 0) sim.craftTap(j); }
    }
  }
  return sim;
}
const strip = (r: unknown): string => { if (!r) return String(r); const { craftScore: _c, ...rest } = r as Record<string, unknown>; return JSON.stringify(rest); };
let same = 0, total = 0, det = 0;
for (let day = 7; day <= 20; day++) {
  const off = play(day, false, 0, false);
  const on = play(day, true, 0, false);
  if (!on.craft) continue;
  total++;
  if (strip(on.result) === strip(off.result)) same++;
  const a = play(day, true, 0, true), b = play(day, true, 0, true);
  if (JSON.stringify(a.result) === JSON.stringify(b.result) && JSON.stringify(a.craft!.log) === JSON.stringify(b.craft!.log)) det++;
}
check('켬 + 쓰지 않음 = 끔 결과(7~20일)', same === total, `${same}/${total}`);
check('켬 + 다 쓰기 봇 결정성(7~20일)', det === total, `${det}/${total}`);
for (const day of [9, 14, 33]) play(day, true, 1, true, true);
console.log(failures === 0 ? '\n[smoke-craft] 전부 통과' : `\n[smoke-craft] 실패 ${failures}건`);
if (failures) process.exit(1);
