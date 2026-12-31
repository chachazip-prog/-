/**
 * 튜닝 수치. 원천 = design/proto-data.json(기획 소유, 읽기 전용). 이 파일은 타입 + 매핑(devParamsMap) + 검증만 둔다.
 * 시제품 1판 = days[protoDayOverride.baseDay]에 protoDayOverride를 덮어쓴 값(proto-data _comment).
 * 해석(추측) 표시:
 *  - [해석1] 일차 값 중 tellSec·fake·runWatchers만 덮어씀(_daysRule). 업무·짐 속도는 PM 지시(5.0/12.5)대로 desk.* 사용.
 *  - [해석2] 본부장(director)은 1판 actors에 없지만 protoDayOverride._why('기존 접근형 Boss로 대체 가능')와 S-T-002 범위(통로 상사)에 따라 포함.
 *  - [해석3] 판 전체 페이크 상한(fakeCapGlobal)은 판 단위 비율로 집계·제한, 행위자별 연속 페이크는 maxConsecutiveFakes까지.
 */
import proto from '../../../design/proto-data.json';
import type { View } from './types';

export interface GlanceParams {
  readonly id: string;
  /** 플레이어 기준 방향(left/front/right) */
  readonly dir: View;
  readonly tellCue: string;
  readonly tellSec: number;
  readonly lookSec: number;
  readonly calmMin: number;
  readonly calmMax: number;
  readonly firstCalmMin: number;
  readonly fakeChance: number;
  readonly caughtSuspicion: number;
  /** 대기(calm) 시작마다 통화 확률 → safeSec 동안 판정 없음 */
  readonly phoneChance: number;
  readonly phoneSafeSec: number;
  readonly phoneCue: string;
}

export interface DirectorParams {
  readonly id: string;
  readonly tellCue: string;
  readonly finalCue: string;
  readonly idleMin: number;
  readonly idleMax: number;
  readonly firstIdleMin: number;
  readonly approachMin: number;
  readonly approachMax: number;
  readonly inspectSec: number;
  readonly scoldSec: number;
  readonly leaveSec: number;
  /** 지나가기만 하는 확률(passCap으로 자름) */
  readonly passChance: number;
  readonly coughAtDist: number;
  readonly caughtSuspicion: number;
  /** 판정 방향이 뒤(back)라 F2: 예고 ≥ minTellBackSec */
  readonly minWarnSec: number;
  readonly stepIntervalFar: number;
  readonly stepIntervalNear: number;
}

export interface NoiseParams {
  readonly id: string;
  readonly tellCue: string;
  readonly passSec: number;
  readonly intervalMin: number;
  readonly intervalMax: number;
}

export interface DeskParams {
  readonly roundSec: number;
  readonly turnSec: number;
  readonly workPerSec: number;
  readonly packPerSec: number;
  /** 들킨 방향별 의심 배율(left 0.5 / front 0 / right 1) */
  readonly caughtMul: Readonly<Record<View, number>>;
  readonly suspicionDecayPerSec: number;
  readonly suspicionMax: number;
  /** ★2 기준 */
  readonly workQuota: number;
  readonly glance: readonly GlanceParams[];
  readonly director: DirectorParams | null;
  readonly noise: readonly NoiseParams[];
  /** 위협 토큰: 예고·판정 중 행위자 1명, 판정 끝난 뒤 gap초 지나야 다음 예고 */
  readonly tokenGapSec: number;
  readonly minTellSec: number;
  readonly minTellBackSec: number;
  readonly fakeCapGlobal: number;
  readonly maxConsecutiveFakes: number;
  /** 거리 3단계 볼륨·띠 굵기(렌더·오디오용) */
  readonly distLevels: readonly { readonly volume: number; readonly edgePx: number }[];
}

export interface RunParams {
  readonly control: 'hold' | 'tap_toggle';
  readonly length: number;
  readonly speed: number;
  readonly unpackedSpeedMul: number;
  readonly timeLimitSec: number;
  readonly star3SuspicionBelow: number;
  readonly watchersMin: number;
  readonly watchersMax: number;
  readonly turnWarnSec: number;
  readonly lookSecMin: number;
  readonly lookSecMax: number;
  readonly calmSecMin: number;
  readonly calmSecMax: number;
  readonly sightRange: number;
  readonly spottedSuspicion: number;
  readonly minWarnSec: number;
}

export interface Presentation {
  readonly introSec: number;
  readonly resultSec: number;
  readonly strongStimulusPerRound: number;
  readonly strongStimulusKind: 'sound' | 'shake';
}

export interface Params {
  readonly desk: DeskParams;
  readonly run: RunParams;
  readonly presentation: Presentation;
  /** 표시 문구(strings) */
  readonly strings: Readonly<Record<string, string>>;
  /** 행위자별 들킴 대사 키(순서대로 돌림, endings.caught_desk.lineOrder = cycle) */
  readonly lineKeys: Readonly<Record<string, readonly string[]>>;
  /** 의성어 자막(cues[].caption) */
  readonly captions: Readonly<Record<string, string>>;
}

// ---- proto-data.json 매핑 ----
type Json = typeof proto;
type ActorJson = Json['actors'][number];
const num = (v: unknown, path: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`proto-data: 숫자 아님 ${path}`);
  return v;
};
const pick = <K extends string>(a: ActorJson, k: K): unknown => (a as unknown as Record<string, unknown>)[k];

export function loadParams(d: Json = proto, opts: { includeDirector?: boolean } = {}): Params {
  const ov = d.protoDayOverride;
  const day = d.days.find((x) => x.day === ov.baseDay) ?? d.days[0]!;
  const actorIds: string[] = [...(ov.actors ?? day.actors)];
  if (opts.includeDirector !== false && !actorIds.includes('director')) actorIds.push('director'); // [해석2]
  const fake = (ov as { fake?: number }).fake ?? day.fake;
  const phone = (ov as { phoneCall?: number }).phoneCall ?? (day as { phoneCall?: number }).phoneCall ?? 0;
  const levels = d.cues._distLevels;
  const views = d.desk.views;
  const glance: GlanceParams[] = [];
  let director: DirectorParams | null = null;
  const noise: NoiseParams[] = [];
  const lineKeys: Record<string, readonly string[]> = {};
  for (const id of actorIds) {
    const a = d.actors.find((x) => x.id === id);
    if (!a) throw new Error('proto-data: 없는 행위자 ' + id);
    const lk = pick(a, 'lineKeys');
    if (Array.isArray(lk)) lineKeys[id] = lk as string[];
    if (a.kind === 'glance') {
      const calm = pick(a, 'calmSecRange') as number[];
      const pc = pick(a, 'phoneCall') as { cue: string; safeSec: number } | undefined;
      glance.push({
        id, dir: a.dir as View, tellCue: String(a.tellCue),
        tellSec: num(day.tellSec ?? pick(a, 'tellSec'), id + '.tellSec'), // [해석1]
        lookSec: num(pick(a, 'lookSec'), id + '.lookSec'),
        calmMin: num(calm[0], id + '.calm'), calmMax: num(calm[1], id + '.calm'),
        firstCalmMin: num(pick(a, 'firstCalmMin'), id + '.firstCalmMin'),
        fakeChance: Math.min(fake, num(pick(a, 'fakeCap'), id + '.fakeCap')),
        caughtSuspicion: num(pick(a, 'caughtSuspicion'), id + '.caughtSuspicion'),
        phoneChance: pc ? phone : 0, phoneSafeSec: pc ? pc.safeSec : 0, phoneCue: pc ? pc.cue : '',
      });
    } else if (a.kind === 'approach') {
      director = {
        id, tellCue: String(a.tellCue), finalCue: String(pick(a, 'finalCue')),
        idleMin: num(pick(a, 'idleMin'), 'director.idleMin'), idleMax: num(pick(a, 'idleMax'), 'director.idleMax'),
        firstIdleMin: num(pick(a, 'firstIdleMin'), 'director.firstIdleMin'),
        approachMin: num(pick(a, 'approachMin'), 'director.approachMin'), approachMax: num(pick(a, 'approachMax'), 'director.approachMax'),
        inspectSec: num(pick(a, 'inspectSec'), 'director.inspectSec'), scoldSec: num(pick(a, 'scoldSec'), 'director.scoldSec'),
        leaveSec: num(pick(a, 'leaveSec'), 'director.leaveSec'),
        passChance: Math.min(num(pick(a, 'passChance'), 'director.passChance'), num(pick(a, 'passCap'), 'director.passCap')),
        coughAtDist: num(pick(a, 'coughAtDist'), 'director.coughAtDist'),
        caughtSuspicion: num(pick(a, 'caughtSuspicion'), 'director.caughtSuspicion'),
        minWarnSec: pick(a, 'judgeDir') === 'back' ? d.fairness.minTellBackSec : d.fairness.minTellSec,
        stepIntervalFar: levels[0]!.stepIntervalSec, stepIntervalNear: levels[levels.length - 1]!.stepIntervalSec,
      };
    } else if (a.kind === 'noise') {
      const ir = pick(a, 'intervalRange') as number[];
      noise.push({ id, tellCue: String(a.tellCue), passSec: num(pick(a, 'passSec'), id + '.passSec'), intervalMin: num(ir[0], id + '.interval'), intervalMax: num(ir[1], id + '.interval') });
    }
    // event(ceo)는 시제품 1판 범위 밖
  }
  const g = d.run.glance;
  const rw = (day as { runWatchers?: number[] }).runWatchers;
  const captions: Record<string, string> = {};
  for (const [k, v] of Object.entries(d.cues)) if (!k.startsWith('_') && v && typeof v === 'object' && 'caption' in v) captions[k] = String((v as { caption: string }).caption);
  const strings: Record<string, string> = {};
  for (const [k, v] of Object.entries(d.strings)) if (!k.startsWith('_')) strings[k] = String(v);
  return {
    desk: {
      roundSec: d.round.deskSec, turnSec: d.desk.turnSec, workPerSec: d.desk.workPerSec, packPerSec: d.desk.packPerSec,
      caughtMul: { left: views.left.caughtMul, front: views.front.caughtMul, right: views.right.caughtMul },
      suspicionDecayPerSec: d.desk.suspicionDecayPerSec, suspicionMax: d.desk.suspicionMax, workQuota: d.desk.workStar,
      glance, director, noise,
      tokenGapSec: d.threatToken.gapAfterJudgeSec, minTellSec: d.fairness.minTellSec, minTellBackSec: d.fairness.minTellBackSec,
      fakeCapGlobal: d.fairness.fakeCapGlobal, maxConsecutiveFakes: d.fairness.maxConsecutiveFakes,
      distLevels: levels.map((l) => ({ volume: l.volume, edgePx: l.edgePx })),
    },
    run: {
      control: d.run.control === 'tap_toggle' ? 'tap_toggle' : 'hold',
      length: d.run.length, speed: d.run.speed, unpackedSpeedMul: d.run.unpackedSpeedMul, timeLimitSec: d.run.timeLimitSec,
      star3SuspicionBelow: 30, // stars["3"] = "escaped && suspicion<30" 문자열에서 옮김(스키마에 숫자 필드 요청 예정)
      watchersMin: rw?.[0] ?? g.watchersMin, watchersMax: rw?.[1] ?? g.watchersMax,
      turnWarnSec: g.turnWarnSec, lookSecMin: g.lookSecMin, lookSecMax: g.lookSecMax, calmSecMin: g.calmSecMin, calmSecMax: g.calmSecMax,
      sightRange: g.sightRange, spottedSuspicion: g.spottedSuspicion, minWarnSec: d.run.minWarnSec,
    },
    presentation: {
      introSec: d.round.introSec, resultSec: d.round.resultSec,
      strongStimulusPerRound: d.presentation.strongStimulusPerRound,
      strongStimulusKind: d.presentation.strongStimulusKind === 'shake' ? 'shake' : 'sound',
    },
    strings, lineKeys, captions,
  };
}

export const DEFAULT_PARAMS: Params = loadParams();

/** 공정성·범위 검증. 위반 목록(빈 배열이면 통과) */
export function validateParams(p: Params): string[] {
  const e: string[] = [];
  const d = p.desk;
  if (d.minTellSec < 0.4) e.push('fairness.minTellSec < 0.4');
  for (const g of d.glance) if (g.tellSec < d.minTellSec) e.push(`${g.id}.tellSec < minTellSec`);
  if (d.director) {
    const b = d.director;
    if (b.approachMin < b.minWarnSec) e.push('director.approachMin < minWarnSec');
    if (b.idleMin > b.idleMax || b.approachMin > b.approachMax) e.push('director 범위 역전');
  }
  if (p.run.minWarnSec < 0.4) e.push('run.minWarnSec < 0.4');
  if (p.run.turnWarnSec < p.run.minWarnSec) e.push('run.turnWarnSec < minWarnSec');
  if (d.turnSec <= 0 || d.turnSec > 0.3) e.push('desk.turnSec 범위(0~0.3)');
  if (d.caughtMul.front !== 0) e.push('정면(위장) caughtMul ≠ 0');
  return e;
}
