/**
 * T-312 연출 흐름(C3): 변형 고르기(결정론) → 재생 판(설정·본 적 있음·같은 날 다시 하기) → 본 적 있음 저장 → 컷 재생기.
 * 연출이 꺼져 있거나(데이터 enabled false) 맞는 변형이 없으면 바로 onDone(기존 흐름 그대로).
 * T-343: 오늘의 목표 보드(goalBoard) 내용을 만들어 재생기에 넘김. 결과 화면 목표 줄·근무 시작 배너 줄도 같은 계산(goalsToday·goalMarks)
 */
import { getStrings } from '../content';
import { ceoScheduledDay } from '../content/tensionRules';
import { cinematicsOf, cutsFor, endlessStartDay, introFacts, pickVariant, playModeFor, type CineFacts, type CineSlot } from '../content/cinematics';
import { ceoTodayOf, dayGoals, goalBoardOf, goalDone, specialMark, type DayGoals, type GoalResult } from '../content/goals';
import { scenarioModeOf } from '../content/scenarioRules';
import type { DayContent } from '../core/day/types';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { cineSettingNow, loadSeen, markSeen, swapLastIntroDay } from '../state/cine';
import { CinePlayer, type BoardView, type CineHost } from './cinePlayer';

/** 결과 사실. crackWork·allTogether = 마감 날(T-343 새 사실) */
export interface OutroFacts { readonly outcome: string; readonly stars: number; readonly caughtBy: string | null; readonly crackWork?: number; readonly allTogether?: boolean }

/** 연출이 켜져 있는가(데이터 또는 개발 강제) */
export function cineOn(): boolean { return !!cinematicsOf(getDataTables()); }

/** 그날 목표 보드(goalBoard 꺼짐 = null). 인트로 사실 + ceoToday(정기 순시 또는 출근 준비 예보) */
export function goalsToday(c: DayContent): DayGoals | null {
  const T = getDataTables();
  const gd = goalBoardOf(T);
  if (!gd) return null;
  const facts: CineFacts = {
    ...introFacts(T, c.day, (d) => scenarioModeOf(T, d), (d) => ceoScheduledDay(T, d)),
    ceoToday: ceoTodayOf(T, c.day, !!c.ceoVisit),
  };
  return dayGoals(T, gd, { day: c.day, rankId: c.rankId, facts, quota: c.work.quota, missionsRequired: c.missionsRequired, mission0: c.missions[0]?.id ?? null });
}

/** 결과 값 → 줄별 달성·도장 결과 */
export function goalMarks(g: DayGoals, r: GoalResult): { done: boolean[]; mark: 'pass' | 'caught' | null } {
  return { done: g.lines.map((l) => goalDone(l, r)), mark: specialMark(g.special, r) };
}

/** 보드 표시 내용(문구 채움) */
function boardView(g: DayGoals, slot: CineSlot, r: GoalResult | null): BoardView {
  const str = getStrings(), gd = goalBoardOf(getDataTables())!;
  const m = r ? goalMarks(g, r) : null;
  const sp = g.special;
  return {
    title: slot === 'intro' && str.has('goal.board.title') ? str.t('goal.board.title') : '',
    lines: g.lines.map((l, i) => ({ icons: l.icons, text: str.t(l.labelKey, l.args), done: m ? m.done[i]! : null })),
    stamp: sp ? { sprite: sp.sprite, text: str.t(sp.labelKey), mark: m?.mark ? str.t(`goal.mark.${m.mark}`) : null, caught: m?.mark === 'caught' } : null,
    popStepSec: gd.timing?.popStepSec ?? 0.1, stampStepSec: gd.timing?.stampStepSec ?? 0.12,
  };
}

/** 개발 빌드 QA 로그: 목표 줄·달성(G8) */
export function logGoals(tag: string, g: DayGoals | null, r: GoalResult | null): void {
  if (!import.meta.env.DEV || !g) return;
  const m = r ? goalMarks(g, r) : null;
  console.info(`[goals] ${tag} ${g.set} ${g.lines.map((l, i) => `${l.id}${m ? (m.done[i] ? '+' : '-') : ''}`).join(' ')}${g.special ? ` 도장 ${g.special.id}${m?.mark ? ` ${m.mark}` : ''}` : ''}`);
}

/**
 * 연출 시작. 반환 = 재생기(없으면 null, onDone은 이미 불림). 변형 id는 QA 로그용으로 콘솔에(개발 빌드만)
 * content = 그날 내용(목표 보드용, 없으면 글자 카드), goalRes = 결과 값(결과 슬롯)
 */
export async function startCine(slot: CineSlot, day: number, host: CineHost, onDone: () => void, outro?: OutroFacts, content?: DayContent, goalRes?: GoalResult): Promise<CinePlayer | null> {
  const T = getDataTables();
  const def = cinematicsOf(T);
  if (!def) { onDone(); return null; }
  const st = getPlatform().storage;
  const seen = await loadSeen(st, def.storageKey);
  const modeOf = (d: number) => scenarioModeOf(T, d);
  const ceoOf = (d: number) => ceoScheduledDay(T, d);
  const endless = endlessStartDay(T);
  const endBit = def.outro.find((v) => v.id === 'out_endless_open')?.bit;
  const factsOf = (d: number): CineFacts => ({
    ...introFacts(T, d, modeOf, ceoOf),
    ...(outro ? { outcome: outro.outcome, stars: outro.stars, caughtBy: outro.caughtBy, firstEndlessResult: d === endless && (endBit === undefined || !seen.has(endBit)), crackWork: outro.crackWork ?? null, allTogether: outro.allTogether ?? null } : {}),
  });
  const v = pickVariant(def, slot, day, factsOf);
  if (!v) { onDone(); return null; }
  let replay = false;
  if (slot === 'intro') replay = (await swapLastIntroDay(st, day)) === day;
  const mode = playModeFor(cineSettingNow(def.settingDefault), seen.has(v.bit), replay);
  const { cuts, sec } = cutsFor(def, v, mode);
  if (mode === 'full') await markSeen(st, def.storageKey, v.bit);
  if (import.meta.env.DEV) console.info(`[cine] ${slot} ${day}일차 ${v.id} ${mode} ${sec.toFixed(1)}초`);
  if (!host.scene.scene.isActive()) { onDone(); return null; }
  const g = def.boardSec && content ? goalsToday(content) : null;
  logGoals(slot, g, goalRes ?? null);
  // T-347 결과 징글: 칼퇴 ★2 이상(마감 날 ★2 이상 포함) = win, 들킴 = caught
  const jingle = !outro ? undefined : outro.outcome === 'caught' ? 'caught' as const : outro.stars >= 2 ? 'win' as const : undefined;
  return new CinePlayer(g ? { ...host, board: { ...boardView(g, slot, slot === 'outro' ? goalRes ?? null : null), ...(jingle ? { jingle } : {}) } } : host, cuts, sec, def.ignoreFirstSec, onDone);
}
