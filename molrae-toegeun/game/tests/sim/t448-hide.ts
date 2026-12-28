/// <reference types="node" />
/** T-448 숨어서 가기 난이도: node x.mjs <시드 수> <일차 범위 1-64 또는 1-64/4> <plan|hide|freeze|run> — 하루별 결과 */
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { loadTables } from '../lib/t430';
import { CAMERA_VIEW } from '../../src/config/display';
import { TapBot } from '../../src/dev/tapBot';
import { DaySim } from '../../src/core';
import { findPath } from '../../src/core/pathfinding';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { todayDef, todayTables } from '../../src/content/hideDay';
import { danger } from '../../src/core/day/hideDanger';
const n = Number(process.argv[2] ?? 40), T0 = loadTables('data') as Tables;
/** 5번째 인자 = 오늘의 사무실 후보 '번호:길:버릇:배수,…'(일차 자리는 today.day) */
const decks = (process.argv[5] ?? '').split(',').filter(Boolean).map((x) => { const [a, b, c, e] = x.split(':'); return { salt: Number(a), tour: Number(b), habit: c!, ease: Number(e ?? 1) }; });
let T = T0;
const mode = process.argv[4] ?? 'hide'; // hide = 위험하면 초록 칸·자리로, freeze = 멈춤만(옛 습관), run = 신경 안 씀
const near = danger;
/** TRIP=1: 할 일마다 자리로 돌아오며 '자리 비운 시간'을 잼(분노 게이지 길이 정하기) */
const TRIP = process.env['TRIP'] === '1';
const doneNow = (sim: DaySim) => sim.missions.filter((m) => m.state === 'done').length;
/** 초록 칸 징검다리: 목표까지 남은 거리가 2칸 이상 줄어드는 가장 가까운 초록 칸(돌아가는 길은 6칸까지), 없으면 목표 */
function nextStop(sim: DaySim, g: { x: number; y: number }): { x: number; y: number } {
  const p = sim.floor.player.tile, m = sim.floor.map, d = (a: { x: number; y: number }, b: { x: number; y: number }) => (same(a, b) ? 0 : findPath(m, a, b)?.length ?? 99), all = d(p, g);
  const f = sim.content.coverSpots.map((t) => ({ t, a: d(p, t), b: d(t, g) })).filter((o) => o.a > 0 && o.b < all - 1 && o.a + o.b <= all + 6).sort((x, y) => x.a - y.a)[0];
  return f && f.a < all ? { x: f.t.x, y: f.t.y } : g;
}
const same = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x === b.x && a.y === b.y;
/** 다가오지 않는 상사는 신경 쓰지 않음(등을 보이거나 4.5칸 밖) */
const F: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const clear = (sim: DaySim, brave = false) => !danger(sim) && !sim.floor.npcs.some((n) => { const dx = sim.floor.player.x - n.x, dy = sim.floor.player.y - n.y, r = Math.hypot(dx, dy), f = F[n.facing] ?? [0, 0]; return n.gazeMultiplier > (brave ? 0.5 : 0) && n.coneActive && r < 4.5 && dx * f[0] + dy * f[1] > -0.5; });
{
  const [d0, d1, ds] = (process.argv[3] ?? '1-64').split(/[-/]/).map(Number) as [number, number, number?];
  for (let di = 0; di < Math.max(1, decks.length); di++) for (let day = decks.length ? todayDef(T0)!.day : d0; day <= (decks.length ? todayDef(T0)!.day : d1); day += ds ?? 1) {
    if (decks.length) { T = todayTables(T0, todayDef(T0)!, decks[di]!) as Tables; console.log(process.argv[5]!.split(',')[di]); }
    if (scenarioModeOf(T, day) === 'crackdown') continue;
    const warns: unknown[] = [], c = buildDayContent(T, day, { push: (w: unknown) => { warns.push(w); return 0; } } as never);
    const trips: number[] = []; let booms = 0, s2 = 0, first = 0, fn = 0, sec = 0, seen = 0, hid = 0; const where: Record<string, number> = {}; const oc: Record<string, number> = {};
    const map = new DaySim(c, { view: CAMERA_VIEW }).floor.map, dist = (a: { x: number; y: number }) => findPath(map, c.playerSeat, a)?.length ?? -1;
    for (let i = 0; i < n; i++) {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|q${i}`), bot = new TapBot(sim, { workBeforeMission: 0.5 });
      let z = i * 7919 + day, lastPh = '', holdTo = 0; const jit = () => { z = (z * 1103515245 + 12345) % 2147483648; return (z / 2147483648) * 4; };
      let cool = false, k0 = 0, outAt = -1, th = 0, done = -1, dg = 0, calm = 0, hiding = false, wait = 0, resting = false;
      for (let k = 0; k < 60 * 260 && sim.phase !== 'ended'; k++) {
        if (TRIP) { sim.rage = 0; const at = sim.playerAtSeat; if (sim.phase !== 'day') outAt = -1; else if (!at && outAt < 0) outAt = sim.time; else if (at && outAt >= 0) { trips.push(sim.time - outAt); outAt = -1; } if (at) { cool = false; k0 = doneNow(sim); } }
        if (!hiding && (mode !== 'plan' || sim.activity) && !(sim.time < holdTo && sim.playerAtSeat)) bot.beforeStep(); { const v = sim.activityView(); if (v?.kind === 'shop' && mode !== 'run' && k % 6 === 0) { const d = danger(sim) || sim.frozen; th = d ? th + 1 : Math.max(-3, Math.min(0, th - 1)); if ((d && v.shopping && th >= 3) || (!d && !v.shopping && th <= -3)) sim.tapAction(); } else if (!v) th = 0; } sim.step(); sim.drainEvents(); sim.drainFloorEvents(); {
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
            const seat = c.playerSeat, goal = sim.phase === 'leave' ? (sim.leaveStage === 'walk' ? c.leave.gate.spot : seat) : carry || (cool = TRIP ? cool || k0 !== doneNow(sim) : sim.rage > (cool ? 0.1 : 0.62)) ? seat : open ? sim.missionStartTile(open) : seat; // 분노가 62%를 넘으면 자리로 돌아가 식힘
            const p = sim.floor.player, here = (t: { x: number; y: number }) => p.tile.x === t.x && p.tile.y === t.y;
            if (k % 6 === 0 && sim.phase !== 'intro') {
              if (p.mode === 'moving') { if (danger(sim)) { dg += 6; if (dg === 18) { const l = [...c.coverSpots, seat].map((t) => ({ t, d: sim.floor.pathTo(t)?.length ?? 99 })).sort((x, y) => x.d - y.d)[0]!; if (l.d > 0) sim.tapWorld(l.t.x, l.t.y); } } else dg = 0; }
              else if (here(goal)) { if (open && !carry && !cool && sim.phase === 'day') sim.tapChip(open.def.id); else bot.afterStep(k); }
              else if (sim.catchingBreath && (resting = sim.suspicion > (resting ? 0.2 : 0.45))) { /* 숨 돌리기: 45% 넘으면 20%까지 쉼 */ }
              else if (sim.time > wait && clear(sim, sim.time > wait + 3)) { const t = nextStop(sim, goal); if (here(goal) || !same(t, goal)) sim.tapWorld(t.x, t.y); else if (open && !carry && !cool && sim.phase === 'day') sim.tapChip(open.def.id); else sim.tapWorld(t.x, t.y); wait = sim.time + 0.3; }
            }
          } else bot.afterStep(k);
        } else if (!hiding) {
          if (mode === 'freeze' || (sim.activity || !away)) bot.afterStep(k);
          else { const ps = bot.pilot.pause; bot.pilot.pause = () => {}; bot.afterStep(k); bot.pilot.pause = ps; }
        }
      } if (done < 0 && sim.missions.filter((m) => m.state === 'done').length >= c.missionsRequired) done = sim.dayTime; }
      booms += sim.rageBooms;
      if ((sim.result?.stars ?? 0) >= 2) s2++;
      const o = sim.result?.outcome ?? '?'; oc[o] = (oc[o] ?? 0) + 1; sec += sim.result?.timeSec ?? 0;
      if (done >= 0) { first += done; fn++; }
    }
    if (TRIP) { trips.sort((a, b) => a - b); console.log(`TRIP ${day} ${[0.5, 0.8, 0.9, 1].map((q) => (trips[Math.min(trips.length - 1, Math.floor(q * trips.length))] ?? 0).toFixed(1)).join(' ')}`); continue; }
    console.log(`폭발 ${(booms / n).toFixed(2)}`, `${day}일`, `층 ${c.floor.level.rows.length}칸`, `출구 ${dist(c.leave.gate.spot)}칸`, c.missions.map((m) => `${m.id} ${dist(m.spot)}칸`).join('·'), `근무 ${c.dayPhaseSec}초`, `필수 끝 ${(first / Math.max(1, fn)).toFixed(1)}초(${fn})`, `★2+ ${Math.round(100 * s2 / n)}%`, JSON.stringify(oc), `판 ${(sec / n).toFixed(0)}초`, `판마다 시선 ${(seen / 60 / n).toFixed(1)}초·숨기 ${(hid / 60 / n).toFixed(1)}초`, mode === 'plan' ? Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}:${(v / 60 / n).toFixed(1)}`).join(' ') : '', warns.length ? JSON.stringify(warns).slice(0, 300) : '');
  }
}
