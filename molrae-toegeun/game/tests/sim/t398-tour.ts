/// <reference types="node" />
/**
 * T-398 ③ 팀장 순회 회차별 실제 착석 시각(퇴근 4초 전 이후 복귀 0건?) ④ 목적지 전에 돌아섬(_back 교체) 때 복귀 전조 → 시선 순서.
 * 착석 판정: 팀장 NPC 중 id가 seatPatrolId인 것이 다시 생긴 순간(순회 끝 'seated' 이벤트는 INT-10 인사 등으로 교체되면 안 나와서 직접 봄).
 * ④ 검사 범위: 교체 순간부터 전조가 끝날 때까지(전조 동안 시선·콘 0이어야 함, 전조 길이 = cutTellMin~Max).
 * game/에서: npx esbuild tests/sim/t398-tour.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t398-tour.mjs
 *   node tests/.out/t398-tour.mjs 7-64 30 [봇=casual] > out.jsonl  (일차별 JSON 한 줄)
 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { DaySim } from '../../src/core/day';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const spec = process.argv[2] ?? '7-64', nS = Number(process.argv[3] ?? 30), bn = process.argv[4] ?? 'casual';
const days = spec.split(',').flatMap((p) => { const [a, b] = p.split('-').map(Number) as [number, number?]; return Array.from({ length: (b ?? a) - a + 1 }, (_, n) => a + n); });
const TD = loadTables('data');
const ALL: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
type Ev = { type: string; stage?: string; index?: number; id?: string };
type N = { def: { id: string }; mode: string; coneActive: boolean; pendingFacing: unknown };
type FL = { time: number; npcs: N[]; seeing: boolean[] };
let log: { d: number; e: Ev }[] = [];
let seatId = ''; let seatTimes: number[] = []; let wasSeated = true; let int10 = false;
let backs = new Map<N, { born: number; seeTicks: number; coneTicks: number; endAt: number; turnedTell: boolean }>();
const P = DaySim.prototype as unknown as { push: (e: Ev) => void; step: (dt: number) => unknown };
const op = P.push, os = P.step;
P.push = function (this: DaySim, e: Ev) {
  if (e.type === 'tour') log.push({ d: (this as unknown as { dayTime: number }).dayTime, e });
  if (e.type === 'interrupt' && e.id === 'INT-10') int10 = true;
  return op.call(this, e);
};
P.step = function (this: DaySim, dt: number) {
  const r = os.call(this, dt);
  const f = (this as unknown as { floor: FL }).floor;
  const seatedNow = f.npcs.some((n) => n.def.id === seatId);
  if (seatedNow && !wasSeated) seatTimes.push((this as unknown as { dayTime: number }).dayTime);
  wasSeated = seatedNow;
  f.npcs.forEach((n, i) => {
    if (!n.def.id.endsWith('_back')) return;
    let b = backs.get(n);
    if (!b) { b = { born: f.time, seeTicks: 0, coneTicks: 0, endAt: -1, turnedTell: false }; backs.set(n, b); }
    if (b.endAt >= 0) return;
    if (n.mode !== 'tell' && (b.turnedTell || n.mode !== 'wait')) { b.endAt = f.time; return; }
    if (n.mode === 'tell' && n.pendingFacing !== null) b.turnedTell = true;
    if (f.seeing[i]) b.seeTicks++;
    if (n.coneActive) b.coneTicks++;
  });
  return r;
};
for (const day of days) {
  const mk = () => buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const c0 = mk(); const bt = c0.bossTours?.[0];
  const o = { day, end: c0.dayPhaseSec, tours: bt?.atSec.length ?? 0, must: bt?.mustBeSeatedBeforeLeaveSec ?? null, stands: 0, seated: 0, skipped: 0, late4: 0, late4Int10: 0, afterLeave: 0, noSeat: 0, minMargin: Infinity as number, cuts: 0, cutNoTell: 0, cutSee: 0, cutCone: 0, cutTellMin: Infinity as number, cutTellMax: 0, lateSamples: [] as string[] };
  for (let i = 0; i < nS; i++) {
    log = []; backs = new Map(); seatId = bt?.seatPatrolId ?? ''; seatTimes = []; wasSeated = true; int10 = false;
    const r = runDay(mk(), ALL[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct' });
    for (const s of log.filter((x) => x.e.stage === 'stand')) {
      o.stands++;
      const t = seatTimes.find((x) => x > s.d + 1e-6);
      if (t === undefined) { if (r.leaveStart >= 0) { o.noSeat++; o.late4++; o.afterLeave++; if (int10) o.late4Int10++; } continue; }
      o.seated++;
      const m = o.end - t;
      o.minMargin = Math.min(o.minMargin, m);
      if (o.must !== null && m < o.must - 1e-6) { o.late4++; if (int10) o.late4Int10++; if (o.lateSamples.length < 3) o.lateSamples.push(`s${i}#${s.e.index} ${s.d.toFixed(1)}→${t.toFixed(1)}${int10 ? ' INT-10' : ''}`); }
      if (m <= 1e-6) o.afterLeave++;
    }
    o.skipped += log.filter((x) => x.e.stage === 'skipped').length;
    for (const b of backs.values()) {
      o.cuts++;
      if (!b.turnedTell) o.cutNoTell++;
      if (b.seeTicks > 0) o.cutSee++;
      if (b.coneTicks > 0) o.cutCone++;
      if (b.endAt >= 0) { const tl = b.endAt - b.born; o.cutTellMin = Math.min(o.cutTellMin, tl); o.cutTellMax = Math.max(o.cutTellMax, tl); }
    }
  }
  console.log(JSON.stringify(o));
}
