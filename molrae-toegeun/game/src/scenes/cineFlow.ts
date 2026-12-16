/**
 * T-312 연출 흐름(C3): 변형 고르기(결정론) → 재생 판(설정·본 적 있음·같은 날 다시 하기) → 본 적 있음 저장 → 컷 재생기.
 * 연출이 꺼져 있거나(데이터 enabled false) 맞는 변형이 없으면 바로 onDone(기존 흐름 그대로).
 */
import { ceoScheduledDay } from '../content/tensionRules';
import { cinematicsOf, cutsFor, endlessStartDay, introFacts, pickVariant, playModeFor, type CineFacts, type CineSlot } from '../content/cinematics';
import { scenarioModeOf } from '../content/scenarioRules';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { cineSettingNow, loadSeen, markSeen, swapLastIntroDay } from '../state/cine';
import { CinePlayer, type CineHost } from './cinePlayer';

export interface OutroFacts { readonly outcome: string; readonly stars: number; readonly caughtBy: string | null }

/** 연출이 켜져 있는가(데이터 또는 개발 강제) */
export function cineOn(): boolean { return !!cinematicsOf(getDataTables()); }

/**
 * 연출 시작. 반환 = 재생기(없으면 null, onDone은 이미 불림). 변형 id는 QA 로그용으로 콘솔에(개발 빌드만)
 */
export async function startCine(slot: CineSlot, day: number, host: CineHost, onDone: () => void, outro?: OutroFacts): Promise<CinePlayer | null> {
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
    ...(outro ? { outcome: outro.outcome, stars: outro.stars, caughtBy: outro.caughtBy, firstEndlessResult: d === endless && (endBit === undefined || !seen.has(endBit)) } : {}),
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
  return new CinePlayer(host, cuts, sec, def.ignoreFirstSec, onDone);
}
