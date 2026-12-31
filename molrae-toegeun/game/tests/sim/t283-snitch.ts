/// <reference types="node" />
/**
 * T-283 ③친구 고자질 동료(T-282) 공정성 QA. 사양 design/server-tension-spec.md §4-3 🧪.
 *   QA_LIVE=1 bash tests/run-t196.sh t283 [시드=40] [워커=4] [첫날=6] [끝날=30]
 * 1단계(기준): 일차마다 위장·대충 봇을 기본 자리 동료로 돌리고, 칼퇴(★2 이상) 판의 위치 표본을 GhostRecorder(게임과 같은 기록기)로 부호화.
 * 2단계(친구): 같은 일차·같은 층의 다른 시드 칼퇴 경로를 친구 경로로 snitchRouteFor → withSnitchRoute(GameScene과 같은 조립)로 다시 돌림.
 * 매 스텝 관찰(lib/t283 onStep): 고자질 전조·추격·무마, 친구 동료 콘·시선 상태, 들른 칸(걸어서 잰 자리 거리·출구 단절·팀장 자리), 이동 속도·벽,
 * 자리 비움 합·퇴근 4초 전 복귀, 추격 출발 위치·종료 뒤 복귀, 동료 수(INT-04 겹침), 결정성(같은 시드 재실행 서명).
 * 원자료 tests/.out/t196/t283-*.jsonl, 집계 python3 -I tests/sim/t283-snitch.py tests/.out/t196
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t283';
import { fnv, isCeoDay } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { type DaySim, type DayEvent, type PatrolNpc } from '../../src/core';
import { SNITCH_FRIEND_PATROL, withSnitchRoute } from '../../src/core/day/daySim';
import type { DayContent } from '../../src/core/day/types';
import { snitchConfig, snitchFloorOf, snitchRouteFor, type SnitchFloor } from '../../src/live/snitch';
import { socialConfig } from '../../src/social/config';
import { GhostRecorder, toBase64 } from '../../src/social/ghostPath';

type O = Record<string, unknown>;
const BOT = { disguise: BOTS['disguise']!, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');

// ── 독립 구현: 4방향 BFS 걸음 거리(막은 칸 옵션)
function bfs(F: SnitchFloor, sx: number, sy: number, blocked = -1): Int32Array {
  const W = F.map.width, H = F.map.height, d = new Int32Array(W * H).fill(-1), q: number[] = [];
  const s = sy * W + sx; if (s === blocked) return d; d[s] = 0; q.push(s);
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!, x = c % W, y = (c - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx; if (d[n] !== -1 || n === blocked || F.map.walkable[n] !== 1) continue; d[n] = d[c]! + 1; q.push(n);
    }
  }
  return d;
}

interface FloorQa { F: SnitchFloor; seatD: Int32Array; leadD: Int32Array[]; chokeMemo: Map<number, boolean> }
function floorQa(c: DayContent): FloorQa {
  const F = snitchFloorOf(c);
  return { F, seatD: bfs(F, F.seat.x, F.seat.y), leadD: F.leadSeats.map((s) => bfs(F, s.x, s.y)), chokeMemo: new Map() };
}
/** 칸 (x,y) 또는 체비쇼프 1칸 이웃 하나를 막으면 자리→출구가 끊기는가(독립 구현) */
function chokeNear(Q: FloorQa, x: number, y: number): boolean {
  const W = Q.F.map.width, H = Q.F.map.height;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const k = ny * W + nx; if (Q.F.map.walkable[k] !== 1) continue;
    let v = Q.chokeMemo.get(k);
    if (v === undefined) { const d = bfs(Q.F, Q.F.seat.x, Q.F.seat.y, k); v = !Q.F.exitIdx.some((i) => d[i]! >= 0); Q.chokeMemo.set(k, v); }
    if (v) return true;
  }
  return false;
}

interface Obs {
  tells: number; runs: number; friendTells: number; friendRuns: number; tellOffscreen: number; rep: Record<string, number>;
  coneViol: number; seeViol: number; lookNoTell: number; friendLooks: number; friendSeeTicks: number;
  stopTiles: string[]; nearSeatStops: number; chokeStops: number; nearLeadStops: number; maxStayAtStop: number;
  speedViol: number; wallViol: number; awaySec: number; notHomeAtDeadline: number; notHomeAtLeave: number; lateSec: number;
  chaseStartDist: number[]; friendAfterRun: number; returnedAfterReport: number; reportEnds: number; maxSnitches: number;
  int04: number; int04WhileAway: number; int04MaxSnitches: number; runGaps: number[]; runsByCap: number;
  friendCaughtBy: number; scriptedReports: number; scriptedFromFriend: number; scriptedFriendAway: number; scriptedOffscreen: number;
}
const newObs = (): Obs => ({ tells: 0, runs: 0, friendTells: 0, friendRuns: 0, tellOffscreen: 0, rep: {}, coneViol: 0, seeViol: 0, lookNoTell: 0, friendLooks: 0, friendSeeTicks: 0,
  stopTiles: [], nearSeatStops: 0, chokeStops: 0, nearLeadStops: 0, maxStayAtStop: 0, speedViol: 0, wallViol: 0, awaySec: 0, notHomeAtDeadline: 0, notHomeAtLeave: 0, lateSec: 0,
  chaseStartDist: [], friendAfterRun: 0, returnedAfterReport: 0, reportEnds: 0, maxSnitches: 0, int04: 0, int04WhileAway: 0, int04MaxSnitches: 0, runGaps: [], runsByCap: 0, friendCaughtBy: 0, scriptedReports: 0, scriptedFromFriend: 0, scriptedFriendAway: 0, scriptedOffscreen: 0 });

function observer(c: DayContent, Q: FloorQa | null, rec: GhostRecorder | null, o: Obs) {
  const H = c.floor.rules.fixedStepSec;
  const home = Q?.F.snitchSeat ?? null;
  const W = Q?.F.map.width ?? 0;
  let prevMode = new WeakMap<PatrolNpc, string>();
  let prevPos: { x: number; y: number } | null = null;
  let prevNpc: PatrolNpc | null = null;
  let stay = 0, stayKey = -1;
  let deadlineChecked = false, anyRun = false, lastRunAt = -Infinity, int04Away = false, int04Until = -1;
  let reportEndedAt = -1;
  const isFriend = (n: PatrolNpc) => n.def.patrolId === SNITCH_FRIEND_PATROL;
  const repPid = c.interrupts.find((i) => i.category === 'report_run')?.effect['patrolId'];
  return (sim: DaySim, dayEv: DayEvent[]): void => {
    const f = sim.floor;
    if (rec && (sim.phase === 'day' || sim.phase === 'leave')) rec.feed(sim.time, f.player.x, f.player.y, 'walk');
    const sns = f.npcs.filter((n) => n.def.actorId === 'snitch');
    o.maxSnitches = Math.max(o.maxSnitches, sns.length);
    if (int04Until >= f.time) o.int04MaxSnitches = Math.max(o.int04MaxSnitches, sns.length);
    const fr = f.npcs.find(isFriend) ?? null;
    for (const e of dayEv) {
      if (e.type === 'tattle' && e.stage === 'tell') {
        o.tells++; const sn = f.findNpc((n) => n.def.id === e.npc);
        if (sn && isFriend(sn)) o.friendTells++;
        if (!sn || !f.isOnScreen(sn)) o.tellOffscreen++;
      }
      if (e.type === 'tattle' && e.stage === 'run') {
        o.runs++; anyRun = true;
        if (prevNpc && isFriend(prevNpc)) o.friendRuns++;
        if (lastRunAt > -Infinity) o.runGaps.push(f.time - lastRunAt);
        lastRunAt = f.time;
      }
      if (e.type === 'report') {
        o.rep[e.result] = (o.rep[e.result] ?? 0) + 1;
        if (e.result === 'start' && !dayEv.some((x) => x.type === 'tattle' && x.stage === 'run')) {
          o.scriptedReports++;
          if (prevNpc && isFriend(prevNpc)) { o.scriptedFromFriend++; if (home && (Math.floor(prevNpc.x) !== home.x || Math.floor(prevNpc.y) !== home.y)) o.scriptedFriendAway++; }
          if (prevNpc && !f.isOnScreen(prevNpc)) o.scriptedOffscreen++;
        }
        if (e.result === 'start' && prevPos) {
          const run = f.findNpc((n) => n.def.patrolId === repPid);
          if (run) o.chaseStartDist.push(Math.hypot(run.x - prevPos.x, run.y - prevPos.y));
        }
      }
      if (e.type === 'interrupt' && e.id === 'INT-04') {
        o.int04++; int04Until = f.time + 12;
        if (fr && home && (Math.floor(fr.x) !== home.x || Math.floor(fr.y) !== home.y)) { o.int04WhileAway++; int04Away = true; }
      }
    }
    void int04Away;
    // 보고 종료(달리기 NPC 사라짐 또는 hold 해제) 뒤 자리 복귀: 기본 자리 동료가 자리 칸에 앉아 있는가
    const runNpc = repPid ? f.findNpc((n) => n.def.patrolId === repPid) : undefined;
    if (anyRun && !runNpc && reportEndedAt < 0) { reportEndedAt = f.time; o.reportEnds++; }
    if (reportEndedAt >= 0 && reportEndedAt > -1 && o.returnedAfterReport < o.reportEnds) {
      const seated = f.npcs.find((n) => n.def.actorId === 'snitch' && n.def.seated);
      if (seated && home && Math.floor(seated.x) === home.x && Math.floor(seated.y) === home.y) o.returnedAfterReport++;
    }
    if (runNpc) reportEndedAt = -1;
    if (anyRun && fr) o.friendAfterRun++;
    if (fr && Q && home) {
      const mode = fr.mode as string;
      const pm = prevMode.get(fr);
      if (fr.coneActive && mode !== 'look') o.coneViol++;
      const k = f.npcs.indexOf(fr);
      if (f.seeing[k]) { o.friendSeeTicks++; if (mode !== 'look') o.seeViol++; }
      if (mode === 'look' && pm !== 'look') { o.friendLooks++; if (pm !== 'tell') o.lookNoTell++; }
      prevMode.set(fr, mode);
      const tx = Math.floor(fr.x), ty = Math.floor(fr.y), ti = ty * W + tx;
      if (Q.F.map.walkable[ti] !== 1) o.wallViol++;
      if (prevNpc === fr && prevPos) { const dd = Math.hypot(fr.x - prevPos.x, fr.y - prevPos.y); if (dd > fr.def.speedTilesPerSec * H * 1.05 + 1e-6) o.speedViol++; }
      const atHome = tx === home.x && ty === home.y;
      // T-285: 적발·변명(추궁) 연출 중에는 판 시간이 멈춰 있으므로 자리 비움·머묾 시간에서 뺀다(연출 틱은 세지 않음)
      const frozen = !!(sim as unknown as { excuseRun: unknown }).excuseRun || f.outcome !== 'playing';
      if (!atHome && sim.phase === 'day' && !frozen) o.awaySec += H;
      if (!atHome && mode !== 'walk') {
        if (ti === stayKey) { if (!frozen) stay += H; } else { stayKey = ti; stay = H; if (!o.stopTiles.includes(`${tx},${ty}`)) {
          o.stopTiles.push(`${tx},${ty}`);
          if (Q.seatD[ti]! >= 0 && Q.seatD[ti]! <= 3) o.nearSeatStops++;
          if (chokeNear(Q, tx, ty)) o.chokeStops++;
          if (Q.leadD.some((d) => d[ti]! >= 0 && d[ti]! <= 2)) o.nearLeadStops++;
        } }
        o.maxStayAtStop = Math.max(o.maxStayAtStop, stay);
      } else { stayKey = -1; stay = 0; }
      if (sim.phase === 'day' && !atHome) o.lateSec = Math.max(o.lateSec, sim.dayTime - (c.dayPhaseSec - 4));
      if (!deadlineChecked && sim.phase === 'day' && sim.dayTime >= c.dayPhaseSec - 4) { deadlineChecked = true; if (!atHome) o.notHomeAtDeadline++; }
      if (dayEv.some((e) => e.type === 'phase' && e.phase === 'leave') && !atHome) o.notHomeAtLeave++;
    }
    const cur = sns.find((n) => n.def.seated || isFriend(n)) ?? null;
    prevNpc = cur; prevPos = cur ? { x: cur.x, y: cur.y } : null;
    void prevMode;
  };
}

const okRun = (r: { outcome: string; stars: number }) => r.stars >= 2 && (r.outcome === 'leave' || r.outcome === 'leave_short');

if (wi >= 0) {
  const [k, of, nS, d0, d1] = args.slice(wi + 1).map(Number) as [number, number, number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const lv = T['live'] as O;
  const TON = { ...T, social: { ...(T['social'] as O), enabled: true }, live: { ...lv, enabled: true, friendSnitch: { ...(lv['friendSnitch'] as O), enabled: true } } };
  const scfg = snitchConfig(TON);
  const rc = socialConfig(TON, true).ghost.rec;
  const file = join(OUT, `t283-${k}.jsonl`);
  const write = (rows: object[]) => { if (rows.length) appendFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); };
  for (let day = d0 + k; day <= d1; day += of) {
    const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
    const Q = floorQa(c);
    const pool: { seed: string; bot: string; path: string; truncated: boolean }[] = [];
    const rows: object[] = [];
    const one = (cc: DayContent, bn: 'disguise' | 'careless', seed: string, cfg: string, rec: GhostRecorder | null, extra: O = {}) => {
      const o = newObs();
      const r = runDay(cc, BOT[bn], seed, { maxSec: 260, onStep: observer(cc, Q, rec, o) });
      const fa = r.fair;
      const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause]));
      return { r, row: { day, cfg, bot: bn, seed, ceo: isCeoDay(cc), outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, caughtBy: r.caughtBy, caughtCause: r.caughtCause,
        onsetNoLead: fa.onsetNoLead, onsets: fa.onsets, lookShortTell: fa.lookShortTell, lookWithoutTell: fa.lookWithoutTell, offGaze: fa.offscreenGazeTicks, unexplained: fa.unexplainedRiseTicks,
        rank: c.rankId, dayPhaseSec: c.dayPhaseSec, ...o, chaseStartDistMax: o.chaseStartDist.length ? Math.max(...o.chaseStartDist) : null, sig, ...extra } };
    };
    // 1단계 기준
    for (let i = 0; i < nS; i++) for (const bn of ['disguise', 'careless'] as const) {
      const seed = `qa168-${day}-${i}`;
      try {
        const rec = new GhostRecorder(rc);
        const { r, row } = one(c, bn, seed, 'base', rec);
        if (okRun(r)) pool.push({ seed, bot: bn, path: toBase64(rec.encode()), truncated: rec.truncated });
        rows.push(row);
      } catch (e) { rows.push({ error: String((e as Error).stack ?? e).slice(0, 400), day, cfg: 'base', bot: bn, seed }); }
    }
    write(rows.splice(0));
    if (day < scfg.minDay) continue;
    // 2단계 친구 동료(다른 시드의 칼퇴 경로)
    const routeCache = new Map<string, ReturnType<typeof snitchRouteFor>>();
    const routeOf = (p: string) => { let x = routeCache.get(p); if (!x) { x = snitchRouteFor(scfg, rc, c, p); routeCache.set(p, x); } return x; };
    const fpool = pool.filter((p) => !p.truncated);
    for (let i = 0; i < nS; i++) for (const bn of ['disguise', 'careless'] as const) {
      const seed = `qa168-${day}-${i}`;
      const cands = fpool.filter((p) => p.seed !== seed);
      if (!cands.length) { rows.push({ day, cfg: 'friend', bot: bn, seed, noPool: true }); continue; }
      const pick = cands[(i * 2 + (bn === 'careless' ? 1 : 0)) % cands.length]!;
      try {
        const route = routeOf(pick.path);
        const cc = route.def ? withSnitchRoute(c, route.def) : c;
        const det = i < 5 ? JSON.stringify(snitchRouteFor(scfg, rc, c, pick.path)) === JSON.stringify(route) : null;
        const { row } = one(cc, bn, seed, 'friend', null, { from: `${pick.bot}:${pick.seed}`, fallback: !route.def, nStops: route.stops.length, rejected: route.rejected, routeAway: route.awaySec,
          tattleSame: JSON.stringify(cc.fun?.tattle) === JSON.stringify(c.fun?.tattle) && JSON.stringify(cc.interrupts) === JSON.stringify(c.interrupts), routeDet: det,
          plannedStops: route.stops.map((s) => `${s.x},${s.y}`) });
        if (i < 5) { const again = one(cc, bn, seed, 'friend', null); (row as O)['rerunSame'] = again.row.sig === row.sig && JSON.stringify(again.row.stopTiles) === JSON.stringify(row.stopTiles) && again.row.tells === row.tells; }
        rows.push(row);
      } catch (e) { rows.push({ error: String((e as Error).stack ?? e).slice(0, 400), day, cfg: 'friend', bot: bn, seed }); }
    }
    // 3단계 최악 조건(self): 같은 시드·같은 봇의 자기 칼퇴 경로를 친구 경로로 = 친구와 행동 시각·장소가 똑같은 경우(고자질이 실제로 일어나게)
    for (let i = 0; i < nS; i++) for (const bn of ['disguise', 'careless'] as const) {
      const seed = `qa168-${day}-${i}`;
      const own = fpool.find((p) => p.seed === seed && p.bot === bn);
      if (!own) continue;
      try {
        const route = routeOf(own.path);
        const cc = route.def ? withSnitchRoute(c, route.def) : c;
        const { row } = one(cc, bn, seed, 'self', null, { fallback: !route.def, nStops: route.stops.length, rejected: route.rejected, routeAway: route.awaySec, plannedStops: route.stops.map((s) => `${s.x},${s.y}`), tattleSame: true, routeDet: null });
        rows.push(row);
      } catch (e) { rows.push({ error: String((e as Error).stack ?? e).slice(0, 400), day, cfg: 'self', bot: bn, seed }); }
    }
    rows.push({ day, cfg: 'pool', n: pool.length, truncated: pool.filter((p) => p.truncated).length });
    write(rows);
  }
  process.exit(0);
} else {
  const [nS, W, d0, d1] = [Number(args[0] ?? 40), Number(args[1] ?? 4), Number(args[2] ?? 6), Number(args[3] ?? 30)];
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^t283-\d+\.jsonl$/.test(f)) rmSync(join(OUT, f));
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS), String(d0), String(d1)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
