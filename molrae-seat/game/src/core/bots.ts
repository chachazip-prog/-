import { FIXED_DT, GameSim, type RoundResult } from './game';
import { Rng } from './rng';
import type { Input, SimEvent } from './types';

/**
 * 헤드리스 자동 플레이어(QA·밸런스용). 화면에 보이는/들리는 정보(사건·보이는 동료 상태)만 쓴다.
 * - front: 늘 모니터
 * - listener: 오른쪽에서 짐 싸다가 예고가 들리면 반응 지연 뒤 정면, 떠나면 복귀. 질주는 동료가 돌아보면 멈춤
 * - reckless: 늘 오른쪽, 질주 중 멈추지 않음
 * - random: 1초마다 무작위 방향, 무작위 멈춤
 */
export type BotKind = 'front' | 'listener' | 'reckless' | 'random';
export const BOT_KINDS: readonly BotKind[] = ['front', 'listener', 'reckless', 'random'];

export function playBot(seed: number, kind: BotKind, reactSec = 0.3): { result: RoundResult; log: readonly SimEvent[]; sim: GameSim } {
  const sim = new GameSim(seed);
  const brng = new Rng(seed ^ 0x9e3779b9);
  let pendingFront = -1, pendingBack = -1, nextRand = 0;
  let guard = 0;
  let last: SimEvent[] = [];
  while (sim.phase !== 'done' && guard++ < 60 * 120) {
    const now = sim.phase === 'desk' ? sim.desk.t : (sim.run?.t ?? 0);
    const input: Input = {};
    for (const e of last) {
      if (e.type === 'boss_warn') { pendingFront = now + reactSec; pendingBack = -1; }
      if (e.type === 'boss_leave' || e.type === 'boss_pass') pendingBack = now + reactSec;
    }
    if (sim.phase === 'desk') {
      if (kind === 'front') input.look = 'front';
      else if (kind === 'reckless') input.look = 'right';
      else if (kind === 'random') { if (now >= nextRand) { nextRand = now + 1; input.look = (['left', 'front', 'right'] as const)[Math.floor(brng.next() * 3)]!; } }
      else {
        if (now < 1) input.look = 'right';
        if (pendingFront >= 0 && now >= pendingFront) { input.look = 'front'; pendingFront = -1; }
        // 짐을 다 쌌으면 업무만
        else if (pendingBack >= 0 && now >= pendingBack) { input.look = sim.desk.pack >= 100 ? 'front' : 'right'; pendingBack = -1; }
        if (sim.desk.pack >= 100 && sim.desk.view === 'right') input.look = 'front';
      }
    } else if (sim.run) {
      const r = sim.run;
      if (kind === 'listener') {
        input.hold = r.watchers.some((w) => (w.state === 'warn' || w.state === 'look') && w.pos - r.pos > 0 && w.pos - r.pos <= r.p.sightRange + r.speed * 0.4);
      } else if (kind === 'random') input.hold = brng.chance(0.3);
      else input.hold = false;
    }
    last = sim.step(FIXED_DT, input);
  }
  if (!sim.result) throw new Error('판이 끝나지 않음 seed=' + seed);
  return { result: sim.result, log: sim.log, sim };
}

/** 사건 기록 해시(결정론 비교용) */
export function logHash(log: readonly SimEvent[]): string {
  let h = 0x811c9dc5;
  const s = JSON.stringify(log.map((e) => ({ ...e, t: Math.round(e.t * 1000) })));
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
