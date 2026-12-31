/// <reference types="node" />
/**
 * T-407 QA(REQ-050): 마감 챙기는 날 A 막판 스퍼트·B 본부장 점검·C 팀 분위기 재측정(사양 manager-fun-spec §9·§10-3).
 * 데이터는 건드리지 않고 하니스 안에서만 crackdown.finale/inspection/mood enabled를 켬(smoke ⑥과 같은 방식).
 * 봇 3종(판 RNG 미사용, 결정론):
 *  - deadline(마감 봇): 기존 CrackdownBot 'active'와 같은 추격 + 점검 전조~퇴장 동안 손 뗌(말걸기 중 '네네' 1회)
 *  - idle(자리 고정 봇): 아무것도 안 함
 *  - rough(대충 봇): 판의 50%(시드 번호 홀수)는 점검을 무시하고 계속 추격, 나머지는 마감 봇과 같음
 * 실행(스냅샷 폴더 = game/ 사본에서):
 *   npx esbuild tests/sim/t407-crack.ts --bundle --platform=node --format=esm --log-level=warning --outfile=<out>.mjs
 *   node <out>.mjs <구성 off,A,B,C,ABC> <시드 수> <봇 deadline,idle,rough> > rows.jsonl
 *   node <out>.mjs --off-fp <시드 수> > fp.txt        (끔 상태 원래 봇 지문: T-406 이전 스냅샷과 비교용)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Tables } from '../../src/content/buildDay';
import { buildDayContent } from '../../src/content/buildDay';
import { buildCrackdown, crackdownDays } from '../../src/content/scenarioRules';
import { CAMERA_VIEW } from '../../src/config/display';
import { CrackdownSim, type CrackEvent, type CrackMemberRt } from '../../src/core/scenario/crackdown';
import { runCrackdown } from '../../src/dev/crackdownRun';
import { tileCenter, tileOf } from '../../src/core/grid';
import { findPath } from '../../src/core/pathfinding';
import { canSee, type Dir } from '../../src/core/vision';

const T: Record<string, unknown> = {};
for (const f of readdirSync('data')) if (f.endsWith('.json')) T[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join('data', f), 'utf8'));
const BASE = T as Tables;
const DAYS = [...crackdownDays(BASE, 28, 64, true), 65, 67];

const args = process.argv.slice(2);
if (args[0] === '--off-fp') {
  const n = Number(args[1] ?? 12);
  for (const d of DAYS) for (let i = 0; i < n; i++) for (const policy of ['active', 'idle'] as const) {
    const r = runCrackdown(BASE, d, { policy, seed: `qa407-${d}-${i}`, playerVariant: 'm' });
    const ev = r.events.map((e) => JSON.stringify(e)).join('|');
    console.log(`${d}/${i}/${policy}\t${r.sim.fingerprint()}\t${ev.length}:${hash(ev)}`);
  }
  process.exit(0);
}

const CFG: Record<string, string[]> = { off: [], A: ['finale'], B: ['inspection'], C: ['mood'], AB: ['finale', 'inspection'], AC: ['finale', 'mood'], BC: ['inspection', 'mood'], ABC: ['finale', 'inspection', 'mood'] };
const withOn = (keys: readonly string[]): Tables => {
  const sc = JSON.parse(JSON.stringify(T['scenario']));
  for (const k of keys) sc.crackdown[k].enabled = true;
  // what-if: T407_PATCH = crackdown에 깊은 병합할 JSON(데이터 파일은 그대로)
  const merge = (a: any, b: any) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v); else a[k] = v; } };
  if (process.env['T407_PATCH']) merge(sc.crackdown, JSON.parse(process.env['T407_PATCH']));
  return { ...BASE, scenario: sc } as Tables;
};

type Pol = 'deadline' | 'idle' | 'rough' | 'roughWalk' | 'active0';
const PRIO: Readonly<Record<string, number>> = { out: 0, stay: 1, tell: 2 };
const ON_FLOOR = new Set(['tell', 'in', 'lookTell', 'look', 'out', 'gone']);

/** CrackdownBot('active') 복사 + 점검 대응. active0 = 원래 봇 그대로(점검 무시) */
class Bot {
  private i = 0;
  private dir: Dir | null = null;
  private nodAt = -1;
  constructor(private readonly sim: CrackdownSim, readonly pol: Pol, readonly ignoreInsp: boolean) {}
  private set(d: Dir | null): void { if (d !== this.dir) { this.dir = d; this.sim.setPad(d); } }
  beforeStep(): void {
    const sim = this.sim;
    if (this.pol === 'idle' || sim.phase !== 'day') return;
    const s = sim.ins;
    if (s && s.talk > 0 && this.pol !== 'active0') {
      // 말걸기: 0.3초 뒤 '네네' 1회
      if (this.nodAt < 0) this.nodAt = sim.dayTime + 0.3;
      else if (sim.dayTime >= this.nodAt && !s.nodded) sim.pressAction();
    }
    if (this.i++ % 6 !== 0) return;
    if (s && !this.ignoreInsp && this.pol !== 'active0' && ON_FLOOR.has(s.st)) { this.set(null); return; }
    const eye = sim.eye;
    const acting = sim.members.filter((m) => m.state === 'out' || (m.state === 'stay' && !!m.act));
    const r = sim.content.def.cough.radiusTiles;
    if (acting.filter((m) => Math.hypot(m.x - eye.x, m.y - eye.y) <= r).length >= 2 && !(s && s.talk > 0)) sim.pressAction();
    const cands = sim.members.filter((m): m is CrackMemberRt => m.state in PRIO);
    cands.sort((a, b) => PRIO[a.state]! - PRIO[b.state]! || Math.hypot(a.x - eye.x, a.y - eye.y) - Math.hypot(b.x - eye.x, b.y - eye.y));
    const tg = cands[0];
    if (!tg) {
      const st = sim.content.playerStart, pt = tileOf(eye);
      if (pt.x === st.x && pt.y === st.y) { this.set(null); return; }
      const p = findPath(sim.map, pt, st, (x, y) => !sim.player.canEnter(x, y));
      this.set(p && p[0] ? dirTo(pt, p[0]) : null);
      return;
    }
    // roughWalk(무시판): 점검 중에도 멈추지 않고 대상 쪽으로 계속 걸음(콘 안 이동 상한 근사)
    const walkOn = this.pol === 'roughWalk' && this.ignoreInsp && !!s && ON_FLOOR.has(s.st);
    if (canSee(sim.map, eye, sim.facing, sim.cone, { x: tg.x, y: tg.y }) && !walkOn) { this.set(null); return; }
    const pt = tileOf(eye), mt = tileOf(tg);
    if (Math.hypot(tg.x - eye.x, tg.y - eye.y) <= sim.cone.range - 1 && !walkOn) {
      const dx = tg.x - eye.x, dy = tg.y - eye.y;
      this.set(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      return;
    }
    const p = findPath(sim.map, pt, mt, (x, y) => !(x === mt.x && y === mt.y) && !sim.player.canEnter(x, y));
    this.set(p && p[0] ? dirTo(pt, p[0]) : null);
  }
}
function dirTo(a: { x: number; y: number }, b: { x: number; y: number }): Dir {
  return b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up';
}
function hash(s: string): string { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }

function run(TT: Tables, d: number, pol: Pol, seed: string, variant: 'm' | 'f', ignoreInsp: boolean) {
  const warn: string[] = [];
  const c = buildDayContent(TT, d, warn, { playerVariant: variant });
  const cc = buildCrackdown(TT, c, warn, seed);
  if (!cc) throw new Error(`${d}: ${warn.join('/')}`);
  const sim = new CrackdownSim(cc, { view: CAMERA_VIEW });
  const bot = new Bot(sim, pol, ignoreInsp);
  const events: CrackEvent[] = [];
  // 점검 범위 계측
  const cov = { seatsSeenMax: 0, seatsSeenAny: new Set<number>(), playerInConeTicks: 0, minDistAnchor: 99, onScreenAtEnter: null as boolean | null, onScreenTicks: 0, floorTicks: 0, inspPos: [] as string[], doorDistAnchor: null as number | null, pathLen: 0, fullLen: 0 };
  let prevSt = 'wait';
  for (let k = 0; k < 60 * 200 && sim.phase !== 'ended'; k++) {
    bot.beforeStep();
    sim.step();
    const evs = sim.drainEvents();
    events.push(...evs);
    const s = sim.ins;
    if (s) {
      const I = sim.content.insp!;
      if (prevSt === 'tell' && s.st !== 'tell') {
        cov.onScreenAtEnter = s.on;
        cov.doorDistAnchor = Math.hypot(s.x - (I.anchor.x + 0.5), s.y - (I.anchor.y + 0.5));
        cov.pathLen = s.path.length;
        cov.fullLen = (findPath(sim.map, sim.content.lobby, I.anchor) ?? []).length;
      }
      if (s.st === 'in' || s.st === 'lookTell' || s.st === 'look' || s.st === 'out') {
        cov.floorTicks++;
        if (s.on) cov.onScreenTicks++;
        cov.minDistAnchor = Math.min(cov.minDistAnchor, Math.hypot(s.x - (I.anchor.x + 0.5), s.y - (I.anchor.y + 0.5)));
        if (s.cone) {
          let n = 0;
          sim.members.forEach((m, j) => { const ctr = tileCenter(m.seat); if (canSee(sim.map, s, s.facing, I.cone, ctr)) { n++; cov.seatsSeenAny.add(j); } });
          cov.seatsSeenMax = Math.max(cov.seatsSeenMax, n);
          if (canSee(sim.map, s, s.facing, I.cone, sim.eye)) cov.playerInConeTicks++;
        }
      }
      prevSt = s.st;
    }
  }
  return { sim, events, cov };
}

const cfgs = (args[0] ?? 'off,A,B,C,ABC').split(',');
const N = Number(args[1] ?? 12);
const pols = (args[2] ?? 'deadline,idle,rough').split(',') as Pol[];
const gender = process.env['T407_GENDER'] === '1';
for (const cfg of cfgs) {
  const TT = withOn(CFG[cfg]!);
  for (const d of DAYS) for (let i = 0; i < N; i++) for (const pol of pols) {
    const seed = `qa407-${d}-${i}`;
    const ignore = (pol === 'rough' || pol === 'roughWalk') && i % 2 === 1;
    const { sim, events, cov } = run(TT, d, pol, seed, 'm', ignore);
    const res = sim.result!, f = sim.fairness, u = f.fun;
    const D = sim.content.dayPhaseSec, intro = sim.content.introSec;
    const tells = events.filter((e) => e.type === 'tell') as Extract<CrackEvent, { type: 'tell' }>[];
    const finT = events.find((e) => e.type === 'finale')?.t ?? null;
    // 막판 전조 시작 간격(짝꿍 동시 전조 제외) — 코드 카운터와 독립 측정
    const buddyT = new Set(events.filter((e) => e.type === 'buddy' && e.stage === 'tell').map((e) => e.t.toFixed(4)));
    let gapFin = 0, gapAll = 0;
    for (let j = 1; j < tells.length; j++) {
      const a = tells[j - 1]!, b = tells[j]!;
      if (b.t - a.t < 0.8 - 1e-6 && !(buddyT.has(b.t.toFixed(4)) && Math.abs(b.t - a.t) < 1e-9)) { gapAll++; if (finT !== null && a.t >= finT) gapFin++; }
    }
    const lateEv = events.filter((e) => e.t > intro + D + 1e-6).length;
    const row: Record<string, unknown> = {
      cfg, d, i, pol, ign: ignore, rank: (sim.content as any).rankId ?? null, n: sim.members.length,
      s2t: (sim.content.def.stars as any).s2NeedWork, s3t: (sim.content.def.stars as any).s3NeedWork, atSeat: res.allAtSeat, stars: res.stars, work: +res.work.toFixed(4), caught: res.caught, coughs: res.coughs, allT: res.allTogether, score: res.score,
      tells: tells.length, finActs: u?.finaleActs ?? 0, actsPlan: f.actsPlanned, mood: res.stats?.moodId ?? null, traits: res.stats?.traits ?? null,
      talks: res.stats?.inspTalks ?? 0, inspStart: res.stats?.inspStartSec ?? null, inspExit: res.stats?.inspExitSec ?? null,
      brink: events.filter((e) => e.type === 'inspGauge').length, rush: events.filter((e) => e.type === 'rush').length, tellCancel: events.filter((e) => e.type === 'tellCancel').length,
      buddyTell: events.filter((e) => e.type === 'buddy' && e.stage === 'tell').length, buddyRevert: events.filter((e) => e.type === 'buddy' && e.stage === 'revert').length,
      buddyCaught: events.filter((e) => e.type === 'buddy' && e.stage === 'caught').length,
      fairOk: (f.tellMinSec === null || f.tellMinSec >= 0.4 - 1e-6) && f.tellViolations === 0 && f.offscreenGainTicks === 0 && f.stoppedGainTicks === 0 && f.startedWhileSeen === 0 && f.fakeConsecutiveSameMember === 0 && f.fakesPlanned <= Math.floor(0.35 * f.actsPlanned + 1e-9),
      fair: f, gapFin, gapAll, lateEv, clockEnd: Math.round(res.clockMin),
      cov: { ...cov, seatsSeenAny: cov.seatsSeenAny.size, inspPos: undefined, floorSec: +(cov.floorTicks * sim.content.fixedStepSec).toFixed(2), onScreenSec: +(cov.onScreenTicks * sim.content.fixedStepSec).toFixed(2), playerSeenSec: +(cov.playerInConeTicks * sim.content.fixedStepSec).toFixed(2) },
    };
    if (gender && i < 6) {
      const fv = run(TT, d, pol, seed, 'f', ignore);
      row['gDiff'] = fv.sim.fingerprint() !== sim.fingerprint();
      const again = run(TT, d, pol, seed, 'm', ignore);
      row['detDiff'] = again.sim.fingerprint() !== sim.fingerprint();
    }
    console.log(JSON.stringify(row));
  }
}
