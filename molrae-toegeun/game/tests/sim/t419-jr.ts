/// <reference types="node" />
/**
 * T-419 QA: P1 관찰 일지(fun-expansion-spec §2-9). 데이터 그대로, 메모리에서만 fun.journal 켬.
 *  - 배치: 3~64일 대상 날 × 주섬주섬 시도 k 0~11(실제 게임은 시도마다 k가 바뀜) → 금지 칸(craftInput forbid)·재료 2칸 안·우회 칸수(독립 계산)
 *  - 결정론: 같은 일차·k 2회 = 같은 칸, k가 달라도 같은 칸인지(스펙 '같은 날 = 같은 위치')
 *  - 켬 = 끔: 위장 봇(마커 무시) 결과 ★·판정·이벤트 열 해시 비교 (일차 × 시드 12, 시드 i의 k = i)
 *   node jr.mjs [시드=12] [워커=4]
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { DaySim } from '../../src/core/day/daySim';
import { CAMERA_VIEW } from '../../src/config/display';
import { findPath } from '../../src/core/pathfinding';

const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t419');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
function tables(on: boolean): Tables {
  const TD = loadTables('data') as Record<string, unknown>;
  const fun = JSON.parse(JSON.stringify(TD['fun']));
  fun.journal.enabled = on;
  return { ...TD, fun } as Tables;
}
let EV = '';
const origPush = (DaySim.prototype as any).push;
(DaySim.prototype as any).push = function (this: any, e: any) { EV += JSON.stringify(e); return origPush.call(this, e); };
const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; };

function placeCheck(sim: DaySim): object {
  const me = sim as any, J = sim.jr, c = sim.content, f = sim.floor, W = f.map.width;
  if (!J) return { none: true };
  const inp = me.craftInput(c.jr!.def);
  const forbid = inp.forbidTiles[J.y * W + J.x] === 1;
  const blocked = inp.blocked(J.x, J.y);
  const mats = sim.craft?.placement.mats ?? [];
  const matNear = mats.some((m) => Math.max(Math.abs(m.x - J.x), Math.abs(m.y - J.y)) < 2);
  // 독립 우회 칸수: 핵심 경로(자리↔미션 시작 칸, 자리↔게이트)마다 d(s,t)+d(t,e)−d(s,e) 최소
  const seat = c.playerSeat, d = (a: { x: number; y: number }, b: { x: number; y: number }) => { const p = findPath(f.map, a, b, inp.blocked); return p ? p.length : Infinity; };
  const ends = [...sim.missions.map((m) => me.missionStartTile(m)), c.leave.gate.spot].filter((t: any) => t && !(t.x === seat.x && t.y === seat.y));
  let det = Infinity;
  for (const e of ends) det = Math.min(det, d(seat, J) + d(J, e) - d(seat, e));
  const fromSeat = d(seat, J);
  // 금지 사유 일부 독립 확인: 칸 종류·구역
  const k = f.map.kinds[J.y * W + J.x], z = f.map.zones[J.y * W + J.x];
  const badKind = k === 'seat' || ['gate', 'exit', 'lobby', 'restroom', 'restroom_stall', 'locker_room'].includes(z as string) || f.map.safe[J.y * W + J.x] === 1;
  return { id: J.id, x: J.x, y: J.y, forbid, blocked, matNear, det, fromSeat, badKind, kind: k, zone: z, fb: me.jrFallback ?? null };
}

if (wi >= 0) {
  const [k0, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const ON = tables(true), OFF = tables(false);
  const file = join(OUT, `jr-${k0}.jsonl`);
  const days: number[] = [];
  for (let d = 3; d <= 64; d++) if (scenarioModeOf(ON, d) !== 'crackdown') days.push(d);
  const units: [number, number][] = [];
  for (const d of days) for (let i = 0; i < nS; i++) units.push([d, i]);
  for (let j = k0; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa419jr-${day}-${i}`;
    const cOn = buildDayContent(ON, day, [], { playerVariant: 'm' }), cOff = buildDayContent(OFF, day, [], { playerVariant: 'm' });
    const k = i % 12;
    let row: object;
    try {
      const a = new DaySim(cOn, { view: CAMERA_VIEW, craftK: k }, seed), b = new DaySim(cOn, { view: CAMERA_VIEW, craftK: k }, seed);
      const pc = placeCheck(a);
      const det2 = JSON.stringify(a.jr) === JSON.stringify(b.jr);
      const res: Record<string, object> = {};
      for (const [nm, c] of [['off', cOff], ['on', cOn]] as const) {
        EV = ''; let hit = false;
        const r = runDay(c, BOTS['disguise']!, seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: true, departHold: true, craftK: k, onEnd: (s) => { hit = !!s.jr?.hit; } });
        res[nm] = { outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, slack: r.slack, ev: h(EV.replace(/"type":"jr"[^}]*}/g, '')), evLen: EV.length, hit };
      }
      row = { day, i, k, place: pc, det2, ...res };
    } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 500), day, i }; }
    appendFileSync(file, JSON.stringify(row) + '\n');
  }
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 12), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (let k = 0; k < W; k++) rmSync(join(OUT, `jr-${k}.jsonl`), { force: true });
  const me = fileURLToPath(import.meta.url);
  let left = W;
  for (let k = 0; k < W; k++) fork(me, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => {
    if (--left === 0) { let n = 0; for (let q = 0; q < W; q++) n += readFileSync(join(OUT, `jr-${q}.jsonl`), 'utf8').trim().split('\n').length; console.log(`done ${n} rows → ${OUT}`); }
  });
}
