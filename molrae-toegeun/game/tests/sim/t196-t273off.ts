/// <reference types="node" />
/** T-273 추가: 플래그 꺼짐 판 서명·결과 동일 / 1~5일 미적용. QA_LIVE=1 bash tests/run-t196.sh t273off [시드=20] */
import { BOTS, loadTables, runDay } from '../lib/t193';
import { fnv } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { liveDailyConfig, resolveDaily } from '../../src/live/daily';
const nS = Number(process.argv[2] ?? 20);
const T = loadTables('data') as Record<string, any>;
const lv = T['live'], dv = lv.dailyVariants;
const on = { ...T, social: { ...T['social'], enabled: true }, live: { ...lv, enabled: true, dailyVariants: { ...dv, enabled: true, audit: { ...dv.audit, enabled: true }, bossMood: { ...dv.bossMood, enabled: true } } } };
const ids = { date: '2026-12-11', audit: 'audit_week', bossMood: 'stretching' };
const mk = (day: number, v: any) => buildDayContent(T as any, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', ...(v ? { dailyVariant: v } : {}) });
const sigOf = (c: any, seed: string) => { const r = runDay(c, BOTS['disguise']!, seed, { maxSec: 260 }); return fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause])); };
const variants: Record<string, any> = {
  'live꺼짐(기본 데이터, cloud on)': resolveDaily(liveDailyConfig(T, true), ids),
  'dailyVariants만 꺼짐': resolveDaily(liveDailyConfig({ ...on, live: { ...on.live, dailyVariants: { ...on.live.dailyVariants, enabled: false } } }, true), ids),
  'cloud 꺼짐(켠 테이블)': resolveDaily(liveDailyConfig(on, false), ids),
  'social 꺼짐': resolveDaily(liveDailyConfig({ ...on, social: { enabled: false } }, true), ids),
  'audit·bossMood 개별 꺼짐': resolveDaily(liveDailyConfig({ ...on, live: { ...on.live, dailyVariants: { ...on.live.dailyVariants, audit: { ...on.live.dailyVariants.audit, enabled: false }, bossMood: { ...on.live.dailyVariants.bossMood, enabled: false } } } }, true), ids),
};
console.log('resolveDaily 결과(null이어야 함):', Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, v === null])));
// 꺼짐: 판 서명·결과
let n = 0, bad = 0;
for (const day of [6, 9, 12, 16, 20, 25, 30]) { const base = mk(day, null); for (const [name, v] of Object.entries(variants)) {
  const c = mk(day, v); const same = JSON.stringify(c) === JSON.stringify(base);
  for (let i = 0; i < nS; i++) { const s = `qa168-${day}-${i}`; n++; if (!same || sigOf(c, s) !== sigOf(base, s)) { bad++; if (bad < 4) console.log('불일치', name, day, s, same); } } } }
console.log(`꺼짐 판 ${n}판 중 서명 불일치 ${bad}`);
// 1~5일 미적용(켠 상태)
const wv = resolveDaily(liveDailyConfig(on, true), ids)!;
let n2 = 0, bad2 = 0, diffContent = 0;
for (let day = 1; day <= 5; day++) { const base = mk(day, null), c = mk(day, wv); if (JSON.stringify(c) !== JSON.stringify(base)) diffContent++;
  for (let i = 0; i < nS; i++) { const s = `qa168-${day}-${i}`; n2++; if (sigOf(c, s) !== sigOf(base, s)) bad2++; } }
console.log(`1~5일(변형 켬) ${n2}판 중 서명 불일치 ${bad2}, 콘텐츠 다른 일차 ${diffContent}/5`);
// 대표님 날 콘텐츠
let ceoDays: number[] = [], ceoDiff: number[] = [], sixPlus = 0, sixDiff = 0;
for (let day = 6; day <= 40; day++) { const base = mk(day, null), c = mk(day, wv); const isCeo = !!(base as any).ceoVisit; const d = JSON.stringify(c) !== JSON.stringify(base);
  if (isCeo) { ceoDays.push(day); if (d) ceoDiff.push(day); } else { sixPlus++; if (d) sixDiff++; } }
console.log('대표님 날(6~40일)', ceoDays.join(','), '/ 변형 켰을 때 콘텐츠가 달라진 대표님 날', ceoDiff.join(',') || '없음', `/ 일반 날 ${sixPlus}일 중 달라진 날 ${sixDiff}`);
