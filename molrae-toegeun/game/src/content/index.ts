/**
 * 콘텐츠 공급 지점: game/data/*.json v2(Vite 번들 포함) → DayContent.
 * 조립 로직은 buildDay.ts(순수 함수, QA 헤드리스 재사용). dev 상수(src/dev/protoFloor.ts)는 QA 테스트용으로만 남김.
 */
import { getDataTables } from '../data/loader';
import type { DayContent } from '../core/day/types';
import { authoredDayCount, buildDayContent, type BuildOptions } from './buildDay';
import { createLevelProvider, layoutEnabledInData } from './levelProvider';
import { missionsEnabledInData } from './missionsV3';
import { Strings, dataPlaceholderVars, mergedStrings } from './strings';
import { isPlayerVariant, type PlayerVariant } from './gender';
import type { DailyVariant } from '../live/daily';
import { DEBUG_QUERY, debugParam } from '../config/debugQuery';

export { buildDayContent, generateDay, dayPlan, authoredDayCount, DEFAULTS, hhmm, type Tables, type BuildOptions } from './buildDay';
export { createLevelProvider, authoredMapBundle, rankComplexity, layoutEnabledInData, type LevelProvider, type MapBundle, type LevelRequest } from './levelProvider';
export { Strings, mergedStrings, dataPlaceholderVars, supersededKeys, readDataPath, fmtDataNumber, type StringsTable, type Vars } from './strings';

/**
 * 개발 파라미터(T-144·T-145): ?gen=1 생성 층 강제(0 = 끔) · ?missions=1 missions.json(v3) 강제(0 = 끔) · ?v3=1 둘 다
 * · ?genseed=문자열 생성 시드 덮어쓰기 · ?tour=1 팀장 순회 강제(0 = 끔). ?day=N과 함께 쓴다.
 * T-151: ?gender=1 성별 시설 강제(0 = 끔, 기본 = layout.genderFacilities.enabled false, D-092·D-096). ?v3=1과 같이 써야 3일차부터 화장실 쌍이 나옴.
 *        ?pv=m|f 플레이어 외형 덮어쓰기(스크린샷·QA용, 저장값보다 우선, 저장하지 않음)
 * 앱인토스 실행 환경에서는 URL 파라미터가 없으므로 데이터 기본값(D-086: layout·missions enabled false)으로 동작한다.
 */
function devBuildOptions(): { key: string; opts: BuildOptions } {
  let q: URLSearchParams;
  // T-329: 개발 서버·미리보기 전용 빌드만(기본 프로덕션 빌드 = 데이터 기본값)
  try { q = new URLSearchParams(DEBUG_QUERY && typeof location !== 'undefined' ? location.search : ''); } catch { q = new URLSearchParams(''); }
  const v3 = q.get('v3') === '1';
  // T-288: ?lt=1(1차 4종) 또는 ?lt=overtimeReturn,waitCall — tension.json 블록 강제 켬(개발·QA, 앱인토스 실행 환경에는 URL 파라미터 없음)
  // T-302: ?lt=2(2차 4종 noiseGauge·elevatorBoss·coWalk·powerSave), ?lt=8(8종 모두)
  const ltq = q.get('lt');
  const lt = ltq === '1' ? ['all'] : ltq === '2' ? ['all2'] : ltq === '8' ? ['all8'] : ltq ? ltq.split(',').map((x) => x.trim()).filter(Boolean) : [];
  const gen = v3 ? '1' : q.get('gen'), seed = q.get('genseed'), tour = q.get('tour'), mis = v3 ? '1' : q.get('missions'), gf = q.get('gender');
  const tables = getDataTables();
  const generate = gen === '1' ? true : gen === '0' ? false : layoutEnabledInData(tables);
  const missionsV3 = mis === '1' ? true : mis === '0' ? false : missionsEnabledInData(tables);
  const opts: BuildOptions = {
    levelProvider: createLevelProvider({ generate, ...(seed ? { seedOverride: seed } : {}) }),
    missionsV3,
    ...(tour === '1' ? { tours: true } : tour === '0' ? { tours: false } : {}),
    ...(gf === '1' ? { genderFacilities: true } : gf === '0' ? { genderFacilities: false } : {}),
    ...(lt.length ? { localTension: lt } : {}),
  };
  return { key: `${generate ? 1 : 0}|${missionsV3 ? 1 : 0}|${seed ?? ''}|${tour ?? ''}|${gf ?? ''}${lt.length ? `|lt:${lt.join(',')}` : ''}`, opts };
}

/** 개발 파라미터 ?pv=m|f (없으면 null) */
export function devPlayerVariant(): PlayerVariant | null {
  const v = debugParam('pv'); return isPlayerVariant(v) ? v : null;
}

const cache = new Map<string, DayContent>();

/**
 * pv = 플레이어 외형(그림 전용 content.skins). 판정 재료는 pv와 무관.
 * dv = T-271 오늘의 변형(판 시작 때 고정). 없으면 기본 난이도. 맵·미션은 dv와 무관(같은 일차 = 같은 층)
 */
export function loadDayContent(day: number, pv: PlayerVariant | null = null, dv: DailyVariant | null = null): DayContent {
  const dev = devBuildOptions();
  const key = `${day}|${dev.key}|${pv ?? ''}${dv ? `|${dv.key}` : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const warnings: string[] = [];
  const c = buildDayContent(getDataTables(), day, warnings, { ...dev.opts, playerVariant: pv, ...(dv ? { dailyVariant: dv } : {}) });
  for (const w of warnings) console.warn(`[content] ${w}`);
  if (import.meta.env.DEV && c.layout) console.info(`[content] ${day}일차 층: ${c.layout.source} ${c.layout.mapId}${c.layout.modules ? ` [${c.layout.modules.join(', ')}] 시도 ${c.layout.attempts}` : ''}${c.bossTours ? ` · 순회 ${c.bossTours[0]?.atSec.length ?? 0}회` : ''}`);
  cache.set(key, c);
  return c;
}

/**
 * T-274 오늘의 사무실(고스트 레이스) 층: 가상 일차(직급 수치·미션 계획)는 그대로, 층 생성 시드만 race-{ymd}로 바꿈(전국 공통).
 * 층 생성이 꺼진 빌드(layout.enabled false)는 그 가상 일차의 고정 맵(역시 전국 공통). 개발 ?genseed=는 무시
 */
export function loadRaceContent(day: number, seed: string, pv: PlayerVariant | null = null, dv: DailyVariant | null = null): DayContent {
  const dev = devBuildOptions();
  const generate = dev.key.startsWith('1');
  const key = `race|${seed}|${day}|${dev.key}|${pv ?? ''}${dv ? `|${dv.key}` : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const warnings: string[] = [];
  const c = buildDayContent(getDataTables(), day, warnings, {
    ...dev.opts, levelProvider: createLevelProvider({ generate, seedOverride: seed }), playerVariant: pv, ...(dv ? { dailyVariant: dv } : {}),
  });
  for (const w of warnings) console.warn(`[content] ${w}`);
  cache.set(key, c);
  return c;
}

let strings: Strings | null = null;
export function getStrings(): Strings {
  if (!strings) {
    strings = new Strings(mergedStrings(getDataTables()), (k) => {
      if (import.meta.env.DEV) console.warn(`[strings] 없는 키: ${k}`);
    }, dataPlaceholderVars(getDataTables()));
  }
  return strings;
}

export function lastAuthoredDay(): number { return authoredDayCount(getDataTables()); }

/** ads.json 원본 */
export function getAdsTable(): Readonly<Record<string, unknown>> {
  return (getDataTables()['ads'] ?? {}) as Readonly<Record<string, unknown>>;
}
