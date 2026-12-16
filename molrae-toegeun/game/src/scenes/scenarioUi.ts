/**
 * T-312 직책자 시나리오·연출 표시 공용(출근 준비·인트로 카드·판 씬). 문구는 데이터 키로만(scenario.json ui.modeKey·leadSneak.modeKey).
 */
import type { Strings } from '../content/strings';
import { debutBossOf } from '../content/cinematics';
import { scenarioModeOf, scenarioTable, type ScenarioMode } from '../content/scenarioRules';
import { getDataTables } from '../data/loader';

function keyOf(mode: ScenarioMode): string | null {
  const s = scenarioTable(getDataTables());
  if (!s || mode === 'normal') return null;
  const blk = s[mode === 'crackdown' ? 'crackdown' : 'leadSneak'] as Record<string, unknown> | undefined;
  const ui = mode === 'crackdown' ? (blk?.['ui'] as Record<string, unknown> | undefined) : blk;
  const k = ui?.['modeKey'];
  return typeof k === 'string' ? k : null;
}

export const scenarioDisplay = {
  mode(day: number): ScenarioMode { return scenarioModeOf(getDataTables(), day); },
  /** "오늘은 마감 챙기는 날" / "오늘은 몰래 퇴근하는 날"(키가 없으면 null) */
  modeLine(str: Strings, day: number): string | null {
    const k = keyOf(scenarioModeOf(getDataTables(), day));
    return k && str.has(k) ? str.t(k) : null;
  },
  /** 단속 날 부제(ui.modeSubKey) */
  modeSub(str: Strings, day: number): string | null {
    if (scenarioModeOf(getDataTables(), day) !== 'crackdown') return null;
    const ui = ((scenarioTable(getDataTables())?.['crackdown'] as Record<string, unknown> | undefined)?.['ui'] ?? {}) as Record<string, unknown>;
    const k = ui['modeSubKey'];
    return typeof k === 'string' && str.has(k) ? str.t(k) : null;
  },
  debutBoss(day: number): string | null { return debutBossOf(getDataTables(), day); },
};
