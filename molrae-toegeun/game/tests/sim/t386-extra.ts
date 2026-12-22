/** T-386 '전부 줍기'의 최소 추가 걷기: (자리→필수 미션+재료 4개→자리 최단 순회) − (자리→필수 미션→자리) */
import { loadTables } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { DaySim } from '../../src/core';
import { distanceField } from '../../src/core/pathfinding';
import { CAMERA_VIEW } from '../../src/config/display';
const TD = loadTables('data');
for (const d of [7, 12, 20, 30, 44, 63]) {
  const c: any = buildDayContent(TD, d, [], { craft: true, missionsV3: true, genderFacilities: true } as never);
  const extra: number[] = [], one: number[] = []; let req = 0, speed = 0;
  for (let k = 0; k < 12; k++) {
    const s: any = new DaySim(c, { view: CAMERA_VIEW, craftK: k } as never);
    const W = s.floor.map.width, idx = (t: any) => t.y * W + t.x;
    const seat = c.playerSeat, mats = s.craft.placement.mats;
    const ends = s.missions.map((m: any) => s.missionStartTile(m));
    req = c.missionsRequired;
    speed = c.player?.speed ?? 3;
    const pts = [seat, ...ends, ...mats];
    const F = pts.map((p: any) => distanceField(s.floor.map, p, s.floor.blockedForPlayer));
    const D = (a: number, b: number) => F[a]![idx(pts[b])]!;
    const tour = (need: number[]): number => { const go = (at: number, rest: number[]): number => rest.length === 0 ? D(at, 0) : Math.min(...rest.map((n) => D(at, n) + go(n, rest.filter((x) => x !== n)))); return go(0, need); };
    const M = ends.map((_: any, i: number) => i + 1).filter((i: number) => D(0, i) > 0);
    const matI = mats.map((_: any, i: number) => 1 + ends.length + i);
    const combos = (a: number[], n: number): number[][] => n === 0 ? [[]] : a.flatMap((x, i) => combos(a.slice(i + 1), n - 1).map((r) => [x, ...r]));
    const cs = combos(M, Math.min(req, M.length));
    const base = Math.min(...cs.map((m) => tour(m)));
    extra.push((Math.min(...cs.map((m) => tour([...m, ...matI]))) - base) / speed);
    one.push((Math.min(...cs.flatMap((m) => matI.map((t: number) => tour([...m, t])))) - base) / speed);
  }
  const md = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1]!;
  console.log(`${d}일 필수 ${req} 속도 ${speed} 근무 ${c.dayPhaseSec}s: 전부 줍기 추가 걷기 중앙 ${md(extra).toFixed(1)}s (최소 ${Math.min(...extra).toFixed(1)} 최대 ${Math.max(...extra).toFixed(1)}), 재료 1개 중앙 ${md(one).toFixed(1)}s`);
}
