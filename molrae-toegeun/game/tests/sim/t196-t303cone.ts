/// <reference types="node" />
/** T-303: 그린 콘(conePolygon 14광선) vs 판정(canSee) 불일치 기하 분류. 인자: 설정(off|cw|ps) 시드 수 */
import { BOTS, Bot, VIEW, loadTables } from '../lib/t303';
import { DaySim, canSee, conePolygon, angleDiff, rayDistance, darkClip } from '../../src/core';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const TD = loadTables('data') as any; const T: any = { ...TD, tension: Object.fromEntries(Object.entries(TD['tension']).map(([k, v]: [string, any]) => [k, v && typeof v === 'object' && 'enabled' in v ? { ...v, enabled: false } : v])) }; T['tension'].enabled = false;
const cfg = process.argv[2] ?? 'off', nS = Number(process.argv[3] ?? 3);
const lt = cfg === 'cw' ? ['coWalk'] : cfg === 'ps' ? ['powerSave'] : [];
const cls: Record<string, number> = {}; let N = 0; const ex: string[] = [];
const inPoly = (poly: { x: number; y: number }[], p: { x: number; y: number }) => { let r = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const A = poly[a]!, B = poly[b]!; if ((A.y > p.y) !== (B.y > p.y) && p.x < ((B.x - A.x) * (p.y - A.y)) / (B.y - A.y) + A.x) r = !r; } return r; };
for (let d = 6; d <= 30; d++) for (let i = 0; i < nS; i++) {
  const seed = `qa168-${d}-${i}`;
  const c = buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', ...(lt.length ? { localTension: lt } : {}) });
  const sim = new DaySim(c, { view: VIEW, coWalkBot: true } as any, seed); const bot = new Bot({ ...BOTS['disguise']!, waitReact: 'stop' }, sim, seed); const f = sim.floor;
  for (let k = 0; k < 260 * 60 && sim.phase !== 'ended'; k++) {
    bot.act(); sim.step(); sim.drainEvents(); sim.drainFloorEvents();
    const pp = f.player.pos; const dyn = (f.map as any).dyn;
    for (const n of f.npcs) {
      if (!n.coneActive || !f.isOnScreen(n)) continue;
      const dist = Math.hypot(pp.x - n.x, pp.y - n.y); if (dist > n.cone.range + 0.5) continue;
      N++;
      const judged = canSee(f.map, n.pos, n.facing, n.cone, pp); const inside = inPoly(conePolygon(f.map, n.pos, n.facing, n.cone, 14), pp);
      if (judged === inside) continue;
      const ang = Math.atan2(pp.y - n.y, pp.x - n.x); const edge = angleDiff(ang, n.facing) * 180 / Math.PI - n.cone.halfAngleDeg;
      const dx = Math.cos(ang), dy = Math.sin(ang); const rd = darkClip(f.map, n.x, n.y, dx, dy, rayDistance(f.map, n.x, n.y, dx, dy, n.cone.range), n.cone.range);
      const why = Math.abs(edge) < 0.5 ? '각도경계(±0.5°)' : Math.abs(dist - n.cone.range) < 0.05 ? '거리끝' : dist < 0.6 ? '아주가까움' : rd + 1e-6 < dist ? '광선이 벽에서 먼저 멈춤(그림 기준 가림)' : '광선 사이(쐐기)';
      const k2 = `${judged ? '판정O그림X' : '그림O판정X'}:${why}:${dyn && dyn.block >= 0 ? 'block' : ''}${dyn && dyn.dark ? 'dark' : ''}`;
      cls[k2] = (cls[k2] ?? 0) + 1; if (ex.length < 6 && why.startsWith('광선')) ex.push(`${d}일 ${seed} ${n.def.id} dist ${dist.toFixed(3)} edge ${edge.toFixed(2)}° rayDist ${rd.toFixed(3)} p(${pp.x.toFixed(3)},${pp.y.toFixed(3)}) n(${n.x.toFixed(2)},${n.y.toFixed(2)})`);
    }
  }
}
console.log(cfg, '검사', N, JSON.stringify(cls, null, 0)); console.log(ex.join('\n'));
