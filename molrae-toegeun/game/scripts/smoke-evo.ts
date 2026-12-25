/// <reference types="node" />
/**
 * T-429(REQ-053) 캐릭터 진화·조합 안내 스모크(개발자용). `npm run smoke:evo`
 * ① 겹침 위치 표 = 아트 원본 표, 필요한 그림이 모두 아틀라스에 있음  ② 켬/끔 판정 동일(콘텐츠·이벤트 열·결과 비교, 여러 날 × 시드)
 * 인자 --dump: 지금 데이터 그대로 돌린 판별 요약만 출력(다른 버전과 비교용)
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CAMERA_VIEW } from '../src/config/display';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { DaySim } from '../src/core';
import { TapBot } from '../src/dev/tapBot';

const ROOT = resolve(process.cwd());
const load = (): Record<string, any> => Object.fromEntries(readdirSync(join(ROOT, 'data')).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'))]));
let failures = 0;
const check = (name: string, ok: boolean, detail = ''): void => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); if (!ok) failures++; };

const DAYS = [1, 2, 3, 5, 7, 12, 15, 20, 21, 27, 28, 33, 40, 44, 52, 58, 64, 70];
const SEEDS = 4;
type Row = { id: string; line: string };
function run(tables: Record<string, any>): Row[] {
  const out: Row[] = [];
  for (const day of DAYS) for (let s = 0; s < SEEDS; s++) {
    const base = buildDayContent(tables as Tables, day);
    const sim = new DaySim(s ? { ...base, seed: `${base.seed}#${s}` } : base, { view: CAMERA_VIEW, craftK: s });
    // 시드마다 봇 성향도 달리해 결과가 한쪽으로 쏠리지 않게 함
    const bot = new TapBot(sim, { workBeforeMission: s % 2 ? 0.1 : 0.5 });
    const h = createHash('sha1');
    let n = 0;
    for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
      bot.beforeStep(); sim.step();
      for (const e of [...sim.drainEvents(), ...sim.drainFloorEvents()]) { h.update(JSON.stringify(e)); n++; }
      bot.afterStep(i);
      if (sim.craft && i % 30 === 0) {
        const mk = [...sim.craft.makeable()];
        if (mk.length) { const r = sim.craftTap(mk[0]!); if (r.kind === 'choose') sim.craftChoose(r.slot, r.options[0]!); }
        else { const j = sim.craft.bag.findIndex((x) => x?.k === 'item' && !x.active); if (j >= 0) sim.craftTap(j); }
      }
    }
    const r = sim.result as any;
    out.push({ id: `${day}#${s}`, line: `${r?.outcome} 별${r?.stars} 의심${r?.peakSuspicion} 업무${r?.work} 점수${r?.slackPoints} t${sim.time.toFixed(2)} 이벤트${n} ${h.digest('hex').slice(0, 12)}` });
  }
  return out;
}

const on = load();
if (process.argv.includes('--dump')) { for (const r of run(on)) console.log(r.id, r.line); process.exit(0); }

const evo = on['rules'].characters.evolution;
const art = JSON.parse(readFileSync(join(ROOT, '../art/data/t426-overlay-table.json'), 'utf8'));
const same = (a: unknown, b: unknown): boolean => { const n = (x: any): any => (Array.isArray(x) ? [...x].sort() : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, n(x[k])])) : x); return JSON.stringify(n(a)) === JSON.stringify(n(b)); };
for (const k of ['headDy', 'hideHair', 'gearShow']) check(`겹침 표 ${k} = 아트 원본`, art[k] !== undefined && same(evo.overlay[k], art[k]));

const atlasText = readdirSync(join(ROOT, 'assets/sprites')).filter((f) => f.endsWith('.json')).map((f) => readFileSync(join(ROOT, 'assets/sprites', f), 'utf8')).join('\n');
const need = new Set<string>();
for (const r of on['ranks'].ranks) {
  const e = r.look.evo;
  for (const d of ['down', 'right']) {
    for (const v of ['m', 'f']) if (e.hair > 0) need.add(evo.hairFrame.replace('{v}', v).replace('{stage}', e.hair).replace('{dir}', d));
    for (const g of [e.neck, e.hand]) if (g) need.add(evo.propFrame.replace('{id}', g).replace('{dir}', d));
  }
}
const miss = [...need].filter((n) => !atlasText.includes(`"${n}"`));
check(`진화 그림 ${need.size}개가 아틀라스에 있음`, need.size > 0 && miss.length === 0, miss.join(' '));

const off = load();
off['rules'].characters.evolution.enabled = false;
off['craft'].guide.enabled = false;
check('데이터가 켬 상태', evo.enabled === true && on['craft'].guide.enabled === true);
const diffC = DAYS.filter((d) => JSON.stringify(buildDayContent(on as Tables, d)) !== JSON.stringify(buildDayContent(off as Tables, d)));
check(`켬/끔 판 콘텐츠 동일(${DAYS.length}일)`, diffC.length === 0, diffC.join(','));
const a = run(on), b = run(off);
const diff = a.filter((x, i) => x.line !== b[i]!.line);
check(`켬/끔 결과·별·이벤트 열 동일(${a.length}판)`, diff.length === 0, diff.slice(0, 4).map((x) => x.id).join(' '));
const kinds: Record<string, number> = {};
for (const x of a) { const k = x.line.split(' ').slice(0, 2).join(' '); kinds[k] = (kinds[k] ?? 0) + 1; }
console.log('  결과 분포', JSON.stringify(kinds));
console.log(failures ? `실패 ${failures}` : '모두 통과');
process.exit(failures ? 1 : 0);
