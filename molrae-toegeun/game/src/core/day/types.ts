/**
 * 하루(한 판) 시뮬레이션 입력. src/content/buildDay.ts가 game/data/*.json v2를 조립해 만든다(QA는 헤드리스로 같은 함수 사용).
 * 수치는 모두 데이터에서 오고, 이 파일에는 모양만 있다.
 */
import type { CameraRules } from '../camera';
import type { FloorContent } from '../floorSim';
import type { Tile } from '../grid';
import type { NpcDef } from '../patrol';
import type { Dir } from '../vision';

export type MissionState = 'locked' | 'open' | 'active' | 'carry' | 'done' | 'failed';
export type Mechanic = 'pour_tap_stop' | 'trip_safe_zone' | 'nap_tap_toggle' | 'screen_swap_tap' | 'rhythm_tap'
  /** T-145 새 방식(missions.json): 택배 들고 오기 / 자리에서 출력 시작 → 가서 집기 / 주문 → 컵 나옴 톡 */
  | 'fetch_carry' | 'remote_start_fetch' | 'queue_wait_tap';

export interface MissionDef {
  readonly id: string;
  readonly nameKey: string;
  readonly descKey: string;
  readonly iconSprite: string;
  readonly mechanic: Mechanic;
  readonly unlockAtSec: number;
  /** 행동 위치(타일) */
  readonly spot: Tile;
  readonly startsAt: 'arrive_spot' | 'chip_tap_at_seat';
  /**
   * T-170 시작 방식(control-dpad §4-3, data-schema §12-3 events[].startBy): 'action' = 행동 버튼(사용 칸 1칸 보정),
   * 'auto_on_stop' = 시작 칸에서 멈추면 자동(화장실 칸). 데이터에 없으면 trip_safe_zone만 auto_on_stop
   */
  readonly startBy?: 'action' | 'auto_on_stop';
  readonly completeAt: 'return_to_seat' | 'on_success';
  readonly awayFromDesk: boolean;
  readonly timeLimitSec: number;
  readonly reward: {
    readonly slackPoints: number; readonly snackStock?: number;
    /** 카페 쿠폰 도장(성공 1회 = 1, 도감 카운터, P14) */
    readonly couponStamp?: number;
    /** 성공 시 의심 감소(창가) */
    readonly suspicionRelief?: number;
  };
  readonly failPenalty: number;
  readonly timeoutPenalty: number;
  /** mechanic별 params (직급 덮어쓰기 적용 후) */
  readonly params: Readonly<Record<string, unknown>>;
  readonly tutorialId?: string;
  /** 공범 합류 시 적용(events[].accompliceEffect, T-136: 제안 수락 순간 적용). cupsRequired = 덮어쓰기, bitesRequiredMultiplier = 한 입 수 배율 */
  readonly accompliceEffect?: { readonly cupsRequired?: number; readonly bitesRequiredMultiplier?: number };
  /** T-175 미션 스피드업 아이템이 바꾸는 진행형 수치(events·missions itemBoost). 없으면 효과 없음 */
  readonly itemBoost?: readonly import('./items').ItemBoostOp[];
  /**
   * 변형(REQ-015, T-144 확장 지점). 정적 항목(제한 시간·장소·params·무조건 보상 배수)은 buildDay가 이미 반영했고,
   * 여기 남은 목록은 조건(condition)이 있는 변형 — DaySim이 완료 시점에 판정한다(core/day/modifiers.ts)
   */
  readonly modifiers?: readonly MissionModifier[];
  /** 붙은 변형 id 전부(정적 포함, HUD 배지·QA) */
  readonly modifierIds?: readonly string[];
  /** 변형 type(HUD 배지 mod/<type>) */
  readonly modifierTypes?: readonly string[];
  /** 칩이 켜지는 조건(during_tour: 팀장 순회 중일 때만 시작 가능) */
  readonly availability?: { readonly type: 'while_actor_away'; readonly actorId: string };
  /** 장소가 정확히 안 보이는 변형(zone_only): 이 반경 안에서만 장소 반짝임 */
  readonly zoneOnlyRevealTiles?: number;
  /** zone_only: 칩을 누르면 가는 '구역 입구'(드러나기 전, T-155) */
  readonly zoneEntry?: Tile;
  /** T-151: 시설 미션(화장실 피신, 시설이 목적지가 된 relocate). 칩 변형 라벨은 facilityLabelKey 우선(S-04) */
  readonly facilityMission?: boolean;
  /** 칩 표시용 변형 라벨(정적 변형 포함, 붙은 순서) */
  readonly modifierLabels?: readonly { readonly labelKey?: string; readonly facilityLabelKey?: string }[];
}

/**
 * 미션 변형(modifier) 한 개. [임시] T-142 missions.json 스키마 확정 전 개발 모양 — 구체 변형 목록은 기획 데이터가 정한다.
 * 적용 순서: timeLimit(set → mul → add) → spot → params 덮어쓰기 → rewardMul(조건 없으면 즉시, 있으면 조건 충족 시)
 */
export interface MissionModifier {
  readonly id: string;
  /** HUD 표시용 문구 키(선택) */
  readonly labelKey?: string;
  readonly timeLimit?: { readonly set?: number; readonly mul?: number; readonly add?: number };
  /** 장소 바꾸기: 스팟 이름. 이 층에 없으면 무시(경고) */
  readonly spot?: string;
  /** mechanic params 얕은 덮어쓰기 */
  readonly params?: Readonly<Record<string, unknown>>;
  /** 보상(slackPoints) 배수 */
  readonly rewardMul?: number;
  /** 런타임 조건(MISSION_CONDITIONS 이름). 없으면 무조건 변형 */
  readonly condition?: {
    readonly id: string;
    readonly args?: Readonly<Record<string, unknown>>;
    /** 조건 실패 시: 보너스 없음(기본) / 미션 실패 처리 */
    readonly onFail?: 'no_bonus' | 'fail';
  };
  // ── T-145(missions.json modifiers[]) ──
  readonly type?: string;
  readonly kind?: 'hard' | 'soft' | 'bonus';
  /** 시간 예산 보정(초) 또는 'travel_diff'(바뀐 장소 편도로 다시 계산) */
  readonly budgetSecDelta?: number | 'travel_diff';
  readonly availability?: { readonly type: 'while_actor_away'; readonly actorId: string };
  /** T-152: 시설 미션 칩에서 labelKey 대신 쓰는 문구 키 */
  readonly facilityLabelKey?: string;
}

/** 팀장 순회 한 지점(D-075) */
export interface BossTourStop {
  readonly id: string;
  readonly tile: Tile;
  readonly waitSec: number;
  readonly facing?: Dir;
  /** 도착 후 둘러보기 확률(전조 필수 — PatrolNpc 규칙) */
  readonly lookChance?: number;
  // ── T-145 확장(layout.leadRoaming.destinations) ──
  /** 출발 전조 말풍선 속 목적지 아이콘(아트 키) */
  readonly bubbleIcon?: string;
  /** 출발 전조 대사 키 */
  readonly lineKey?: string;
  /** 목적지 대기 포즈(teamlead/wait_up 등) */
  readonly pose?: string;
  /** 바닥 대기 표시(tile2/floor_print_mark) */
  readonly floorMark?: string;
  /** 복귀 전 전조(1.0초, 콘 없음) */
  readonly endTell?: { readonly sec: number; readonly sfx?: readonly string[]; readonly lineKey?: string };
  /** 이 목적지로 가서 머무는 동안 잠기는 미션(회의 중 낮잠) */
  readonly locksMissions?: readonly string[];
  /** 회의실 문 '사용 중' 표시 */
  readonly meetingDoorBusy?: boolean;
}

/**
 * 앉은 상사 순회(D-075, T-144): atSec마다 '일어나기 전조(standTellSec, 시선 없음) → stops 순회 → 자리 복귀 → 앉기'.
 * 출발·모퉁이 방향 전환 전조는 PatrolNpc의 D-038/D-044 규칙을 그대로 따른다. 자리를 비운 동안 앉은 모드 시선은 없다(앉은 순찰이 교체됨).
 */
export interface BossTourDef {
  readonly actorId: string;
  /** 앉아 있는 순찰 id(이 순찰로 앉아 있을 때만 출발, 끝나면 이 순찰로 복귀) */
  readonly seatPatrolId: string;
  /** 근무 구간 기준 출발 예정 시각(초, 오름차순) */
  readonly atSec: readonly number[];
  /** 회차별 경유지 */
  readonly routes: readonly (readonly BossTourStop[])[];
  readonly standTellSec: number;
  /** 이 시각(근무 구간 초) 이후로 밀린 회차는 취소 */
  readonly latestStartSec: number;
  readonly speedTilesPerSec?: number;
  /** 순회 중 시선이 켜지는 상태(없으면 걷기·대기·전조·돌아보기 모두) */
  readonly coneActiveIn?: readonly ('walk' | 'wait' | 'tell' | 'look')[];
  // ── T-145 확장 ──
  /** 회차별 출발 마감(근무 구간 초): 퇴근 mustBeSeatedBeforeLeaveSec 전에 자리로 돌아올 수 있는 마지막 출발 시각 */
  readonly latestStartByTour?: readonly number[];
  /** 퇴근 시작 이 초 전에는 자리에 있어야 함: 목적지에서 대기 중이면 남은 대기를 끊고 바로 복귀(런타임) */
  readonly mustBeSeatedBeforeLeaveSec?: number;
  /** 회차별 예상 자리 비움(초, QA·표시용) */
  readonly awaySec?: readonly number[];
  /** 회차가 근무 INT-08(회의)을 흡수한 것이면 'INT-08' */
  readonly fromInterrupt?: readonly (string | null)[];
  /** 순회로 흡수했지만 출발 마감 안에 못 들어 계획에서 뺀 방해 id(T-162). 이 방해는 기존 방식으로도 돌리지 않음 */
  readonly droppedInterrupts?: readonly string[];
  /** 출발 전조 효과음 후보(앞에서부터 매니페스트에 있는 것, 화면 밖이어도 1회) */
  readonly standSfx?: readonly string[];
  /** 자리 복귀 직후 첫 돌아보기는 정상 전조(페이크·연속 보기 금지) */
  readonly firstLookPlain?: boolean;
  /** 대표님 순시는 팀장이 자리에 있을 때만 시작 */
  readonly ceoWaitsForSeat?: boolean;
  /** HUD '자리 비움' 배지 문구 키 */
  readonly awayBadgeKey?: string;
  /** 첫 출발 때 띄울 튜토리얼 id(6일차 tut_tour) */
  readonly firstTutorialId?: string;
  /** 자리에 도착한 뒤 앉기(콘 없음, 초, T-155). 없으면 0 */
  readonly sitSec?: number;
  /** D-156 ③: 순회 걷기 중 칸마다 뒤돌아보기 확률(leadRoaming.walk.glanceBackChancePerTile). 없으면 앉은 순찰(액터 sim) 값 */
  readonly glanceBackChancePerTile?: number;
  /**
   * 복귀 전조(BUG-018, T-164): endTell이 없는 목적지에서 떠나기 전 마지막 이 초(대기와 겹침, 대기가 짧으면 늘림)와
   * 퇴근 전 조기 복귀(tourReturnEarly)의 출발 = 걷기 방향 몸 돌림 전조(시선 없음, 화면 밖 화살표 선행). 없으면 0(전조 없음, 옛 동작)
   */
  readonly returnTellSec?: number;
  /** 복귀 전조 말풍선 키(endTell 없는 목적지용, 없으면 말풍선 없음) */
  readonly returnTellLineKey?: string;
}

export interface GateDef {
  readonly spot: Tile;
  readonly guardActorId: string;
  readonly markerCycleSec: number;
  readonly windowRatio: number;
  readonly maxAttempts: number;
  readonly beepSuspicion: number;
  readonly beepAttractsGuardLook: boolean;
  /** 처음 N번 시도의 창 배율(1일차 튜토리얼) */
  readonly firstTryWindowScale: number;
  readonly firstTryAttempts: number;
  /** 판정 창 중심(T-134 ③, 기본 0.5) */
  readonly windowCenter?: number;
  /** 게이트 사용 칸 대기 = 위장(T-134 ③ waitingCountsAsDisguised). true면 도착 직후 위장 안착 시간 없음(BUG-012) */
  readonly waitingCountsAsDisguised?: boolean;
}

export interface LeaveDef {
  readonly packSec: number;
  readonly packTapPauses: boolean;
  readonly gate: GateDef;
  readonly exitSpot: Tile;
  readonly elevatorWaitSecRange: readonly [number, number];
  readonly safeAfterGate: boolean;
  readonly reward: number;
  readonly earlyLeaveBonusPoints: number;
}

export interface DayInterruptDef {
  readonly id: string;
  readonly category: string;
  readonly nameKey: string;
  readonly phase: 'day' | 'leave';
  /** 근무 구간 기준 시각(초). 0 = 하루 종일(근접형), -1 = trigger로만 */
  readonly atSec: number;
  readonly trigger?: string;
  /** interrupts.json trigger 원본 */
  readonly triggerDef: Readonly<Record<string, unknown>>;
  readonly tell: { readonly sec: number; readonly textKey?: string };
  readonly effect: Readonly<Record<string, unknown>>;
  readonly cooldownSec: number;
  readonly maxPerDay: number;
}

export interface ActorInfo {
  readonly id: string;
  readonly nameKey: string;
  /** boss | gate | obstruct | assist | inspect | background */
  readonly role: string;
  /** 사원증 줄 색 역할(D-037): boss / guard / snitch / accomplice / hr / background */
  readonly lanyard: string;
  readonly reactionKeys: readonly string[];
  /** 정의로운 동료 발견 규칙 */
  readonly spot?: { readonly dwellSec: number; readonly triggerStates: readonly string[]; readonly startsInterrupt: string };
  readonly talkEnabledBy?: string;
  readonly talkOnlyWhilePlayerAway?: boolean;
  readonly talkOnlyWhen?: string;
  /** 말걸기 성립 구역(npcs.*.sim.talk.zone, D-107·T-155). 없으면 기존(반경만) */
  readonly talkZone?: TalkZoneDef;
  /** 말걸기 전조 말풍선 문구 키 / 피했을 때 혼잣말 키 (sim.talk, T-132) */
  readonly warnLineKey?: string;
  readonly dodgedLineKey?: string;
  readonly hierarchy?: Readonly<Record<string, unknown>>;
  /** 아트 캐릭터 키(bosses/npcs.json spriteKey, T-134) */
  readonly spriteKey?: string;
  /** 외형 변형(T-145: 액터 + variant 구조, D-088 대비). 데이터 spriteVariant. 판정과 무관 */
  readonly spriteVariant?: string;
}

/** 경비 말걸기 '게이트 앞 접근 구간'(D-107, gdd-v3 §3-6) */
export interface TalkZoneDef {
  readonly type: 'gate_approach';
  /** 플레이어 이동 경로상 gate_use까지 남은 칸(게이트 칸 제외) [최소, 최대] */
  readonly pathTilesToGateUse: readonly [number, number];
  /** 구역 안에서 움직이는 중일 때만 전조 시작 */
  readonly startOnlyInZone: boolean;
  /** 게이트 칸에 서 있는 동안 새 전조 없음 */
  readonly noStartWhileAtGate: boolean;
  /** 전조 중 게이트 도착해도 취소하지 않고, 위장 판정은 도착 전 마지막 이동 상태로 */
  readonly tellSurvivesGateArrival: boolean;
  /** 성립하면 게이트 단계(막대·시도 횟수)를 말걸기가 끝날 때까지 보류 */
  readonly gateStageHoldWhileTalk: boolean;
}

/** 배경 동료(D-049). 메카닉 없음(시선·말걸기 없음), 표시 전용 */
export interface BackgroundDef {
  readonly sprite: string;
  /** 외형 변형(데이터 variant, T-145) */
  readonly variant?: string;
  readonly behavior: 'sit' | 'stand' | 'walk';
  /** 앉은·선 동안 가끔 재생할 프레임(아트 프레임 접미사) */
  readonly idleAnims: readonly string[];
  readonly idleAnimEverySecRange: readonly [number, number];
  readonly npc: NpcDef;
}

export interface ScriptedBeat {
  readonly type: string;
  readonly [k: string]: unknown;
}

/** 인사 QTE(bosses.ceo.greetingQte). INT-09·INT-11 공용 */
export interface QteDef {
  readonly preCueSecRange: readonly [number, number];
  readonly windowSec: number;
  readonly maxPressSec: number;
  readonly earlyPenalty: number;
  readonly missPenalty: number;
  readonly longPressPenalty: number;
}

/** 대표님 순시(INT-09, bosses.ceo.visit). buildDay가 그날 순시가 있을 때만 채운다 */
export interface CeoVisitDef {
  /** T-139: 얼음 표시 중(전조~퇴장 뒤 복귀 전, frozenAll) 미션 제한 시간 정지 */
  readonly missionTimersPausedWhileFrozen?: boolean;
  /** 'scheduled'(수요일 정기) | 'random'(시드로 미리 정해진 랜덤) */
  readonly kind: 'scheduled' | 'random';
  /** 예정 시각(근무 구간 초). 이후 플레이어가 자리에 앉아 있는 첫 순간 시작 */
  readonly atSec: number;
  readonly patrolId: string;
  readonly tellSec: number;
  readonly tellTextKey?: string;
  readonly greetStop: string;
  readonly talkStop: string;
  readonly freezeMaxSec: number;
  readonly moveStartInstantSuspicion: number;
  /** 얼음 중 이동·행동 상승률 = movingPerSec × 대표님 gazeMultiplier */
  readonly freezeGazeMultiplier: number;
  readonly talkWindowSec: number;
  readonly talkSlackMultiplier: number;
  readonly exitResumeDelaySec: number;
  readonly qte: QteDef;
  /** 첫 순시(28일차) QTE 창 배율, 전조 슬로모 */
  readonly qteWindowScale: number;
  readonly slowMoTell: number;
  /** 눈도장(생존) 조건·보상 */
  readonly survivalMaxGain: number;
  readonly survivalRequiresQte: boolean;
  readonly eyeContactPoints: number;
  readonly reactionEarly?: string;
  readonly reactionLong?: string;
}

/** 엘리베이터 대표님(INT-11). 발생 여부는 시드로 미리 정해 둔다(난이도·연출 확률) */
export interface CeoElevatorDef {
  readonly patrolId: string;
  readonly tellSec: number;
  readonly tellTextKey?: string;
  readonly qte: QteDef;
  readonly successPoints: number;
  readonly failSuspicion: number;
  readonly successLineKey?: string;
  readonly failLineKey?: string;
  /**
   * D-160(T-187 준비): 게이트를 이 시각(분, 0시 기준) 이후에 통과한 판은 INT-11 미발동(판 길이 초과 대책).
   * 데이터 interrupts INT-11 trigger.skipIfGatePassedAtOrAfter("HH:MM" 또는 분). 없으면 기존 동작
   */
  readonly skipIfGatePassedAtOrAfterMin?: number;
}

/** 공범 동료 제안·합류(INT-12, npcs.accomplice.offer/effects) */
export interface AccompliceDef {
  /** 이 날 제안할 미션 id와 강제 여부(1~15일차 = days.scripted, 16일차~ = 시드 판정 결과) */
  readonly offers: readonly { readonly eventId: string; readonly forced: boolean }[];
  readonly offerSec: number;
  readonly offerTextKeys: Readonly<Record<string, string>>;
  readonly rewardMultiplier: number;
  readonly suspicionGainMultiplier: number;
  readonly hitboxIncludesAccomplice: boolean;
  readonly lookoutCoughLeadSec: number;
  readonly lookoutRadiusTiles: number;
  readonly followGapTiles: number;
  readonly seatPatrolId: string;
  readonly speedTilesPerSec: number;
  readonly reactionKey?: string;
  /**
   * 제안이 끝나는 '미션 확정' 시점(npcs.accomplice.offer.missionCommit, T-136 ①).
   * 원정 미션(awayFromDesk) = activity_start, 자리 미션 = first_input(간식 첫 입). 없으면 둘 다 activity_start
   */
  readonly missionCommit?: { readonly awayFromDesk: 'activity_start' | 'first_input'; readonly atDesk: 'activity_start' | 'first_input' };
  /** 확정 순간 제안 종료(forced 포함). false면 forced는 활동 시작(원정)·완료/실패까지 유지(T-133 동작) */
  readonly endsAtMissionCommit?: boolean;
  /**
   * T-170 제안 시점(control-dpad §4-5, npcs.accomplice.offer.trigger). 미션 id 또는 'forced' → 'leave_seat' | 'start_activity' | 'unlock'.
   * 없으면: forced = unlock, 원정 미션 = leave_seat, 자리 미션 = start_activity
   */
  readonly offerTrigger?: Readonly<Record<string, string>>;
}

/**
 * T-170 방향 패드 조작 설정(rules.input.dpad·action·chips·layout, design/data-schema.md §12-1).
 * 데이터가 없으면 design/control-dpad.md 추천안(D-131) 값을 기본으로 쓴다(buildDay)
 */
export interface ControlsDef {
  readonly deadZonePx: number;
  readonly axisHysteresisDeg: number;
  /** §3-4 얼음 중 출발에 필요한 누름 시간 */
  readonly freezeStartHoldSec: number;
  /** §4-4 행동 중 패드 잠김(화장실은 restroomPadExits) */
  readonly lockedDuringActivity: boolean;
  /** events.restroom.params.padExits: 화장실 행동 중 패드 아무 방향 = 나가기 + 걷기 */
  readonly restroomPadExits: boolean;
  /** §4-1 ③ 집중 상황(화면 톡 = 행동 버튼) */
  readonly playfieldTapCountsIn: readonly string[];
  /** §4-3 사용 칸 보정(맨해튼) */
  readonly useSpotAssistTiles: number;
  /** §4-3 멈추면 자동 시작 */
  readonly autoStartOnStop: readonly string[];
  /** 1~3일차 '이동은 아래 패드로' 안내(일차 범위, 하루 횟수) */
  readonly mapTapHintDays: readonly [number, number];
  readonly mapTapHintMaxPerDay: number;
  /** §4-5 칩 = 길 안내 */
  readonly chipTapAction: 'guide';
  readonly startIfAtStartSpot: boolean;
  readonly guideTrailTiles: number;
  readonly guideSec: number;
  readonly leaveGuideAutoUntilDay: number;
  readonly defaultHand: 'right' | 'left';
  readonly handSetting: boolean;
}

/** 위계 연쇄 H1·H2: 본부장이 구역에 들어오면 팀장이 나와 인사(INT-10 effect.teamLeadGreeting) */
export interface GreetingDef {
  readonly bossActorId: string;
  readonly greeterActorId: string;
  readonly zoneId: string;
  readonly greetSpot: { readonly x: number; readonly y: number };
  readonly lineKey?: string;
  readonly resumeDelaySec: number;
  /** D-124: 인사 자리에서 기다리는 최대 시간(초). 본부장이 구역에 계속 있어도 이 시간이 지나면 하던 일로 복귀하고, 본부장이 구역을 떠날 때까지 다시 인사하지 않음. 없으면 상한 없음 */
  readonly holdMaxSec?: number;
}

/** 튜토리얼 경로 힌트(maps.playerRoutes) */
export interface RouteDef {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly via: readonly { readonly x: number; readonly y: number }[];
}

/** T-151 그림 전용 스킨(content/gender.ts renderSkins) */
export interface RenderSkins {
  /** 플레이어 스킨 키(아틀라스에 `<키>/idle_down`이 없으면 fallback) */
  readonly player: string;
  readonly playerFallback: string;
  /** actorId → 스킨 키 */
  readonly byActor: Readonly<Record<string, string>>;
  /** patrolId → 스킨 키(인스턴스 2 등 액터와 다른 경우) */
  readonly byPatrol: Readonly<Record<string, string>>;
  /** 배경 동료 id → 스킨 키 */
  readonly background: Readonly<Record<string, string>>;
  readonly buddy?: string;
  /** 성별 시설 문 표지(아트 §15-3: tile2/wall_door_restroom_<m|f>_<mine|other>) */
  readonly doorSign: { readonly mine: string; readonly other: string };
  /** 같은/다른 성별 표식(D-093) */
  readonly mark: Readonly<Record<'same' | 'other', string>>;
}

/** T-151 성별 시설 한 면(판정용 칸). side 'authored' = 수작업 맵 화장실(항상 내 쪽) */
export interface FacilitySideDef {
  readonly side: 'a' | 'b' | 'authored';
  readonly door: Tile;
  readonly stall: Tile;
  readonly sink?: Tile;
  /** 시설 안 칸 + 문 */
  readonly tiles: readonly Tile[];
}

/** INT-10 facilityStop(C2·C3): 본부장 화장실 들름 */
export interface FacilityStopDef {
  readonly relation: 'same' | 'other';
  readonly nodes: readonly Tile[];
  readonly target: FacilitySideDef;
  readonly maxPerDay: number;
  readonly tellSec: number;
  readonly insideSec: number;
  readonly cone: { readonly range: number; readonly halfAngleDeg: number };
  readonly suspicionOnce: number;
  readonly stopSec: number;
  readonly meetLineKey?: string;
  readonly reactionKey?: string;
  readonly tellTextKey?: string;
  readonly awayToastKey?: string;
  readonly cueMinSec: number;
  readonly sinkFacing?: Dir;
  readonly skipIfCeo: boolean;
  /** 발동 판정(T-157 trigger.mode): 'tile' = 노드 칸에 들어선 스텝(floor(x),floor(y)), 'center' = 노드 중심 통과(기존) */
  readonly triggerMode?: 'tile' | 'center';
  /** T-157 scheduleGuard(buildDay가 INT-10 근무 atSec을 당길 때 씀) */
  readonly scheduleGuard?: { readonly marginSec: number; readonly minAtSec: number; readonly otherGapSec: number; readonly ceoGapSec: number };
}

/** 성별 시설 판정 재료(플레이어 성별 없음, '내 쪽/다른 쪽'만) */
export interface FacilityDef {
  readonly kind: 'pair' | 'authored';
  readonly mineSide: 'a' | 'b' | null;
  readonly restroom: { readonly mine: FacilitySideDef; readonly other?: FacilitySideDef };
  readonly locker?: { readonly mine: FacilitySideDef; readonly other: FacilitySideDef };
  readonly otherDoorHintKey: string;
  readonly talkCancelAtMineDoor: boolean;
  readonly talkCancelLineKey: string;
  /** 문 취소 시 말 걸던 인물의 최소 제자리 정지(access.talkCancelNpcHold.minSec, T-157). 실제 = max(남은 전조, 이 값) */
  readonly talkCancelNpcHoldMinSec?: number;
  /** 출근 준비·칩 안내 '오늘 내 화장실은 위쪽/아래쪽' */
  readonly mineHintKey?: string;
  readonly stop?: FacilityStopDef;
  /** C4 facility_closed: 화장실 피신 해금 순간부터 windowSec 동안 내 화장실 문 막힘 */
  readonly cleaning?: { readonly missionId: string; readonly windowSec: number; readonly signKey: string; readonly detourStall?: Tile; readonly failReactionKey?: string };
}

export interface DayContent {
  readonly day: number;
  /** T-170 방향 패드 조작 설정 */
  readonly controls: ControlsDef;
  readonly seed: string;
  readonly rankId: string;
  /** 직급 내 진행도(0~1) */
  readonly t: number;
  readonly weekday: number;
  readonly titleKey: string;
  readonly floor: FloorContent;
  readonly camera: CameraRules;
  readonly spots: Readonly<Record<string, { readonly tile: Tile; readonly facing?: Dir }>>;
  readonly zones: readonly { readonly id: string; readonly nameKey: string; readonly rect: readonly [number, number, number, number]; readonly outsideOffice?: boolean }[];
  readonly playerSeat: Tile;
  /** 엄폐 칸(maps.coverSpots, 바닥 반짝임 표시용) */
  readonly coverSpots: readonly Tile[];
  readonly introSec: number;
  readonly dayPhaseSec: number;
  readonly clock: {
    readonly startMin: number; readonly dayEndMin: number; readonly leaveStartMin: number;
    readonly leaveMinPerSec: number; readonly earlyLeaveBeforeMin: number; readonly overtimeAtMin: number;
  };
  readonly work: {
    readonly fillPerSec: number; readonly max: number; readonly quota: number;
    /** D-285 할당량을 채운 뒤 자리에서 일하면 everySec마다 points점, 하루 maxPoints까지(없으면 꺼짐) */
    readonly extra?: { readonly everySec: number; readonly points: number; readonly maxPoints: number };
  };
  readonly missions: readonly MissionDef[];
  readonly missionsRequired: number;
  readonly leave: LeaveDef;
  readonly interrupts: readonly DayInterruptDef[];
  /** 이 날 쓸 수 있는 모든 순찰(런타임 등장·thenPatrol 교체용), id → NpcDef */
  readonly patrols: Readonly<Record<string, NpcDef>>;
  readonly actors: Readonly<Record<string, ActorInfo>>;
  /** 배경으로만 앉아 있는 액터(상호작용 없음) */
  readonly ambientActors: readonly string[];
  readonly background: readonly BackgroundDef[];
  readonly scripted: readonly ScriptedBeat[];
  /** T-447 쉬운 판 시험판: 자리 밖에서 시선에 걸리면 멈춰도 의심이 오름(초/). 엄폐 칸(coverSpots)에 멈춰 있을 때만 0. 걷는 중 톡 = 바로 방향 바꾸기. 없으면 기존(멈추면 안전) */
  readonly hideRule?: { readonly stillPerSec: number; /** 숨 돌리기(T-452): 초록 칸에 멈춰 있는 동안 의심이 더 빨리 내려감(초/, 기본 감소에 더함) */ readonly coverRelief?: number; /** T-462 팀장 분노 게이지: 자리를 비운 fillSec초면 가득, 앉으면 calmSec초에 식음, 폭발 = boomSec 정지 뒤 자리로 + 의심 */ readonly rage?: { readonly fillSec: number; readonly calmSec: number; readonly warnAt: number; readonly boomSec: number; readonly suspicion: number } };
  /** T-446 쉬운 판 시험판: 할 일을 하나씩 차례로 열고, 다 끝나면 시계를 rush배로. 없으면 기존(시각대로 열림) */
  readonly chain?: { readonly gapSec: number; readonly rush: number };
  readonly tutorialIds: readonly string[];
  readonly scoring: {
    readonly closeCallBonusPoints: number;
    readonly snackStockStart: number;
    readonly snackStockMax: number;
    readonly star3PeakBelow: number;
    readonly starMultiplier: readonly number[];
    readonly slackPointsPerWon: number;
    readonly salaryBase: number;
  };
  readonly poseByZone: Readonly<Record<string, string>>;
  /** 결과 화면 표시 직후 탭 무시(rules.input.resultInputGuardSec, BUG-006) */
  readonly resultInputGuardSec: number;
  /** 무음 대응 시각 신호(rules.visualCues, 표시 전용 원본) */
  readonly visualCues: Readonly<Record<string, unknown>>;
  // ── T-133 확장(선택 필드: 손으로 만든 DayContent와 호환) ──
  /** T-443 '한 건만 더' 시험판(?proto=more) */
  readonly more?: import('./moreProto').MoreDef;
  /** 대표님 순시(없으면 순시 없는 날) */
  readonly ceoVisit?: CeoVisitDef;
  /** 엘리베이터 대표님(이 날 발생이 확정된 경우만) */
  readonly ceoElevator?: CeoElevatorDef;
  readonly accomplice?: AccompliceDef;
  readonly greeting?: GreetingDef;
  readonly routes?: readonly RouteDef[];
  /** 출근 준비 화면 표시용 */
  readonly prep?: { readonly ceoPassAvailable: boolean };
  /** 플레이어 아트 키(rules.characters.playerSpriteKey, T-134) */
  readonly playerSpriteKey?: string;
  /** T-151 성별 시설(genderFacilities.enabled일 때만). 판정 재료 — 플레이어 성별 없음 */
  readonly facility?: FacilityDef;
  /** T-151 회전 인물 관계(same/other). 판정에 쓰는 것은 이것뿐(rules.characters.casting.gameplayMayDependOn) */
  readonly relations?: Readonly<Record<string, 'same' | 'other'>>;
  /** T-151 그림 전용(플레이어 성별 반영). DaySim은 읽지 않음 — 성별 대칭 테스트는 이 필드를 빼고 비교 */
  readonly skins?: RenderSkins;
  /** 이어하기(rules.continueAd) */
  readonly continueAd?: { readonly resumeSuspicion: number; readonly submitScoreToLeaderboard: boolean };
  /** 적발 컷인 길이(초, rules.caughtCutin.durationSec, T-136). 플레이 상태라 광고 없음 */
  readonly caughtCutinSec?: number;
  /** H7 런타임 보조(days.generator.dayInterrupts.h7, T-136 ④) */
  readonly h7?: { readonly ceoStartWaitsWhileDirectorOnFloor: boolean; readonly directorStartWaitsWhileCeoOnFloor: boolean };
  // ── T-144 ──
  /** 앉은 상사 순회(D-075). 없으면 순회 없음 */
  readonly bossTours?: readonly BossTourDef[];
  /** 이 날 층의 출처(디버그·QA): 수작업 / 생성 / 생성 실패 폴백 */
  readonly layout?: {
    readonly source: 'authored' | 'generated' | 'fallback';
    readonly mapId: string;
    readonly seed?: string;
    readonly complexity?: number;
    readonly attempts?: number;
    readonly modules?: readonly string[];
    readonly failures?: readonly string[];
    /** v3(T-145) */
    readonly metrics?: import('../../content/layoutGen/types').LayoutMetrics;
    readonly trimSec?: number;
    readonly versionTag?: string;
  };
  /** 시간 예산(T-139 budgetCheck) 결과: 데이터 필수 수 → 조정 뒤 필수 수, 필요 시간 */
  readonly budget?: { readonly requiredBefore: number; readonly required: number; readonly needSec: number };
  /** T-199 재미 1차(F1 갸웃·F2 세이프·F3 슬쩍 퇴근·F5 하이라이트·칭호). 없으면 기능 꺼짐 */
  readonly fun?: import('./fun').FunDef;
  /** T-288 로컬 긴장(tension.json ①②). 없으면 기능 꺼짐 */
  readonly localTension?: import('./localTension').LocalTensionDef;
  /** T-357: 인물별 RNG 스트림(판 길이 곡선 켬일 때만 true). 없으면 판 RNG 공유(지금과 같음) */
  readonly rngPerNpc?: boolean;
  /** T-212 v5 1단계(팀장 길게 보기·시계 가속, 걷는 동료). 없으면 기존 판 */
  readonly v5?: import('./v5').V5Def;
  /** T-225 직급 외형·가벼운 성장. 없으면 기존 판 */
  readonly growth?: import('./growth').GrowthDef;
  /** T-312 직책자 시나리오(scenario.json, 28일~). 몰래 퇴근하는 날 = 팀원 말풍선(표시 전용). 없으면 기존 판. 단속하는 날은 CrackdownSim이 따로 돌림 */
  readonly scenario?: import('../../content/scenarioRules').LeadSneakInfo;
  /** T-376 주섬주섬(craft.json). 없으면 기능 꺼짐(판 동작·RNG·결과 불변) */
  readonly craft?: import('./craft').CraftDayDef;
  /** T-418 P1 관찰 일지(대상 날만): 칸 id·배치 정의·raw 블록 */
  readonly jr?: { readonly id: string; readonly def: import('./craft').CraftDayDef; readonly b: Readonly<Record<string, any>> };
  /** T-418 P3 불금(10·15·20·25일, 켜진 날만): raw 블록 */
  readonly fri?: Readonly<Record<string, any>>;
  /** T-423 A안 빈자리 들키기 시험판(?proto=seat, 대상 날만). 없으면 기존 판과 같음 */
  readonly protoSeat?: import('./seatProto').SeatProtoDef;
}

export type DayPhase = 'intro' | 'day' | 'leave' | 'ended';
export type LeaveStage = 'pack' | 'walk' | 'gate' | 'lobby' | 'elevator' | 'done';
export type DayOutcome = 'leave' | 'leave_short' | 'overtime' | 'caught';

export interface DayResult {
  readonly outcome: DayOutcome;
  readonly stars: number;
  readonly titleKey: string;
  readonly peakSuspicion: number;
  readonly work: number;
  readonly quota: number;
  readonly missionsDone: number;
  readonly missionsTotal: number;
  readonly missionsRequired: number;
  readonly slackPoints: number;
  readonly salary: number;
  /** 1판 길이(초) = 인트로(introSec) + 플레이 시간(FloorSim). GDD §1 '인트로 시작~결과 화면 진입'(BUG-013). 들킴 컷인·광고 시간은 제외 */
  readonly timeSec: number;
  readonly clockMin: number;
  /** 잡은 사람(적발 리액션) */
  readonly caughtBy: string | null;
  readonly reactionKey: string | null;
  // ── T-133 ──
  /** 이어하기 광고로 이어간 판(D-056: 리더보드 미제출) */
  readonly continued?: boolean;
  /** 대표님 눈도장 */
  readonly eyeContact?: boolean;
  /** 대표님 순시 결과: none(없음) / skipped(CEO 패스) / cancelled(끝까지 안 앉음) / done */
  readonly ceoVisit?: 'none' | 'skipped' | 'cancelled' | 'done';
  /** 오늘 받은 카페 쿠폰 도장(T-145, 도감 카운터) */
  readonly couponStamps?: number;
  // ── T-175 ──
  /** 이번 판에 효과를 준 아이템(망토는 켰을 때만) */
  readonly itemsUsed?: readonly import('./items').ItemId[];
  /** 망토를 장착했지만 켜지 않음(가방 반환 안내) */
  readonly cloakUnused?: boolean;
  /** 동료가 등장한 판 */
  readonly helperUsed?: boolean;
  // ── T-199 재미 1차(content.fun이 있을 때만) ──
  /** 하루 통계(F5) */
  readonly stats?: import('./fun').DayStats;
  /** 오늘의 하이라이트 한 줄(문구 키, {n}) */
  readonly highlight?: { readonly id: string; readonly textKey: string; readonly n: number };
  /** 오늘 조건을 만족한 칭호 id(우선순위 순) */
  readonly titles?: readonly string[];
  /** 슬쩍 퇴근으로 시작한 판(F3): 시작 시각(분), 받은 보너스 */
  readonly sneakLeave?: { readonly startClockMin: number; readonly bonus: number };
  /** T-376 칼퇴 결재판 점수(주섬주섬 켜진 판에서 썼을 때만) */
  readonly craftScore?: number;
  /** D-285 추가 업무 점수(받은 판만) */
  readonly extraWork?: number;
  /** T-443 '한 건만 더' 시험판 추가분(해당 판만) */
  readonly more?: import('./moreProto').MoreResult;
}
