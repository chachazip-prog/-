/// <reference types="node" />
/** T-385 재료별 자리 거리·우회 분포(7·12·30·63일, k 0~11) + 5일 튜토리얼 자동 줍기 확인. esbuild 번들 후 game/에서 실행 */
import { loadTables } from '../lib/t141content';
import { buildDayContent } from '../../src/content/buildDay';
import { DaySim } from '../../src/core';
import { distanceField, findPath } from '../../src/core/pathfinding';
import { CAMERA_VIEW } from '../../src/config/display';

const TD = loadTables('data');
const q = (a: number[], p: number) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]!; };
const fmt = (a: number[]) => `중앙 ${q(a, 0.5)} p90 ${q(a, 0.9)} 최대 ${Math.max(...a)}`;
console.log('| 일차 | 재료 | 자리 거리 | 우회(배치 기준) | 미션 경로 우회 | 등급 | 미션 최원 | 재료 후보 층(k0~11, 그날 재료 전체) |');
console.log('|---|---|---|---|---|---|---|---|');
let fbAll = 0;
for (const d of [7, 12, 30, 63]) {
  const c = buildDayContent(TD, d, [], { craft: true });
  if (!c.craft) { console.log(`| ${d} | (꺼짐) |`); continue; }
  const by: Record<string, { ds: number[]; det: number[]; md: number[]; cls: Set<string> }> = {};
  const refs: Record<string, number> = {};
  let far = 0;
  for (let k = 0; k < 12; k++) {
    const s = new DaySim(c, { view: CAMERA_VIEW, craftK: k } as never), W = s.floor.map.width;
    const f = distanceField(s.floor.map, c.playerSeat, s.floor.blockedForPlayer);
    const ends: { f: Int32Array; d: number }[] = [];
    for (const m of (s as any).missions) { const t = s.missionStartTile(m); const dd = f[t.y * W + t.x]!; far = Math.max(far, dd); if (dd > 0) ends.push({ f: distanceField(s.floor.map, t, s.floor.blockedForPlayer), d: dd }); }
    const p = s.craft!.placement; fbAll += p.fallbacks.length;
    for (const r of ((p.debug as any)?.refs ?? ['-']) as string[]) refs[r] = (refs[r] ?? 0) + 1;
    for (const m of p.mats) {
      const i = m.y * W + m.x, o = (by[m.id] ??= { ds: [], det: [], md: [], cls: new Set() });
      o.ds.push(f[i]!); o.det.push(m.det); o.cls.add(m.cls);
      o.md.push(Math.min(...ends.map((e) => f[i]! + e.f[i]! - e.d)));
    }
  }
  for (const [id, o] of Object.entries(by)) console.log(`| ${d} | ${id} | ${fmt(o.ds)} | ${fmt(o.det)} | ${fmt(o.md)} | ${[...o.cls].join('')} | ${far} | ${Object.entries(refs).map(([a, b]) => a + ' ' + b).join(', ')} |`);
}
console.log(`폴백 합 ${fbAll}`);
// 5일 튜토리얼: 첫 미션 경로 위에 있는지
{
  const c = buildDayContent(TD, 5, [], { craft: true });
  for (const pv of ['m', 'f'] as const) {
    const c2 = buildDayContent(TD, 5, [], { craft: true, playerVariant: pv } as never) ?? c;
    const s = new DaySim(c2, { view: CAMERA_VIEW, craftK: 0 } as never);
    const ms = (s as any).missions as any[];
    const first = ms.find((m) => { const t = s.missionStartTile(m); return t.x !== c2.playerSeat.x || t.y !== c2.playerSeat.y; });
    const goal = s.missionStartTile(first);
    const path = findPath(s.floor.map, c2.playerSeat, goal, s.floor.blockedForPlayer) ?? [];
    const p = s.craft!.placement;
    const on = p.mats.map((m) => `${m.id}@${m.x},${m.y} 경로#${path.findIndex((t) => t.x === m.x && t.y === m.y) + 1}`);
    console.log(`5일(${pv}) 첫 미션 ${first.def.id} 경로 ${path.length}칸: ${on.join(' ')} 폴백 ${JSON.stringify(p.fallbacks)}`);
  }
}
// BUG-084: 5일 첫 미션(화장실)으로 걸어가기만 하면 두 재료가 자동으로 주워지는지(moveTo 최단 경로, 멈춤·조작 없음)
for (const pv of ['m', 'f'] as const) {
  const c = buildDayContent(TD, 5, [], { craft: true, playerVariant: pv } as never);
  const s = new DaySim(c, { view: CAMERA_VIEW, craftK: 0 } as never);
  for (let i = 0; i < 60 * 30 && s.phase !== 'day'; i++) s.step();
  const ms = (s as any).missions as any[];
  const first = ms.find((m) => { const t = s.missionStartTile(m); return t.x !== c.playerSeat.x || t.y !== c.playerSeat.y; });
  const goal = s.missionStartTile(first);
  const ok = s.floor.moveTo(goal);
  const picks: string[] = [];
  let arrived = -1;
  for (let i = 0; i < 60 * 20; i++) {
    s.step();
    for (const e of s.drainEvents()) if (e.type === 'craftPick') picks.push(`${(e as any).id}@${(e as any).x},${(e as any).y} t=${(e as any).t.toFixed(2)}`);
    const p = s.floor.player.tile;
    if (p.x === goal.x && p.y === goal.y && arrived < 0) { arrived = s.time; break; }
  }
  console.log(`BUG-084 5일(${pv}) phase=${s.phase} 이동=${ok} 도착=${arrived >= 0 ? arrived.toFixed(2) + 's' : '실패'} 주움 ${picks.length}개: ${picks.join(' ')}`);
}
