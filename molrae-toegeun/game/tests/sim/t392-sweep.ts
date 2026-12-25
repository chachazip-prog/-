/// <reference types="node" />
/**
 * T-392 = T-390 스윕 + 봇 보정 ① 추궁 응답(excuseAuto, 기본 correct, 환경변수 T392_EXCUSE=none|correct|wrong)
 * ② '할당량 후' 재정의(lateEta, T392_LATE=0이면 끔). 판정은 D-251 기준(정책별 구간 합계 + 일차 안전선 + 점수 ≤10% 일차별).
 * 아래는 T-390 설명(파일 이름만 t392-sweep으로).
 * T-390 주섬주섬 전 일차 스윕(마감 챙기는 날 제외). 보정 봇(departHold) 고정, craft 강제 켬.
 * game/ 에서:
 *   npx esbuild tests/sim/t392-sweep.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t392-sweep.mjs
 *   node tests/.out/t392-sweep.mjs [일차=7-64] [시드=30] [워커=4]      (일차: 7-64 또는 7,12,20-25)
 * 결과: QA_OUT(기본 tests/.out/t392-sweep)/sweep.md, p-*.jsonl. 시작할 때 data/를 QA_OUT/data로 복사해 도중 수정의 영향을 막음.
 * 종료 코드: 0 = 위반 없음, 1 = 목표 위반 있음, 2 = 실행 오류
 */
import { fork } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { scenarioModeOf } from '../../src/content/scenarioRules';

// t386-balance.ts와 같은 봇·시드
const ALL_BOTS: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
const POL = (process.env['T392_POL'] ?? 'ignore,route,late').split(',') as readonly ('ignore' | 'route' | 'late')[]; // T392_POL=ignore면 기준선만
const NAME = { route: '길 위만', late: '할당량 후' } as const;
interface Row { day: number; i: number; pol: string; bot: string; stars: number; outcome: string; slack: number; error?: string }
const EXC = (process.env['T392_EXCUSE'] ?? 'correct') as 'none' | 'correct' | 'wrong';
const LATE = process.env['T392_LATE'] !== '0';
const ROUTE_ETA = process.env['T396_ROUTE'] === '1'; // T-396: '길 위만' 시간 점검(기본 끔)
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t392-sweep');

const args = process.argv.slice(2);
if (args[0] === '--worker') {
  const [k, of, nS] = args.slice(1, 4).map(Number) as [number, number, number];
  const days = args[4]!.split(',').map(Number);
  const TD = loadTables(join(OUT, 'data'));
  const units: [number, number][] = days.flatMap((d) => Array.from({ length: nS }, (_, i) => [d, i] as [number, number]));
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!;
    for (const pol of POL) {
      const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
      for (const bn of Object.keys(ALL_BOTS)) {
        let row: object;
        try {
          const r = runDay(c, ALL_BOTS[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, craftK: i % 12, craftPolicy: pol, lateEta: LATE, routeEta: ROUTE_ETA, ...(EXC !== 'none' ? { excuseAuto: EXC } : {}) });
          row = { day, i, pol, bot: bn, stars: r.stars, outcome: r.outcome, slack: r.slack, t: r.timeSec, by: r.caughtBy, ls: r.leaveStart, rd: r.readyAt };
        } catch (e) { row = { day, i, pol, bot: bn, error: String((e as Error).stack ?? e).slice(0, 500) }; }
        appendFileSync(join(OUT, `p-${k}.jsonl`), JSON.stringify(row) + '\n');
      }
    }
  }
  process.exit(0);
} else {
  const spec = args[0] ?? '7-64', nS = Number(args[1] ?? 30), W = Number(args[2] ?? 4);
  const want = spec.split(',').flatMap((p) => { const [a, b] = p.split('-').map(Number) as [number, number?]; return Array.from({ length: (b ?? a) - a + 1 }, (_, n) => a + n); });
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  cpSync('data', join(OUT, 'data'), { recursive: true });
  const TD = loadTables(join(OUT, 'data'));
  const skipped = want.filter((d) => scenarioModeOf(TD, d) === 'crackdown');
  const days = want.filter((d) => !skipped.includes(d));
  console.log(`일차 ${days.length}개 × 시드 ${nS} × 봇 3 × 정책 ${POL.length} = ${days.length * nS * 3 * POL.length}판`);
  const self = fileURLToPath(import.meta.url), t0 = Date.now();
  let left = W, bad = 0;
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS), days.join(',')]).on('exit', (code) => { if (code !== 0) bad++; if (--left === 0) report(); });

  function report(): void {
    const all: Row[] = readdirSync(OUT).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(OUT, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Row));
    const errors = all.filter((r) => r.error);
    const rows = all.filter((r) => !r.error);
    const key = (r: Row) => `${r.day}|${r.i}|${r.bot}`;
    const base = new Map(rows.filter((r) => r.pol === 'ignore').map((r) => [key(r), r]));
    const diff = (sel: Row[]) => {
      const pairs = sel.filter((r) => base.has(key(r))).map((r) => [base.get(key(r))!, r] as const);
      const pc = (f: (r: Row) => boolean) => (100 * (pairs.filter(([, b]) => f(b)).length - pairs.filter(([a]) => f(a)).length)) / pairs.length;
      const sa = pairs.reduce((s, [a]) => s + a.slack, 0), sb = pairs.reduce((s, [, b]) => s + b.slack, 0);
      return { n: pairs.length, s2: pc((r) => r.stars >= 2), s3: pc((r) => r.stars >= 3), caught: pc((r) => r.outcome === 'caught'), score: sa ? (100 * (sb - sa)) / sa : 0 };
    };
    type D = ReturnType<typeof diff>;
    // D-251: 길 위만 = 구간 ★3 ≤+6(7~15)/≤+4(16~64), ★2+ ≥-3, 적발 ≤0 · 일차 안전선 ★3 ≤+15
    //        할당량 후 = 구간 ★2+ ≥-8, 적발 ≤+3 · 일차 안전선 ★2+ ≥-30.  점수 ≤10%는 두 정책 일차별
    const E9 = 1e-9;
    const bandViol = (pol: string, lo: number, d: D): string[] => {
      const v: string[] = [];
      if (pol === 'route') {
        const lim = lo <= 15 ? 6 : 4;
        if (d.s3 > lim + E9) v.push(`★3 ${sg(d.s3)}(≤+${lim})`);
        if (d.s2 < -3 - E9) v.push(`★2+ ${sg(d.s2)}(≥-3)`);
        if (d.caught > E9) v.push(`적발 ${sg(d.caught)}(≤0)`);
      } else {
        if (d.s2 < -8 - E9) v.push(`★2+ ${sg(d.s2)}(≥-8)`);
        if (d.caught > 3 + E9) v.push(`적발 ${sg(d.caught)}(≤+3)`);
      }
      return v;
    };
    const dayViol = (pol: string, d: D): string[] => {
      const v: string[] = [];
      if (pol === 'route' && d.s3 > 15 + E9) v.push(`★3 ${sg(d.s3)}(≤+15)`);
      if (pol === 'late' && d.s2 < -30 - E9) v.push(`★2+ ${sg(d.s2)}(≥-30)`);
      if (d.score > 10 + E9) v.push(`점수 ${sg(d.score)}%(≤10%)`);
      return v;
    };
    const sg = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(1);
    const cells = (d: D) => `${sg(d.s2)} | ${sg(d.s3)} | ${sg(d.caught)} | ${sg(d.score)}%`;
    const table = ['| 일차 | 기준 적발% | 기준 ★2+% | 길 위 ★2+ | ★3 | 적발 | 점수 | 할당량 후 ★2+ | ★3 | 적발 | 점수 |', '|---|---|---|---|---|---|---|---|---|---|---|'];
    const bad3: string[] = [];
    for (const day of days) {
      const b0 = rows.filter((r) => r.day === day && r.pol === 'ignore');
      const c: string[] = [(100 * b0.filter((r) => r.outcome === 'caught').length / b0.length).toFixed(1), (100 * b0.filter((r) => r.stars >= 2).length / b0.length).toFixed(1)];
      for (const pol of ['route', 'late'] as const) {
        const d = diff(rows.filter((r) => r.day === day && r.pol === pol));
        c.push(cells(d));
        const v = dayViol(pol, d);
        if (v.length) bad3.push(`- ${day}일 ${NAME[pol]}: ${v.join(', ')}`);
      }
      table.push(`| ${day} | ${c.join(' | ')} |`);
    }
    const bands = ['| 구간 | 정책 | n | ★2+ | ★3 | 적발 | 점수 | 판정 |', '|---|---|---|---|---|---|---|---|'];
    for (const [tag, lo, hi] of [['7~15일', 7, 15], ['16~64일', 16, 64]] as const) for (const pol of ['route', 'late'] as const) {
      const sel = rows.filter((r) => r.pol === pol && r.day >= lo && r.day <= hi);
      if (!sel.length) continue;
      const d = diff(sel);
      bands.push(`| ${tag} | ${NAME[pol]} | ${d.n} | ${cells(d)} | ${bandViol(pol, lo, d).join(', ') || '통과'} |`);
    }
    const md = [`# T-392 스윕(추궁 ${EXC}, 할당량 후 재정의 ${LATE ? 'on' : 'off'}, 길 위 시간 점검 ${ROUTE_ETA ? 'on' : 'off'}): 일차 ${spec}, 시드 ${nS}, ${all.length}판, 오류 ${errors.length}, ${((Date.now() - t0) / 1000).toFixed(0)}초`,
      `제외(마감 챙기는 날 ${skipped.length}개): ${skipped.join(', ') || '없음'}`, '단위: 안 줍는 봇 대비 %p, 점수는 %', '', '## 구간 합계', ...bands, '', '## 일차별', ...table, '', `## 일차 위반(안전선·점수) ${bad3.length}건`, ...bad3, ''].join('\n');
    writeFileSync(join(OUT, 'sweep.md'), md);
    console.log(md);
    process.exit(errors.length || bad || all.length !== days.length * nS * 3 * POL.length ? 2 : bad3.length || bands.some((l) => l.includes('(≥') || l.includes('(≤')) ? 1 : 0);
  }
}
