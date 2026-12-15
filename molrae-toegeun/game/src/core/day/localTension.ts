/**
 * T-288 로컬 긴장 요소(REQ-041, D-211, design/local-tension-spec.md) — 렌더링 무관 순수 TS.
 * ① 조여오는 퇴근 시간(overtimeReturn) ② 막판 '잠깐만!'(waitCall, T-291 int01Guard) ③ 아슬아슬 연출(graze, T-293: 판정 불변, 여기선 감지·횟수만)
 * ④ 숨는 곳 + 확인하러 오는 상사(hide, T-295): 숨기 상태·남용 상한·확인 상사 FSM(상사를 잠시 '붙잡아' 직접 걷게 한 뒤 원래 자리·방향으로 되돌림).
 * 데이터(tension.json)는 content/tensionRules.ts가 읽어 DayContent.localTension으로 넘긴다. 없으면 이 모듈은 아무것도 하지 않음.
 *
 * 결정론: 판 RNG(FloorSim.rng)를 쓰지 않는다. 회차별 입구·도착지 추첨값은 빌드 때 시드 'day-{day}-overtime'으로 확정되고,
 * 복귀자 NPC 갱신은 복귀자 전용 RNG('{판 시드}|overtime-{k}')로 돈다 → 끈 판과 켠 판의 기존 인물 동작 난수열이 같음.
 *
 * 공정성 가드(tension.fairness, 로더가 하한·상한을 강제)
 *  - 전조 ≥ minTellSec: 도착 힐끔·모퉁이 회전 전조, '잠깐만!' 예고 ≥ minNoticeSec
 *  - 화면 밖 판정 금지: 복귀자는 화면 밖 여유 칸 밖에서만 생성. 돌파의 대가는 의심이 아니라 게이트 칸 ×0.75(부르는 사람이 화면 밖이어도 의심 0)
 *  - 정지 = 위장: '잠깐만!' 위장은 멈춤으로만 고름(새 버튼 없음)
 *  - 페이크 상한: 복귀자는 페이크 0(fake chance 0)
 */
import type { Tile } from '../grid';
import type { FloorSim } from '../floorSim';
import type { ConeState, NpcDef, PatrolNpc } from '../patrol';
import type { Threat } from '../floorSim';
import { addSuspicion } from '../suspicion';
import { createRng, type Rng } from '../rng';
import { findPath } from '../pathfinding';
import { canSee } from '../vision';
import { tileOf, type GridMap } from '../grid';

// ── 정의(로더 출력) ─────────────────────────────────────

export interface TensionFairness {
  readonly minTellSec: number;
  readonly minNoticeSec: number;
  readonly offscreenNoJudgement: boolean;
  readonly stopIsDisguise: boolean;
  readonly fakeCap: number;
  readonly maxSfxVolume: number;
  readonly minSfxFadeInSec: number;
  readonly maxZoom: number;
}

/** ① 회차 하나(빌드 때 확정) */
export interface OvertimeSlot {
  /** 지체 L(초) = 퇴근 시계(분) − startClock. 이 값에 생성 */
  readonly lateSec: number;
  /** 입구 고르기 시드 값(0~1) */
  readonly entryPick: number;
  /** 도착지 고르기 시드 값(0~1) */
  readonly destPick: number;
}

export interface OvertimeReturnDef {
  readonly startClockMin: number;
  readonly slots: readonly OvertimeSlot[];
  readonly announceSec: number;
  /** 이 층에 있는 입구(데이터 순서, 금지 구역 제외) */
  readonly entries: readonly { readonly id: string; readonly tile: Tile }[];
  readonly offscreenMarginTiles: number;
  readonly forbidZones: readonly string[];
  readonly retrySec: number;
  readonly maxDelaySec: number;
  /** 이 층에 있는 도착지(데이터 순서) */
  readonly destinations: readonly { readonly id: string; readonly tile: Tile }[];
  readonly walker: {
    readonly speedTilesPerSec: number;
    readonly range: number;
    readonly halfAngleDeg: number;
    readonly gazeMultiplier: number;
    readonly coneActiveIn: readonly ConeState[];
    readonly turnTellSec: number;
    readonly returnSec: number;
    readonly glanceTellSec: number;
    readonly glanceLookSec: number;
  };
  readonly maxOnFloor: number;
  readonly maxOnScreen: number;
  readonly stopAfterGate: boolean;
  readonly arrowMinLeadSec: number;
  readonly footSfx: string;
  readonly footVolume: number;
  readonly footPan: boolean;
  readonly toastKey: string | null;
  readonly toastOnlyFirst: boolean;
  readonly clockTint: string | null;
  readonly lineKeys: readonly string[];
  readonly tutorialKey: string | null;
}

export interface WaitCallDef {
  readonly pathTilesToGate: readonly [number, number];
  readonly requirePlayerMoving: boolean;
  readonly requireNoActiveTalkOrInterrupt: boolean;
  readonly requireNoTurningThreat: boolean;
  readonly callers: readonly string[];
  readonly tellSec: number;
  readonly tellSfx: string;
  readonly decideSec: number;
  readonly stoppedForSec: number;
  readonly inputDuringTellCounts: boolean;
  readonly talkSec: number;
  /** 오늘 위장 대사(일차 순서) */
  readonly turnLineKey: string | null;
  readonly dashSpeedMul: number;
  readonly dashSpeedSec: number;
  readonly gateWindowMul: number;
  readonly gateWindowAttempts: number;
  readonly dashLineKey: string | null;
  readonly dashCallerLineKey: string | null;
  readonly hintKey: string | null;
  readonly callKey: string | null;
  /** 무작위 대표님 날(실행 중 생략). 정기 순시 날은 일정에서 이미 빠짐 */
  readonly skipCeo: boolean;
  /** T-291 INT-01(팀장 말걸기)과 같은 날 규칙 */
  readonly int01: {
    readonly deferWhileActive: boolean;
    readonly afterMinGapSec: number;
    readonly recentSec: number;
    readonly recentCallKey: string | null;
    readonly blockedDuringAndAfterSec: number;
  };
}

/** ③ 아슬아슬 연출(판정·점수·결과 불변). 런타임은 감지·횟수만, 슬로·줌·소리는 씬 */
export interface GrazeDef {
  readonly edgeDistTiles: number;
  /** 액터 id + 'walker'(걷는 동료) + 'returnee'(① 복귀자) */
  readonly sources: readonly string[];
  readonly slowMoScale: number;
  readonly slowMoSec: number;
  readonly zoomScale: number;
  readonly zoomInSec: number;
  readonly zoomOutSec: number;
  readonly respectReduceMotion: boolean;
  readonly breathSfx: string;
  readonly breathVolume: number;
  readonly breathFadeInSec: number;
  readonly captionKey: string | null;
  readonly captionSec: number;
  readonly cooldownSec: number;
  readonly maxPerDay: number;
  readonly skipIfFunSafeWithinSec: number;
}

/** ④ 숨는 곳 하나(빌드 때 확정, 성별 무관) */
export interface HideSpot {
  readonly id: string;
  readonly kind: string;
  readonly nameKey: string | null;
  /** 숨는 칸(통행 칸) */
  readonly tile: Tile;
  /** '숨기' 버튼이 뜨는 칸: 숨는 칸 + 상하좌우 통행 칸 */
  readonly entries: readonly Tile[];
  /** 상사가 들여다보는 칸(숨는 칸 상하좌우 통행 칸) */
  readonly peeks: readonly Tile[];
}

/** ④ 숨는 곳 + 확인하러 오는 상사(사양 §4) */
export interface HideDef {
  readonly spots: readonly HideSpot[];
  /** 기준 스팟이 층에 없거나 후보가 모자라 덜 놓은 수(QA) */
  readonly placementShort: number;
  readonly enterSec: number;
  readonly exitSec: number;
  readonly decayPerSec: number;
  readonly coneImmune: boolean;
  readonly talkCannotStart: boolean;
  readonly snitchCannotSpot: boolean;
  readonly maxHideSec: number;
  readonly stuffyWarnSec: number;
  readonly dailyHideSecCap: number;
  readonly dailyEntries: number;
  readonly dailyExtraDecayCap: number;
  readonly noEnterWhileActivity: boolean;
  readonly check: {
    readonly checkers: readonly string[];
    readonly seenEntering: boolean;
    readonly seenStages: readonly Threat[];
    readonly hiddenOverSec: number;
    readonly sameSpotWithinSec: number;
    readonly maxPathTiles: number;
    readonly tellSec: number;
    readonly tellSfx: string | null;
    readonly walkSpeedMul: number;
    readonly peekTellSec: number;
    readonly peekTellSfx: string | null;
    readonly peekSec: number;
    readonly minEscapeSec: number;
    readonly peekOffscreenNoJudgement: boolean;
    /** 페이크 확률(min(chance, capChance, fairness.fakeCap)) */
    readonly fakeChance: number;
    readonly fakeNoConsecutive: boolean;
    /** 회차별 페이크 추첨값(시드 'day-{day}-hidecheck', 빌드 때 확정) */
    readonly fakeRolls: readonly number[];
    readonly maxPerDay: number;
    readonly cooldownSec: number;
    readonly emptyLineKey: string | null;
    readonly suspicionAdd: number;
    readonly suspicionClampMax: number;
    readonly forceExit: boolean;
    readonly marks: boolean;
    readonly foundLineKey: string | null;
    readonly foundReplyKey: string | null;
  };
  readonly ui: {
    readonly enterBtnKey: string | null;
    readonly exitBtnKey: string | null;
    readonly stuffyKey: string | null;
    readonly autoExitKey: string | null;
    readonly checkTellKey: string | null;
    readonly limitKey: string | null;
    readonly timerRing: boolean;
  };
  readonly tutorialKey: string | null;
}

export interface LocalTensionDef {
  readonly fairness: TensionFairness;
  readonly overtimeReturn?: OvertimeReturnDef;
  readonly waitCall?: WaitCallDef;
  readonly graze?: GrazeDef;
  readonly hide?: HideDef;
}

// ── 이벤트·통계(QA) ─────────────────────────────────────

export type LtEvent =
  | { t: number; type: 'overtime'; stage: 'announce'; slot: number; entry: string; x: number; y: number }
  | { t: number; type: 'overtime'; stage: 'spawn'; slot: number; npc: string; entry: string; dest: string; x: number; y: number }
  | { t: number; type: 'overtime'; stage: 'skip'; slot: number; reason: 'cap_floor' | 'cap_screen' | 'onscreen' | 'nodest' | 'gate' }
  | { t: number; type: 'overtime'; stage: 'onscreen'; slot: number; npc: string; leadSec: number }
  | { t: number; type: 'overtime'; stage: 'arrive' | 'seated'; slot: number; npc: string }
  | { t: number; type: 'waitCall'; stage: 'call'; npc: string; actor: string; offscreen: boolean; again: boolean }
  | { t: number; type: 'waitCall'; stage: 'decide'; npc: string; sinceCallSec: number }
  | { t: number; type: 'waitCall'; stage: 'disguise' | 'dash' | 'done'; npc: string }
  | { t: number; type: 'waitCall'; stage: 'cancel'; reason: WaitSkip }
  /** ③ 스침(연출 전용, 판정 무관) */
  | { t: number; type: 'graze'; npc: string; dist: number; nth: number }
  /** ④ 숨기·확인 상사 */
  | { t: number; type: 'hide'; stage: 'enter' | 'in' | 'exit' | 'out'; spot: string; reason?: HideExitReason }
  | { t: number; type: 'hide'; stage: 'stuffy' | 'limit'; spot: string }
  | { t: number; type: 'hideCheck'; stage: 'tell' | 'walk' | 'peekTell' | 'peek' | 'shrug' | 'back' | 'done'; npc: string; spot: string; result?: HideCheckResult; offscreen?: boolean };

/** ④ 나온 이유: 직접·자동(1회 상한)·하루 상한·들킴·다른 사건(인사 QTE·추궁·얼음)·봇 */
export type HideExitReason = 'manual' | 'auto' | 'cap' | 'found' | 'interrupt' | 'bot';
/** ④ 확인 결과 */
export type HideCheckResult = 'found' | 'empty' | 'fake' | 'void_offscreen' | 'abort';

/** ② 그날 호출이 없었던 이유 */
export type WaitSkip = 'ceo' | 'nocaller' | 'band' | 'band_int01' | 'gate' | 'unreached';

export interface LtStats {
  overtime?: {
    /** 오늘 계획 회차 */
    planned: number;
    announced: number;
    spawned: number;
    skipCapFloor: number;
    skipCapScreen: number;
    skipOnscreen: number;
    skipNoDest: number;
    skipGate: number;
    /** 화면 안(여유 칸 안) 생성 — 0이어야 함 */
    spawnInsideMargin: number;
    /** 생성 직후 층·화면 인원이 상한을 넘은 횟수 — 0이어야 함 */
    capViolations: number;
    /** 복귀자별 화살표 시작 → 처음 화면 안(초) */
    leads: number[];
    arrived: number;
    /** 복귀자 시선이 판정에 들어간 시간(초) / 그중 복귀자가 가장 큰 배율이었던 시간 */
    gazeSec: number;
    gazeTopSec: number;
  };
  waitCall?: {
    /** 일정상 켜진 날(정의가 있으면 true) */
    scheduled: boolean;
    triggered: boolean;
    /** 실제 결과: 'called' 또는 생략 사유 */
    outcome: 'called' | WaitSkip | null;
    /** INT-01 진행 중·직후라 띠 안에서 미룬 시간(초) */
    int01DeferSec: number;
    /** 같은 사람이 8초 안에 INT-01로 말해 재호출 문구를 씀 */
    callAgain: boolean;
    /** 잠깐만! 진행 중·해소 뒤 차단 시간 안에 INT-01 말걸기가 시작된 횟수 — 0이어야 함 */
    int01Violations: number;
    choice: 'disguise' | 'dash' | null;
    /** 예고 시작 → 선택 창 시작(초). 선택 창 없이 게이트에 닿으면 null */
    tellToDecideSec: number | null;
    cancel: WaitSkip | null;
    callerOffscreen: boolean | null;
    /** 돌파 뒤 첫 게이트 시도 결과 */
    gateFirstAfterDash: 'pass' | 'fail' | null;
  };
  graze?: {
    count: number;
    /** 띠에 들어왔지만 연출 안 함: 쿨다운·하루 상한·다른 연출 중 */
    skipCooldown: number;
    skipCap: number;
    skipBlocked: number;
    /** 추가 실제 시간 합(초) = Σ slowMoSec × (1 − slowMoScale) */
    extraRealSec: number;
    /** 연출 시각(판 시간) */
    at: number[];
  };
  hide?: {
    /** 오늘 놓인 숨는 곳 수·칸(x,y) */
    spots: number;
    spotTiles: string[];
    placementShort: number;
    entries: number;
    /** 하루 숨은 시간 합(초, 들어가기·나오기 제외) / 1회 최장 */
    totalSec: number;
    maxSessionSec: number;
    exits: Record<HideExitReason, number>;
    stuffy: number;
    /** 숨기로 추가로 식은 의심 합(기본 감소 제외, ≤ dailyExtraDecayCap) */
    extraDecay: number;
    /** 상한·조건 때문에 '숨기'를 못 누른 횟수(버튼 흐림) */
    deniedLimit: number;
    checks: {
      at: number; reason: 'seen' | 'long' | 'same'; npc: string; tellSec: number; waitSec: number; walkSec: number; peekTellSec: number;
      /** 전조 + 대기 + 걷기 + 들여다보기 전조(초, ≥ minEscapeSec) */
      escapeSec: number; pathTiles: number; fake: boolean; offscreenAtTell: boolean; result: HideCheckResult | null;
    }[];
    checkSkip: { cap: number; cooldown: number; active: number; nochecker: number };
    found: number;
    /** 들킴 전후 의심 */
    foundSus: [number, number][];
    /** 화면 밖 들여다보기에서 판정한 횟수 — 0이어야 함 */
    offscreenPeekJudged: number;
    /** 전조 < minNoticeSec 또는 여유 < minEscapeSec — 0이어야 함 */
    tellViolations: number;
    escapeViolations: number;
    /** 숨은 동안 의심이 오른 스텝 수 — 0이어야 함(들킴 가산 제외) */
    riseWhileHidden: number;
    botEnters: number;
  };
}

/** ④ 지금 숨기 상태(표시용) */
export interface HideView {
  readonly state: 'enter' | 'in' | 'exit';
  readonly spot: HideSpot;
  /** 이번에 숨은 시간(초) / 1회 상한 */
  readonly sec: number;
  readonly maxSec: number;
}

/** ④ 확인 상사(표시용) */
export interface HideCheckView {
  readonly npc: PatrolNpc;
  readonly stage: 'tell' | 'wait' | 'walk' | 'peekTell' | 'peek' | 'shrug' | 'back';
  readonly spot: HideSpot;
  /** 들여다보기 방향이 왼쪽(스프라이트 setFlipX) */
  readonly leanLeft: boolean;
  readonly moving: boolean;
}

/** DaySim이 넘기는 좁은 창(런타임이 DaySim 내부를 직접 만지지 않게) */
export interface LtHost {
  readonly floor: FloorSim;
  readonly day: number;
  readonly seed: string;
  readonly zones: readonly { readonly id: string; readonly rect: readonly [number, number, number, number] }[];
  readonly gate: Tile;
  time(): number;
  inLeave(): boolean;
  /** 퇴근 단계가 '게이트까지 걷기'인가(가방 챙김 끝, 게이트 통과 전) */
  walkingToGate(): boolean;
  gateOpen(): boolean;
  clockMin(): number;
  pathStepsToGate(): number | null;
  /** 멈춤 = 위장(손 뗀 정지). 패드를 누른 채 막힌 정지는 아님 */
  playerStopped(): boolean;
  /** 다른 말걸기·방해·얼음 중 */
  busy(): boolean;
  /** 화면 안 인물 중 '돌아보기 직전(turning)'이 있음 */
  turningThreat(): boolean;
  /** 호출에 쓸 수 없는 인물(회의·응대·말걸기·순시 대본 중) */
  unavailable(npc: PatrolNpc): boolean;
  /** 이 인물의 말걸기가 INT-01(팀장 말걸기)인가 */
  int01Npc(npc: PatrolNpc): boolean;
  /** ③ 위장 정착(손 뗀 정지 + 안착) */
  playerSettledStill(): boolean;
  /** ③ 다른 연출·입력 중이라 스침 연출 금지(튜토리얼 슬로·게이트·적발·추궁·말걸기·인사 QTE) */
  grazeBlocked(): boolean;
  /** ③ 마지막 fun.safe 연출 시각(없으면 −∞) */
  lastSafeAt(): number;
  inPlay(): boolean;
  /** ④ 지금 '숨기'를 시작할 수 있는 상태(미션 행동·말걸기·QTE·얼음·추궁·게이트 아님, 칸 중심 정지) */
  canHideNow(): boolean;
  /** ④ 숨은 채로 있을 수 없는 사건(인사 QTE·추궁·대표님 얼음·말걸기) → 즉시 나옴 */
  hideInterrupted(): boolean;
  /** ④ 들킴: fun.marked 찍힘(켜진 날만) */
  markFromHide(): void;
  /** ④ 이 인물의 시선이 판정에 들어가는가(배경 인물 등 제외) */
  gazeCounts(npc: PatrolNpc): boolean;
  push(e: LtEvent | { t: number; type: 'say'; npc: string; key: string; sec: number } | { t: number; type: 'toast'; key: string }): void;
  hint(key: string): void;
}

const ROLE = 'returnee';
/** ③ 콘 가장자리 거리 근사: 반지름 단계 × 방향 수(판정 아님, 연출 조건) */
const GRAZE_RINGS = 4;
const GRAZE_DIRS = 16;

/**
 * ③ 점 target에서 실제 콘 영역(가림 반영)까지 거리 근사(칸). 콘 안 = 0, maxDist 안에 없으면 Infinity.
 * [근사] maxDist를 GRAZE_RINGS 단계로 나눈 원 위 GRAZE_DIRS 점을 canSee로 검사(판정과 같은 함수)
 */
export function coneEdgeDist(map: GridMap, npc: PatrolNpc, target: { x: number; y: number }, maxDist: number): number {
  const c = npc.cone;
  if (Math.hypot(target.x - npc.x, target.y - npc.y) > c.range + maxDist + 1e-9) return Infinity;
  if (canSee(map, npc.pos, npc.facing, c, target)) return 0;
  for (let r = 1; r <= GRAZE_RINGS; r++) {
    const d = (maxDist * r) / GRAZE_RINGS;
    for (let k = 0; k < GRAZE_DIRS; k++) {
      const a = (k / GRAZE_DIRS) * Math.PI * 2;
      if (canSee(map, npc.pos, npc.facing, c, { x: target.x + Math.cos(a) * d, y: target.y + Math.sin(a) * d })) return d;
    }
  }
  return Infinity;
}
const SAY_SEC = 1.6;
/** ④ 페이크 '아닌가…' 멈칫 시간(표시 대사 길이와 같음) */
const SHRUG_SEC = 0.8;
/** ④ QA 봇: 나온 뒤 다시 숨기까지 최소 간격(같은 스텝 재진입 방지) */
const BOT_REENTER_GAP_SEC = 2;

export function isReturnee(npc: PatrolNpc): boolean { return npc.def.role === ROLE; }

interface Returnee {
  npc: PatrolNpc;
  slot: number;
  stage: 'walk' | 'glance' | 'seated';
  arrowFrom: number;
  seen: boolean;
  rng: Rng;
}

type WcStage = 'idle' | 'armed' | 'tell' | 'decide' | 'talk' | 'dash' | 'done' | 'off';

type HideState = 'none' | 'enter' | 'in' | 'exit';
type CheckStage = 'tell' | 'wait' | 'walk' | 'peekTell' | 'peek' | 'shrug' | 'back';

/** ④ 확인 상사 진행. 상사는 '붙잡힘'(DaySim npcFrozen = 콘·말걸기·갱신 없음) 상태로 폴리라인을 걷고, 끝나면 원래 좌표·방향으로 돌아가 풀림 */
interface HideCheck {
  npc: PatrolNpc;
  spot: number;
  stage: CheckStage;
  left: number;
  /** 원래 좌표·방향(복귀 지점) */
  ox: number; oy: number; of: number;
  /** 원래 좌표 → 출발 칸 중심 → 경로 칸 중심들(마지막 = 들여다보는 칸) */
  pts: { x: number; y: number }[];
  /** 누적 거리 */
  cum: number[];
  /** 지금 거리 / 목표 거리(페이크면 절반) */
  s: number;
  goal: number;
  speed: number;
  fake: boolean;
  rec: NonNullable<LtStats['hide']>['checks'][number];
}

/**
 * 하루 런타임. DaySim이 퇴근 구간 매 고정 스텝 끝에 step()을 부른다(FloorSim.step 뒤).
 */
export class LocalTensionRuntime {
  readonly stats: LtStats = {};
  // ① 상태
  private otNext = 0;
  private otPend: { slot: number; entry: number | null; arrowAt: number; firstAt: number; retryAt: number } | null = null;
  private returnees: Returnee[] = [];
  private otToasted = false;
  // ② 상태
  private wc: WcStage = 'idle';
  private wcNpc: PatrolNpc | null = null;
  private wcLeft = 0;
  private wcStopped = 0;
  private wcCallAt = 0;
  private wcGateHit = false;
  private wcEnteredBand = false;
  private gateMulLeft = 0;
  private wcDoneAt = -Infinity;
  private wcInt01Deferred = false;
  private int01LastAt = -Infinity;
  private int01LastActor: string | null = null;
  private int01Was = false;
  // ③ 상태
  private grazeBand = new Map<PatrolNpc, boolean>();
  private grazeLastAt = -Infinity;
  // ④ 상태
  private hs: HideState = 'none';
  private hSpot = -1;
  private hLeft = 0;
  private hSec = 0;
  private hStuffy = false;
  private hLongChecked = false;
  private hLastExit = new Map<number, number>();
  private hTutorial = false;
  private chk: HideCheck | null = null;
  private chkLastEnd = -Infinity;
  private chkCount = 0;
  private chkLastFake = false;
  private hSus = 0;

  constructor(readonly def: LocalTensionDef, private readonly host: LtHost) {
    if (def.overtimeReturn) {
      this.stats.overtime = {
        planned: def.overtimeReturn.slots.length, announced: 0, spawned: 0, skipCapFloor: 0, skipCapScreen: 0, skipOnscreen: 0, skipNoDest: 0, skipGate: 0,
        spawnInsideMargin: 0, capViolations: 0, leads: [], arrived: 0, gazeSec: 0, gazeTopSec: 0,
      };
    }
    if (def.waitCall) {
      this.stats.waitCall = {
        scheduled: true, triggered: false, outcome: null, int01DeferSec: 0, callAgain: false, int01Violations: 0,
        choice: null, tellToDecideSec: null, cancel: null, callerOffscreen: null, gateFirstAfterDash: null,
      };
      if (def.waitCall.skipCeo) { this.wc = 'off'; this.stats.waitCall.outcome = 'ceo'; this.stats.waitCall.cancel = 'ceo'; }
    }
    if (def.graze) this.stats.graze = { count: 0, skipCooldown: 0, skipCap: 0, skipBlocked: 0, extraRealSec: 0, at: [] };
    if (def.hide) {
      this.stats.hide = {
        spots: def.hide.spots.length, spotTiles: def.hide.spots.map((x) => `${x.tile.x},${x.tile.y}`), placementShort: def.hide.placementShort,
        entries: 0, totalSec: 0, maxSessionSec: 0, exits: { manual: 0, auto: 0, cap: 0, found: 0, interrupt: 0, bot: 0 }, stuffy: 0, extraDecay: 0, deniedLimit: 0,
        checks: [], checkSkip: { cap: 0, cooldown: 0, active: 0, nochecker: 0 }, found: 0, foundSus: [], offscreenPeekJudged: 0,
        tellViolations: 0, escapeViolations: 0, riseWhileHidden: 0, botEnters: 0,
      };
    }
  }

  /** ② 잠깐만! 진행 중 + 해소 뒤 N초: INT-01 새 말걸기 시작 금지(DaySim.talkAllowed) */
  get blocksInt01(): boolean {
    if (!this.def.waitCall) return false;
    if (this.wc === 'tell' || this.wc === 'decide' || this.wc === 'talk' || this.wc === 'dash') return true;
    return this.wc === 'done' && this.host.time() - this.wcDoneAt < this.def.waitCall.int01.blockedDuringAndAfterSec - 1e-9;
  }

  // ── DaySim 훅 ─────────────────────────────────────────

  /** ② 위장 대화 중: 패드 잠금 */
  get padLocked(): boolean { return this.wc === 'talk'; }
  /** ② 위장 대화 중: 의심 상승 0(disguise.suspicionPerSec 0, D-043과 같음) */
  get muteSuspicion(): boolean { return this.wc === 'talk'; }
  /** ② 돌파 뒤 다음 게이트 시도 칸 배율(1 = 없음) */
  get gateWindowMul(): number { return this.gateMulLeft > 0 ? this.def.waitCall!.gateWindowMul : 1; }

  /** 게이트 시도 1회 소모(DaySim.gateTap) */
  onGateAttempt(hit: boolean): void {
    if (this.gateMulLeft <= 0) return;
    this.gateMulLeft--;
    const w = this.stats.waitCall;
    if (w && w.gateFirstAfterDash === null) w.gateFirstAfterDash = hit ? 'pass' : 'fail';
  }

  /** 판 종료: 호출 띠에 닿기 전에 끝난 날(적발·야근 등)을 생략 사유 'unreached'로 기록(이벤트 없음) */
  onEnd(): void {
    if (this.chk) this.endCheck('abort', true);
    const w = this.stats.waitCall;
    if (w && w.outcome === null) { w.outcome = 'unreached'; w.cancel = 'unreached'; }
  }

  /** 이어하기: 진행 중이던 호출 정리(복귀자는 그대로) */
  onContinue(): void {
    if (this.hs !== 'none') this.hideOut('interrupt', true);
    if (this.chk) this.endCheck('abort', true);
    if (this.wc === 'tell' || this.wc === 'decide' || this.wc === 'talk' || this.wc === 'dash') this.finishWait();
    const w = this.stats.waitCall;
    if (w && w.outcome === 'unreached' && this.wc === 'idle') { w.outcome = null; w.cancel = null; }
  }

  /** 퇴근 구간 시작 1회 */
  onLeaveStart(): void {
    const ot = this.def.overtimeReturn;
    if (ot && ot.slots.length > 0 && ot.tutorialKey) this.host.hint(ot.tutorialKey);
    if (this.def.waitCall?.skipCeo) this.host.push({ t: this.host.time(), type: 'waitCall', stage: 'cancel', reason: 'ceo' });
  }

  ownsNpc(npc: PatrolNpc): boolean { return isReturnee(npc); }

  // ── ④ DaySim 훅 ───────────────────────────────────────

  /** ④ 숨어 있음(들어가기 끝 ~ 나오기 시작 전): 콘 면역(coneImmune) */
  get hidden(): boolean { return this.hs === 'in' && !!this.def.hide?.coneImmune; }
  /** ④ 숨기 동작 중(들어가기·숨음·나오기): 패드 잠금, 말걸기 시작 금지 */
  get hideBusy(): boolean { return this.hs !== 'none'; }
  /** ④ 말걸기 시작 금지 */
  get blocksTalk(): boolean { return this.hs !== 'none' && !!this.def.hide?.talkCannotStart; }
  /** ④ 정의로운 동료 발견 금지 */
  get blocksSnitch(): boolean { return this.hs !== 'none' && !!this.def.hide?.snitchCannotSpot; }
  /** ④ 확인하러 오는 상사(붙잡힘: 갱신·콘·말걸기 없음, DaySim npcFrozen) */
  holdsNpc(npc: PatrolNpc): boolean { return this.chk?.npc === npc; }

  // ── 표시용(씬·QA) ─────────────────────────────────────

  /** ① 화면 가장자리 화살표: 예고 중 입구 + 화면 밖에서 걷는 복귀자 */
  arrows(): { x: number; y: number; npc: PatrolNpc | null }[] {
    const out: { x: number; y: number; npc: PatrolNpc | null }[] = [];
    const ot = this.def.overtimeReturn;
    if (!ot) return out;
    const p = this.otPend;
    if (p && p.entry !== null) { const t = ot.entries[p.entry]!.tile; out.push({ x: t.x + 0.5, y: t.y + 0.5, npc: null }); }
    for (const r of this.returnees) if (r.stage === 'walk' && !this.host.floor.isOnScreen(r.npc)) out.push({ x: r.npc.x, y: r.npc.y, npc: r.npc });
    return out;
  }

  /** ② 지금 호출 상태(표시용). null = 없음 */
  get waitView(): { stage: 'tell' | 'decide' | 'talk' | 'dash'; npc: PatrolNpc; left: number } | null {
    if (!this.wcNpc || (this.wc !== 'tell' && this.wc !== 'decide' && this.wc !== 'talk' && this.wc !== 'dash')) return null;
    return { stage: this.wc, npc: this.wcNpc, left: this.wcLeft };
  }

  returneeIndex(npc: PatrolNpc): number { return this.returnees.find((r) => r.npc === npc)?.slot ?? -1; }

  /** ④ 지금 숨기 상태(없으면 null) */
  get hideView(): HideView | null {
    const h = this.def.hide;
    if (!h || this.hs === 'none') return null;
    return { state: this.hs, spot: h.spots[this.hSpot]!, sec: this.hSec, maxSec: h.maxHideSec };
  }

  /** ④ 확인 상사(없으면 null) */
  get checkView(): HideCheckView | null {
    const c = this.chk, h = this.def.hide;
    if (!c || !h) return null;
    const sp = h.spots[c.spot]!;
    return { npc: c.npc, stage: c.stage, spot: sp, leanLeft: sp.tile.x + 0.5 < c.npc.x - 1e-6, moving: c.stage === 'walk' || c.stage === 'back' };
  }

  /** ④ 화면 밖 확인 상사 화살표(전조·대기·걷기·들여다보기 전조) */
  checkArrow(): PatrolNpc | null {
    const c = this.chk;
    if (!c || c.stage === 'peek' || c.stage === 'shrug' || c.stage === 'back') return null;
    return this.host.floor.isOnScreen(c.npc) ? null : c.npc;
  }

  /** ④ '숨기' 가능한 숨는 곳(지금 칸이 그 곳의 버튼 칸). 하루 상한이면 limited = true(버튼 흐림 + 문구) */
  hideOffer(): { spot: HideSpot; index: number; limited: boolean } | null {
    const h = this.def.hide;
    if (!h || this.hs !== 'none' || !this.host.inPlay()) return null;
    const t = this.host.floor.player.tile;
    const i = h.spots.findIndex((sp) => sp.entries.some((e) => e.x === t.x && e.y === t.y));
    if (i < 0 || !this.host.canHideNow() || !this.host.floor.player.stoppedAtCenter) return null;
    return { spot: h.spots[i]!, index: i, limited: this.hideLimited() };
  }

  private hideLimited(): boolean {
    const h = this.def.hide!, st = this.stats.hide!;
    return st.entries >= h.dailyEntries || st.totalSec >= h.dailyHideSecCap - 1e-9;
  }

  /** ④ 숨기(행동 버튼 '숨기'). 반환: 들어갔는가 */
  enterHide(bot = false): boolean {
    const o = this.hideOffer();
    const h = this.def.hide;
    if (!o || !h) return false;
    const st = this.stats.hide!, now = this.host.time(), f = this.host.floor;
    if (o.limited) {
      st.deniedLimit++;
      if (h.ui.limitKey) this.host.push({ t: now, type: 'toast', key: h.ui.limitKey });
      this.host.push({ t: now, type: 'hide', stage: 'limit', spot: o.spot.id });
      return false;
    }
    // 트리거 ①(들어가는 걸 화면 안 상사가 보고 있었음)·③(같은 곳을 나온 지 N초 안) — 들어가기 전에 판단
    const c = h.check;
    const seen = c.seenEntering && f.npcs.some((n) => !!n.def.actorId && c.checkers.includes(n.def.actorId) && n.gazeMultiplier > 0 && f.isOnScreen(n)
      && !this.holdsNpc(n) && this.host.gazeCounts(n) && c.seenStages.includes(f.threatOfNpc(n)));
    const last = this.hLastExit.get(o.index);
    const same = last !== undefined && now - last <= c.sameSpotWithinSec + 1e-9;
    f.player.teleport(o.spot.tile);
    f.destination = null;
    this.hs = 'enter'; this.hSpot = o.index; this.hLeft = h.enterSec; this.hSec = 0; this.hStuffy = false; this.hLongChecked = false;
    st.entries++;
    if (bot) st.botEnters++;
    this.host.push({ t: now, type: 'hide', stage: 'enter', spot: o.spot.id });
    if (!this.hTutorial && h.tutorialKey) { this.hTutorial = true; this.host.hint(h.tutorialKey); }
    if (seen) this.tryCheck('seen');
    else if (same) this.tryCheck('same');
    return true;
  }

  /** ④ 나가기(행동 버튼). 반환: 나가기 시작했는가 */
  exitHide(bot = false): boolean {
    if (this.hs !== 'in' && this.hs !== 'enter') return false;
    this.hideOut(bot ? 'bot' : 'manual', false);
    return true;
  }

  /** 나오기 시작(instant = 나오기 동작 없이 바로 끝) */
  private hideOut(reason: HideExitReason, instant: boolean): void {
    const h = this.def.hide!, st = this.stats.hide!, now = this.host.time();
    const sp = h.spots[this.hSpot]!;
    st.exits[reason]++;
    st.maxSessionSec = Math.max(st.maxSessionSec, this.hSec);
    this.host.push({ t: now, type: 'hide', stage: 'exit', spot: sp.id, reason });
    if (instant || h.exitSec <= 0) this.hideDone();
    else { this.hs = 'exit'; this.hLeft = h.exitSec; }
  }

  private hideDone(): void {
    const sp = this.def.hide!.spots[this.hSpot]!;
    this.hLastExit.set(this.hSpot, this.host.time());
    this.hs = 'none';
    this.host.push({ t: this.host.time(), type: 'hide', stage: 'out', spot: sp.id });
  }

  // ── 진행 ─────────────────────────────────────────────

  step(dt: number): void {
    if (this.def.hide) this.hideStep(dt);
    if (this.def.graze && this.host.inPlay()) this.grazeStep();
    if (!this.host.inLeave()) return;
    if (this.def.overtimeReturn) this.overtimeStep(dt);
    if (this.def.waitCall) this.waitStep(dt);
  }

  // ── ① 조여오는 퇴근 시간 ─────────────────────────────

  private late(): number { return this.host.clockMin() - this.def.overtimeReturn!.startClockMin; }

  private inZone(t: Tile, ids: readonly string[]): boolean {
    for (const z of this.host.zones) {
      if (!ids.includes(z.id)) continue;
      const [x, y, w, h] = z.rect;
      if (t.x >= x && t.x < x + w && t.y >= y && t.y < y + h) return true;
    }
    return false;
  }

  /** 칸 중심이 화면 밖 + 여유 칸 밖인가(카메라 없으면 화면 밖 없음 = false) */
  private offscreenBy(t: Tile, margin: number): boolean {
    const cam = this.host.floor.camera;
    if (!cam) return false;
    const cx = t.x + 0.5, cy = t.y + 0.5;
    if (cy < cam.visibleTop - margin || cy > cam.visibleBottom + margin) return true;
    return cam.scrollsHorizontally && (cx < cam.visibleLeft - margin || cx > cam.visibleRight + margin);
  }

  private onScreenCount(): number {
    const f = this.host.floor;
    let n = 1; // 플레이어
    for (const x of f.npcs) if (x.mode !== 'spawn' && f.isOnScreen(x)) n++;
    return n;
  }

  /** 상한 검사: 생성하면 층·화면 인원이 상한 안인가. 화면 = 보수적으로 '지금 화면 인원 + 1'(곧 화면에 들어올 수 있음) */
  private capFull(): 'cap_floor' | 'cap_screen' | null {
    const ot = this.def.overtimeReturn!;
    if (this.host.floor.npcs.length + 1 + 1 > ot.maxOnFloor) return 'cap_floor';
    if (this.onScreenCount() + 1 > ot.maxOnScreen) return 'cap_screen';
    return null;
  }

  /** 시드 값으로 회전 시작해 조건 맞는 첫 후보 */
  private pickFrom<T>(list: readonly T[], pick: number, ok: (x: T, i: number) => boolean): number | null {
    const n = list.length;
    if (n === 0) return null;
    const s = Math.min(n - 1, Math.floor(pick * n));
    for (let k = 0; k < n; k++) { const i = (s + k) % n; if (ok(list[i]!, i)) return i; }
    return null;
  }

  private skip(slot: number, reason: 'cap_floor' | 'cap_screen' | 'onscreen' | 'nodest' | 'gate'): void {
    const s = this.stats.overtime!;
    if (reason === 'cap_floor') s.skipCapFloor++; else if (reason === 'cap_screen') s.skipCapScreen++;
    else if (reason === 'onscreen') s.skipOnscreen++; else if (reason === 'nodest') s.skipNoDest++; else s.skipGate++;
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'skip', slot, reason });
    this.otPend = null;
    this.otNext = Math.max(this.otNext, slot + 1);
  }

  private overtimeStep(dt: number): void {
    const ot = this.def.overtimeReturn!;
    const now = this.host.time();
    // 기존 복귀자: 화면 진입 기록·도착 힐끔·착석·시선 기여 집계
    this.returneeStep(dt);
    if (ot.stopAfterGate && this.host.gateOpen()) {
      if (this.otPend) this.skip(this.otPend.slot, 'gate');
      while (this.otNext < ot.slots.length) this.skip(this.otNext, 'gate');
      return;
    }
    // 새 회차 예고 시작
    if (!this.otPend && this.otNext < ot.slots.length) {
      const k = this.otNext;
      const slot = ot.slots[k]!;
      if (this.late() + 1e-9 >= slot.lateSec - ot.announceSec) {
        this.otNext = k + 1;
        const cap = this.capFull();
        if (cap) { this.skip(k, cap); return; }
        this.otPend = { slot: k, entry: null, arrowAt: now, firstAt: now, retryAt: now };
      }
    }
    const p = this.otPend;
    if (!p) return;
    const slot = ot.slots[p.slot]!;
    // 입구 고르기(화면 밖 + 여유 칸). 없으면 retrySec마다 다시, 처음부터 maxDelaySec 넘게 밀리면 생략
    if (p.entry === null) {
      if (now + 1e-9 < p.retryAt) return;
      const e = this.pickFrom(ot.entries, slot.entryPick, (x) => this.offscreenBy(x.tile, ot.offscreenMarginTiles));
      if (e === null) {
        if (now - p.firstAt + ot.retrySec > ot.maxDelaySec + 1e-9) { this.skip(p.slot, 'onscreen'); return; }
        p.retryAt = now + ot.retrySec;
        return;
      }
      p.entry = e; p.arrowAt = now;
      this.stats.overtime!.announced++;
      const t = ot.entries[e]!;
      this.host.push({ t: now, type: 'overtime', stage: 'announce', slot: p.slot, entry: t.id, x: t.tile.x, y: t.tile.y });
      if (ot.toastKey && (!ot.toastOnlyFirst || !this.otToasted)) { this.otToasted = true; this.host.push({ t: now, type: 'toast', key: ot.toastKey }); }
      return;
    }
    // 생성: 화살표가 announceSec 이상 먼저 떠 있었고, 지체 시각에 닿았을 때
    if (now - p.arrowAt + 1e-9 < ot.announceSec || this.late() + 1e-9 < slot.lateSec) return;
    if (!this.offscreenBy(ot.entries[p.entry]!.tile, ot.offscreenMarginTiles)) {
      // 그 사이 화면이 입구 쪽으로 옴 → 다른 화면 밖 입구로 다시 예고(화살표 선행 보장), 없으면 재시도
      p.entry = null; p.retryAt = now;
      if (now - p.firstAt > ot.maxDelaySec + 1e-9) this.skip(p.slot, 'onscreen');
      return;
    }
    const cap = this.capFull();
    if (cap) { this.skip(p.slot, cap); return; }
    const entry = ot.entries[p.entry]!;
    const map = this.host.floor.map;
    let path: Tile[] | null = null;
    const d = this.pickFrom(ot.destinations, slot.destPick, (x) => {
      if (x.tile.x === entry.tile.x && x.tile.y === entry.tile.y) return false;
      const pt = findPath(map, entry.tile, x.tile);
      if (!pt || pt.length === 0 || pt.some((q) => this.inZone(q, ot.forbidZones))) return false;
      path = pt;
      return true;
    });
    if (d === null || !path) { this.skip(p.slot, 'nodest'); return; }
    this.spawn(p.slot, entry, ot.destinations[d]!, p.arrowAt);
    this.otPend = null;
  }

  private spawn(slot: number, entry: { id: string; tile: Tile }, dest: { id: string; tile: Tile }, arrowFrom: number): void {
    const ot = this.def.overtimeReturn!, w = ot.walker, f = this.host.floor;
    const id = `ot_returnee_${slot}`;
    const def: NpcDef = {
      id, name: '', role: ROLE, patrolId: id,
      cone: { range: w.range, halfAngleDeg: w.halfAngleDeg }, coneActiveIn: w.coneActiveIn,
      speedTilesPerSec: w.speedTilesPerSec, gazeMultiplier: w.gazeMultiplier,
      tellSec: w.glanceTellSec, stopLookTellSec: w.glanceTellSec, turnTellSec: w.turnTellSec, returnSec: w.returnSec,
      lookSec: w.glanceLookSec, lookChance: 0, glanceBackChancePerTile: 0,
      waypoints: [{ x: entry.tile.x, y: entry.tile.y, waitSec: 0, lookChance: 0 }, { x: dest.tile.x, y: dest.tile.y, waitSec: 1e6, lookChance: 0 }],
      loop: false, seated: false, passable: true,
      fake: { chance: 0, capChance: 0 },
    };
    const rng = createRng(`${this.host.seed}|overtime-${slot}`);
    const npc = f.addNpc(def, rng);
    const s = this.stats.overtime!;
    s.spawned++;
    if (!this.offscreenBy(entry.tile, this.def.overtimeReturn!.offscreenMarginTiles)) s.spawnInsideMargin++;
    if (f.npcs.length + 1 > ot.maxOnFloor || this.onScreenCount() > ot.maxOnScreen) s.capViolations++;
    this.returnees.push({ npc, slot, stage: 'walk', arrowFrom, seen: f.isOnScreen(npc), rng });
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'spawn', slot, npc: id, entry: entry.id, dest: dest.id, x: entry.tile.x, y: entry.tile.y });
  }

  private returneeStep(dt: number): void {
    const f = this.host.floor, ot = this.def.overtimeReturn!, s = this.stats.overtime!;
    const now = this.host.time();
    let top = 0, any = false;
    for (let i = 0; i < f.npcs.length; i++) {
      if (!f.seeing[i]) continue;
      const n = f.npcs[i]!;
      if (isReturnee(n)) any = true; else top = Math.max(top, n.gazeMultiplier);
    }
    if (any) {
      s.gazeSec += dt;
      const rMax = Math.max(...this.returnees.filter((r) => f.seeing[f.npcs.indexOf(r.npc)]).map((r) => r.npc.gazeMultiplier));
      if (rMax >= top) s.gazeTopSec += dt;
    }
    for (const r of this.returnees) {
      if (!f.npcs.includes(r.npc)) continue;
      if (!r.seen && f.isOnScreen(r.npc)) {
        r.seen = true;
        const lead = now - r.arrowFrom;
        s.leads.push(lead);
        this.host.push({ t: now, type: 'overtime', stage: 'onscreen', slot: r.slot, npc: r.npc.def.id, leadSec: lead });
      }
      const last = r.npc.def.waypoints.length - 1;
      if (r.stage === 'walk' && r.npc.waypointIndex === last && r.npc.mode === 'wait') {
        s.arrived++;
        this.host.push({ t: now, type: 'overtime', stage: 'arrive', slot: r.slot, npc: r.npc.def.id });
        const lk = ot.lineKeys.length ? ot.lineKeys[r.slot % ot.lineKeys.length]! : null;
        if (lk) this.host.push({ t: now, type: 'say', npc: r.npc.def.id, key: lk, sec: SAY_SEC });
        // 도착 힐끔 1회: 플레이어 쪽(전조 glanceTellSec ≥ minTellSec, 페이크 없음)
        const p = f.player.pos;
        const ok = r.npc.forceLook(Math.atan2(p.y - r.npc.y, p.x - r.npc.x), r.rng, { tellSec: ot.walker.glanceTellSec, lookSec: ot.walker.glanceLookSec });
        r.stage = ok ? 'glance' : 'seated';
        if (!ok) this.seat(r);
      } else if (r.stage === 'glance' && r.npc.mode === 'wait') this.seat(r);
    }
  }

  private seat(r: Returnee): void {
    r.stage = 'seated';
    r.npc.suppressed = true; // 야근 모드: 콘 꺼짐(afterArrive seated_no_cone)
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'seated', slot: r.slot, npc: r.npc.def.id });
  }

  // ── ② 막판 '잠깐만!' ─────────────────────────────────

  private cancelWait(reason: WaitSkip): void {
    this.wc = 'off';
    this.stats.waitCall!.cancel = reason;
    this.stats.waitCall!.outcome = reason;
    this.host.push({ t: this.host.time(), type: 'waitCall', stage: 'cancel', reason });
  }

  private finishWait(): void {
    if (this.wc === 'dash') this.host.floor.extraSpeedMul = 1;
    if (this.wcNpc) this.host.push({ t: this.host.time(), type: 'waitCall', stage: 'done', npc: this.wcNpc.def.id });
    this.wc = 'done';
    this.wcDoneAt = this.host.time();
  }

  private pickCaller(): PatrolNpc | null {
    const wc = this.def.waitCall!, f = this.host.floor;
    for (const actor of wc.callers) {
      // 팀장은 내 팀장만. 옆 팀 팀장(p_tl2_*, instance 2)은 부르지 않음
      const n = f.npcs.find((x) => x.def.actorId === actor && !(x.def.patrolId ?? '').startsWith('p_tl2') && !this.host.unavailable(x));
      if (n) return n;
    }
    return null;
  }

  private waitStep(dt: number): void {
    const wc = this.def.waitCall!, h = this.host, f = h.floor;
    const now = h.time();
    // T-291: INT-01 말걸기 추적(진행 중·마지막 시각·누구). 차단 구간 안에 시작되면 위반 집계(QA, 0이어야 함)
    const tn = f.talkingNpc;
    const engaged = f.npcs.find((n) => h.int01Npc(n) && (f.talkingNpc === n || (n.mode === 'tell' && n.tellKind === 'talk'))) ?? null;
    const int01Active = !!tn && h.int01Npc(tn) && f.player.mode === 'talked';
    if (engaged) { this.int01LastAt = now; this.int01LastActor = engaged.def.actorId ?? null; }
    if (engaged && !this.int01Was && this.blocksInt01) this.stats.waitCall!.int01Violations++;
    this.int01Was = !!engaged;
    switch (this.wc) {
      case 'idle':
      case 'armed': {
        if (h.gateOpen()) { this.cancelWait('gate'); return; }
        if (!h.walkingToGate()) return;
        const n = h.pathStepsToGate();
        if (n === null) return;
        const [lo, hi] = wc.pathTilesToGate;
        const inBand = n >= lo && n <= hi;
        if (!inBand) {
          // 띠를 지나쳤거나(가까워짐) 띠에 들어왔다가 나가면 그날은 없음(보충 없음)
          if (n < lo || this.wcEnteredBand) this.cancelWait(this.wcInt01Deferred ? 'band_int01' : 'band');
          return;
        }
        this.wcEnteredBand = true;
        this.wc = 'armed';
        const g = wc.int01;
        if (g.deferWhileActive && (int01Active || (this.int01LastAt > -Infinity && now - this.int01LastAt < g.afterMinGapSec - 1e-9))) {
          this.wcInt01Deferred = true; this.stats.waitCall!.int01DeferSec += dt;
          return;
        }
        if (wc.requirePlayerMoving && f.player.mode !== 'moving') return;
        if (wc.requireNoActiveTalkOrInterrupt && h.busy()) return;
        if (wc.requireNoTurningThreat && h.turningThreat()) return;
        const npc = this.pickCaller();
        if (!npc) { this.cancelWait('nocaller'); return; }
        this.wcNpc = npc; this.wc = 'tell'; this.wcLeft = wc.tellSec; this.wcStopped = 0; this.wcCallAt = now; this.wcGateHit = false;
        const off = !f.isOnScreen(npc);
        const st = this.stats.waitCall!;
        // 같은 사람이 recentSec 안에 INT-01로 말했으면 생략하지 않고 재호출 문구
        const again = !!g.recentCallKey && this.int01LastActor !== null && npc.def.actorId === this.int01LastActor && now - this.int01LastAt <= g.recentSec + 1e-9;
        st.triggered = true; st.callerOffscreen = off; st.outcome = 'called'; st.callAgain = again;
        h.push({ t: now, type: 'waitCall', stage: 'call', npc: npc.def.id, actor: npc.def.actorId ?? '', offscreen: off, again });
        const ck = again ? g.recentCallKey : wc.callKey;
        if (ck) h.push({ t: now, type: 'say', npc: npc.def.id, key: ck, sec: wc.tellSec + wc.decideSec });
        return;
      }
      case 'tell':
      case 'decide': {
        const stopped = h.playerStopped();
        if (stopped && (this.wc === 'decide' || wc.inputDuringTellCounts)) this.wcStopped += dt; else if (!stopped) this.wcStopped = 0;
        const g = h.gate, t = f.player.tile;
        if ((t.x === g.x && t.y === g.y) || !h.walkingToGate()) this.wcGateHit = true;
        if (this.wcGateHit) { this.dash(); return; }
        this.wcLeft -= dt;
        if (this.wc === 'tell') {
          if (this.wcLeft > 1e-9) return;
          this.wc = 'decide'; this.wcLeft = wc.decideSec;
          this.stats.waitCall!.tellToDecideSec = now - this.wcCallAt;
          h.push({ t: now, type: 'waitCall', stage: 'decide', npc: this.wcNpc!.def.id, sinceCallSec: now - this.wcCallAt });
          if (wc.hintKey) h.push({ t: now, type: 'toast', key: wc.hintKey });
        }
        if (this.wcStopped + 1e-9 >= wc.stoppedForSec) { this.disguise(); return; }
        if (this.wc === 'decide' && this.wcLeft <= 1e-9) { if (stopped) this.disguise(); else this.dash(); }
        return;
      }
      case 'talk':
        this.wcLeft -= dt;
        if (this.wcLeft <= 1e-9) this.finishWait();
        return;
      case 'dash':
        this.wcLeft -= dt;
        if (this.wcLeft <= 1e-9) this.finishWait();
        return;
      default:
        return;
    }
  }

  private disguise(): void {
    const wc = this.def.waitCall!, h = this.host, npc = this.wcNpc!;
    this.wc = 'talk'; this.wcLeft = wc.talkSec;
    this.stats.waitCall!.choice = 'disguise';
    // 돌아서기(표시 전용, 판정은 플레이어 방향을 쓰지 않음)
    const p = h.floor.player;
    p.facing = Math.atan2(npc.y - p.y, npc.x - p.x);
    h.push({ t: h.time(), type: 'waitCall', stage: 'disguise', npc: npc.def.id });
    if (wc.turnLineKey) h.push({ t: h.time(), type: 'say', npc: npc.def.id, key: wc.turnLineKey, sec: wc.talkSec });
  }

  private dash(): void {
    const wc = this.def.waitCall!, h = this.host, npc = this.wcNpc!;
    this.wc = 'dash'; this.wcLeft = wc.dashSpeedSec;
    this.stats.waitCall!.choice = 'dash';
    // 대가 = 다음 게이트 시도 칸 ×gateWindowMul(의심 0: 부르는 사람이 화면 밖일 수 있음)
    this.gateMulLeft = wc.gateWindowAttempts;
    h.floor.extraSpeedMul = wc.dashSpeedMul;
    h.push({ t: h.time(), type: 'waitCall', stage: 'dash', npc: npc.def.id });
    if (wc.dashLineKey) h.push({ t: h.time(), type: 'toast', key: wc.dashLineKey });
    if (wc.dashCallerLineKey) h.push({ t: h.time(), type: 'say', npc: npc.def.id, key: wc.dashCallerLineKey, sec: SAY_SEC });
  }

  // ── ③ 아슬아슬 연출(감지만, 판정 불변) ──────────────

  private grazeSource(n: PatrolNpc): boolean {
    const src = this.def.graze!.sources;
    if (isReturnee(n)) return src.includes('returnee');
    if (n.def.role === 'walker') return src.includes('walker');
    return !!n.def.actorId && src.includes(n.def.actorId);
  }

  private grazeStep(): void {
    const gz = this.def.graze!, h = this.host, f = h.floor, st = this.stats.graze!;
    const now = h.time();
    const p = f.player.pos;
    // ④ 숨지 않은 상태에서만(숨기 동작 중이면 스침 없음)
    const still = h.playerSettledStill() && this.hs === 'none';
    for (const n of f.npcs) {
      // 화면 안 주인의 켜진 실제 콘만(화면 밖·꺼진 콘 제외)
      const ok = this.grazeSource(n) && n.coneActive && !n.ignoresPlayer && n.gazeMultiplier > 0 && f.isOnScreen(n);
      const d = ok ? coneEdgeDist(f.map, n, p, gz.edgeDistTiles) : Infinity;
      const inBand = d > 0 && d <= gz.edgeDistTiles + 1e-9; // 콘 밖 + 1칸 이내
      const was = this.grazeBand.get(n) === true;
      this.grazeBand.set(n, inBand);
      if (!inBand || was || !still) continue;
      // 띠에 들어온 첫 틱
      if (st.count >= gz.maxPerDay) { st.skipCap++; continue; }
      if (now - this.grazeLastAt < gz.cooldownSec - 1e-9) { st.skipCooldown++; continue; }
      if (h.grazeBlocked() || now - h.lastSafeAt() < gz.skipIfFunSafeWithinSec - 1e-9) { st.skipBlocked++; continue; }
      st.count++;
      st.at.push(now);
      st.extraRealSec += gz.slowMoSec * (1 - gz.slowMoScale);
      this.grazeLastAt = now;
      h.push({ t: now, type: 'graze', npc: n.def.id, dist: d, nth: st.count });
    }
    if (this.grazeBand.size > f.npcs.length * 2) for (const k of [...this.grazeBand.keys()]) if (!f.npcs.includes(k)) this.grazeBand.delete(k);
  }

  // ── ④ 숨는 곳 + 확인하러 오는 상사 ───────────────────

  private hideStep(dt: number): void {
    const h = this.def.hide!, st = this.stats.hide!, host = this.host, f = host.floor;
    if (!host.inPlay() || f.outcome !== 'playing') return;
    const now = host.time();
    if (this.hs !== 'none' && host.hideInterrupted()) this.hideOut('interrupt', true);
    switch (this.hs) {
      case 'enter':
        this.hLeft -= dt;
        if (this.hLeft <= 1e-9) {
          this.hs = 'in'; this.hSus = f.suspicion.value;
          host.push({ t: now, type: 'hide', stage: 'in', spot: h.spots[this.hSpot]!.id });
        }
        break;
      case 'in': {
        this.hSec += dt; st.totalSec += dt;
        // 공정성: 숨은 동안 의심 상승 0(콘 면역). 지난 스텝 끝 값과 비교
        if (f.suspicion.value > this.hSus + 1e-9) st.riseWhileHidden++;
        // 의심 감소 decayPerSec(기본 감소와의 차이만 추가, 하루 dailyExtraDecayCap까지). 시선이 없을 때만(면역이라 항상 0)
        const base = f.rules.suspicion.decayPerSec;
        if (f.gazeNow === 0 && h.decayPerSec > base) {
          const amt = Math.min((h.decayPerSec - base) * dt, h.dailyExtraDecayCap - st.extraDecay, f.suspicion.value);
          if (amt > 0) { addSuspicion(f.suspicion, f.rules.suspicion, -amt); st.extraDecay += amt; }
        }
        this.hSus = f.suspicion.value;
        const sp = h.spots[this.hSpot]!;
        if (!this.hStuffy && this.hSec >= h.stuffyWarnSec - 1e-9) {
          this.hStuffy = true; st.stuffy++;
          host.push({ t: now, type: 'hide', stage: 'stuffy', spot: sp.id });
          if (h.ui.stuffyKey) host.push({ t: now, type: 'toast', key: h.ui.stuffyKey });
        }
        if (!this.hLongChecked && this.hSec > h.check.hiddenOverSec + 1e-9) { this.hLongChecked = true; this.tryCheck('long'); }
        if (this.hs !== 'in') break; // 확인에서 들킴 등
        if (this.hSec >= h.maxHideSec - 1e-9) {
          if (h.ui.autoExitKey) host.push({ t: now, type: 'toast', key: h.ui.autoExitKey });
          this.hideOut('auto', false);
        } else if (st.totalSec >= h.dailyHideSecCap - 1e-9) {
          if (h.ui.limitKey) host.push({ t: now, type: 'toast', key: h.ui.limitKey });
          this.hideOut('cap', false);
        }
        break;
      }
      case 'exit':
        this.hLeft -= dt;
        if (this.hLeft <= 1e-9) this.hideDone();
        break;
      default:
        break;
    }
    if (this.chk) this.checkStep(dt);
  }

  /** 확인 상사 출발 시도(트리거 1회). 상한·쿨다운·진행 중·후보 없음이면 기록만 */
  private tryCheck(reason: 'seen' | 'long' | 'same'): void {
    const h = this.def.hide!, c = h.check, st = this.stats.hide!, host = this.host, f = host.floor, now = host.time();
    if (this.chk) { st.checkSkip.active++; return; }
    if (this.chkCount >= c.maxPerDay) { st.checkSkip.cap++; return; }
    if (now - this.chkLastEnd < c.cooldownSec - 1e-9) { st.checkSkip.cooldown++; return; }
    const sp = h.spots[this.hSpot]!;
    let best: { npc: PatrolNpc; path: Tile[] } | null = null;
    for (const n of f.npcs) {
      if (!n.def.actorId || !c.checkers.includes(n.def.actorId) || isReturnee(n)) continue;
      if (n.suppressed || (n.mode !== 'walk' && n.mode !== 'wait') || host.unavailable(n) || !host.gazeCounts(n)) continue;
      const from = tileOf(n);
      for (const pk of sp.peeks) {
        const pt = findPath(f.map, from, pk);
        if (!pt || pt.length > c.maxPathTiles) continue;
        if (!best || pt.length < best.path.length) best = { npc: n, path: pt };
      }
    }
    if (!best) { st.checkSkip.nochecker++; return; }
    const n = best.npc, from = tileOf(n);
    const pts: { x: number; y: number }[] = [{ x: n.x, y: n.y }];
    for (const q of [from, ...best.path]) {
      const p = { x: q.x + 0.5, y: q.y + 0.5 }, last = pts[pts.length - 1]!;
      if (Math.abs(p.x - last.x) > 1e-9 || Math.abs(p.y - last.y) > 1e-9) pts.push(p);
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
    const L = cum[cum.length - 1]!;
    const speed = Math.max(0.5, n.def.speedTilesPerSec) * c.walkSpeedMul;
    const walkSec = L / speed;
    const fake = !(c.fakeNoConsecutive && this.chkLastFake) && (c.fakeRolls[this.chkCount] ?? 1) < c.fakeChance;
    // 최소 여유: 전조 + 걷기 + 들여다보기 전조 ≥ minEscapeSec. 모자라면 전조 뒤 그만큼 기다렸다 출발
    const waitSec = Math.max(0, c.minEscapeSec - (c.tellSec + walkSec + c.peekTellSec));
    const offscreen = !f.isOnScreen(n);
    const rec = {
      at: now, reason, npc: n.def.id, tellSec: c.tellSec, waitSec, walkSec, peekTellSec: c.peekTellSec,
      escapeSec: c.tellSec + waitSec + walkSec + c.peekTellSec, pathTiles: best.path.length, fake, offscreenAtTell: offscreen, result: null,
    };
    if (rec.tellSec < this.def.fairness.minNoticeSec - 1e-9) st.tellViolations++;
    if (!fake && rec.escapeSec < c.minEscapeSec - 1e-9) st.escapeViolations++;
    st.checks.push(rec);
    this.chk = { npc: n, spot: this.hSpot, stage: 'tell', left: c.tellSec, ox: n.x, oy: n.y, of: n.facing, pts, cum, s: 0, goal: fake ? L / 2 : L, speed, fake, rec };
    this.chkCount++;
    // 플레이어 쪽(숨는 곳)으로 고개(표시 전용: 붙잡힌 동안 콘 없음)
    n.facing = Math.atan2(sp.tile.y + 0.5 - n.y, sp.tile.x + 0.5 - n.x);
    host.push({ t: now, type: 'hideCheck', stage: 'tell', npc: n.def.id, spot: sp.id, offscreen });
    if (h.ui.checkTellKey) host.push({ t: now, type: 'say', npc: n.def.id, key: h.ui.checkTellKey, sec: c.tellSec });
  }

  /** 폴리라인 위 거리 s 지점으로 이동(dir 1 = 앞으로, −1 = 되돌아감) */
  private placeCheck(c: HideCheck, dir: 1 | -1): void {
    const s = Math.max(0, Math.min(c.s, c.cum[c.cum.length - 1]!));
    let i = 1;
    while (i < c.cum.length - 1 && c.cum[i]! < s - 1e-9) i++;
    const a = c.pts[i - 1]!, b = c.pts[i] ?? a;
    const seg = Math.max(1e-9, (c.cum[i] ?? 0) - (c.cum[i - 1] ?? 0));
    const k = Math.max(0, Math.min(1, (s - (c.cum[i - 1] ?? 0)) / seg));
    c.npc.x = a.x + (b.x - a.x) * k;
    c.npc.y = a.y + (b.y - a.y) * k;
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-9) c.npc.facing = dir > 0 ? Math.atan2(b.y - a.y, b.x - a.x) : Math.atan2(a.y - b.y, a.x - b.x);
  }

  private checkStep(dt: number): void {
    const c = this.chk!, h = this.def.hide!, d = h.check, host = this.host, now = host.time();
    const sp = h.spots[c.spot]!;
    if (!host.floor.npcs.includes(c.npc)) { this.endCheck('abort', false); return; }
    const stage = (s: CheckStage, left: number) => {
      c.stage = s; c.left = left;
      if (s !== 'wait') host.push({ t: now, type: 'hideCheck', stage: s, npc: c.npc.def.id, spot: sp.id });
    };
    switch (c.stage) {
      case 'tell':
      case 'wait':
        c.left -= dt;
        if (c.left > 1e-9) return;
        if (c.stage === 'tell' && c.rec.waitSec > 1e-9) stage('wait', c.rec.waitSec + c.left);
        else stage('walk', 0);
        return;
      case 'walk':
        c.s = Math.min(c.goal, c.s + c.speed * dt);
        this.placeCheck(c, 1);
        if (c.s < c.goal - 1e-9) return;
        if (c.fake) {
          stage('shrug', SHRUG_SEC);
          if (d.emptyLineKey) host.push({ t: now, type: 'say', npc: c.npc.def.id, key: d.emptyLineKey, sec: SHRUG_SEC });
        } else {
          c.npc.facing = Math.atan2(sp.tile.y + 0.5 - c.npc.y, sp.tile.x + 0.5 - c.npc.x);
          stage('peekTell', d.peekTellSec);
        }
        return;
      case 'peekTell':
        c.left -= dt;
        if (c.left > 1e-9) return;
        this.judgeCheck(c, sp);
        stage('peek', d.peekSec);
        return;
      case 'peek':
      case 'shrug':
        c.left -= dt;
        if (c.left <= 1e-9) stage('back', 0);
        return;
      case 'back':
        c.s = Math.max(0, c.s - c.speed * dt);
        this.placeCheck(c, -1);
        if (c.s <= 1e-9) this.endCheck(c.fake ? 'fake' : c.rec.result, true);
        return;
    }
  }

  /** 들여다보기 시작 순간 판정. 화면 밖이면 무효. 안에 있으면(들어가기·숨음·나오기 중) 들킴 */
  private judgeCheck(c: HideCheck, sp: HideSpot): void {
    const h = this.def.hide!, d = h.check, st = this.stats.hide!, host = this.host, f = host.floor, now = host.time();
    const cam = f.camera;
    const off = !!cam && !cam.isOnScreen(sp.tile.y + 0.5, sp.tile.x + 0.5);
    if (off && d.peekOffscreenNoJudgement) { c.rec.result = 'void_offscreen'; return; }
    const inside = this.hs !== 'none' && this.hSpot === c.spot;
    if (!inside) {
      c.rec.result = 'empty';
      if (d.emptyLineKey) host.push({ t: now, type: 'say', npc: c.npc.def.id, key: d.emptyLineKey, sec: d.peekSec });
      return;
    }
    if (off) st.offscreenPeekJudged++;
    c.rec.result = 'found';
    st.found++;
    const R = f.rules.suspicion;
    const v0 = f.suspicion.value;
    // +suspicionAdd, 단 최대 suspicionClampMax × max까지(이미 위면 그대로, 즉시 적발 없음)
    const v1 = Math.max(v0, Math.min(v0 + d.suspicionAdd, d.suspicionClampMax * R.max));
    if (v1 > v0) addSuspicion(f.suspicion, R, v1 - v0);
    st.foundSus.push([v0, f.suspicion.value]);
    this.hSus = f.suspicion.value;
    if (d.foundLineKey) host.push({ t: now, type: 'say', npc: c.npc.def.id, key: d.foundLineKey, sec: d.peekSec + 0.6 });
    if (d.foundReplyKey) host.push({ t: now, type: 'toast', key: d.foundReplyKey });
    if (d.forceExit && this.hs !== 'none') this.hideOut('found', true);
    if (d.marks) host.markFromHide();
  }

  /** 확인 끝: 원래 좌표·방향으로(restore = 순간 복귀, 정상 복귀는 이미 원점) 풀어 줌 */
  private endCheck(result: HideCheckResult | null, restore: boolean): void {
    const c = this.chk!;
    if (restore && this.host.floor.npcs.includes(c.npc)) { c.npc.x = c.ox; c.npc.y = c.oy; c.npc.facing = c.of; }
    if (c.rec.result === null || result === 'abort') c.rec.result = result ?? 'abort';
    this.chk = null;
    this.chkLastEnd = this.host.time();
    this.chkLastFake = c.fake;
    this.host.push({ t: this.host.time(), type: 'hideCheck', stage: 'done', npc: c.npc.def.id, spot: this.def.hide!.spots[c.spot]!.id, result: c.rec.result });
  }

  /**
   * ④ QA·개발 봇 정책(사양 §4 'QA 봇 정책'): 위장 봇 = 의심 ≥ minSuspicion이고 경로 maxTiles 안에 숨는 곳이 있으면 걸어가 숨음,
   * 답답 경고(stuffyWarnSec)나 확인 전조가 뜨면 나옴. 대충 봇은 부르지 않음(숨지 않음). DaySim이 매 스텝 끝에 부른다
   */
  botStep(minSuspicion: number, maxTiles: number): void {
    const h = this.def.hide, f = this.host.floor;
    if (!h || !this.host.inPlay()) return;
    if (this.hs === 'enter' || this.hs === 'in') {
      const c = this.chk;
      const warned = !!c && c.spot === this.hSpot && (c.stage === 'tell' || c.stage === 'wait' || c.stage === 'walk' || c.stage === 'peekTell');
      if (this.hs === 'in' && (this.hSec >= h.stuffyWarnSec - 1e-9 || warned)) this.exitHide(true);
      return;
    }
    if (this.hs !== 'none' || this.chk || f.suspicion.value < minSuspicion - 1e-9 || this.hideLimited()) return;
    let lastExit = -Infinity;
    for (const v of this.hLastExit.values()) lastExit = Math.max(lastExit, v);
    if (this.host.time() - lastExit < BOT_REENTER_GAP_SEC) return;
    if (this.hideOffer()) { this.enterHide(true); return; }
    const p = f.player;
    if (p.onPath || p.mode === 'talked' || !this.host.canHideNow()) return;
    let best: { t: Tile; n: number } | null = null;
    for (const sp of h.spots) for (const e of sp.entries) {
      const path = f.pathTo(e);
      if (path && path.length <= maxTiles && (!best || path.length < best.n)) best = { t: e, n: path.length };
    }
    if (best) f.moveTo(best.t);
  }
}
