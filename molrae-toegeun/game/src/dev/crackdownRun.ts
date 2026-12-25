/**
 * T-312 QA 헤드리스 훅: 마감 챙기는 날 한 판을 봇으로 끝까지(렌더링 없음). QA(game/tests)·smoke:scenario 공용.
 *   runCrackdown(tables, day, { policy: 'active' | 'idle', seed?, playerVariant? }) → { sim, result, fairness, events }
 * 시나리오가 데이터에서 꺼져 있어도 이 함수는 강제로 단속 판을 만든다(일정 판정은 scenarioModeOf로 따로).
 */
import { CAMERA_VIEW } from '../config/display';
import { buildDayContent, type Tables } from '../content/buildDay';
import type { PlayerVariant } from '../content/gender';
import { buildCrackdown } from '../content/scenarioRules';
import { CrackdownSim, type CrackEvent } from '../core/scenario/crackdown';
import { CrackdownBot, type CrackBotPolicy } from './crackdownBot';

export interface CrackRunOpts {
  readonly policy: CrackBotPolicy;
  /** 시드 덮어쓰기(없으면 day-{day}-crackdown). 밸런스 다시드 측정용 */
  readonly seed?: string;
  readonly playerVariant?: PlayerVariant | null;
  /** 매 스텝 관찰(콘 그림 = 판정 검사 등) */
  readonly onStep?: (sim: CrackdownSim) => void;
}

export function runCrackdown(tables: Tables, day: number, o: CrackRunOpts): { sim: CrackdownSim; events: CrackEvent[] } {
  const warn: string[] = [];
  const c = buildDayContent(tables, day, warn, { playerVariant: o.playerVariant ?? null });
  const cc = buildCrackdown(tables, c, warn, o.seed);
  if (!cc) throw new Error(`crackdown: ${day}일차 판을 만들 수 없음 ${warn.join(' / ')}`);
  const sim = new CrackdownSim(cc, { view: CAMERA_VIEW });
  const bot = new CrackdownBot(sim, o.policy);
  const events: CrackEvent[] = [];
  for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
    bot.beforeStep();
    sim.step();
    events.push(...sim.drainEvents());
    o.onStep?.(sim);
  }
  return { sim, events };
}
