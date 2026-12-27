import type { DaySim } from './daySim';
import { hasLineOfSight as lineOfSight } from '../vision';

/** 지금 숨어야 하나: 돌아보는 중·보는 중이거나, 시야를 켠 채 내 쪽으로 걸어오는 상사가 6.5칸 안(벽에 가리지 않음) */
export function danger(sim: DaySim): boolean {
  const f = sim.floor, p = f.player.pos;
  return f.npcs.some((n) => {
    if (n.gazeMultiplier <= 0) return false;
    const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy);
    if (f.npcSees(n)) return true;
    if (d > 6.5 || !lineOfSight(f.map, n.pos, p)) return false;
    const to = (a: number) => (Math.cos(a) * dx + Math.sin(a) * dy) / Math.max(0.01, d);
    if (n.mode === 'tell') return d <= n.cone.range + 1;
    return n.mode === 'walk' && n.coneActive && to(n.facing) > 0.6;
  });
}
