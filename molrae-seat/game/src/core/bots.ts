import { FIXED_DT, GameSim, type RoundResult } from './game';
import { Rng } from './rng';
import type { Input, SimEvent } from './types';

/**
 * 헤드리스 자동 플레이어(QA·밸런스용). 화면에 보이는/들리는 정보(사건·보이는 동료 상태)만 쓴다.
 * - front: 늘 모니터
 * - perfect/normal/novice(gdd §12: 반응 0.3/0.35/0.45초, 놓침 0/5/20%): 오른쪽에서 짐 싸다가 위협 예고가 들리면 반응 지연 뒤 정면, 떠나면 복귀. 질주는 동료가 돌아보면 멈춤
 * - reckless: 늘 오른쪽, 질주 중 멈추지 않음
 * - random: 1초마다 무작위 방향, 무작위 멈춤
 */
export type BotKind = 'front' | 'perfect' | 'normal' | 'novice' | 'reckless' | 'random';
export const BOT_KINDS: readonly BotKind[] = ['perfect', 'normal', 'novice', 'front', 'reckless', 'random'];
/** gdd §12 반응 시간·예고 놓침 비율(perfect = F8 검증용) */
const LISTEN: Partial<Record<BotKind, { react: number; miss: number }>> = {
  perfect: { react: 0.3, miss: 0 }, normal: { react: 0.35, miss: 0.05 }, novice: { react: 0.45, miss: 0.2 },
};

export function playBot(seed: number, kind: BotKind): { result: RoundResult; log: readonly SimEvent[]; sim: GameSim } {
  const sim = new GameSim(seed);
  const brng = new Rng(seed ^ 0x9e3779b9);
  const listen = LISTEN[kind];
  const reactSec = listen?.react ?? 0.3;
  let pendingFront = -1, pendingBack = -1, nextRand = 0;
  let guard = 0;
  let last: SimEvent[] = [];
  const threats = new Set<string>([...sim.params.desk.glance.map((g) => g.id), ...(sim.params.desk.director ? [sim.params.desk.director.id] : [])]);
  while (sim.phase !== 'done' && guard++ < 60 * 120) {
    const now = sim.phase === 'desk' ? sim.desk.t : (sim.run?.t ?? 0);
    const input: Input = {};
    for (const e of last) {
      // 소리를 듣고 반응(무해한 동기 발소리는 구분해서 무시)
      if (e.type === 'tell' && threats.has(e.actor) && !(listen && brng.chance(listen.miss))) { pendingFront = now + reactSec; pendingBack = -1; }
      if ((e.type === 'leave' || e.type === 'fake') && threats.has(e.actor)) pendingBack = now + reactSec;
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
      if (listen) {
        // 보이는 정보로 판단: 돌아본 상태면 시야 안일 때 멈춤, 돌아보려는 중이면 남은 예고 동안 시야에 들어갈지 예측
        input.hold = r.watchers.some((w) => {
          const ahead = w.pos - r.pos;
          if (ahead <= 0) return false;
          if (w.state === 'look') return ahead <= r.p.sightRange + r.speed * FIXED_DT * 2;
          if (w.state === 'warn') return ahead - r.speed * Math.max(0, w.timer - reactSec) <= r.p.sightRange + 0.3;
          return false;
        });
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
