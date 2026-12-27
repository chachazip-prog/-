/// <reference types="node" />
/** T-445 쉬운 판과 지금 판 비교: node x.mjs <시드 수> — 단순 봇(TapBot), 1~5일차. 층 높이·자리→출구·할 일 시간·결과 */
import { loadTables } from '../lib/t430';
import { CAMERA_VIEW } from '../../src/config/display';
import { TapBot } from '../../src/dev/tapBot';
import { DaySim } from '../../src/core';
import { findPath } from '../../src/core/pathfinding';
import { protoHooks } from '../../src/core/day/protoHooks';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { danger, protoSimpleTables } from '../../src/content/protoSimple';
const n = Number(process.argv[2] ?? 40), T = loadTables('data') as Tables;
const mode = process.argv[4] ?? 'hide'; // hide = 위험하면 초록 칸·자리로, freeze = 멈춤만(옛 습관), run = 신경 안 씀
const near = danger;
/** 옆길 징검다리(초록 칸)를 지나는 길. 숨을 칸마다 선배가 멀거나 등을 보일 때 다음으로 */
function nextStop(sim: DaySim, g: { x: number; y: number }): { x: number; y: number } {
  const p = sim.floor.player.tile, W = [[2, 6], [1, 18], [1, 21], [2, 22]] as const;
  const stops = W.filter(([x, y]) => !(x === p.x && y === p.y) && (g.y < p.y ? (y < p.y || y === p.y) && y > g.y : y > p.y && y <= g.y)).sort((a, b) => Math.abs(a[1] - p.y) - Math.abs(b[1] - p.y));
  const f = stops[0]; return f ? { x: f[0], y: f[1] } : g;
}
const same = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x === b.x && a.y === b.y;
const clear = (sim: DaySim) => !danger(sim) && !sim.floor.npcs.some((n) => n.gazeMultiplier > 0 && n.coneActive && Math.hypot(n.x - sim.floor.player.x, n.y - sim.floor.player.y) < 4.5);
for (const on of process.argv[3] === "new" ? [true] : [false, true]) {
  if (on) protoHooks.dayTables = protoSimpleTables; else delete protoHooks.dayTables;
  for (let day = 1; day <= 5; day++) {
    const warns: unknown[] = [], c = buildDayContent(T, day, { push: (w: unknown) => { warns.push(w); return 0; } } as never);
    let s2 = 0, first = 0, fn = 0, sec = 0, seen = 0, hid = 0; const where: Record<string, number> = {}; const oc: Record<string, number> = {};
    const map = new DaySim(c, { view: CAMERA_VIEW }).floor.map, dist = (a: { x: number; y: number }) => findPath(map, c.playerSeat, a)?.length ?? -1;
    for (let i = 0; i < n; i++) {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|q${i}`), bot = new TapBot(sim, { workBeforeMission: 0.5 });
      let z = i * 7919 + day, lastPh = '', holdTo = 0; const jit = () => { z = (z * 1103515245 + 12345) % 2147483648; return (z / 2147483648) * 4; };
      let done = -1, dg = 0, calm = 0, hiding = false, wait = 0;
      for (let k = 0; k < 60 * 260 && sim.phase !== 'ended'; k++) { if (!hiding && mode !== 'plan' && !(sim.time < holdTo && sim.playerAtSeat)) bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); {
        const ph = sim.phase + sim.missions.filter((m) => m.state === 'done').length;
        if (ph !== lastPh) { lastPh = ph; holdTo = sim.time + jit(); }
        const waitNow = sim.time < holdTo && sim.playerAtSeat && !sim.activity && sim.phase !== 'intro';
        const away = !sim.playerAtSeat && !sim.activity && !sim.gateOpen && sim.leaveStage !== 'gate' && (sim.phase === 'day' || sim.phase === 'leave');
        if (sim.floor.gazeNow > 0 && !sim.playerAtSeat && !sim.activity && !(sim.onCoverSpot && sim.floor.playerStill)) seen++;
        if (sim.onCoverSpot && sim.floor.playerStill && near(sim)) hid++;
        const g = sim.floor.gazeNow > 0 && !sim.playerAtSeat && !(sim.onCoverSpot && sim.floor.playerStill);
        if (g) { const q = sim.floor.player.tile, w = sim.floor.npcs.find((x) => sim.floor.npcSees(x))?.def.actorId; const key = `${w}@${sim.phase[0]}${sim.activity ? 'A' : ''}${q.x},${q.y}`; where[key] = (where[key] ?? 0) + 1; }
        // 사람처럼: 위험을 보고 0.3초 뒤 가장 가까운 초록 칸(또는 자리)을 톡, 지나가면 0.3초 뒤 다시 출발
        if (mode === 'hide' && away && near(sim)) { dg++; calm = 0; } else { dg = 0; calm++; }
        if (dg === 18 || (dg > 18 && dg % 30 === 0 && sim.floor.playerStill)) {
          const p = sim.floor.player.tile, best = [...c.coverSpots, c.playerSeat].map((t) => ({ t, d: t.x === p.x && t.y === p.y ? 0 : sim.floor.pathTo(t)?.length ?? 99 })).sort((x, y) => x.d - y.d)[0]!;
          if (best.d > 0 && best.d < 9) sim.tapWorld(best.t.x, best.t.y);
          hiding = true;
        }
        if (hiding && calm > 18) { hiding = false; const gl = bot.pilot.goal; bot.pilot.resume(); if (gl) sim.tapWorld(gl.x, gl.y); }
        if (waitNow) { /* 망설임 */ } else if (mode === 'plan') {
          if (away || (!sim.activity && sim.playerAtSeat)) {
            const carry = sim.missions.some((m) => m.state === 'carry'), open = sim.missions.find((m) => m.state === 'open');
            const seat = c.playerSeat, goal = sim.phase === 'leave' ? (sim.leaveStage === 'walk' ? c.leave.gate.spot : seat) : carry ? seat : open ? sim.missionStartTile(open) : seat;
            const p = sim.floor.player, here = (t: { x: number; y: number }) => p.tile.x === t.x && p.tile.y === t.y;
            if (k % 6 === 0 && sim.phase !== 'intro') {
              if (p.mode === 'moving') { if (danger(sim)) { dg += 6; if (dg === 18) { const l = [...c.coverSpots, seat].map((t) => ({ t, d: sim.floor.pathTo(t)?.length ?? 99 })).sort((x, y) => x.d - y.d)[0]!; if (l.d > 0) sim.tapWorld(l.t.x, l.t.y); } } else dg = 0; }
              else if (here(goal)) { if (open && !carry && sim.phase === 'day') sim.tapChip(open.def.id); else bot.afterStep(k); }
              else if (sim.time > wait && clear(sim)) { const t = nextStop(sim, goal); if (here(goal) || !same(t, goal)) sim.tapWorld(t.x, t.y); else if (open && !carry && sim.phase === 'day') sim.tapChip(open.def.id); else sim.tapWorld(t.x, t.y); wait = sim.time + 0.3; }
            }
          } else bot.afterStep(k);
        } else if (!hiding) {
          if (mode === 'freeze' || (sim.activity || !away)) bot.afterStep(k);
          else { const ps = bot.pilot.pause; bot.pilot.pause = () => {}; bot.afterStep(k); bot.pilot.pause = ps; }
        }
      } if (done < 0 && sim.missions.filter((m) => m.state === 'done').length >= c.missionsRequired) done = sim.dayTime; }
      if ((sim.result?.stars ?? 0) >= 2) s2++;
      const o = sim.result?.outcome ?? '?'; oc[o] = (oc[o] ?? 0) + 1; sec += sim.result?.timeSec ?? 0;
      if (done >= 0) { first += done; fn++; }
    }
    console.log(on ? '쉬운' : '지금', `${day}일`, `층 ${c.floor.level.rows.length}칸`, `출구 ${dist(c.leave.gate.spot)}칸`, c.missions.map((m) => `${m.id} ${dist(m.spot)}칸`).join('·'), `근무 ${c.dayPhaseSec}초`, `필수 끝 ${(first / Math.max(1, fn)).toFixed(1)}초(${fn})`, `★2+ ${Math.round(100 * s2 / n)}%`, JSON.stringify(oc), `판 ${(sec / n).toFixed(0)}초`, `판마다 시선 ${(seen / 60 / n).toFixed(1)}초·숨기 ${(hid / 60 / n).toFixed(1)}초`, mode === 'plan' ? Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}:${(v / 60 / n).toFixed(1)}`).join(' ') : '', warns.length ? JSON.stringify(warns).slice(0, 300) : '');
  }
}
