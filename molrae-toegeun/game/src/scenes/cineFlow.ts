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
import { CinePlayer, type BoardProgress, type BoardView, type CineHost } from './cinePlayer';
import { prologuePlay, type ProPlay, type PrologueDef } from '../content/prologue';
import type { ProloguePlayer } from './prologueFx';
import { progressUiOf, stageBarModel, type StageBarModel } from '../meta/stageBar';
import { loadProgress } from '../state/progress';
import { v4 } from '../state/v4';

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
  const progress = g ? await boardProgress(slot, day, outro) : null;
  // T-347 결과 징글: 칼퇴 ★2 이상(마감 날 ★2 이상 포함) = win, 들킴 = caught
  const jingle = !outro ? undefined : outro.outcome === 'caught' ? 'caught' as const : outro.stars >= 2 ? 'win' as const : undefined;
  return new CinePlayer(g ? { ...host, board: { ...boardView(g, slot, slot === 'outro' ? goalRes ?? null : null), ...(jingle ? { jingle } : {}), ...(progress ? { progress } : {}) } } : host, cuts, sec, def.ignoreFirstSec, onDone);
}

/**
 * T-438 근무 시작: 특별한 날 컷(처음 볼 때만, 카드 없음) → 지도 프롤로그. 요일 컷은 introWeekday가 켜져 있을 때만.
 * makePro(재생 판) = 프롤로그 만들기, set = 지금 재생기를 씬에 넘김(끝나면 null)
 */
export async function startIntro(day: number, host: CineHost, def: PrologueDef, makePro: (play: ProPlay, holdHint: boolean, done: () => void) => ProloguePlayer, set: (p: CinePlayer | ProloguePlayer | null) => void, o: { practice?: boolean; crackdown?: boolean } = {}): Promise<void> {
  const T = getDataTables(), cd = cinematicsOf(T), st = getPlatform().storage;
  const retry = o.practice ? true : (await swapLastIntroDay(st, day)) === day;
  const setting = cineSettingNow(cd?.settingDefault ?? 'full');
  let cut = false;
  const pro = async (): Promise<void> => {
    if (!host.scene.scene.isActive()) { set(null); return; }
    const n = Number(await st.getItem(HOLD_KEY).catch(() => null)) || 0;
    if (!host.scene.scene.isActive()) { set(null); return; }
    const play = retry || setting === 'off' ? 'retry' : o.crackdown ? 'crackdown' : prologuePlay(def, day, { retry: false, cut });
    if (import.meta.env.DEV) console.info(`[prologue] ${day}일차 ${play}`);
    if (!o.practice && n < def.holdHintPlays) void st.setItem(HOLD_KEY, String(n + 1)).catch(() => undefined);
    set(makePro(play, play !== 'retry' && n < def.holdHintPlays, () => set(null)));
  };
  if (cd && !o.practice) {
    const seen = await loadSeen(st, cd.storageKey);
    const v = pickVariant(cd, 'intro', day, (d) => introFacts(T, d, (x) => scenarioModeOf(T, x), (x) => ceoScheduledDay(T, x)));
    const weekday = !!v && v.when.length > 0 && v.when.every((w) => w.stat === 'weekday');
    if (v && (cd.introWeekday || !weekday) && playModeFor(setting, seen.has(v.bit), retry) === 'full') {
      const cuts = v.cuts.filter((c) => c.scene !== 'card');
      if (cuts.length && host.scene.scene.isActive()) {
        cut = true;
        await markSeen(st, cd.storageKey, v.bit);
        if (import.meta.env.DEV) console.info(`[cine] intro ${day}일차 ${v.id} full(컷만)`);
        const p = new CinePlayer({ ...host, cutsOnly: true }, cuts, Math.max(...cuts.map((c) => c.atSec + c.durSec)), cd.ignoreFirstSec, () => { void pro(); });
        if (p.active) set(p);
        return;
      }
    }
  }
  await pro();
}
const HOLD_KEY = 'mt.prol.hold.v1';

/**
 * T-353 보드 진행 표시(days.stages.progressUi 꺼짐 = null). 인트로 = 'n/64일차' 칩, 결과 = ★1 이상(다음 날 열림)이면 한 칸 전진,
 * 이미 ★1 이상으로 찍힌 날을 다시 하면 연출 없이 채운 상태, 들킴 등 ★0 = 막대 그대로 + '도장은 내일로'
 */
async function boardProgress(slot: CineSlot, day: number, outro: OutroFacts | undefined): Promise<BoardProgress | null> {
  const V = v4();
  if (!V.flags.stages) return null;
  const pu = progressUiOf(getDataTables());
  if (!pu || (slot === 'intro' && !pu.introCard)) return null;
  const str = getStrings(), m = stageBarModel(V.stages, day);
  const chip = m.endless ? str.t('stage.endless_lap', { n: m.endlessDay, k: m.lapK, size: m.lapSize }) : str.t('stage.bar_label', { n: m.day, total: m.total });
  const base = { model: m, chip, advanceSec: pu.result.fillSec, startSec: pu.result.startSec, holdSec: pu.result.holdSec, maxCutSec: pu.result.maxCutSec, sfx: pu.result.stampSfx };
  if (slot === 'intro' || !outro) return { ...base, advance: false, already: false, text: chip };
  const prev = await loadProgress(getPlatform().storage).then((p) => p.bestStars[String(day)] ?? 0).catch(() => 0);
  const pass = outro.stars >= 1 || !pu.result.onlyIfUnlockNext;
  if (m.endless) return { ...base, advance: false, already: false, text: chip };
  if (!pass) return { ...base, advance: false, already: false, text: str.t('stage.advance_hold') };
  const already = prev >= 1;
  return { ...base, advance: pu.result.advanceAnim && !already, already: already || !pu.result.advanceAnim, text: already ? chip : str.t('stage.advance', { n: m.day, total: m.total }) };
}

/** T-367 결과 화면에 남기는 진행 막대(n/64). 통과 = 오늘 칸까지, 실패 = 칸 그대로. 진행 표시 꺼짐·엔드리스 = null */
export function resultStage(day: number, stars: number): { model: StageBarModel; done: number } | null {
  const V = v4();
  const pu = V.flags.stages ? progressUiOf(getDataTables()) : null;
  if (!pu) return null;
  const model = stageBarModel(V.stages, day);
  if (model.endless) return null;
  return { model, done: stars >= 1 || !pu.result.onlyIfUnlockNext ? model.day : model.day - 1 };
}
