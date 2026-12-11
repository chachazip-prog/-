/// <reference types="node" />
/**
 * T-271 오늘의 변형(②감사 + ⑤상사 성격) 스모크(개발자용, QA 정식 테스트 아님). `npm run smoke:live`
 * `npm run smoke`에는 넣지 않았다(플래그 꺼짐 회귀 비교용 smoke 출력이 그대로 유지되도록).
 * ① 플래그 꺼짐 = 변형 없음 ② 각 변형·최악 조합에서 공정성 클램프(전조 ≥ 0.4초·원래 이상, 페이크 ≤ min(cap, 0.35), 연속 보기 ≤ cap, 보기 시간 범위)
 * ③ 맵·미션 불변(같은 일차 = 같은 층) ④ 1~5일·대표님 날 미적용 ⑤ 사원 순회 불변 ⑥ 결정성
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { PadBot } from '../src/dev/padBot';
import { DaySim } from '../src/core';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { createLevelProvider } from '../src/content/levelProvider';
import { clampTellRange, liveDailyConfig, lookEnvelope, parseDailyIds, resolveDaily, type DailyVariant } from '../src/live/daily';
import type { DayContent } from '../src/core/day/types';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) {
    try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); }
  }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

type O = Record<string, unknown>;
const live = tables['live'] as O;
const dvRaw = live['dailyVariants'] as O;
const onTables: Tables = {
  ...tables, social: { ...(tables['social'] as O), enabled: true },
  live: { ...live, enabled: true, dailyVariants: { ...dvRaw, enabled: true, audit: { ...(dvRaw['audit'] as O), enabled: true }, bossMood: { ...(dvRaw['bossMood'] as O), enabled: true } } },
};
const today = '2027-01-15';

// ── ① 플래그 꺼짐
{
  const off = liveDailyConfig(tables, true);
  check('데이터 기본(live.enabled false) → 꺼짐', !off.on && resolveDaily(off, { date: today, audit: 'audit_week', bossMood: 'suspicious' }) === null);
  check('서버 꺼짐(cloudOn false) → 꺼짐', !liveDailyConfig(onTables, false).on);
  const on = liveDailyConfig(onTables, true);
  check('모든 플래그 켬 → 켜짐', on.on && on.auditOn && on.moodOn && on.auditVariants.length === 3 && on.moodPool.length === 7);
  check('모르는 id = none(둘 다 모르면 null)', resolveDaily(on, { date: today, audit: 'zzz', bossMood: 'yyy' }) === null);
  check('평소 날 + 평소 팀장님 = 수치 영향 없음', resolveDaily(on, { date: today, audit: 'none', bossMood: 'plain' })?.neutral === true);
  check('daily 모양 검사', parseDailyIds({ date: today, audit: 'none', bossMood: 'plain' }) !== null && parseDailyIds({ date: '2027/1/1', audit: 'none', bossMood: 'plain' }) === null && parseDailyIds({ date: today, audit: 'DROP;', bossMood: 'x' }) === null);
  const killed = liveDailyConfig({ ...onTables, live: { ...(onTables['live'] as O), dailyVariants: { ...((onTables['live'] as O)['dailyVariants'] as O), enabled: false } } }, true);
  check('킬 스위치 live.dailyVariants.enabled false → 꺼짐', !killed.on);
  // 합산 자름: idle 0.95 × 1.1 = 1.045, 길게 보기 +1+1 → 1, 순회 +1+1 → 1
  const combo = resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'stretching' })!;
  check('합산 자름(길게 보기 ±1, idle 0.9~1.15)', combo.ops.longLookExtra === 1 && combo.ops.idleMul === 1.045, JSON.stringify(combo.ops));
  const both = resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'meetings' })!;
  check('합산 자름(순회 ≤ 1)', both.ops.roamingExtra === 1);
  check('전조 클램프 함수: 줄이기 불가·최소 0.4', JSON.stringify(clampTellRange([0.3, 0.5], -0.2, 0.4)) === '[0.4,0.5]' && JSON.stringify(clampTellRange([0.6, 0.8], 0.1, 0.4)) === '[0.7,0.9]');
}

// ── ②~⑥ 콘텐츠
const on = liveDailyConfig(onTables, true);
const variants: { name: string; dv: DailyVariant }[] = [];
for (const a of on.auditVariants) if (a.id !== 'none') variants.push({ name: a.id, dv: resolveDaily(on, { date: today, audit: a.id, bossMood: 'none' })! });
for (const m of on.moodPool) variants.push({ name: m.id, dv: resolveDaily(on, { date: today, audit: 'none', bossMood: m.id })! });
variants.push({ name: 'audit_week+stretching', dv: resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'stretching' })! });
variants.push({ name: 'audit_week+meetings', dv: resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'meetings' })! });
variants.push({ name: 'on_time_campaign+coughing', dv: resolveDaily(on, { date: today, audit: 'on_time_campaign', bossMood: 'coughing' })! });

const rules = tables['rules'] as O;
const tellMin = ((rules['tell'] as O)['minSec'] as number) ?? 0.4;
const fakeAbs = ((rules['fake'] as O)['absoluteCapProb'] as number) ?? 1;
const tlRaw = ((tables['bosses'] as O)['bosses'] as O[]).find((b) => b['id'] === 'team_lead')!;
const env = lookEnvelope(tlRaw)!;
const provider = createLevelProvider({ generate: true });
const build = (day: number, dv: DailyVariant | null): DayContent => buildDayContent(onTables, day, [], { levelProvider: provider, missionsV3: true, ...(dv ? { dailyVariant: dv } : {}) });
const tl = (c: DayContent) => Object.values(c.patrols).filter((p) => p.actorId === 'team_lead' && p.seated);
/** 맵(행·범례·시작·출구)·미션·시드. floor.level.npcs(인물 수치)는 변형 대상이라 뺌 */
const mapSig = (c: DayContent) => JSON.stringify([c.layout?.mapId, c.floor.level.rows, c.floor.level.legend, c.floor.level.playerStart, c.floor.level.exitZone, c.missions, c.seed, c.dayPhaseSec]);

const days = [1, 3, 5, 6, 8, 10, 12, 15, 16, 20, 24, 28, 30, 35, 40];
let tellBad = 0, fakeBad = 0, dlBad = 0, lookBad = 0, mapBad = 0, earlyBad = 0, ceoBad = 0, staffRoamBad = 0, applied = 0, minTell = Infinity;
const detail: string[] = [];
for (const day of days) {
  const base = build(day, null);
  const baseTl = tl(base);
  for (const { name, dv } of variants) {
    const c = build(day, dv);
    const same = JSON.stringify(c) === JSON.stringify(base);
    if (mapSig(c) !== mapSig(base)) {
      mapBad++;
      detail.push(`맵/미션 ${day} ${name}`);
    }
    if (day < dv.appliesFromDay) { if (!same) { earlyBad++; detail.push(`초반 ${day} ${name}`); } continue; }
    if (base.ceoVisit) { if (!same) { ceoBad++; detail.push(`대표님 날 ${day} ${name}`); } continue; }
    if (!same) applied++;
    if (c.rankId === 'staff' && (c.bossTours?.[0]?.atSec.length ?? 0) !== (base.bossTours?.[0]?.atSec.length ?? 0)) { staffRoamBad++; detail.push(`사원 순회 ${day} ${name}`); }
    for (const [i, p] of tl(c).entries()) {
      const b = baseTl[i]!;
      const tr = p.tellSecRange, btr = b.tellSecRange;
      if (tr) {
        minTell = Math.min(minTell, tr[0]);
        if (tr[0] < tellMin || (btr && (tr[0] < btr[0] || tr[1] < btr[1]))) { tellBad++; detail.push(`전조 ${day} ${name} ${JSON.stringify(tr)}`); }
      }
      if (p.fake && p.fake.chance > Math.min(p.fake.capChance, fakeAbs) + 1e-9) { fakeBad++; detail.push(`페이크 ${day} ${name} ${p.fake.chance}`); }
      if (p.doubleLook && p.doubleLook.chance > p.doubleLook.capChance + 1e-9) { dlBad++; detail.push(`연속 ${day} ${name}`); }
      const lr = p.lookSecRange;
      if (lr && (lr[0] < env[0] - 1e-9 || lr[1] > env[1] + 1e-9)) { lookBad++; detail.push(`보기 ${day} ${name} ${JSON.stringify(lr)}`); }
    }
  }
}
check('전조 ≥ 0.4초이고 원래보다 짧지 않음(전 변형·전 일차)', tellBad === 0 && minTell >= tellMin, `최소 ${minTell}`);
check('페이크 ≤ min(capChance, 0.35)', fakeBad === 0);
check('연속 보기 ≤ capChance', dlBad === 0);
check(`보기 시간 직급 범위 안 [${env.join(', ')}]`, lookBad === 0);
check('맵·미션·시드 불변(floorKey 같음)', mapBad === 0);
check('1~5일 미적용', earlyBad === 0);
check('대표님 날 미적용', ceoBad === 0);
check('사원 순회 +1 없음(roamingExtra excludeRanks)', staffRoamBad === 0);
check('6일차 이상에서 실제로 적용됨', applied > 0, `${applied}건`);
if (detail.length) console.log(detail.slice(0, 20).join('\n'));

// 순회 +1: 대리 이후에 실제로 회차가 늘어나는지(가능한 날), 길게 보기 횟수
{
  const meet = variants.find((v) => v.name === 'meetings')!.dv;
  let more = 0, checked = 0;
  for (const day of [16, 20, 24, 35, 40]) {
    const b = build(day, null), c = build(day, meet);
    if (b.ceoVisit || b.rankId === 'staff') continue;
    checked++;
    if ((c.bossTours?.[0]?.atSec.length ?? 0) >= (b.bossTours?.[0]?.atSec.length ?? 0)) more++;
  }
  check('회의 많은 팀장님: 대리 이후 순회 회차 줄지 않음', checked > 0 && more === checked, `${more}/${checked}`);
  const sw = variants.find((v) => v.name === 'stretching')!.dv, cp = variants.find((v) => v.name === 'on_time_campaign')!.dv;
  const d = 10, b = build(d, null);
  const n0 = b.v5?.longLook?.atSec.length ?? 0;
  check('길게 보기 +1 / −1', (build(d, sw).v5?.longLook?.atSec.length ?? 0) === n0 + 1 && (build(d, cp).v5?.longLook?.atSec.length ?? 0) === Math.max(0, n0 - 1), `기본 ${n0}`);
}

// 결정성: 같은 변형·같은 시드 = 같은 결과
{
  const dv = variants.find((v) => v.name === 'audit_week+stretching')!.dv;
  const run = () => {
    const c = build(12, dv);
    const sim = new DaySim(c, { view: CAMERA_VIEW }, '12-live');
    const bot = new PadBot(sim, { workBeforeMission: 0.5 });
    for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) { bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(i); }
    return JSON.stringify(sim.result);
  };
  const a = run();
  check('변형 판 결정성(12일차)', a === run() && a !== 'null', a.slice(0, 80));
}

console.log(failures === 0 ? '\n[smoke-live] 전부 통과' : `\n[smoke-live] 실패 ${failures}건`);
if (failures) process.exit(1);
