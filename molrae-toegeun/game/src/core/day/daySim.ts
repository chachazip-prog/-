/**
 * 하루 한 판 시뮬레이션 (X9: 하루 시계·업무 게이지·미션, 방해 이벤트 런타임, 퇴근 시퀀스) — 렌더링 무관.
 * FloorSim(이동·시선·의심)을 감싸고 훅으로 상위 규칙을 넣는다. 씬과 QA 봇이 같은 API를 쓴다.
 *
 * 결정성: 고정 스텝(rules.fixedStepSec) + 시드 RNG(FloorSim.rng 하나를 공유) + 고정된 갱신 순서.
 *  매 스텝: (1) 하루 규칙 전처리(시계·방해 시작·미션 해금) → (2) FloorSim.step → (3) 후처리(미션 진행·퇴근·결과)
 *
 * 입력(T-170 방향 패드, design/control-dpad.md — 씬과 QA 봇이 같은 API):
 *  - setPad(dir | null): 방향 패드. 행동 중 잠김(화장실 = 나가기), 얼음 중 freezeStartHoldSec 꾹, 자동 연출 중 잠김
 *  - pressAction() / releaseAction(pressSec) / tapAction(): 행동 버튼(§4-2 우선순위 9단계, actionState())
 *  - pressPlayfield() / releasePlayfield(pressSec) / tapPlayfield(): 게임 화면 톡. 집중 상황(QTE·말걸기·미션 행동·게이트·가방)이면 행동 버튼과 같음
 *  - tapChip(id): 미션 칩 = 길 안내(§4-5). 시작 칸에 서 있으면 시작. 'leave' = 퇴근 아이콘
 *  - tapWorld·tapMission: 옛 API 호환(화면 톡·칩 톡으로 연결, 이동하지 않음)
 */
import { FloorSim, type SimEvent } from '../floorSim';
import { isWalkable, kindAt, nearestWalkable, tileCenter, tileOf, zoneAt, type Tile } from '../grid';
import { DIR_ANGLE, canSee, hasLineOfSight, type Dir } from '../vision';
import { DIR_VEC } from '../player';
import { Follower } from './follower';
import { GreetQte, type QteResult } from './qte';
import { findPath } from '../pathfinding';
import type { NpcDef, PatrolNpc, WaypointDef } from '../patrol';
import { addSuspicion } from '../suspicion';
import type { SeatProto, SeatEvent } from './seatProto';
import type { MoreEvent, MoreRun } from './moreProto';
import { protoHooks } from './protoHooks';
import { PrintJob, createActivity, createGrabActivity, emptyEffects, type Activity, type ActivityEffects, type ActivityView } from './missions';
import { evaluateMissionConditions } from './modifiers';
import type { CameraView } from '../camera';
import { applyItemBoost, type CloakView, type DayItems } from './items';
import { createRng } from '../rng';
import { LocalTensionRuntime, isReturnee, type LtEvent, type LtStats } from './localTension';
import { perkValue } from './growth';
import { CraftRun, craftSeed, placeCraft, type CraftDayDef, type CraftPlaceInput, type CraftEvent, type CraftSnapshot, type CraftWatcher, type TapResult as CraftTapResult } from './craft';
import {
  backPassCheck, backPassPoints, bump, comboMultiplier, earnedTitles, excuseOptions, freshStats, matchSituation, pickHighlight, pickLine,
  shrugLine, shrugSfxCandidates, sneakBonus, type DayStats, type ExcuseOption, type ResultFacts,
} from './fun';
import type {
  BossTourDef, DayContent, DayInterruptDef, DayOutcome, DayPhase, DayResult, GreetingDef, LeaveStage, MissionDef, MissionState, TalkZoneDef,
} from './types';

export type CeoVisitState = 'none' | 'skipped' | 'pending' | 'tell' | 'freeze' | 'qte' | 'talk' | 'exit' | 'resume' | 'done' | 'cancelled';
export type ElevatorCeoState = 'none' | 'tell' | 'qte' | 'done';

export type DayEvent =
  | { t: number; type: 'phase'; phase: DayPhase }
  | { t: number; type: 'hint'; key: string }
  | { t: number; type: 'toast'; key: string }
  | { t: number; type: 'missionUnlocked'; id: string }
  | { t: number; type: 'missionStart'; id: string }
  | { t: number; type: 'missionSuccess'; id: string }
  | { t: number; type: 'missionDone'; id: string; points: number; bonus?: readonly string[] }
  | ({ t: number; type: 'more' } & MoreEvent)
  | { t: number; type: 'extraWork'; points: number; total: number; done: boolean }
  | { t: number; type: 'missionFail'; id: string; reason: 'fail' | 'timeout' }
  | { t: number; type: 'interrupt'; id: string; textKey?: string }
  | { t: number; type: 'leaveStage'; stage: LeaveStage }
  | { t: number; type: 'gate'; result: 'pass' | 'fail' }
  | { t: number; type: 'hrAbsent' }
  | { t: number; type: 'report'; result: 'start' | 'arrive' | 'doubt' | 'blocked' | 'giveUp' }
  | { t: number; type: 'closeCall'; points: number }
  | { t: number; type: 'result'; result: DayResult }
  // ── T-133 ──
  | { t: number; type: 'ceo'; stage: CeoVisitState }
  | { t: number; type: 'qte'; source: 'ceo' | 'elevator'; stage: 'precue' | 'cue' | 'result'; result?: QteResult }
  | { t: number; type: 'eyeContact'; points: number }
  | { t: number; type: 'offer'; missionId: string; textKey: string; forced: boolean }
  | { t: number; type: 'offerEnd'; missionId: string; accepted: boolean }
  | { t: number; type: 'accomplice'; action: 'join' | 'leave' | 'cough' }
  | { t: number; type: 'say'; npc: string; key: string; sec: number }
  | { t: number; type: 'routeHint'; routes: { id: string; kind: 'hint' | 'caution'; tiles: Tile[] }[]; sec: number }
  | { t: number; type: 'offscreenDemo'; actor: string; sec: number }
  | { t: number; type: 'continued' }
  | { t: number; type: 'rage'; stage: 'warn' | 'boom' | 'back' }
  // ── T-144 팀장 순회(D-075): stand = 일어나기 전조 시작, seated = 자리 복귀 완료, skipped = 늦어져 취소 ──
  | { t: number; type: 'tour'; actor: string; stage: 'stand' | 'seated' | 'skipped'; index: number; npc?: string; icon?: string; lineKey?: string; sfx?: readonly string[] }
  // ── T-145 ──
  /** 순회 목적지에서 복귀 전조 시작(endTell) */
  | { t: number; type: 'tourEndTell'; npc: string; lineKey?: string; sfx?: readonly string[] }
  /** 미션 세부 단계(사운드·연출): printStart·printPause·printResume·printGrab·cupReady·cupPicked·cafeMiss·parcelPicked·trayExposed */
  | { t: number; type: 'missionStage'; id: string; stage: string }
  | { t: number; type: 'couponStamp'; total: number }
  // ── T-151 성별 시설 ──
  /** 본부장 화장실 들름(C2·C3): tell = 들어가기 전조(same일 때만 경고 문구·소리), enter, seen = 세면대·바닥에서 마주침, exit. cleaning = C4 청소 시작 */
  | { t: number; type: 'facility'; stage: 'tell' | 'enter' | 'seen' | 'exit' | 'cleaning'; relation?: 'same' | 'other'; npc?: string }
  // ── T-170 방향 패드 ──
  /** 길 안내 켜짐·꺼짐(칩 톡·자동). reason: chip(칩 톡) · auto(튜토리얼·퇴근) · arrive · timeout · toggle */
  | { t: number; type: 'guide'; on: boolean; id: string; reason: 'chip' | 'auto' | 'arrive' | 'timeout' | 'toggle' | 'replaced' }
  /** 행동 버튼 입력 결과(사운드·연출) */
  | { t: number; type: 'action'; kind: ActionKind; source: 'button' | 'playfield' | 'chip' }
  // ── T-175 아이템·동료 ──
  /** 망토: on = 켬, warn = 끝나기 endWarnSec 전, off = 끝, dodge = 말걸기를 막음(혼잣말 표시용 npc) */
  | { t: number; type: 'cloak'; stage: 'on' | 'warn' | 'off' | 'dodge'; npc?: string }
  /** 동료: tell = 등장 예고(arriveTellSec 전), arrive, missionDone(대신 끝낸 미션), distractEnd */
  | { t: number; type: 'helper'; stage: 'tell' | 'arrive' | 'missionDone' | 'distractEnd'; missionId?: string; points?: number }
  // ── T-199 재미 1차(판정과 무관한 연출 신호) ──
  /**
   * F1 갸웃: 상사가 봤지만 위장으로 버팀(시선 구간 내내 위장 + 의심 상승 0). 상한(fun.shrug) 안에서만.
   * lineKey = 대사 키(없으면 '?'·땀방울만), sfx = 효과음 후보(앞에서부터 아는 것)
   */
  | { t: number; type: 'shrug'; npc: string; actor: string; lineKey: string | null; sfx: readonly string[]; nth: number }
  /** F2 세이프: 아슬아슬 판정 순간(점수 상한과 무관하게 매번). nth = 오늘 몇 번째, scored = 점수 받음(상한 안) */
  | { t: number; type: 'safe'; nth: number; scored: boolean }
  /** F3 슬쩍 퇴근: start = 시작, bonus = 칼같은 퇴근 보너스 확정 */
  | { t: number; type: 'sneak'; stage: 'start' | 'bonus'; points?: number }
  // ── T-205 재미 2차 ──
  /** F6 콤보: up = 무사고 미션 완료(streak = 연속 수, mul = 배율, bonus = 배율로 더 받은 점수), break = 끊김(직전 연속 수) */
  | { t: number; type: 'combo'; stage: 'up' | 'break'; streak: number; mul: number; bonus: number }
  /** F7 등 뒤 통과 성립(상한 안, 점수 받음). nth = 그 액터 오늘 몇 번째 */
  | { t: number; type: 'backPass'; npc: string; actor: string; points: number; nth: number }
  /**
   * F8 추궁 타임. ask = 판 일시정지 + 보기 표시(excuse getter), ok = 맞힘(replyKey = 상사 대사),
   * wrong = 틀림·시간 초과(replyKey = 엉뚱한 변명 리액션, caught = 바로 적발)
   */
  /** T-212 v5: longLook = 팀장 길게 보기 전조 시작, clockRush = 시계 보기 가속 시작, peekWarn = 걷는 동료가 내 자리 뒤로 다가옴(발소리 예고) */
  | { t: number; type: 'v5'; kind: 'longLook' | 'clockRush' | 'peekWarn'; npc?: string }
  /**
   * T-214 ⑦ 동료 선물·부탁: offer = 말풍선 표시 시작(내용 공개), hand = 건네기 손짓 전조(handTellSec), got = 받음(효과 시작),
   * done = 부탁 완료(택배 놓기·결재 전달), fail = 부탁 시간 초과, expire = 안 받고 지나감, end = 효과 끝
   */
  /** T-228 §1 고자질: tell = 벌떡 일어남 전조, run = 추격 시작 */
  | { t: number; type: 'tattle'; stage: 'tell' | 'run'; npc: string }
  /** T-228 §2 찍힘: enter·leave */
  | { t: number; type: 'marked'; stage: 'enter' | 'leave' }
  /** T-228 §3 엘리베이터: caught = 탐, missed = 놓침, leadTell = 팀장 발소리 전조, lead = 팀장 동승 */
  | { t: number; type: 'rush'; stage: 'caught' | 'missed' | 'leadTell' | 'lead' }
  | { t: number; type: 'gift'; stage: 'offer' | 'hand' | 'got' | 'done' | 'fail' | 'expire' | 'end'; id: string; kind: 'good' | 'ask'; npc: string }
  | { t: number; type: 'excuse'; stage: 'ask' | 'ok' | 'wrong'; npc: string | null; actor: string; key: string | null; timeout?: boolean; caught?: boolean }
  /** T-288 로컬 긴장 ①② (켜진 날만) */
  | LtEvent
  /** T-418 P3 불금(켜진 날만): tell·meet·elev·gone·cancel */
  | { t: number; type: 'fri'; stage: string; at?: 'elev' }
  /** T-423 시험판 빈자리 들키기(?proto=seat 판만) */
  | ({ t: number; type: 'seat' } & SeatEvent)
  /** T-376 주섬주섬(켜진 판만): craftPlace·craftPick·craftMake·craftUse·craftEnd·craftFull·craftBlocked·craftFallback */
  | CraftEvent;

/** F8 추궁 화면 상태(씬·QA 봇) */
export interface ExcuseView {
  readonly npc: string | null;
  readonly actor: string;
  readonly situation: string;
  readonly askKey: string | null;
  readonly titleKey: string;
  readonly options: readonly ExcuseOption[];
  /** 남은 시간(초) / 전체 */
  readonly left: number;
  readonly limit: number;
}

/** 행동 버튼 상태(control-dpad §4-2, 위가 먼저) */
export type ActionKind = 'greet' | 'nod' | 'activity' | 'gate' | 'pack' | 'accept' | 'use' | 'start' | 'sneak' | 'hide' | 'unhide' | 'stairs' | 'decoy' | 'none';

export interface ActionState {
  readonly kind: ActionKind;
  /** 우선순위 1~9 */
  readonly rank: number;
  /** 아이콘 이름(ui/action_icon/<icon>, fx/head_icon/<icon>) */
  readonly icon: string;
  /** 버튼 아래 라벨 문구 키(없으면 null) */
  readonly labelKey: string | null;
  /** 아이콘이 없을 때 쓸 미션 아이콘(iconSprite) */
  readonly missionIcon?: string;
  readonly missionId?: string;
  /** 집중 상황: 게임 화면 톡도 행동 버튼과 같음(§4-1 ③) */
  readonly focus: boolean;
  /** 사용 가능(아니면 흐리게) */
  readonly enabled: boolean;
  /** 사용 칸 1칸 보정이면 그 사물 칸(머리 위 화살표 fx/use_hint 표시용) */
  readonly useTile?: Tile;
}

/** 길 안내(control-dpad §4-5): 발자국 trail(앞 guideTrailTiles칸) + 목적지 핀 */
export interface GuideView {
  readonly id: string;
  readonly goal: Tile;
  readonly trail: readonly Tile[];
  /** 남은 시간(초, Infinity = 도착까지) */
  readonly left: number;
}

/** 미션 런타임 상태 */
export interface MissionRuntime {
  readonly def: MissionDef;
  state: MissionState;
  /** 시작(자리를 뜬 순간) 시각(floor.time). null = 아직 */
  startedAt: number | null;
  /** 잠김 사유(회의 중) */
  blocked: boolean;
  /** 변형 조건 판정용 기록(T-144·T-145 MissionRunStats). 시작 시점에 생김 */
  run?: { susAtStart: number; seenSec: number; seenSecBy: Record<string, number>; noise: number; cover: Set<number>; closeCalls: number; tlAway: boolean };
  /** 원격 출력 작업(remote_start_fetch) */
  job?: PrintJob;
  /** zone_only: 정확한 장소가 드러남(그날 끝까지 유지, T-155) */
  revealed?: boolean;
}

export interface DaySimOptions {
  /** 화면 밖 판정용 화면 배치(HUD가 가리는 행). 표시 설정 — config/display.ts의 값을 넘긴다 */
  readonly view: CameraView;
  /** 출근 준비 화면에서 CEO 순시 패스(보상형 광고)를 받음(D-027): 순시 없음, 눈도장 없음 */
  readonly skipCeoVisit?: boolean;
  /** 이미 본 튜토리얼 문구 키(재방문 생략, GDD §13). 이 키의 hint 이벤트는 다시 나오지 않음 */
  readonly seenHints?: Iterable<string>;
  /** T-175 이번 판 장착 아이템(없으면 아이템 없는 판 = 기존과 같음) */
  readonly items?: DayItems;
  /** T-175 동료(초대 링크로 받은 동료를 출근 준비에서 부름, D-143). 없으면 등장 없음 */
  readonly helper?: DayHelper;
  /** T-205 QA 봇: 추궁 타임이 뜨면 즉시 정답/오답을 고름(없으면 chooseExcuse 호출 또는 시간 초과) */
  readonly excuseAuto?: 'correct' | 'wrong';
  /**
   * T-295 ④ QA·개발 봇 숨기 정책(사양 §4 'QA 봇 정책'). 'disguise' = 의심 ≥ minSuspicion(기본 0.4)이고 경로 maxTiles(기본 3)칸 안에 숨는 곳이 있으면
   * 걸어가 숨고, 답답 경고·확인 전조가 뜨면 나옴. 없거나 'none' = 숨지 않음(대충 봇). 숨는 곳이 없는 날은 아무 일 없음
   */
  readonly hideBot?: 'disguise' | 'none' | { readonly minSuspicion: number; readonly maxTiles: number };
  /** T-302 ⑦ QA 봇: 같이 퇴근 초대를 받으면 동료 바로 뒤를 따라감(사양 §12 '위장 봇은 따라감') */
  readonly coWalkBot?: boolean;
  /** T-376 주섬주섬 도전 횟수 k(그 일차 n번째 도전, 0부터). 시드 'day-{day}-craft#a{k mod cycle}'. 없으면 0 */
  readonly craftK?: number;
  /** T-376 고스트 레이스 판: '{race seed}-craft#a0' 고정 */
  readonly craftRaceSeed?: string;
  /** T-376 이어하기 스냅샷 복원(가방·바닥 재료·남은 효과·결재판 사용 여부). 배치는 다시 뽑지 않고 그대로 */
  readonly craftRestore?: CraftSnapshot;
}

/** 동료 효과(rules.helper, 확률 0: 효과는 사용자가 고르고 등장 시각만 시드로 정함) */
export interface DayHelper {
  readonly effect: 'do_mission' | 'distract_lead';
  readonly appearAtRatio: readonly [number, number];
  readonly arriveTellSec: number;
  /** 대신 끝낸 미션 점수 배율(0.5) */
  readonly slackPointsMul: number;
  /** 팀장 붙잡기 시간(초) */
  readonly distractSec: number;
  /** 등장 시각 시드(데이터 rngSeedFormat 'day-{day}-helper'). 판 RNG와 분리 */
  readonly seed: string;
}

/** 직업 표시용 단계: 지금 플레이어 상태(의심 상승률 선택에 씀) */
export type PlayerPosture = 'moving' | 'still' | 'seated' | 'activity' | 'paused' | 'safe' | 'talked' | 'lobby';

/** 데이터에 없는 튜토리얼 id → 트리거: tut_<미션 id> = start:<미션 id>, tut_tour = tourStand(T-145) */
function tutorialTrigger(id: string): string | undefined {
  if (TUTORIAL_ON[id]) return TUTORIAL_ON[id];
  if (id === 'tut_tour') return 'tourStand';
  return id.startsWith('tut_') ? `start:${id.slice(4)}` : undefined;
}

const TUTORIAL_ON: Readonly<Record<string, string>> = {
  // tutorialId → 트리거 이름 (트리거가 오면 tutorial.<id> 문구를 한 번 띄움)
  // T-170: tut_tap_move(폐지 키, control-dpad §10-4)는 띄우지 않음. 패드 튜토리얼(§6-1)
  tut_tap_move: 'never',
  // T-171 days[1] _t171Note: tut_pad_move = 하루 첫 순간, tut_sit = 자리를 떠났다가 처음 자리 칸에서 멈춰 앉음, tut_use = 처음 사용 가능한 사물 옆
  tut_pad_move: 'dayStart',
  tut_use: 'useAvailable',
  tut_sit: 'seatArrive',
  tut_guide: 'chipGuide',
  tut_hand_setting: 'never', // 결과 화면에서 씬이 띄움
  tut_work: 'firstSeatedWork',
  tut_coffee: 'start:coffee',
  tut_restroom: 'start:restroom',
  tut_nap: 'start:nap',
  tut_shopping: 'start:shopping',
  tut_snack: 'start:snack',
  tut_leave: 'leaveStart',
  tut_gate: 'gateStart',
  tut_hr: 'int:INT-05',
  tut_gossip: 'int:INT-04',
  tut_meeting: 'int:INT-08',
  tut_badge: 'int:INT-06',
  tut_snitch: 'int:INT-03',
  tut_accomplice: 'offer',
  tut_director: 'int:INT-10',
  tut_ceo: 'ceoTell',
  tut_ceo_2: 'ceoTalk',
  tut_ceo_elevator: 'int:INT-11',
  // T-151 성별 시설(layout.genderFacilities.debuts)
  tut_gender_restroom: 'unlock:restroom',
  tut_director_restroom: 'facilityTell:same',
};

/** 공범 망보기 헛기침 대상(상사) */
const BOSS_ROLE = 'boss';

interface TourState { next: number; npc: PatrolNpc | null; index: number; route: BossTourDef['routes'][number]; endTellShown: Set<number>; cutShort?: boolean; hurry?: boolean }

export class DaySim {
  readonly content: DayContent;
  readonly floor: FloorSim;
  phase: DayPhase = 'intro';
  /** 현재 단계 경과(초) */
  phaseTime = 0;
  /** 근무 구간 경과(초) */
  dayTime = 0;
  /** 퇴근 단계 경과(초) */
  leaveTime = 0;
  work = 0;
  points = 0;
  snackStock: number;
  readonly missions: MissionRuntime[];
  /** 진행 중인 미션 행동 */
  activity: Activity | null = null;
  activeMission: MissionRuntime | null = null;
  /** 지금 행동 중인 미션 정의(HUD 문구) */
  get activeMissionDef(): MissionDef | null { return this.activeMission?.def ?? null; }
  /** 칩으로 고른 미션(도착하면 시작) */
  pendingMission: MissionRuntime | null = null;
  leaveStage: LeaveStage = 'pack';
  packProgress = 0;
  packPaused = false;
  private extraWorkSec = 0;
  private extraWorkPoints = 0;
  gateAttempts = 0;
  /** 게이트 막대 위치(0~1) */
  gateMarker = 0;
  gateOpen = false;
  elevatorLeft = 0;
  result: DayResult | null = null;
  /** 인사팀 근태 점검 카운트다운(초). null = 없음 */
  hrCountdown: number | null = null;
  /** 정의로운 동료 보고 달리기 진행 중 */
  reportActive = false;

  private events: DayEvent[] = [];
  private acc = 0;
  private leftSeatAt: number | null = null;
  private wasAtSeat = true;
  private gateTime = 0;
  private hintsShown = new Set<string>();
  private intState = new Map<string, { started: number; count: number; lastAt: number }>();
  /**
   * 말걸기 성립 횟수(방해 id별, 하루 단위). BUG-007: 순찰 등장(intState)과 분리한다.
   * walker_talk(INT-06)은 등장이 intState를 1로 만들어 maxPerDay 1이면 말걸기가 영영 막혔다
   */
  private talkState = new Map<string, { count: number; lastAt: number }>();
  private scriptDone = new Set<number>();
  private snitchDwell = 0;
  private reportWait = 0;
  private reportCancelled = false;
  private hrChecked = false;
  private caughtBy: string | null = null;
  private seatedWorkSeen = false;

  // ── 대표님 순시(INT-09) ──
  ceoState: CeoVisitState = 'none';
  /** 진행 중인 인사 QTE(순시·엘리베이터 공용). 표시용 */
  qte: GreetQte | null = null;
  qteSource: 'ceo' | 'elevator' | null = null;
  eyeContact = false;
  /** 대표님 대화 구간(점수 ×slackMultiplier, 팀장·본부장 시선 OFF) */
  ceoTalkWindow = false;
  private ceoNpc: PatrolNpc | null = null;
  private ceoTimer = 0;
  private ceoGain = 0;
  private ceoQteOk = false;
  private frozenAll = false;
  private wasMovingInFreeze = false;
  private ceoStarted = false;
  // ── 엘리베이터 대표님(INT-11) ──
  elevatorCeo: ElevatorCeoState = 'none';
  /** 게이트를 통과한 게임 시계(분). 통과 전 null(D-160 INT-11 생략 판정) */
  gatePassedClockMin: number | null = null;
  private elevNpc: PatrolNpc | null = null;
  // ── 공범(INT-12) ──
  /** 지금 떠 있는 공범 제안(말풍선 탭 = acceptOffer) */
  offer: { missionId: string; left: number; forced: boolean; textKey: string } | null = null;
  follower: Follower | null = null;
  private joinedMission: MissionRuntime | null = null;
  private offered = new Set<string>();
  /** 공범 제안 기준으로 확정된 미션(T-136 ①) */
  private committed = new Set<string>();
  /** BUG-027: 휴식 전에 패드로 나간 원정 미션(다시 열림, 제한 시간은 계속 흐름) */
  private earlyExited = new Set<string>();
  private coughed = new Set<PatrolNpc>();
  // ── 위계 연쇄 H1·H2 ──
  private greetState: 'idle' | 'greeting' | 'returning' = 'idle';
  /** D-124: 인사 자리에서 기다린 시간(hold 상한용) */
  private greetHeld = 0;
  /** D-124: 상한으로 인사를 끝냄 → 본부장이 구역을 떠날 때까지 다시 인사하지 않음 */
  private greetSkipUntilLeave = false;
  private greetTimer = 0;
  /**
   * BUG-089(T-408): 퇴근 직전이라 인사 지점 왕복이 불가능할 때의 '자리에서 인사'. 팀장은 자리에 앉은 채(착석 유지) 본부장 쪽으로 인사하느라
   * 콘이 꺼진다(suppressed + hold). 길이는 걸어서 하던 인사와 같게: 가는 걸음 + 대기(구역 안, holdMaxSec 상한) + resumeDelaySec + 돌아오는 걸음.
   * 걸어서 하던 인사를 퇴근 must 때문에 끊고 돌아온 경우에도, 앉은 뒤 남은 인사를 자리에서 이어 한다(out 0, 대기 누적 이어받음)
   */
  private greetSeat: { npc: PatrolNpc | null; t: number; out: number; back: number; held: number; resume: number; done: number } | null = null;
  // ── 스크립트·연출 ──
  private slowMoLeft = 0;
  private slowMoScale = 1;
  private scriptCount = new Map<number, number>();
  // ── 팀장 순회(D-075, T-144·T-145) ──
  private tours = new Map<BossTourDef, TourState>();
  /** 오늘 받은 카페 쿠폰 도장 */
  couponStamps = 0;
  private coverSet = new Set<number>();
  // ── T-151 성별 시설 ──
  private facMine = new Set<number>();
  private facOther = new Set<number>();
  private facOtherDoors = new Set<number>();
  private facMineDoor = -1;
  /** C4 청소 끝 시각(floor.time). null = 없음 */
  private cleaningUntil: number | null = null;
  private facRun: { npc: PatrolNpc; stage: 'tell' | 'walk' | 'inside'; seen: boolean } | null = null;
  private facStops = 0;
  private facCueLeft = 0;
  // ── T-170 방향 패드 ──
  /** 씬·봇이 누른 원래 방향(잠금 적용 전) */
  private padRaw: Dir | null = null;
  /** 지금 방향을 누르고 있는 시간(얼음 중 꾹 판정) */
  private padHeldSec = 0;
  // ── T-428 위치 탭 이동(rules.input.tapMove) ──
  /** 정지할 때 기억한 미션(나를 톡 = 이어 가기 → 도착하면 시작) */
  private resumeMission: MissionRuntime | null = null;
  /** 얼음 중 첫 톡 시각(두 번 톡 확인) */
  private freezeTapAt = -Infinity;
  /** 엘리베이터 상사: 예고 중 화면 톡 = 걸어 들어감(다시 톡 = 그대로 섬) */
  private elevWalk = false;
  /** 숨기·대화 잠금으로 걷기를 잠깐 멈춘 상태 */
  private lockPaused = false;
  /** 종종걸음(dash.enabled일 때만): 켜짐, 마지막 출발 시각·칸, 미끄러짐 남은 시간 */
  private dashOn = false;
  private dashSlide = 0;
  private lastMove: { t: number; x: number; y: number } | null = null;
  /** 1~3일차 '지금은 버튼을 톡!'(하루 1번) */
  private padLockedHinted = false;
  /** 1~3일차 '이동은 아래 패드로 해요'(하루 mapTapHintMaxPerDay번) */
  private mapTapHints = 0;
  /** 행동 버튼(또는 집중 상황 화면 톡)이 눌린 채인 입력: 뗄 때 판정할 대상 */
  private actionDown: 'qte' | 'activity' | null = null;
  /** 길 안내 */
  private guideState: { id: string; goal: Tile; left: number; trail: Tile[]; at: string } | null = null;
  /** 이동 구간 효율(디버그·QA): 출발 칸, 이동 시간 */
  private trip: { from: Tile; moving: number } | null = null;
  private lastStillTile: Tile | null = null;
  /** η = Σ최단 시간 ÷ Σ실제 이동 시간(이동 구간: 멈춘 곳 → 미션 시작·자리 앉기·게이트) */
  readonly padMetrics = { trips: 0, shortestSec: 0, movingSec: 0 };
  private firstUnlockSeen = false;
  private wasAtSeatStill = true;

  // ── T-175 아이템·동료 ──
  private readonly itemsOn: DayItems | null;
  private cloakRules: import('./items').CloakRules | null = null;
  private cloakAutoAt: number | null = null;
  private cloakLeft = 0;
  private cloakUsed = false;
  private cloakWarned = false;
  /** 망토가 이미 막은 말걸기 NPC(알림 반경을 벗어나면 다시 셈) */
  private cloakDodged = new Set<PatrolNpc>();
  private helperDef: DayHelper | null = null;
  private helperAt = 0;
  private helperState: 'none' | 'pending' | 'tell' | 'arrived' | 'done' = 'none';
  private helperDistractUntil: number | null = null;
  private helperArrived = false;

  // ── T-199 재미 1차 ──
  /** 하루 통계(F5). 판정과 무관한 집계 */
  readonly stats: DayStats = freshStats();
  /** 슬쩍 퇴근(F3): 시작한 게임 시계(분). null = 정시 퇴근 */
  sneakStartClock: number | null = null;
  private sneakBonusGot = 0;
  private sneakHinted = false;
  private readonly seedStr: string;
  /** 판 시드(봇·QA) */
  get seed(): string { return this.seedStr; }
  /** 상사별 시선 구간(F1 버팀 판정): 시작 시각, 구간 내내 위장, 의심 상승 있었음, 직전 의심 */
  private gazeRuns = new Map<PatrolNpc, { at: number; still: boolean; gained: boolean; last: number }>();
  private shrugBy = new Map<string, number>();
  private shrugTotal = 0;
  private lastShrugAt = -Infinity;
  // ── T-205 재미 2차 ──
  /** F6 지금 연속 무사고 수 */
  comboStreak = 0;
  /** F6 들킴이 있었던 진행 중 미션(완료해도 콤보에 안 셈) */
  private comboDirty = new Set<MissionRuntime>();
  /** F7 상사별 근접 상태(반경 안·자격 유지) / 확인 대기(남은 초) */
  private bpState = new Map<PatrolNpc, { inside: boolean; valid: boolean; pending: number | null }>();
  private bpBy = new Map<string, number>();
  private bpTotal = 0;
  /** F8 진행 중인 추궁 */
  private excuseRun: { npc: PatrolNpc | null; actor: string; situation: string; askKey: string | null; options: ExcuseOption[]; answer: number; left: number } | null = null;
  private excuseUsed = 0;
  private excuseArmed = true;
  private excuseCaught = false;
  private readonly excuseAuto: 'correct' | 'wrong' | null;
  // ── T-212 v5 1단계 ──
  private readonly v5Walker: import('./v5').WalkerDef | null;
  private llIdx = 0;
  private llRng = createRng('longlook');
  private llLeadAwayAt = -Infinity;
  /** 시계 보기 가속 중(표시용) */
  clockRushOn = false;
  /** 걷는 동료별 내 자리 접근 예고 누적(초) */
  private peekWarn = new Map<PatrolNpc, number>();
  private walkerHinted = false;
  private llExtra: number[] = [];
  // ── T-228 긴장 요소 4종 ──
  /** 고자질 전조 남은 초(null = 없음) */
  private tattleTell: number | null = null;
  private tattleLastAt = -Infinity;
  private tattleRunOk: boolean | null = null;
  private tattleHold = 0;
  private seatStillSec = 0;
  private reportTotalTiles = 0;
  /** 찍힘 상태 */
  markedOn = false;
  private markedCount = 0;
  private markedArmed = true;
  private markedCalm = 0;
  /** 엘리베이터 출발 시각(판 시간 초). null = 타임어택 없음 */
  private rushDepartAt: number | null = null;
  private rushMissed = false;
  /** T-302 QA: 엘리베이터 단계 도착 때 탑승 구분(caught = 출발 전 탐, missed = 놓침, plain = 엘리베이터 러시 없음). 도착 전 null. 판정 무관 */
  elevatorBoarding: 'caught' | 'missed' | 'plain' | null = null;
  private rushWait = 0;
  private rushLeadStage = 0;
  // ── T-214 ⑦ 동료 선물·부탁 ──
  private giftRun: { plan: import('./v5').GiftOfferPlan; stage: 'pending' | 'offer' | 'hand' | 'got' | 'expire'; left: number; hand: number }[] = [];
  private giftCoffee: { left: number; mul: number } | null = null;
  /** T-225 직급 능력 '첫 미션 익숙함'을 이미 썼는가 */
  private firstPerkUsed = false;
  private giftMemo: { left: number; sec: number } | null = null;
  private giftFolder: { left: number; mul: number } | null = null;
  /** 택배 부탁: 놓을 칸 */
  giftParcel: { id: string; npc: string; drop: Tile } | null = null;
  /** 결재 부탁: 남은 초·전달 칸 */
  giftSign: { id: string; npc: string; left: number; total: number; target: Tile; radius: number; fail: number } | null = null;

  // ── T-288 로컬 긴장(REQ-041) ──
  /** 켜진 날만 있음. 없으면 기존 판과 완전히 같음 */
  private lt: LocalTensionRuntime | null = null;
  /** T-293 ③: 마지막 fun.safe 연출 시각(스침 연출 겹침 방지). 판정 무관 */
  private lastSafeAt = -Infinity;
  /** T-295 ④ QA 봇 숨기 정책(없으면 null) */
  private hideBot: { minSuspicion: number; maxTiles: number } | null = null;
  /** T-423 시험판(?proto=seat 판만). 없으면 기존 판과 완전히 같음 */
  private seatP: SeatProto | null = null;
  get seatProto(): SeatProto | null { return this.seatP; }
  /** T-443 '한 건만 더' 시험판(없으면 null) */
  more: MoreRun | null = null;
  private coWalkBot = false;

  // ── T-376 주섬주섬(켜진 판만, 없으면 null = 기존 판과 완전히 같음) ──
  craft: CraftRun | null = null;
  private craftHinted = { pick: false, make: false };

  // ── 이어하기(D-050) ──
  continued = false;
  private endedFrom: { phase: DayPhase; leaveStage: LeaveStage } | null = null;

  constructor(content0: DayContent, opts: DaySimOptions, seed: string = content0.seed) {
    // T-175: 아이템은 판 시작 때 한 번 적용(이동 속도·미션 진행 수치). 아이템 없는 판은 원본 그대로
    const content = contentWithItems(content0, opts.items);
    this.content = content;
    this.seedStr = seed;
    if (opts.items?.cloak) { this.cloakRules = opts.items.cloak; this.cloakAutoAt = opts.items.cloakAutoAtSec ?? null; }
    this.itemsOn = opts.items ?? null;
    this.excuseAuto = opts.excuseAuto ?? null;
    const hb = opts.hideBot;
    this.coWalkBot = opts.coWalkBot === true;
    if (hb && hb !== 'none') this.hideBot = hb === 'disguise' ? { minSuspicion: 0.4, maxTiles: 3 } : { minSuspicion: hb.minSuspicion, maxTiles: hb.maxTiles };
    this.v5Walker = content.v5?.walker ?? null;
    if (content.v5?.longLook) this.llRng = createRng(`${seed}|longlook`);
    if (content.v5?.gifts) {
      this.giftRun = content.v5.gifts.offers.map((plan) => ({ plan, stage: 'pending' as const, left: 0, hand: 0 }));
      this.stats.giftsGot = 0; this.stats.asksGot = 0; this.stats.asksDone = 0; this.stats.asksFailed = 0;
    }
    // T-205: 켜진 블록의 통계만 만든다(꺼진 날 결과 객체 불변)
    if (content.fun?.combo) { this.stats.comboMax = 0; this.stats.comboBonus = 0; }
    if (content.fun?.backPass) { this.stats.backPasses = 0; this.stats.backPassPoints = 0; this.stats.backPassesBy = {}; }
    if (content.fun?.excuse) { this.stats.excuse = 0; this.stats.excuseOk = 0; this.stats.excuseWrong = 0; }
    if (opts.helper) this.setupHelper(opts.helper);
    this.floor = new FloorSim(content.floor, seed, {
      camera: { rules: content.camera, view: opts.view },
      autoEscape: false,
      ...(content.rngPerNpc ? { rngPerNpc: true } : {}),
      hooks: {
        playerRate: (base) => this.playerRate(base),
        gazeAllowed: (npc) => this.gazeAllowed(npc),
        talkAllowed: (npc) => this.talkAllowed(npc),
        talkDisguisedFor: (npc) => this.talkDisguisedFor(npc),
        talkCatchRadiusAdd: () => this.carryTalkCatchAdd(),
        settleExempt: () => this.atGateWaiting(),
        blockedForPlayer: (x, y) => this.gateBlocked(x, y),
        onNpcEnded: (npc) => this.onNpcEnded(npc),
        npcFrozen: (npc) => (this.frozenAll && npc !== this.ceoNpc) || (this.lt?.holdsNpc(npc) ?? false) || npc === this.fri?.n,
        extraGaze: () => (this.lt?.hidden ? 0 : this.v5Walker?.peek ? Math.max(this.followerGaze(), this.peekGaze()) : this.followerGaze()),
        // T-302 ⑦⑧: 시선 판정 직전 움직이는 가림·어두운 칸 갱신(꺼진 날 lt = null → 아무것도 안 함)
        beforeSight: () => this.lt?.beforeSight(),
        nearCoverExtra: () => this.lt?.coverNear === true,
        // T-376 바쁜 척 클립보드: 지속 중 입력 유예 덮어쓰기(대표님 시선 제외). 꺼진 판은 훅 자체가 없음
        ...(content.craft ? { graceSec: () => this.craftGrace() } : {}),
        lanyardOf: (npc) => { if (npc.def.role === 'walker') return 'walker'; if (isReturnee(npc)) return 'returnee'; const a = npc.def.actorId; return a ? this.content.actors[a]?.lanyard : undefined; },
      },
    });
    for (const b of content.background) this.floor.addNpc(b.npc);
    if (content.ceoVisit) this.ceoState = opts.skipCeoVisit ? 'skipped' : 'pending';
    if (opts.seenHints) for (const k of opts.seenHints) this.hintsShown.add(k);
    this.snackStock = content.scoring.snackStockStart;
    this.missions = content.missions.map((def) => ({ def, state: 'locked' as MissionState, startedAt: null, blocked: false }));
    for (const c of content.coverSpots) this.coverSet.add(c.y * this.floor.map.width + c.x);
    const fac = content.facility;
    if (fac) {
      const W = this.floor.map.width, ix = (t: Tile) => t.y * W + t.x;
      for (const sd of [fac.restroom.mine, fac.locker?.mine]) if (sd) for (const t of sd.tiles) this.facMine.add(ix(t));
      for (const sd of [fac.restroom.other, fac.locker?.other]) if (sd) { for (const t of sd.tiles) this.facOther.add(ix(t)); this.facOtherDoors.add(ix(sd.door)); }
      this.facMineDoor = ix(fac.restroom.mine.door);
    }
    this.push({ t: 0, type: 'phase', phase: 'intro' });
    if (content.localTension) this.setupLocalTension(content.localTension);
    if (content.craft) this.setupCraft(opts);
    if (content.jr) this.setupJr();
    if (content.fri) { this.fri = { st: 'wait', t: 0, n: null, pts: [], i: 0, skip: 0 }; this.stats.friMeet = 0; }
    if (content.protoSeat && protoHooks.seatMake) this.setupSeatProto(content.protoSeat, protoHooks.seatMake);
    if (content.more && protoHooks.moreMake) this.setupMore(content.more, protoHooks.moreMake);
  }

  /** T-443 시험판: 필수를 끝낸 뒤 [퇴근 준비]/[한 건 더] */
  private setupMore(def: NonNullable<DayContent['more']>, make: NonNullable<typeof protoHooks.moreMake>): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const sim = this;
    this.more = make(def, {
      missions: sim.missions,
      get phase() { return sim.phase; },
      get dayLeft() { return sim.content.dayPhaseSec - sim.dayTime; },
      missionsDone: () => sim.missionsDone(),
      required: sim.content.missionsRequired,
      baseBarSec: sim.content.protoSeat?.barSec ?? null,
      travelSec: (m) => {
        const map = sim.floor.map, s = sim.content.floor.rules.playerSpeedTilesPerSec, a = sim.floor.player.tile, b = sim.missionStartTile(m), home = sim.content.playerSeat;
        const p = findPath(map, a, b), q = m.def.completeAt === 'return_to_seat' ? findPath(map, b, home) : [];
        return p && q ? (p.length + q.length) / s : Infinity;
      },
      otherBlocked: (id) => sim.missionBlocked(id, true),
      setBar: (sec) => sim.seatP?.setBarSec(sec),
      push: (e) => sim.push({ t: sim.time, type: 'more', ...e }),
    });
  }
  /** [한 건 더]: 고른 미션을 열고 바로 걸어감 */
  moreGo(): boolean {
    const m = this.more?.pick();
    if (!m) return false;
    m.blocked = this.missionBlocked(m.def.id);
    this.tapChip(m.def.id);
    return true;
  }
  /** [퇴근 준비] 뒤 자리에서 조용히 기다리는 중(씬이 빨리 감음). 말걸기·인사·대표님·추궁이 걸리면 false */
  get moreFastOk(): boolean {
    return this.more?.state === 'prep' && this.seatedWorking && !this.qteActive && !this.offer && !this.frozenAll && !this.excuseRun && !this.clockPaused
      && this.ceoState !== 'tell' && this.ceoState !== 'talk' && !this.floor.npcs.some((n) => n.mode === 'talk' || (n.mode === 'tell' && n.tellKind === 'talk'));
  }

  /** T-423 시험판: 막대·자리 확인 규칙(seatProto.ts). 판 RNG 미사용 */
  private setupSeatProto(def: NonNullable<DayContent['protoSeat']>, make: NonNullable<typeof protoHooks.seatMake>): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const sim = this;
    this.seatP = make(def, {
      get floor() { return sim.floor; },
      get content() { return sim.content; },
      get phase() { return sim.phase; },
      get dayTime() { return sim.dayTime; },
      get playerAtSeat() { return sim.playerAtSeat; },
      get barPaused() { return sim.clockPaused || sim.frozenAll || sim.excuseRun !== null; },
      npcHeld: (n) => sim.frozenAll || (sim.lt?.holdsNpc(n) ?? false) || n === sim.fri?.n || sim.greetState !== 'idle' || sim.ceoNpc !== null,
      push: (e) => this.push({ t: this.time, type: 'seat', ...e }),
      blame: (id) => { if (this.caughtBy === null) this.caughtBy = id; },
    });
  }

  // ── T-376 주섬주섬 ───────────────────────────────────

  /** 배치(층 생성 뒤·인트로 전 1회). 판 RNG와 다른 스트림('craft:' 접두) → 맵·상사·미션 난수 불변 */
  private setupCraft(opts: DaySimOptions): void {
    const def = this.content.craft!;
    const inp = this.craftInput(def);
    const k = Math.max(0, Math.floor(opts.craftK ?? 0));
    const seed = craftSeed(def, k, opts.craftRaceSeed);
    const placement = placeCraft(def, inp, seed);
    this.craft = new CraftRun(def, placement, seed, k, {
      now: () => this.time,
      addWork: (v) => { this.work = Math.min(this.content.work.max, this.work + v); },
      unlockNext: () => {
        const m = this.missions.find((x) => x.state === 'locked');
        if (!m || this.phase !== 'day') return false;
        this.openMission(m);
        return true;
      },
      subSuspicion: (v) => addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, -v),
      addScore: (n) => { this.points += n; },
      requiredMissions: this.content.missionsRequired,
      blockedState: () => this.craftBlockedState(),
      stateOn: (name) => name === 'ceo_visit' && this.ceoVisitLive(),
    });
    if (opts.craftRestore) this.craft.restore(opts.craftRestore);
    this.drainCraft();
  }

  /** T-418 P1 관찰 일지 칸(대상 날만, 주섬주섬 배치 뒤). 별도 시드 'craft:day-{day}-journal' → 다른 난수 불변. hit = 오늘 지나감(씬이 저장) */
  jr: { id: string; x: number; y: number; hit: boolean } | null = null;
  private setupJr(): void {
    const j = this.content.jr!, inp = this.craftInput(j.def), W = this.floor.map.width, r = (j.b['place']?.['avoidMatsTiles'] ?? 2) - 1;
    // T-420(BUG-100): 같은 날 = 같은 위치(주섬주섬 시도 번호 k와 무관). 재료 회피는 그날 가능한 모든 k(0~cycle−1) 배치의 합집합
    const cd = this.content.craft, mats = cd && cd.mode !== 'tut' ? (() => { const ci = this.craftInput(cd); return Array.from({ length: cd.cycle }, (_, k) => placeCraft(cd, ci, craftSeed(cd, k)).mats).flat(); })() : (this.craft?.placement.mats ?? []);
    for (const m of mats) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (m.x + dx >= 0 && m.x + dx < W && m.y + dy >= 0) inp.forbidTiles[(m.y + dy) * W + m.x + dx] = 1;
    const t = placeCraft(j.def, inp, `day-${this.content.day}-journal`).mats[0];
    if (t) this.jr = { id: j.id, x: t.x, y: t.y, hit: false };
  }

  private craftInput(def: CraftDayDef): CraftPlaceInput {
    const c = this.content, map = this.floor.map, W = map.width, H = map.height;
    const seat = c.playerSeat;
    const forbid = new Uint8Array(W * H);
    const mark = (t: { x: number; y: number } | undefined | null, r = 0) => {
      if (!t) return;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = t.x + dx, y = t.y + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) forbid[y * W + x] = 1;
      }
    };
    const no = new Set(def.place.noTiles);
    const FAC_KINDS = new Set(['copier', 'printer', 'vending', 'parcel_locker', 'cafe_counter', 'counter', 'elevator']);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, k = map.kinds[i] ?? '', z = map.zones[i];
      if (no.has('seat') && k === 'seat') forbid[i] = 1;
      if (no.has('gate') && (map.gateOnly[i] || z === 'gate' || z === 'exit')) forbid[i] = 1;
      if (no.has('restroom') && (map.safe[i] || z === 'restroom' || z === 'restroom_stall' || z === 'locker_room' || k === 'door_screened')) forbid[i] = 1;
      if (no.has('elevator') && (z === 'exit' || z === 'lobby')) forbid[i] = 1;
      if (no.has('facility') && FAC_KINDS.has(k)) mark({ x, y }, 1);
    }
    if (no.has('restroom') && c.facility) for (const sd of [c.facility.restroom.mine, c.facility.restroom.other, c.facility.locker?.mine, c.facility.locker?.other]) if (sd) { for (const t of sd.tiles) mark(t); mark(sd.door, 1); }
    if (no.has('gate')) { mark(c.leave.gate.spot, 1); mark(c.leave.exitSpot); }
    // 시설·자리·미션 사용 칸·순회 목적지 = 이름 있는 스팟 전부(사용 칸·문·대기 칸)
    if (no.has('facility') || no.has('mission_use')) for (const sp of Object.values(c.spots)) mark(sp.tile);
    if (no.has('mission_use')) for (const m of this.missions) { mark(m.def.spot); mark(this.missionStartTile(m)); }
    if (no.has('hide_spot')) {
      for (const t of c.coverSpots) mark(t);
      for (const h of c.localTension?.hide?.spots ?? []) { mark(h.tile); for (const e of h.entries) mark(e); }
    }
    const watchers: CraftWatcher[] = [];
    const ALL: readonly Dir[] = ['up', 'down', 'left', 'right'];
    const npcDefs = [...c.floor.level.npcs, ...c.background.map((b) => b.npc)];
    for (const n of npcDefs) {
      const live = !n.coneOff && n.gazeMultiplier > 0;
      if (n.seated) {
        const w = n.waypoints[0];
        if (!w) continue;
        // 앉은 사람 자리 칸 자체는 언제나 금지. 상사(boss) 책상은 deskGap칸 안 금지
        const ring = n.role === 'boss' ? def.place.deskGap : 0;
        if (!live) { mark(w, ring); continue; }
        const dirs = new Set<Dir>(w.lookDirs ?? ALL);
        if (w.facing) dirs.add(w.facing);
        watchers.push({ tile: w, cone: n.cone, dirs: [...dirs], ring, kind: 'seated_look' });
      } else {
        for (const w of n.waypoints) {
          if (no.has('npc_stop')) mark(w);
          const stops = w.waitSec > 0 || (w.lookChance ?? n.lookChance) > 0;
          if (!stops) continue;
          if (!live || w.coneOff) { mark(w, 1); continue; }
          watchers.push({ tile: w, cone: n.cone, dirs: w.lookDirs ?? ALL, ring: 1, kind: 'stop_look' });
        }
      }
    }
    // 팀장 순회 목적지(멈춰 머묾): ±1칸 + 둘러보기 콘
    for (const tour of c.bossTours ?? []) {
      const npc = c.floor.level.npcs.find((n) => n.patrolId === tour.seatPatrolId) ?? Object.values(c.patrols).find((p) => p.patrolId === tour.seatPatrolId);
      for (const r of tour.routes) for (const st of r) {
        if (!npc || (st.lookChance ?? 0) <= 0) { mark(st.tile, 1); continue; }
        watchers.push({ tile: st.tile, cone: npc.cone, dirs: st.facing ? [st.facing] : ALL, ring: 1, kind: 'stop_look' });
      }
    }
    // 통행 불가 = 사람이 앉아 있는 의자(FloorSim.blockedForPlayer와 같은 기준, 판 시작 배치)
    const occupied = new Set<number>();
    for (const n of npcDefs) if (n.seated && !n.passable && n.waypoints[0]) occupied.add(n.waypoints[0].y * W + n.waypoints[0].x);
    occupied.delete(seat.y * W + seat.x);
    const blocked = (x: number, y: number) => occupied.has(y * W + x);
    // T-385(BUG-083): 우회 기준 = 자리→각 미션 시작 칸 경로만(게이트·엘리베이터 경로 제외). 게이트는 미션 끝점이 없을 때의 예비
    const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
    const ends = this.missions.map((m) => this.missionStartTile(m)).filter((t) => !same(t, seat));
    const first = this.missions.find((m) => !same(this.missionStartTile(m), seat));
    return { map, seat, ends, spareEnds: [c.leave.gate.spot], blocked, forbidTiles: forbid, watchers, tutGoal: first ? this.missionStartTile(first) : null };
  }

  /** 대표님 순시(전조~퇴장) 진행 중 */
  private ceoVisitLive(): boolean {
    const s = this.ceoState;
    return s === 'tell' || s === 'freeze' || s === 'qte' || s === 'talk' || s === 'exit' || s === 'resume';
  }

  /** 가방 입력을 막는 상태(craft.use.blocked 이름) */
  private craftBlockedState(): string | null {
    const b = this.content.craft?.blocked ?? [];
    if (b.includes('caught_cutin') && (this.phase === 'ended' || this.floor.outcome === 'caught')) return 'caught_cutin';
    if (b.includes('ceo_freeze') && this.frozenAll) return 'ceo_freeze';
    if (b.includes('qte') && this.qteActive) return 'qte';
    if (b.includes('gate_timing') && this.phase === 'leave' && this.leaveStage === 'gate') return 'gate_timing';
    if (this.phase !== 'day' && this.phase !== 'leave') return 'phase';
    return null;
  }

  /** 지금 가방·조합 안내 입력을 막는 상태인가(표시용 읽기) */
  get craftBlocked(): boolean { return this.craftBlockedState() !== null; }

  /** 클립보드 입력 유예(대표님이 보고 있으면 기본값) */
  private craftGrace(): number | null {
    const g = this.craft?.grace();
    if (!g) return null;
    const f = this.floor;
    for (let i = 0; i < f.npcs.length; i++) {
      const n = f.npcs[i]!;
      if (f.seeing[i] && (n === this.ceoNpc || n === this.elevNpc || (n.def.actorId !== undefined && g.ex.includes(n.def.actorId)))) return null;
    }
    return g.v;
  }

  private craftStep(dt: number): void {
    const cr = this.craft!;
    const live = (this.phase === 'day' || this.phase === 'leave') && this.floor.outcome === 'playing';
    cr.step(dt, this.floor.player.tile, live);
    // 5일 튜토리얼 ①: 첫 재료가 가까워지면(화면 안쯤) 한 번
    if (cr.def.mode === 'tut' && !this.craftHinted.pick && this.phase === 'day') {
      const p = this.floor.player.tile;
      if (cr.floorMats.some((m) => Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 6)) { this.craftHinted.pick = true; this.hint('craft.tut_pick'); }
    }
    this.drainCraft();
  }

  private drainCraft(): void {
    const cr = this.craft;
    if (!cr) return;
    for (const e of cr.drain()) {
      this.push(e);
      if (cr.def.mode !== 'tut') continue;
      if (e.type === 'craftPick' && !this.craftHinted.make && cr.makeable().size > 0) { this.craftHinted.make = true; this.hint('craft.tut_make'); }
      if (e.type === 'craftMake' && e.first) this.hint('craft.tut_use');
    }
  }

  /** 가방 칸 톡(HUD 탭: 화면 탭·정지로 치지 않음). 조합 0초·사용 즉시, 일시정지 없음 */
  craftTap(slot: number): CraftTapResult {
    if (!this.craft) return { kind: 'none' };
    const r = this.craft.tap(slot);
    this.drainCraft();
    return r;
  }

  /** '어느 걸 만들까?' 띠에서 고름 */
  craftChoose(slot: number, recipe: string): CraftTapResult {
    if (!this.craft) return { kind: 'none' };
    const r = this.craft.make(slot, recipe);
    this.drainCraft();
    return r;
  }

  /** T-288: 로컬 긴장 런타임(좁은 창으로만 DaySim에 접근) */
  private setupLocalTension(def: NonNullable<DayContent['localTension']>): void {
    const f = this.floor;
    this.lt = new LocalTensionRuntime(def, {
      floor: f, day: this.content.day, seed: this.seedStr, zones: this.content.zones, gate: this.content.leave.gate.spot,
      time: () => this.time,
      inLeave: () => this.phase === 'leave',
      walkingToGate: () => this.phase === 'leave' && this.leaveStage === 'walk' && !this.gateOpen,
      gateOpen: () => this.gateOpen,
      clockMin: () => this.clockMin,
      pathStepsToGate: () => this.pathStepsToGate(),
      playerStopped: () => f.playerStill && !f.player.paused && (this.padRaw === null || this.padLocked),
      busy: () => this.frozenAll || this.excuseRun !== null || this.qte !== null || f.talkingNpc !== null || f.player.mode === 'talked'
        || f.npcs.some((n) => n.mode === 'tell' && n.tellKind === 'talk'),
      turningThreat: () => f.npcs.some((n) => n.gazeMultiplier > 0 && f.isOnScreen(n) && f.threatOfNpc(n) === 'turning'),
      unavailable: (n) => n.suppressed || n.mode === 'talk' || n.mode === 'spawn' || (n.mode === 'tell' && n.tellKind === 'talk') || f.talkingNpc === n
        || (this.frozenAll && n !== this.ceoNpc),
      holdOk: (n, sec) => this.tourHoldOk(n, sec) && !this.greetLateNpc(n),
      int01Npc: (n) => (n.def.actorId ? this.content.actors[n.def.actorId]?.talkEnabledBy : undefined) === 'INT-01',
      playerSettledStill: () => {
        const p = f.player;
        return f.playerStill && !p.paused && this.padRaw === null && (p.settled || p.modeTime + 1e-9 >= (this.content.floor.rules.suspicion.disguiseSettleSec ?? 0));
      },
      grazeBlocked: () => this.slowMoLeft > 0 || this.qteActive || this.excuseRun !== null || f.talkingNpc !== null || f.player.mode === 'talked'
        || (this.phase === 'leave' && this.leaveStage === 'gate') || f.outcome !== 'playing',
      lastSafeAt: () => this.lastSafeAt,
      inPlay: () => this.phase === 'day' || this.phase === 'leave',
      canHideNow: () => {
        const hd = def.hide;
        if (!hd || f.outcome !== 'playing' || this.gateOpen) return false;
        if (!(this.phase === 'day' || (this.phase === 'leave' && (this.leaveStage === 'pack' || this.leaveStage === 'walk')))) return false;
        if (hd.noEnterWhileActivity && this.activity) return false;
        if (this.qteActive || this.frozenAll || this.excuseRun !== null || this.offer || (f.player.onPath && !f.tm)) return false;
        if (f.player.mode === 'talked' || f.talkingNpc !== null || f.npcs.some((n) => n.mode === 'tell' && n.tellKind === 'talk')) return false;
        return !this.lt?.waitView;
      },
      hideInterrupted: () => this.qteActive || this.frozenAll || this.excuseRun !== null || f.player.mode === 'talked' || f.talkingNpc !== null,
      markFromHide: () => { if (this.content.fun?.marked) this.enterMarked(); },
      gazeCounts: (n) => this.gazeAllowedBase(n),
      push: (e) => this.push(e as DayEvent),
      hint: (k) => this.hint(k),
      baseSpeed: () => this.content.floor.rules.playerSpeedTilesPerSec / (this.itemsOn?.moveMul ?? 1),
      padHeld: () => (f.tm ? this.elevWalk : this.padRaw !== null),
      setElevatorLeft: (sec) => { this.elevatorLeft = sec; },
      companionBusy: () => this.offer !== null || this.follower !== null,
    });
  }

  /** T-288 로컬 긴장 런타임(표시·QA). 꺼진 날 null */
  get localTension(): LocalTensionRuntime | null { return this.lt; }
  /** T-288 QA 측정값. 꺼진 날 null */
  get localTensionStats(): LtStats | null { return this.lt?.stats ?? null; }

  // ── 공개 상태 ─────────────────────────────────────────

  get time(): number { return this.floor.time; }
  get suspicion(): number { return this.floor.suspicion.value; }

  /** 게임 시계(분, 0시 기준) */
  get clockMin(): number {
    const c = this.content.clock;
    if (this.phase === 'intro') return c.startMin;
    // 근무 중 들키면 그 시각에서 멈춤(전에는 17:48로 뛰어 보였음)
    if (this.phase === 'day' || (this.phase === 'ended' && this.endedFrom?.phase === 'day')) return c.startMin + (Math.min(this.dayTime, this.content.dayPhaseSec) / this.content.dayPhaseSec) * (c.dayEndMin - c.startMin);
    if (this.sneakStartClock !== null) return this.sneakClock();
    return c.leaveStartMin + this.leaveTime * c.leaveMinPerSec;
  }

  /** F3: 슬쩍 퇴근 시계 = 시작 시각부터. 퇴근 시계 시작(leaveClockStart) 전에는 데이터 속도(없으면 퇴근 시계 속도) */
  private sneakClock(): number {
    const c = this.content.clock, base = this.sneakStartClock!;
    const r0 = this.content.fun?.sneakLeave?.clockMinPerSecBeforeLeaveClock ?? c.leaveMinPerSec;
    if (base >= c.leaveStartMin) return base + this.leaveTime * c.leaveMinPerSec;
    const toLeave = (c.leaveStartMin - base) / r0;
    if (this.leaveTime <= toLeave) return base + this.leaveTime * r0;
    return c.leaveStartMin + (this.leaveTime - toLeave) * c.leaveMinPerSec;
  }

  /** F3: 지금 '근무 시간 중 가방 든 채'인가(슬쩍 퇴근 + 퇴근 시계 시작 전) */
  get sneakingInWorkHours(): boolean {
    return this.sneakStartClock !== null && this.phase === 'leave' && this.clockMin < this.content.clock.leaveStartMin;
  }

  /**
   * F3 슬쩍 퇴근을 지금 시작할 수 있는가(행동 버튼·QA 봇 공용). 조건(fun.sneakLeave): 근무 구간, 최소 시각 이후,
   * 업무 ≥ 할당량 × workQuotaRatio, 필수 미션 수 완료, (requireAtSeat) 자리에서 멈춤, 행동·말걸기·얼음·QTE·제안 없음
   */
  canSneakLeave(): boolean {
    const d = this.content.fun?.sneakLeave;
    if (!d || this.phase !== 'day' || this.floor.outcome !== 'playing') return false;
    if (this.activity || this.qteActive || this.frozenAll || this.clockPaused || this.offer || this.reportActive) return false;
    if (this.floor.player.mode === 'talked') return false;
    // 정시 퇴근 시각(leaveClockStart)이 됐으면 의미 없음(곧 정시 퇴근 시작)
    if (this.clockMin < d.minClockMin || this.clockMin >= this.content.clock.leaveStartMin - 1e-9) return false;
    if (this.work < this.content.work.quota * d.workQuotaRatio) return false;
    if (d.requireRequiredMissions && this.missionsDone() < this.content.missionsRequired) return false;
    if (this.missions.some((m) => m.state === 'carry' || m.state === 'active')) return false;
    if (d.requireAtSeat && !(this.playerAtSeat && this.floor.player.stoppedAtCenter)) return false;
    return true;
  }

  /** F3 슬쩍 퇴근 시작(QA 봇 훅 겸 행동 버튼). 반환: 시작했는가 */
  sneakLeave(): boolean {
    if (this.excuseRun || !this.canSneakLeave()) return false;
    this.sneakStartClock = this.clockMin;
    this.stats.sneak = 1;
    this.push({ t: this.time, type: 'sneak', stage: 'start' });
    this.startLeave();
    return true;
  }

  get playerAtSeat(): boolean {
    const t = this.floor.player.tile, s = this.content.playerSeat;
    return t.x === s.x && t.y === s.y;
  }

  /** 자리에서 일하는 중(업무 게이지가 차는 상태) */
  get seatedWorking(): boolean {
    return this.phase === 'day' && this.playerAtSeat && this.floor.playerStill && this.activity === null && this.floor.player.mode !== 'talked';
  }

  get posture(): PlayerPosture {
    const p = this.floor.player;
    if (this.gateOpen && this.content.leave.safeAfterGate) return 'lobby';
    if (p.mode === 'talked') return 'talked';
    if (this.activity) return this.activity.posture;
    if (this.phase === 'leave' && this.leaveStage === 'pack' && this.playerAtSeat && this.floor.playerStill) return this.packPaused ? 'paused' : 'activity';
    if (this.seatedWorking) return 'seated';
    return p.mode === 'moving' ? 'moving' : 'still';
  }

  /** 가방을 들고 있는가(퇴근 단계에서 가방을 챙긴 뒤) */
  get carryingBag(): boolean { return this.phase === 'leave' && this.leaveStage !== 'pack'; }

  activityView(): ActivityView | null { return this.activity ? this.activity.view() : null; }

  missionsDone(): number { return this.missions.filter((m) => m.state === 'done').length; }

  drainEvents(): DayEvent[] { const e = this.events; this.events = []; return e; }

  /** 표시 시간 배율(튜토리얼 슬로모 days.scripted slowMo, 첫 순시 전조 slowMoTell). 씬이 advance(dt × timeScale)로 쓴다. 판정 무관 */
  get timeScale(): number { return this.slowMoLeft > 0 ? this.slowMoScale : 1; }

  /** 근무 구간 시계가 멈춰 있는가(대표님 순시 ①~⑤) */
  get clockPaused(): boolean {
    return this.ceoState === 'tell' || this.ceoState === 'freeze' || this.ceoState === 'qte' || this.ceoState === 'talk';
  }

  /** 대표님 얼음(전조~퇴장 후 복귀 전): 하위 상사·NPC 정지 */
  get frozen(): boolean { return this.frozenAll; }

  /** 지금 대표님이 층에 있는가(표시용) */
  get ceoOnFloor(): PatrolNpc | null { return this.ceoNpc ?? this.elevNpc; }

  get qteActive(): boolean { return this.qte !== null && this.qte.phase !== 'done'; }

  /** QTE 누름(씬: pointerdown). 헤드리스는 tapQte() */
  pressQte(): void {
    if (!this.qteActive) return;
    const r = this.qte!.press();
    if (r) this.resolveQte(r);
  }

  /** QTE 뗌(씬: pointerup, 실제 누른 시간) */
  releaseQte(pressSec: number): void {
    if (!this.qteActive) return;
    const r = this.qte!.release(pressSec);
    if (r) this.resolveQte(r);
  }

  /** 짧은 탭 한 번(QA 봇용) */
  tapQte(pressSec = 0.1): void { this.pressQte(); this.releaseQte(pressSec); }

  /** 공범 제안 수락(말풍선 탭 — HUD 입력이라 화면 탭으로 치지 않음) */
  acceptOffer(): boolean {
    const o = this.offer;
    const acc = this.content.accomplice;
    if (!o || !acc || this.phase !== 'day' || this.frozenAll || this.excuseRun) return false;
    const m = this.missions.find((x) => x.def.id === o.missionId);
    const seat = this.floor.findNpc((n) => n.def.actorId === 'accomplice' && !!n.def.seated);
    this.offer = null;
    this.push({ t: this.time, type: 'offerEnd', missionId: o.missionId, accepted: !!(m && seat) });
    if (!m || !seat || m.state === 'done' || m.state === 'failed') return false;
    const start = tileOf(seat);
    this.floor.removeNpc(seat);
    this.follower = new Follower(start, this.floor.player.tile, this.floor.map, acc.followGapTiles, acc.speedTilesPerSec);
    this.joinedMission = m;
    // T-136 ①: accompliceEffect는 수락 순간 적용. 이미 시작했지만 확정 전인 활동(간식 첫 입 전)은 효과를 넣어 다시 만든다
    if (this.activeMission === m && this.activity && !this.committed.has(m.def.id)) this.activity = this.makeActivity(m);
    this.push({ t: this.time, type: 'accomplice', action: 'join' });
    this.push({ t: this.time, type: 'toast', key: 'npc.accomplice.accept' });
    return true;
  }

  /** 이어하기 가능 상태(적발로 끝났고 이 판에서 아직 안 씀). 광고 가능 여부·하루 횟수는 광고 계층이 판단 */
  get canContinue(): boolean {
    return this.phase === 'ended' && this.result?.outcome === 'caught' && !this.continued && !!this.endedFrom && !this.more?.picked;
  }

  /**
   * 이어하기(D-050 ⑤: 보상 수령 시에만 호출). 의심 rules.continueAd 값으로 자리(퇴근 중 가방을 챙긴 뒤면 게이트 앞)에서 재개.
   * 진행 중이던 미션은 다시 열림(제한 시간 초기화), 대표님 순시는 종료(눈도장 없음).
   */
  continueFromCheckpoint(): boolean {
    const c = this.content;
    const cont = c.continueAd;
    if (!this.canContinue || !this.endedFrom || !cont) return false;
    const from = this.endedFrom;
    const atGate = from.phase === 'leave' && from.leaveStage !== 'pack';
    const tile = atGate ? c.leave.gate.spot : c.playerSeat;
    this.floor.revive();
    this.floor.suspicion.value = cont.resumeSuspicion;
    this.backToSeat(tile);
    this.rage = 0;
    this.dismissAccomplice();
    this.endCeoVisit(false);
    this.qte = null; this.qteSource = null;
    this.phase = from.phase;
    this.phaseTime = 0;
    if (atGate) { this.leaveStage = 'walk'; this.gateTime = 0; }
    else if (from.phase === 'leave') this.leaveStage = 'pack';
    this.wasAtSeat = !atGate;
    this.result = null;
    this.caughtBy = null;
    this.excuseRun = null; this.excuseCaught = false;
    this.tattleTell = null; this.tattleHold = 0;
    if (this.content.fun?.elevatorRush && this.phase === 'leave') this.rushDepartAt = this.rushDepartFrom(atGate ? 'walk' : 'pack');
    this.comboDirty.clear(); this.bpState.clear();
    this.continued = true;
    this.lt?.onContinue();
    this.seatP?.onContinue();
    this.endedFrom = null;
    this.push({ t: this.time, type: 'continued' });
    this.push({ t: this.time, type: 'phase', phase: this.phase });
    return true;
  }

  // ── 입력(T-170 방향 패드) ───────────────────────────────

  get controls(): DayContent['controls'] { return this.content.controls; }

  /** 대표님 얼음(전조 ~ 대화 종료): 패드를 freezeStartHoldSec 꾹 눌러야 출발(control-dpad §3-4) */
  get padFreezeGuard(): boolean {
    const st = this.ceoState;
    return st === 'tell' || st === 'freeze' || st === 'qte' || st === 'talk';
  }

  /** 얼음 중 꾹 누름 진행(0~1, 표시용). 얼음이 아니면 null */
  get padFreezeProgress(): number | null {
    if (!this.padFreezeGuard || this.floor.tm) return null;
    const h = this.controls.freezeStartHoldSec;
    return this.padRaw ? Math.min(1, h > 0 ? this.padHeldSec / h : 1) : 0;
  }

  /** 패드 잠김: 미션 행동 중(화장실 제외), 자동 연출(게이트 → 엘리베이터, 사용 칸 1칸 보정) */
  get padLocked(): boolean {
    if (this.phase === 'intro' || this.phase === 'ended') return true;
    if (this.lt?.padLocked || this.lt?.hideBusy) return true;
    if (this.phase === 'leave' && (this.gateOpen || this.leaveStage === 'lobby' || this.leaveStage === 'elevator' || this.leaveStage === 'done')) return true;
    if (this.floor.player.onPath && !this.floor.tm) return true;
    if (this.activity && this.controls.lockedDuringActivity && !this.restroomPadExit()) return true;
    return false;
  }

  /** 화장실 행동 중 패드 = 나가기(events.restroom.params.padExits) */
  private restroomPadExit(): boolean {
    const m = this.activeMission;
    if (!this.activity || !m || m.def.mechanic !== 'trip_safe_zone') return false;
    const pe = m.def.params['padExits'];
    return typeof pe === 'boolean' ? pe : this.controls.restroomPadExits;
  }

  /** 지금 패드 입력(잠금 적용 전, 표시용) */
  get padInput(): Dir | null { return this.padRaw; }

  /**
   * 방향 패드 입력(씬·QA 봇 공용). null = 손 뗌(정지 = 위장).
   * 화장실 행동 중 누르면 나가기 + 그 방향으로 걷기, 다른 행동 중에는 잠김(1~3일차 첫 1회 안내)
   */
  setPad(dir: Dir | null): void {
    if (this.floor.tm) return; // T-428: 탭 모드에는 패드 없음
    const prev = this.padRaw;
    this.padRaw = dir;
    if (dir !== prev) this.padHeldSec = 0;
    if (dir && dir !== prev && this.activity && this.activeMission && this.phase !== 'ended') {
      if (this.restroomPadExit()) {
        // BUG-033(D-158): 칸에서 그 방향으로 실제로 나갈 수 있을 때만 이탈. 벽·막힌 방향은 무시(토스트·휴식 재시작 없음)
        const t = this.floor.player.tile, [vx, vy] = DIR_VEC[dir];
        if (this.floor.playerCanEnter(t.x + vx, t.y + vy)) this.restroomPadLeave();
      } else if (this.controls.lockedDuringActivity && this.tutorialDay() && !this.padLockedHinted) {
        this.padLockedHinted = true;
        this.push({ t: this.time, type: 'toast', key: 'hud.pad_locked_hint' });
      }
    }
    this.applyPad();
  }

  /** 잠금·얼음 규칙을 적용해 FloorSim에 전달 */
  private applyPad(): void {
    let eff = this.padRaw;
    if (eff) {
      if (this.padLocked || this.floor.outcome !== 'playing') eff = null;
      else if (this.padFreezeGuard && this.floor.player.mode !== 'moving' && this.padHeldSec + 1e-9 < this.controls.freezeStartHoldSec) eff = null;
    }
    if (eff !== this.floor.padDir) this.floor.setPad(eff);
  }

  private tutorialDay(): boolean {
    const [a, b] = this.controls.mapTapHintDays;
    return this.content.day >= a && this.content.day <= b;
  }

  /**
   * 화장실 칸에서 패드 = 나가기(D-131 예외). BUG-027: 휴식(insideRestSec)이 끝났으면 나가기 버튼과 같은 성공,
   * 휴식 전이면 행동을 취소(성공 아님)하고 미션을 다시 열어 둠. 어느 쪽이든 이 순간 행동이 끝나 '안전' 자세가 풀리고 이동 자세가 됨.
   * 다시 칸에 들어와 멈추면 휴식이 처음부터 시작되고, 제한 시간은 자리를 뜬 순간부터 계속 흐름(timeoutPenalty)
   */
  private restroomPadLeave(): void {
    const a = this.activity, m = this.activeMission;
    if (!a || !m) return;
    const v = a.view();
    if (v.kind !== 'restroom' || v.restLeft <= 0) { this.activityTap(undefined); return; }
    if (this.commitRule(m) === 'first_input') this.commitMission(m);
    this.activity = null;
    this.activeMission = null;
    m.state = 'open';
    this.earlyExited.add(m.def.id);
    this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'restroomEarlyExit' });
    // T-185: 안내 토스트(events.restroom.params.leftEarlyToastKey가 있으면 그 키, 없으면 strings event.restroom.left_early)
    const lk = m.def.params['leftEarlyToastKey'];
    this.push({ t: this.time, type: 'toast', key: typeof lk === 'string' ? lk : 'event.restroom.left_early' });
  }

  // ── T-428(REQ-053 ③, D-275) 위치 탭 이동 ───────────────────

  /** 지금 이동 톡을 받지 않는 구간(게이트 통과 뒤 자동 이동, 숨기·붙잡힌 대화) */
  private get moveLocked(): boolean { return this.padLocked || this.floor.player.mode === 'talked'; }

  /** 걷는 중(길막·말걸기 뒤 대기 포함) → 정지 = 위장. 목적지와 미션은 기억(나를 톡 = 이어 가기) */
  private stopMove(): void {
    const d = this.floor.tm!.dash;
    if (this.dashOn && d && d.stopSlideSec > 0 && this.dashSlide <= 0 && this.floor.player.mode === 'moving') { this.dashSlide = d.stopSlideSec; return; }
    if (!this.floor.tapStop()) return;
    this.floor.tapStats.stops++;
    this.resumeMission = this.pendingMission;
    this.pendingMission = null;
    this.dashOff();
  }

  private dashOff(): void {
    this.floor.dashMul = 1;
    this.dashOn = false; this.dashSlide = 0;
  }

  /** 이동 명령 공통(화면 톡·칩). m = 도착하면 시작할 미션 */
  private beginMove(goal: Tile, m: MissionRuntime | null): 'moving' | 'here' | 'freeze' | 'unreachable' | 'ignored' {
    const f = this.floor, p = f.player, tm = f.tm!;
    if (this.moveLocked || f.outcome !== 'playing') return 'ignored';
    // 대표님 얼음 중 멈춘 상태에서 출발: withinSec 안에 두 번 톡(스치는 터치 오조작 방지, 벌점 규칙은 그대로)
    if (this.padFreezeGuard && p.mode !== 'moving' && tm.freeze.confirmTaps > 1 && this.time - this.freezeTapAt > tm.freeze.withinSec + 1e-9) {
      this.freezeTapAt = this.time;
      if (tm.freeze.hintKey) this.push({ t: this.time, type: 'toast', key: tm.freeze.hintKey });
      return 'freeze';
    }
    if (!f.moveTo(goal)) return 'unreachable';
    this.freezeTapAt = -Infinity;
    this.resumeMission = null;
    this.dashOff();
    this.pendingMission = m;
    if (p.mode !== 'moving') {
      if (m && m.state === 'open' && !m.blocked && this.matchesSpot(m, p.tile)) this.startActivity(m);
      return 'here';
    }
    f.tapStats.moves++;
    return 'moving';
  }

  /** 톡한 칸 → 갈 칸과(사물을 톡했으면) 도착해서 시작할 미션 */
  private tapTarget(tx: number, ty: number): { goal: Tile | null; m: MissionRuntime | null } {
    const f = this.floor, map = f.map, tm = f.tm!;
    const open = (x: number, y: number) => isWalkable(map, x, y) && !f.blockedForPlayer(x, y);
    const dist = (t: Tile) => Math.abs(t.x - tx) + Math.abs(t.y - ty);
    const here = open(tx, ty), kind = kindAt(map, tx, ty), R = tm.snapRadius;
    const prefer: { t: Tile; rank: number }[] = [];
    const rankOf = (k: string) => { const i = tm.snapPrefer.indexOf(k); return i < 0 ? tm.snapPrefer.length : i; };
    let best: { goal: Tile; m: MissionRuntime; d: number } | null = null;
    if (this.phase === 'day') for (const m of this.missions) {
      if (m.state !== 'open' || m.blocked || this.seatMission(m) || (m.def.zoneEntry && !m.revealed) || this.cleaningDetourFor(m) === null) continue;
      const t = this.missionStartTile(m), d = dist(t);
      if (d > R) continue;
      if (tm.snapPrefer.includes('mission_use')) prefer.push({ t, rank: rankOf('mission_use') });
      // 사물 톡 = 사용 칸에 붙은 못 가는 칸, 그 사물과 같은 종류로 이어진 칸(2칸 안), 사용 칸 자체가 사물인 경우(의자·화장실 칸)
      const thing = d === 0 ? kind === 'seat' || kind === 'restroom_stall'
        : !here && (d === 1 || (kind !== 'wall' && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => !open(t.x + dx!, t.y + dy!) && kindAt(map, t.x + dx!, t.y + dy!) === kind)));
      if (thing && (!best || d < best.d)) best = { goal: t, m, d };
    }
    if (best) return best;
    if (here) return { goal: { x: tx, y: ty }, m: null };
    // 내 자리 책상·모니터 = 내 자리, 게이트 기둥 = 게이트 앞
    const seat = this.content.playerSeat, gate = this.content.leave.gate.spot;
    if (dist(seat) === 1) return { goal: seat, m: null };
    if (this.phase === 'leave' && dist(gate) <= R) return { goal: gate, m: null };
    if (tm.snapPrefer.includes('hide_spot')) {
      for (const c of this.content.coverSpots) prefer.push({ t: c, rank: rankOf('hide_spot') });
      for (const s of this.content.localTension?.hide?.spots ?? []) prefer.push({ t: s.tile, rank: rankOf('hide_spot') });
    }
    let pick: { t: Tile; k: number } | null = null;
    for (const c of prefer) {
      const d = dist(c.t);
      if (d > R || !open(c.t.x, c.t.y)) continue;
      const k = d * 10 + c.rank;
      if (!pick || k < pick.k) pick = { t: c.t, k };
    }
    return { goal: pick ? pick.t : nearestWalkable(map, tx, ty, R, f.blockedForPlayer), m: null };
  }

  /**
   * 게임 화면 누름(칸 좌표). 걷는 중 = 정지·위장, 멈춤 = 그 칸으로 이동, 나를 톡 = 이어 가기, 집중 상황 = 그 행동(뗌은 releasePlayfield).
   * 반환: 'moving' | 'stopped' | 'here' | 'freeze' | 'unreachable' | 'ignored' | 행동 종류
   */
  pressWorld(tx: number, ty: number): string {
    const f = this.floor, p = f.player, tm = f.tm;
    if (!tm) return this.pressPlayfield();
    if (this.phase === 'intro' || this.phase === 'ended' || f.outcome !== 'playing' || this.excuseRun) return 'ignored';
    this.actionDown = null;
    if (this.lt?.hideView) return this.lt.exitHide() ? 'unhide' : 'ignored';
    // 엘리베이터 상사 예고: 톡 = 걸어 들어감(다시 톡 = 멈춰 위장)
    if (this.lt?.stairsOffered) { this.elevWalk = !this.elevWalk; return this.elevWalk ? 'walkIn' : 'stopped'; }
    // 화장실: 나를 톡 = 나가기 버튼, 바닥 톡 = 나간 뒤 그 칸으로(tapMove.restroomExit)
    if (this.activity && this.restroomPadExit() && !this.qteActive && p.mode !== 'talked') {
      const g = this.tapTarget(tx, ty).goal;
      if (!g || (g.x === p.tile.x && g.y === p.tile.y) || !(f.pathTo(g)?.length)) return this.pressAction('playfield');
      this.restroomPadLeave();
      return this.beginMove(g, null);
    }
    if (this.playfieldFocus) return this.pressAction('playfield');
    if (this.content.hideRule) {
      // T-447: 초록 칸은 옆 칸을 톡 해도 그 칸으로
      const c = this.content.coverSpots.filter((s) => Math.abs(s.x - tx) <= 1 && Math.abs(s.y - ty) <= 1).sort((a, b) => Math.abs(a.x - tx) + Math.abs(a.y - ty) - Math.abs(b.x - tx) - Math.abs(b.y - ty))[0];
      // 퇴근하러 가는 중 정문 앞을 톡 = 정문이 먼저(바로 아래 초록 칸으로 끌려가지 않게)
      const gs = this.content.leave.gate.spot, toGate = this.phase === 'leave' && this.leaveStage === 'walk' && Math.abs(gs.x - tx) <= 1 && ty <= gs.y;
      if (toGate) { tx = gs.x; ty = gs.y; } else if (c && !this.missions.some((m) => m.state === 'open' && this.missionStartTile(m).x === tx && this.missionStartTile(m).y === ty)) { tx = c.x; ty = c.y; }
    }
    const turn = !!this.content.hideRule && !p.paused && !(tx === p.tile.x && ty === p.tile.y);
    if ((p.mode === 'moving' && !turn) || p.paused) {
      if (this.gateOpen) return 'ignored';
      const d = tm.dash, L = this.lastMove;
      if (d && !this.dashOn && L && L.x === tx && L.y === ty && this.time - L.t <= d.withinSec + 1e-9) { this.dashOn = true; f.dashMul = d.speedMul; return 'dash'; }
      this.stopMove();
      return 'stopped';
    }
    const here = p.tile;
    let r: string;
    if (tx === here.x && ty === here.y && f.resumeDestination) {
      const m = this.resumeMission;
      r = this.beginMove(f.resumeDestination, m && m.state === 'open' ? m : null);
      if (r === 'moving') f.tapStats.resumes++;
    } else {
      // 다른 쪽 시설(문·안)·청소 중인 내 화장실 톡 = 안내만, 경로 없음
      if (this.facilityTapBlocked(tx, ty)) return 'ignored';
      const t = this.tapTarget(tx, ty);
      r = t.goal ? this.beginMove(t.goal, t.m) : 'unreachable';
    }
    if (r === 'moving') this.lastMove = { t: this.time, x: tx, y: ty };
    return r;
  }

  /** 칩 톡(HUD라 걷는 중에도 바로 목적지 변경): 그 미션으로 이동 + 도착 시작. 'leave' = 게이트(가방 전이면 내 자리), 'seat' = 내 자리 */
  private tapChipMove(id: string): boolean {
    const ok = (r: string) => r !== 'unreachable' && r !== 'ignored';
    if (id === 'seat') return !this.activity && ok(this.beginMove(this.content.playerSeat, null));
    if (this.phase === 'leave' && id === 'leave') { const g = this.leaveGoal(); return !!g && ok(this.beginMove(g, null)); }
    if (this.phase !== 'day' || this.activity) return false;
    const m = this.missions.find((x) => x.def.id === id);
    if (!m) return false;
    if (m.state === 'carry') return ok(this.beginMove(this.content.playerSeat, null));
    if (m.state !== 'open' || m.blocked) { if (this.more?.blocks(m)) this.more.want_(id); return false; }
    this.routeHintFor(m);
    if (this.cleaningDetourFor(m) === null) { this.cleaningToast(); return false; }
    const r = this.beginMove(this.missionStartTile(m), m);
    if (ok(r)) this.tutorial('chipGuide');
    return ok(r);
  }

  /** 상황 버튼(36px)에 띄울 행동: 숨기·나가기·계단·슬쩍 퇴근·미끼. 없으면 null */
  contextAction(): ActionState | null {
    if (!this.floor.tm) return null;
    const st = this.actionState(true);
    if (st.kind === 'decoy') return this.floor.tm.lureButton ? st : null;
    return st.kind === 'hide' || st.kind === 'unhide' || st.kind === 'stairs' || st.kind === 'sneak' ? st : null;
  }

  /** 매 스텝 직전: 잠금(숨기·붙잡힌 대화) 동안 걷기 보류, 종종걸음 미끄러짐 */
  private tapPreStep(dt: number): void {
    const p = this.floor.player, lock = !!(this.lt?.padLocked || this.lt?.hideBusy);
    if (lock && p.mode === 'moving') this.lockPaused = p.pauseFor(Infinity);
    else if (!lock && this.lockPaused) { this.lockPaused = false; p.resumePaused(); }
    if (this.dashSlide > 0) { this.dashSlide -= dt; if (this.dashSlide <= 0) { this.dashSlide = 1e-9; this.stopMove(); this.dashSlide = 0; } }
    if (this.dashOn && p.mode !== 'moving') this.dashOff();
  }

  /** 1일차 탭 안내: 정지 안내 뒤 멈춰 있으면 '나를 톡 = 이어 가기' */
  private tapHints(): void {
    if (this.hintsShown.has('tutorial.tut_pad_release') && !this.hintsShown.has('tap.tut_resume') && this.floor.resumeDestination
      && this.content.tutorialIds.includes('tut_pad_release') && this.floor.player.stoppedAtCenter && this.floor.gazeNow === 0 && !this.activity) this.hint('tap.tut_resume');
  }

  /**
   * 경로 미리보기의 위험 칸(정보만, 판정 무관): 지금 화면에 보이는 인물의 콘(앉은 상사 = 돌아볼 수 있는 방향, 순찰 = 지금 방향)이 덮을 수 있는 칸.
   * 반환: 남은 경로 칸별 여부
   */
  pathRisk(): boolean[] {
    const f = this.floor, path = f.player.remainingPath();
    if (!f.tm?.preview.riskTiles || this.frozenAll) return path.map(() => false);
    const eyes: { n: PatrolNpc; a: number[] }[] = [];
    for (const n of f.npcs) {
      if (n.gazeMultiplier <= 0 || n.cone.range <= 0 || n.ignoresPlayer || n.def.coneOff || n.mode === 'spawn' || !f.isOnScreen(n) || !this.gazeAllowed(n)) continue;
      const wp = n.def.waypoints[n.waypointIndex];
      const a = n.def.seated ? (wp?.lookDirs?.length ? wp.lookDirs : (['up', 'right', 'down', 'left'] as const)).map((d) => DIR_ANGLE[d]) : [n.facing];
      if (n.pendingFacing !== null) a.push(n.pendingFacing);
      eyes.push({ n, a });
    }
    return path.map((c) => eyes.some((e) => e.a.some((g) => canSee(f.map, e.n.pos, g, e.n.cone, c))));
  }

  /** 미션 행동 입력(옛 tapWorld의 미션 분기) */
  private activityTap(pressSec: number | undefined): void {
    if (!this.activity || !this.activeMission) return;
    const fx = emptyEffects();
    const ctx = pressSec !== undefined ? { ...this.activityCtx(), pressSec } : this.activityCtx();
    if (this.commitRule(this.activeMission) === 'first_input') this.commitMission(this.activeMission);
    const st = this.activity.tap(ctx, fx);
    this.applyEffects(fx);
    this.resolveActivity(st);
  }

  /** 뗄 때 판정하는 행동인가(간식·수다 judgeOn release, 길게 누름 = 바스락) */
  private activityJudgesOnRelease(): boolean {
    const m = this.activeMission;
    if (!this.activity || !m) return false;
    const j = m.def.params['judgeOn'];
    return j === 'release' || (j === undefined && m.def.mechanic === 'rhythm_tap');
  }

  /** 시작 방식(데이터 없으면 화장실만 auto_on_stop) */
  private startByOf(m: MissionRuntime): 'action' | 'auto_on_stop' {
    return m.def.startBy ?? (m.def.mechanic === 'trip_safe_zone' ? 'auto_on_stop' : 'action');
  }

  /** 자리에서 시작하는 미션(쇼핑·간식·공과금·출력 걸기) */
  private seatMission(m: MissionRuntime): boolean {
    return m.def.startsAt === 'chip_tap_at_seat' || (m.def.mechanic === 'remote_start_fetch' && !m.job);
  }

  /** 미션을 시작하는 칸(자리 미션 = 내 자리, 청소 우회 칸, 드러나기 전 = 구역 입구) */
  missionStartTile(m: MissionRuntime): Tile {
    if (this.seatMission(m)) return this.content.playerSeat;
    const d = this.cleaningDetourFor(m);
    return d ?? this.missionTarget(m);
  }

  /** 행동 버튼 순위 7: 사용 칸 1칸 안에 멈춰 있는 사물(위험한 행동 = 버튼 시작) */
  private usableMission(): { m: MissionRuntime; tile: Tile; dist: number } | null {
    if (this.phase !== 'day' || this.activity) return null;
    const p = this.floor.player;
    if (!p.stoppedAtCenter) return null;
    const here = p.tile;
    const r = this.controls.useSpotAssistTiles;
    let best: { m: MissionRuntime; tile: Tile; dist: number } | null = null;
    for (const m of this.missions) {
      if (m.state !== 'open' || m.blocked || this.seatMission(m) || this.startByOf(m) !== 'action') continue;
      if (m.def.zoneEntry && !m.revealed) continue;
      if (this.cleaningDetourFor(m) === null) continue;
      const t = this.missionStartTile(m);
      const d = Math.abs(t.x - here.x) + Math.abs(t.y - here.y);
      if (d > r) continue;
      if (d > 0) { const path = this.floor.pathTo(t); if (!path || path.length > r) continue; }
      if (!best || d < best.dist) best = { m, tile: t, dist: d };
    }
    return best;
  }

  /** 행동 버튼 순위 8: 자리에 앉아 있고 열린 자리 미션(가장 먼저 열린 것) */
  private seatStartMission(): MissionRuntime | null {
    if (this.phase !== 'day' || this.activity || !this.playerAtSeat || !this.floor.player.stoppedAtCenter) return null;
    let best: MissionRuntime | null = null;
    for (const m of this.missions) {
      if (m.state !== 'open' || m.blocked || !this.seatMission(m)) continue;
      if (!best || m.def.unlockAtSec < best.def.unlockAtSec) best = m;
    }
    return best;
  }

  private activityIcon(m: MissionRuntime): { icon: string; labelKey: string } {
    const v = this.activity?.view();
    switch (v?.kind) {
      case 'pour': return { icon: m.def.id === 'window' ? 'breath' : 'stop', labelKey: 'action.stop' };
      case 'restroom': return { icon: 'exit', labelKey: 'action.exit' };
      case 'nap': return { icon: 'head', labelKey: 'action.head' };
      case 'shop': return { icon: 'switch', labelKey: 'action.switch' };
      case 'snack': return m.def.id === 'chat' ? { icon: 'nod', labelKey: 'action.chat' } : { icon: 'bite', labelKey: 'action.bite' };
      case 'fetch': return { icon: 'stop', labelKey: 'action.pause' };
      case 'remote_start': return { icon: 'start', labelKey: 'action.start' };
      case 'grab': return v.done ? { icon: 'grab', labelKey: 'action.grab' } : { icon: 'stop', labelKey: 'action.pause' };
      case 'queue': return v.stage === 'window' ? { icon: 'pickup', labelKey: 'action.pickup' } : { icon: 'stop', labelKey: 'action.pause' };
      default: return { icon: 'use', labelKey: 'action.use' };
    }
  }

  /** 사물 사용 라벨(택배 받기·출력 집기·카페 주문·그 밖 사용) */
  private useIcon(m: MissionRuntime): { icon: string; labelKey: string } {
    switch (m.def.mechanic) {
      case 'fetch_carry': return { icon: 'pickup', labelKey: 'action.pickup' };
      case 'remote_start_fetch': return { icon: 'grab', labelKey: 'action.grab' };
      case 'queue_wait_tap': return { icon: 'order', labelKey: 'action.order' };
      default: return { icon: 'use', labelKey: 'action.use' };
    }
  }

  /** 행동 버튼 상태(control-dpad §4-2 우선순위 1~9). 씬이 매 프레임 그림 */
  actionState(skipOffer = false): ActionState {
    const none: ActionState = { kind: 'none', rank: 9, icon: 'idle', labelKey: null, focus: false, enabled: false };
    if (this.phase === 'intro' || this.phase === 'ended' || this.floor.outcome !== 'playing') return none;
    const p = this.floor.player;
    const focusOn = (k: string) => this.controls.playfieldTapCountsIn.includes(k);
    if (this.qteActive) return { kind: 'greet', rank: 1, icon: 'greet', labelKey: 'action.greet', focus: focusOn('qte'), enabled: true };
    if (p.mode === 'talked') {
      const t = this.floor.talkingNpc?.def.talk;
      const can = !!t?.nodShortenSec && t.nodShortenSec > 0;
      return { kind: 'nod', rank: 2, icon: 'nod', labelKey: 'action.nod', focus: focusOn('talk'), enabled: can };
    }
    if (this.activity && this.activeMission) {
      const a = this.activityIcon(this.activeMission);
      return { kind: 'activity', rank: 3, ...a, missionIcon: this.activeMission.def.iconSprite, missionId: this.activeMission.def.id, focus: focusOn('activity'), enabled: true };
    }
    // T-295 ④ 숨기 중 = '나가기', 숨는 곳 버튼 칸 = '숨기'(하루 상한이면 흐림). 꺼진 날 lt = null
    const hv = this.lt?.hideView;
    if (hv) {
      const hd = this.content.localTension!.hide!;
      return { kind: 'unhide', rank: 3, icon: 'unhide', missionIcon: 'ui/action_icon/exit', labelKey: hd.ui.exitBtnKey, focus: false, enabled: hv.state === 'in' || hv.state === 'enter' };
    }
    const ho = this.lt?.hideOffer();
    if (ho) {
      const hd = this.content.localTension!.hide!;
      return { kind: 'hide', rank: 5, icon: 'hide', missionIcon: 'ui/action_icon/breath', labelKey: hd.ui.enterBtnKey, focus: false, enabled: !ho.limited };
    }
    // T-302 ⑥ 엘리베이터 상사 예고 중 '계단'. 꺼진 날 lt = null
    if (this.lt?.stairsOffered) {
      return { kind: 'stairs', rank: 4, icon: 'stairs', missionIcon: 'ui/action_icon/exit', labelKey: this.content.localTension?.elevatorBoss?.stairsKey ?? null, focus: false, enabled: true };
    }
    if (this.phase === 'leave') {
      if (this.leaveStage === 'gate') return { kind: 'gate', rank: 4, icon: 'tag', labelKey: 'action.tag', focus: focusOn('gate'), enabled: true };
      if (this.leaveStage === 'pack' && this.playerAtSeat && this.floor.playerStill && this.content.leave.packTapPauses) {
        return { kind: 'pack', rank: 5, icon: 'pack', labelKey: this.packPaused ? 'action.pack_resume' : 'action.pack_pause', focus: focusOn('pack'), enabled: true };
      }
      return none;
    }
    // T-423 시험판: 자리 확인 중(팀장 도착 전)이면 미끼(비상 버튼)를 미션 사용보다 먼저
    const sv = this.seatP?.view.check;
    if (sv && sv.stage !== 'back' && this.seatP!.lureReady()) return { kind: 'decoy', rank: 4, icon: 'switch', labelKey: 'proto.seat.lure', missionIcon: 'ui/action_icon/switch', focus: false, enabled: true };
    if (this.offer && !skipOffer && this.phase === 'day' && !this.frozenAll) return { kind: 'accept', rank: 6, icon: 'accept', labelKey: 'action.accept', missionId: this.offer.missionId, focus: false, enabled: true };
    // T-428: 탭 모드의 미션 시작은 사물·칩 톡(도착 시작) → 버튼 상태 '사용'·'시작' 없음
    const u = this.floor.tm ? null : this.usableMission();
    if (u) {
      const a = this.useIcon(u.m);
      return { kind: 'use', rank: 7, ...a, missionIcon: u.m.def.iconSprite, missionId: u.m.def.id, focus: false, enabled: true, useTile: u.m.def.spot };
    }
    const sm = this.floor.tm ? null : this.seatStartMission();
    if (sm) return { kind: 'start', rank: 8, icon: 'start', labelKey: 'action.start', missionIcon: sm.def.iconSprite, missionId: sm.def.id, focus: false, enabled: true };
    // T-199 F3: 할 일을 다 끝낸 뒤 자리에서 '슬쩍 퇴근'(아이콘이 없으면 가방 아이콘)
    const sd = this.content.fun?.sneakLeave;
    if (sd && this.canSneakLeave()) return { kind: 'sneak', rank: 8, icon: sd.icon, labelKey: sd.labelKey, missionIcon: 'ui/action_icon/pack', focus: false, enabled: true };
    // T-423 시험판: 미끼 소품(모니터에 표 띄우기)
    if (this.seatP?.lureReady()) return { kind: 'decoy', rank: 8, icon: 'switch', labelKey: 'proto.seat.lure', missionIcon: 'ui/action_icon/switch', focus: false, enabled: true };
    return none;
  }

  /** 행동 버튼 누름. 반환: 실행한 행동 종류('none' = 아무 일 없음) */
  pressAction(source: 'button' | 'playfield' | 'context' = 'button'): ActionKind {
    if (this.excuseRun) return 'none'; // T-205 F8: 추궁 중에는 보기 고르기만
    const st = source === 'context' ? this.contextAction() : this.actionState();
    if (!st) return 'none';
    this.actionDown = null;
    switch (st.kind) {
      case 'greet': this.pressQte(); this.actionDown = 'qte'; break;
      case 'nod': if (!this.floor.nod()) return 'none'; break;
      case 'activity':
        if (this.activityJudgesOnRelease()) this.actionDown = 'activity';
        else this.activityTap(undefined);
        break;
      case 'gate': this.gateTap(); break;
      case 'pack': this.packPaused = !this.packPaused; break;
      case 'accept': if (!this.acceptOffer()) return 'none'; break;
      case 'use': {
        const u = this.usableMission();
        if (!u) return 'none';
        this.startUse(u.m, u.tile, u.dist);
        break;
      }
      case 'start': { const m = this.seatStartMission(); if (!m) return 'none'; this.startActivity(m); break; }
      case 'sneak': if (!this.sneakLeave()) return 'none'; break;
      case 'hide': if (!this.lt?.enterHide()) return 'none'; break;
      case 'unhide': if (!this.lt?.exitHide()) return 'none'; break;
      case 'stairs': if (!this.lt?.chooseStairs()) return 'none'; break;
      case 'decoy': if (!this.seatP?.useLure()) return 'none'; break;
      case 'none': return 'none';
    }
    this.push({ t: this.time, type: 'action', kind: st.kind, source: source === 'context' ? 'button' : source });
    return st.kind;
  }

  /** 행동 버튼 뗌(누른 시간). QTE·뗄 때 판정 행동만 의미 있음 */
  releaseAction(pressSec: number): void {
    if (this.excuseRun) { this.actionDown = null; return; }
    const d = this.actionDown;
    this.actionDown = null;
    if (d === 'qte') this.releaseQte(pressSec);
    else if (d === 'activity' && this.activity) this.activityTap(pressSec);
  }

  /** 짧게 톡(QA 봇용) */
  tapAction(pressSec = 0.1): ActionKind { const k = this.pressAction(); this.releaseAction(pressSec); return k; }

  /** 지금 집중 상황인가(게임 화면 톡 = 행동 버튼) */
  get playfieldFocus(): boolean { return this.actionState().focus; }

  /**
   * 게임 화면 누름. 집중 상황이면 행동 버튼과 같고, 아니면 아무 일도 없음(1~3일차 첫 2번 '이동은 아래 패드로' 안내)
   */
  pressPlayfield(): ActionKind | 'ignored' {
    if (this.phase === 'intro' || this.phase === 'ended' || this.floor.outcome !== 'playing' || this.excuseRun) return 'ignored';
    if (this.playfieldFocus) return this.pressAction('playfield');
    this.actionDown = null;
    if (this.floor.tm) return 'ignored';
    if (this.phase === 'day' && this.tutorialDay() && this.mapTapHints < this.controls.mapTapHintMaxPerDay) {
      this.mapTapHints++;
      this.push({ t: this.time, type: 'toast', key: 'hud.map_tap_hint' });
    }
    return 'ignored';
  }

  releasePlayfield(pressSec: number): void { if (this.actionDown) this.releaseAction(pressSec); }

  tapPlayfield(pressSec = 0.1): ActionKind | 'ignored' { const k = this.pressPlayfield(); this.releasePlayfield(pressSec); return k; }

  /** 화면 톡(누름 + 뗌, 봇·QA용). 탭 모드 = 이동·정지·이어 가기·집중 행동(pressWorld). 패드 모드(T-170) = 게임 화면 톡(이동 없음) */
  tapWorld(tx: number, ty: number, pressSec?: number): string {
    if (this.floor.tm) { const r = this.pressWorld(tx, ty); this.releasePlayfield(pressSec ?? 0.1); return r; }
    if (this.phase === 'intro' || this.phase === 'ended' || this.floor.outcome !== 'playing') return 'ignored';
    const k = this.pressPlayfield();
    this.releasePlayfield(pressSec ?? 0.1);
    return k === 'greet' ? 'qte' : k === 'activity' ? 'mission' : k;
  }

  /** @deprecated T-170: 옛 칩 API = tapChip */
  tapMission(id: string): boolean { return this.tapChip(id); }

  /**
   * 미션 칩 톡(control-dpad §4-5): 길 안내 켜기·끄기·바꾸기. 그 미션 시작 칸에 서 있으면(자리 미션은 앉아 있으면) 시작.
   * 들고 복귀 중인 미션 = 내 자리로 안내. 'leave' = 퇴근 아이콘(6일차부터 퇴근 안내)
   */
  tapChip(id: string): boolean {
    if (this.excuseRun) return false;
    if (this.floor.tm) return this.tapChipMove(id);
    if (this.phase === 'leave' && id === 'leave') { const g = this.leaveGoal(); return g ? this.setGuide('leave', g, Infinity, 'chip') : false; }
    if (this.phase !== 'day' || this.activity) return false;
    const m = this.missions.find((x) => x.def.id === id);
    if (!m) return false;
    if (m.state === 'carry') return this.setGuide(`carry:${id}`, this.content.playerSeat, this.controls.guideSec, 'chip');
    if (m.state !== 'open' || m.blocked) return false;
    this.routeHintFor(m);
    const p = this.floor.player;
    const atStart = (t: Tile) => p.stoppedAtCenter && p.tile.x === t.x && p.tile.y === t.y;
    if (this.seatMission(m)) {
      if (this.controls.startIfAtStartSpot && this.playerAtSeat && p.stoppedAtCenter) { this.startActivity(m); this.push({ t: this.time, type: 'action', kind: 'start', source: 'chip' }); return true; }
      return this.setGuide(id, this.content.playerSeat, this.controls.guideSec, 'chip');
    }
    // T-151 C4: 청소 중이면 내 쪽 탈의실 구석 칸으로 우회(있을 때). 없으면 안내만
    const detour = this.cleaningDetourFor(m);
    if (detour === null) { this.cleaningToast(); return false; }
    const t = this.missionStartTile(m);
    if (atStart(t)) {
      if (t === m.def.zoneEntry) return true; // 구역 입구에 이미 있음: 장소가 드러날 때까지 둘러보기
      if (this.controls.startIfAtStartSpot) { this.startActivity(m); this.push({ t: this.time, type: 'action', kind: 'use', source: 'chip' }); return true; }
    }
    return this.setGuide(id, t, this.controls.guideSec, 'chip');
  }

  /** 사용 칸 보정(§4-3): 0칸이면 바로 시작, 1칸이면 자동으로 한 칸 걷고(이동으로 계산) 도착하면 시작 */
  private startUse(m: MissionRuntime, t: Tile, dist: number): void {
    if (dist === 0) { this.startActivity(m); return; }
    if (this.floor.moveTo(t)) { this.pendingMission = m; this.applyPad(); }
  }

  // ── 길 안내 ──

  /** 지금 길 안내(표시용) */
  get guide(): GuideView | null {
    const g = this.guideState;
    return g ? { id: g.id, goal: g.goal, trail: g.trail, left: g.left } : null;
  }

  /** 안내 켜기. 같은 id를 다시 켜면(칩 다시 톡) 끔. 반환: 처리했는가 */
  private setGuide(id: string, goal: Tile, sec: number, reason: 'chip' | 'auto'): boolean {
    if (this.floor.tm) return true; // T-428 tapMove.chips.guideTrail false: 발자국 안내 끔
    const cur = this.guideState;
    if (cur && cur.id === id && reason === 'chip') { this.guideOff('toggle'); return true; }
    if (cur) this.guideOff('replaced');
    const here = this.floor.player.tile;
    if (here.x === goal.x && here.y === goal.y) return true;
    this.guideState = { id, goal, left: sec, trail: [], at: '' };
    this.updateGuideTrail();
    this.push({ t: this.time, type: 'guide', on: true, id, reason });
    if (reason === 'chip') this.tutorial('chipGuide');
    return true;
  }

  private guideOff(reason: 'arrive' | 'timeout' | 'toggle' | 'replaced'): void {
    const g = this.guideState;
    if (!g) return;
    this.guideState = null;
    this.push({ t: this.time, type: 'guide', on: false, id: g.id, reason });
  }

  private updateGuideTrail(): void {
    const g = this.guideState;
    if (!g) return;
    const here = this.floor.player.tile;
    const key = `${here.x},${here.y}`;
    if (key === g.at) return;
    g.at = key;
    const path = this.floor.pathTo(g.goal);
    g.trail = path ? path.slice(0, Math.max(0, this.controls.guideTrailTiles)) : [];
  }

  private guideStep(dt: number): void {
    const g = this.guideState;
    if (!g) return;
    const here = this.floor.player.tile;
    if (here.x === g.goal.x && here.y === g.goal.y) { this.guideOff('arrive'); return; }
    if (Number.isFinite(g.left)) { g.left -= dt; if (g.left <= 0) { this.guideOff('timeout'); return; } }
    // 칩 대상 미션이 끝났으면 끔
    if (!g.id.startsWith('leave') && !g.id.startsWith('carry:') && g.id !== 'seat') {
      const m = this.missions.find((x) => x.def.id === g.id);
      if (!m || m.state === 'done' || m.state === 'failed' || m.state === 'active') { this.guideOff('arrive'); return; }
    }
    this.updateGuideTrail();
  }

  /** 퇴근 안내 목표: 가방 전 = 자리, 걷기 = 게이트, 게이트 통과 뒤 = 엘리베이터(로비 출구) */
  leaveGoal(): Tile | null {
    if (this.phase !== 'leave') return null;
    if (this.leaveStage === 'pack') return this.playerAtSeat ? null : this.content.playerSeat;
    if (this.leaveStage === 'walk') return this.content.leave.gate.spot;
    return null;
  }

  /** 1~5일차(leaveGuideAutoUntilDay) 퇴근 안내 자동 */
  private autoLeaveGuide(): void {
    if (this.content.day > this.controls.leaveGuideAutoUntilDay) return;
    const g = this.leaveGoal();
    if (g) this.setGuide(`leave:${this.leaveStage}`, g, Infinity, 'auto');
  }

  /** 디버그·QA: 이동 구간 η(최단 시간 ÷ 실제 이동 시간). 구간이 없으면 null */
  get padEta(): number | null { const m = this.padMetrics; return m.movingSec > 0 ? m.shortestSec / m.movingSec : null; }

  private tripStep(dt: number): void {
    const p = this.floor.player;
    if (p.stoppedAtCenter && !this.trip) this.lastStillTile = p.tile;
    if (p.mode === 'moving' && (!p.onPath || (this.floor.tm && !this.gateOpen))) {
      if (!this.trip) this.trip = { from: this.lastStillTile ?? p.tile, moving: 0 };
      this.trip.moving += dt;
    }
  }

  /** 이동 구간 끝(미션 시작·자리 앉기·게이트 단계) */
  private tripEnd(): void {
    const tr = this.trip;
    this.trip = null;
    const here = this.floor.player.tile;
    this.lastStillTile = here;
    if (!tr || tr.moving <= 0) return;
    const path = findPath(this.floor.map, tr.from, here);
    if (!path || path.length === 0) return;
    this.padMetrics.trips++;
    this.padMetrics.shortestSec += path.length / this.content.floor.rules.playerSpeedTilesPerSec;
    this.padMetrics.movingSec += tr.moving;
  }

  /** zone_only(gdd-v3 §10): 드러나기 전에는 칩·화살표 목표 = 구역 입구, 드러난 뒤 = 장소 */
  missionTarget(m: MissionRuntime): Tile {
    return m.def.zoneEntry && !m.revealed ? m.def.zoneEntry : m.def.spot;
  }

  /** zone_only: 장소와 직선 거리 ≤ revealRadiusTiles(시선 가림 무시)면 드러남 */
  private zoneRevealStep(): void {
    const p = this.floor.player;
    for (const m of this.missions) {
      const r = m.def.zoneOnlyRevealTiles;
      if (r === undefined || m.revealed || !m.def.zoneEntry) continue;
      if (Math.hypot(p.x - (m.def.spot.x + 0.5), p.y - (m.def.spot.y + 0.5)) > r + 1e-9) continue;
      m.revealed = true;
      this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'revealed' });
    }
  }

  // ── 진행 ─────────────────────────────────────────────

  advance(dtSec: number): void {
    const r = this.content.floor.rules;
    this.acc += Math.min(Math.max(0, dtSec), r.maxAdvanceSec);
    const h = r.fixedStepSec;
    while (this.acc >= h - 1e-9) {
      this.acc -= h;
      this.step();
    }
  }

  step(): void {
    if (this.phase === 'ended') return;
    const dt = this.content.floor.rules.fixedStepSec;
    // T-205 F8: 추궁 중에는 판 전체 정지(시계·미션·NPC·의심), 고르기 제한 시간만 흐름
    if (this.excuseRun) { this.excuseStep(dt); return; }
    if (this.boomLeft > 0) { this.boomLeft -= dt; if (this.boomLeft <= 0) this.boomEnd(); return; } // T-462 폭발 중 = 판 전체 정지
    this.phaseTime += dt;
    if (this.phase === 'intro') {
      if (this.phaseTime >= this.content.introSec) this.setPhase('day');
      return;
    }
    if (this.slowMoLeft > 0) this.slowMoLeft = Math.max(0, this.slowMoLeft - dt);
    if (this.cloakRules) this.cloakStep(dt);
    if (this.helperDef) this.helperStep();
    if (this.phase === 'day') {
      this.ceoPreStep();
      if (!this.clockPaused) {
        if (!(this.lesson && this.missions.some((m) => m.state === 'open' || m.state === 'active' || m.state === 'carry'))) this.dayTime += dt * (this.chainRushing ? this.content.chain!.rush : 1);
        this.unlockMissions();
        this.runScheduledInterrupts();
        this.runScripted();
        if (this.dayTime >= this.content.dayPhaseSec) this.startLeave();
      } else {
        // 시계 정지(①~⑤): 미션 제한 시간도 멈춤
        for (const m of this.missions) if (m.startedAt !== null) m.startedAt += dt;
      }
      // T-139 bosses.ceo.visit.missionTimersPausedWhileFrozen: 얼음 표시 중(⑥ 퇴장 포함) 내내 미션 제한 시간 정지(근무 시계는 그대로)
      if (!this.clockPaused && this.frozenAll && this.content.ceoVisit?.missionTimersPausedWhileFrozen) {
        for (const m of this.missions) if (m.startedAt !== null) m.startedAt += dt;
      }
    } else this.leaveTime += dt;
    // T-302(BUG-060): 숨기 동작·핑계 대화 중 진행 중 미션 제한 시간·쟁반 노출 시간 정지(위에서 이미 멈춘 스텝은 건너뜀). 꺼진 날 lt = null
    if (this.lt?.pausesMissions && !(this.phase === 'day' && (this.clockPaused || (this.frozenAll && this.content.ceoVisit?.missionTimersPausedWhileFrozen)))) {
      for (const m of this.missions) { if (m.startedAt !== null) m.startedAt += dt; if (m.job && m.job.doneAt !== null) m.job.doneAt += dt; }
    }

    const s0 = this.floor.suspicion.value;
    const wasMoving = this.floor.player.mode === 'moving';
    // T-170: 패드 잠금·얼음 꾹 판정을 매 스텝 다시 적용(행동이 끝나면 누르고 있던 방향으로 출발)
    if (this.padRaw) this.padHeldSec += dt;
    this.applyPad();
    if (this.floor.tm) this.tapPreStep(dt);
    this.facilityTalkCancel();
    if (!this.playerOnGate()) this.offGateStill = this.floor.playerStill && !this.floor.player.paused;
    if (this.content.v5) this.v5PreStep(dt);
    if (this.content.fun?.marked) this.markedPreStep();
    this.floor.step();
    if (this.catchingBreath) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, -this.content.hideRule!.coverRelief! * dt);
    if (this.lesson) this.floor.suspicion.value = Math.min(this.floor.suspicion.value, 0.5);
    this.collectFloorEvents();
    this.gazeRunStep(s0);
    if (this.content.fun?.combo) this.comboStep(s0, wasMoving);
    if (this.content.fun?.marked) this.markedPostStep(s0, dt);
    if (this.content.fun?.tattle) this.seatStillSec = this.playerAtSeat && this.floor.playerStill && this.activity === null && this.floor.player.mode !== 'talked' ? this.seatStillSec + dt : 0;
    if (this.content.fun?.backPass) this.backPassStep(s0, dt);
    if (this.floor.outcome === 'caught') { if (this.maybeExcuse()) return; this.end('caught'); return; }

    this.tripStep(dt);
    this.trackSeat();
    this.rageStep(dt);
    if (this.phase === 'day') { this.zoneRevealStep(); this.dayAfterStep(dt); }
    else if (this.phase === 'leave') { this.leaveAfterStep(dt); if (this.content.scenario?.farewell) this.farewellStep(); }
    if ((this.phase as DayPhase) === 'ended') return;
    if (this.lt) { this.lt.step(dt); if (this.hideBot) this.lt.botStep(this.hideBot.minSuspicion, this.hideBot.maxTiles); if (this.coWalkBot) this.lt.coWalkBotStep(); }
    this.afterInterrupts(dt);
    if (this.seatP) this.seatP.step(dt);
    this.facilityStopStep();
    if (this.facCueLeft > 0) this.facCueLeft = Math.max(0, this.facCueLeft - dt);
    this.ceoPostStep(dt, wasMoving);
    this.elevatorCeoStep();
    this.accompliceStep(dt);
    this.greetingStep(dt);
    this.deferredStep();
    this.tourStep();
    this.scriptWatchers();
    this.guideStep(dt);
    if (this.craft) this.craftStep(dt);
    const J = this.jr;
    if (J && !J.hit && (this.phase === 'day' || this.phase === 'leave')) { const t = this.floor.player.tile; J.hit = Math.max(Math.abs(t.x - J.x), Math.abs(t.y - J.y)) <= (this.content.jr!.b['trigger']?.['radiusTiles'] ?? 1); }
    if (this.fri && this.phase === 'leave') this.friStep(dt);
    if (this.floor.tm) this.tapHints();
    else if ((this.phase as DayPhase) !== 'ended' && this.actionState().kind === 'use') this.tutorial('useAvailable');
    // T-204 F3: 처음 슬쩍 퇴근이 가능해지면 1회 안내(hint.sneak_ready, 본 안내는 seenHints로 다시 안 나옴)
    if (!this.sneakHinted && this.phase === 'day' && this.content.fun?.sneakLeave && this.canSneakLeave()) { this.sneakHinted = true; this.hint('hint.sneak_ready'); }
    if (this.ceoState !== 'none' && this.ceoState !== 'pending' && this.ceoState !== 'skipped' && this.ceoState !== 'done' && this.ceoState !== 'cancelled') {
      this.ceoGain += Math.max(0, this.floor.suspicion.value - s0);
    }
    if (this.floor.suspicion.value >= this.content.floor.rules.suspicion.max && this.caughtBy === null) {
      if (this.ceoState === 'freeze' || this.ceoState === 'qte' || this.ceoState === 'tell') this.caughtBy = 'ceo';
    }
    // T-205 F8: 의심이 발동 문턱에 닿은 순간(즉시 가산으로 100%가 된 경우 포함) 추궁 타임
    if ((this.phase as DayPhase) !== 'ended' && this.content.fun?.excuse && this.maybeExcuse()) return;
    // 즉시 가산(미션 실패·보고·게이트 삐빅 등)으로 100%가 된 경우
    if ((this.phase as DayPhase) !== 'ended' && this.floor.suspicion.value >= this.content.floor.rules.suspicion.max) this.end('caught');
  }

  // ── T-323(D-225) 몰래 퇴근하는 날 배웅 힐끔(leadSneak.subordinates.farewellGlance) ──

  /** 팀원(부하)별 단계: 없음 = 대기, glance = 전조·바라보는 중, done = 끝(하루 한 번) */
  private farewellState = new Map<string, 'glance' | 'done'>();
  /** QA 집계: 발동 횟수·전조 최소(초) */
  readonly farewellStats = { triggered: 0, tellMinSec: Infinity };

  /**
   * 퇴근 단계에서 플레이어가 화면 안 팀원 triggerRangeTiles 안에 들어오면 그 팀원이 전조(tellSec ≥ 0.4) → 플레이어 쪽 lookSec 바라봄.
   * 판정은 기존 콘 규칙 그대로(자기 콘·gazeMultiplier·가림, 멈춤 = 위장, 화면 밖 무판정). forceLook은 길이를 넘기므로 RNG를 쓰지 않는다
   */
  private farewellStep(): void {
    const sc = this.content.scenario;
    const fg = sc?.farewell;
    if (!sc || !fg) return;
    const p = this.floor.player.pos;
    for (const id of sc.subordinates) {
      const st = this.farewellState.get(id);
      if (st === 'done') continue;
      const n = this.floor.findNpc((x) => x.def.id === id);
      if (!n) continue;
      if (st === 'glance') {
        if (n.mode === 'tell' || n.mode === 'look') continue;
        if (fg.oncePerSubordinate) this.farewellState.set(id, 'done'); else this.farewellState.delete(id);
        if (fg.afterLineKey) this.push({ t: this.time, type: 'say', npc: id, key: fg.afterLineKey, sec: 1.6 });
        continue;
      }
      if (fg.onScreenOnly && !this.floor.isOnScreen(n)) continue;
      if (Math.hypot(n.x - p.x, n.y - p.y) > fg.triggerRangeTiles) continue;
      if (!n.forceLook(Math.atan2(p.y - n.y, p.x - n.x), this.floor.rngOf(n), { tellSec: fg.tellSec, lookSec: fg.lookSec })) continue;
      this.farewellState.set(id, 'glance');
      this.farewellStats.triggered++;
      this.farewellStats.tellMinSec = Math.min(this.farewellStats.tellMinSec, fg.tellSec);
      if (fg.tellLineKey) this.push({ t: this.time, type: 'say', npc: id, key: fg.tellLineKey, sec: Math.max(1, fg.tellSec + fg.lookSec) });
    }
  }

  // ── FloorSim 훅 ──────────────────────────────────────

  private playerRate(base: number): number {
    // T-288 ② '잠깐만!' 위장 대화 중 의심 0(D-043 말걸기와 같음)
    if (this.lt?.muteSuspicion) return 0;
    // 공범 합류 중: 둘이라 더 눈에 띔(npcs.accomplice.effects.suspicionGainMultiplier)
    const k = this.follower ? (this.content.accomplice?.suspicionGainMultiplier ?? 1) : 1;
    // T-199 F3: 슬쩍 퇴근 중 근무 시간(가방 든 채) 배율
    const sn = this.sneakingInWorkHours ? (this.content.fun?.sneakLeave?.suspicionMulBeforeLeaveClock ?? 1) : 1;
    // T-214 ⑦ 빈 서류철: 걷는 중 의심 배율(유료 아이템에 같은 종류 없음)
    const gf = this.giftFolder && this.floor.player.mode === 'moving' ? this.giftFolder.mul : 1;
    // T-428 종종걸음(꺼짐이 기본): 걷는 중 시선 안 상승 배율
    const ds = this.dashOn && this.floor.player.mode === 'moving' ? this.floor.tm!.dash!.movingPerSecMul : 1;
    return this.postureRate(base) * k * this.carryMul() * sn * gf * ds;
  }

  /** 들고 돌아오는 중(택배 상자·출력물·컵, carry 변형) 이동 의심 배율(params.carryMovingMul, 여럿이면 최댓값) */
  private carryMul(): number {
    if (this.floor.player.mode !== 'moving') return 1;
    let k = 1;
    for (const m of this.missions) if (m.state === 'carry' && typeof m.def.params['carryMovingMul'] === 'number') k = Math.max(k, m.def.params['carryMovingMul'] as number);
    return k;
  }

  /** 지금 들고 있는 소품(표시용): params.carryProp */
  carryProp(): string | null {
    for (const m of this.missions) if (m.state === 'carry' && typeof m.def.params['carryProp'] === 'string') return m.def.params['carryProp'] as string;
    return null;
  }

  /** 출력 중인 작업이 있는가(sfx_printer_run 루프) */
  get printing(): boolean { return this.missions.some((m) => !!m.job?.printing && m.state !== 'failed' && m.state !== 'done'); }

  /** 초록 칸에 멈춰 숨 돌리는 중(T-452). 의심이 남아 있고 쉬는 효과가 켜진 날만 */
  get catchingBreath(): boolean { return !!this.content.hideRule?.coverRelief && this.floor.suspicion.value > 0 && this.floor.player.mode !== 'moving' && this.onCoverSpot && !this.gateOpen; }

  /** 지금 엄폐 칸에 서 있나(T-447) */
  get onCoverSpot(): boolean { const t = this.floor.player.tile; return this.coverSet.has(t.y * this.floor.map.width + t.x); }

  private postureRate(base: number): number {
    const s = this.content.floor.rules.suspicion;
    switch (this.posture) {
      case 'lobby': return 0;
      case 'seated': return s.seatedWorkingPerSec ?? base;
      case 'activity': return (s.activityPerSec ?? s.movingPerSec) * (this.activity?.activityScale ?? 1);
      case 'paused': return s.activityPausedPerSec ?? base;
      case 'safe': return 0;
      case 'still': return this.content.hideRule && !this.onCoverSpot && !this.playerAtSeat && !this.frozenAll && !this.atGateWaiting() ? this.content.hideRule.stillPerSec : base;
      default: return base;
    }
  }

  private gazeAllowed(npc: PatrolNpc): boolean {
    // T-295 ④ 숨은 동안 콘에 안 잡힘(coneImmune). 꺼진 날 lt = null
    if (this.lt?.hidden) return false;
    return this.gazeAllowedBase(npc);
  }

  private gazeAllowedBase(npc: PatrolNpc): boolean {
    if (this.gateOpen && this.content.leave.safeAfterGate) return false;
    // 얼음 중 대표님 시선은 전역 규칙(ceoPostStep)이 대신함. 대화 구간 팀장·본부장 OFF(H5)는 얼음이 덮음
    if (npc === this.ceoNpc && (this.ceoState === 'tell' || this.ceoState === 'freeze' || this.ceoState === 'qte')) return false;
    const actor = npc.def.actorId;
    if (actor && this.content.ambientActors.includes(actor)) return false;
    return true;
  }

  private talkAllowed(npc: PatrolNpc): boolean {
    // BUG-087(T-395): 퇴근 전 복귀가 급한 순회 중 상사는 새 말걸기 없음
    for (const st of this.tours.values()) if (st.npc === npc && st.hurry) return false;
    const actor = npc.def.actorId ? this.content.actors[npc.def.actorId] : undefined;
    const intId = actor?.talkEnabledBy;
    if (!intId) return false;
    // D-107 경비 말걸기 구역(gate_approach): 게이트 칸 대기 중엔 새 전조 없음, 경로상 게이트까지 1~6칸에서 움직이는 중일 때만
    if (actor.talkZone && !this.inTalkZone(actor.talkZone)) return false;
    const phase = this.phase === 'leave' ? 'leave' : 'day';
    const int = this.content.interrupts.find((i) => i.id === intId && i.phase === phase);
    if (!int) return false;
    if (this.activity) return false;
    if (this.gateOpen) return false;
    if (this.frozenAll || this.qteActive) return false;
    // T-151: 내 쪽 시설 안·문에서는 아무도 말을 걸지 않음(access.talkCancelAtMineDoor)
    if (this.playerInMineFacility()) return false;
    if (actor.talkOnlyWhilePlayerAway && this.playerAtSeat) return false;
    const cond = actor.talkOnlyWhen ?? (typeof int.triggerDef['condition'] === 'string' ? int.triggerDef['condition'] as string : undefined);
    // BUG-011: 조건 이름의 '1800'은 데이터 식별자일 뿐이고 기준 시각은 항상 rules.day.earlyLeaveBefore(데이터)
    const early = cond !== undefined ? EARLY_LEAVE_CONDS[cond] : undefined;
    if (early === 'leave' && !(this.phase === 'leave' && this.clockMin < this.content.clock.earlyLeaveBeforeMin)) return false;
    if (early === 'any' && !(this.clockMin < this.content.clock.earlyLeaveBeforeMin)) return false;
    const st = this.talkState.get(intId);
    if (st && st.count >= int.maxPerDay) return false;
    if (st && this.time - st.lastAt < int.cooldownSec) return false;
    // T-291 ② 잠깐만! 진행 중·해소 뒤 N초는 팀장 말걸기(INT-01) 새 시작 금지(int01Guard). 꺼진 날 lt = null
    if (intId === 'INT-01' && this.lt?.blocksInt01) return false;
    // T-295 ④ 숨기 동작 중 말걸기 시작 없음(talkCannotStart)
    if (this.lt?.blocksTalk) return false;
    if (this.cloakLeft > 0) { this.cloakBlockTalk(npc, intId); return false; }
    return true;
  }

  /**
   * T-175 망토: 말걸기 전조가 시작될 상황(알림 반경 안·위장 건너뛰기 아님)이면 막고, 그 방해의 하루 횟수 1회·쿨다운을 쓴 것으로 친다
   * (consumeTriggerCount, features-v4 §4-5). 같은 NPC는 반경을 벗어났다 다시 들어올 때만 다시 센다
   */
  private cloakBlockTalk(npc: PatrolNpc, intId: string): void {
    const p = this.floor.player;
    const inR = Math.hypot(p.x - npc.x, p.y - npc.y) <= npc.talkNoticeRadius;
    if (!inR) { this.cloakDodged.delete(npc); return; }
    if (npc.def.talk?.skipIfPlayerDisguised && this.floor.playerStill) return;
    if (this.cloakDodged.has(npc)) return;
    this.cloakDodged.add(npc);
    if (this.cloakRules?.consumeTriggerCount !== false) this.noteTalk(intId);
    this.push({ t: this.time, type: 'cloak', stage: 'dodge', npc: npc.def.id });
  }

  // ── T-175 망토(판 중 버튼) ─────────────────────────────

  get cloak(): CloakView {
    const r = this.cloakRules;
    return {
      equipped: !!r, used: this.cloakUsed, left: this.cloakLeft, durationSec: r?.durationSec ?? 0,
      canActivate: this.cloakCanActivate(), ending: this.cloakLeft > 0 && this.cloakLeft <= (r?.endWarnSec ?? 0),
    };
  }

  /** 켤 수 없는 상태: 적발 컷인(판 끝), 대표님 얼음·인사 QTE, 게이트 타이밍, 이미 성립한 말걸기 중(blockedDuring) */
  private cloakCanActivate(): boolean {
    if (!this.cloakRules || this.cloakUsed) return false;
    if (this.phase !== 'day' && this.phase !== 'leave') return false;
    if (this.frozenAll || this.qteActive) return false;
    if (this.phase === 'leave' && this.leaveStage === 'gate') return false;
    if (this.floor.player.mode === 'talked') return false;
    return true;
  }

  /** 망토 켜기(씬: HUD 버튼, 봇: cloakAutoAtSec). 반환: 켰는가 */
  activateCloak(): boolean {
    if (!this.cloakCanActivate()) return false;
    const r = this.cloakRules!;
    this.cloakUsed = true;
    this.cloakLeft = r.durationSec;
    this.cloakWarned = false;
    this.cloakDodged.clear();
    this.push({ t: this.time, type: 'cloak', stage: 'on' });
    if (r.cancelPendingTell) {
      for (const n of this.floor.npcs) {
        if (n.mode !== 'tell' || n.tellKind !== 'talk' || !n.def.talk) continue;
        const intId = n.def.actorId ? this.content.actors[n.def.actorId]?.talkEnabledBy : undefined;
        if (!n.cancelTalkInPlace(0)) continue;
        this.cloakDodged.add(n);
        if (intId && r.consumeTriggerCount) this.noteTalk(intId);
        this.push({ t: this.time, type: 'cloak', stage: 'dodge', npc: n.def.id });
      }
    }
    return true;
  }

  private cloakStep(dt: number): void {
    if (this.cloakAutoAt !== null && !this.cloakUsed && this.time >= this.cloakAutoAt && this.activateCloak()) this.cloakAutoAt = null;
    if (this.cloakLeft <= 0) return;
    this.cloakLeft = Math.max(0, this.cloakLeft - dt);
    if (!this.cloakWarned && this.cloakLeft <= (this.cloakRules?.endWarnSec ?? 0)) { this.cloakWarned = true; this.push({ t: this.time, type: 'cloak', stage: 'warn' }); }
    if (this.cloakLeft === 0) { this.cloakDodged.clear(); this.push({ t: this.time, type: 'cloak', stage: 'off' }); }
  }

  // ── T-175 동료(D-143) ───────────────────────────────

  private setupHelper(h: DayHelper): void {
    this.helperDef = h;
    const rng = createRng(h.seed);
    const [a, b] = h.appearAtRatio;
    this.helperAt = this.content.dayPhaseSec * (a + rng.next() * Math.max(0, b - a));
    this.helperState = 'pending';
  }

  /** 동료가 등장했는가·등장 예정 시각(표시·QA) */
  get helperView(): { state: 'none' | 'pending' | 'tell' | 'arrived' | 'done'; atSec: number; effect: DayHelper['effect'] | null; distracting: boolean } {
    return { state: this.helperState, atSec: this.helperAt, effect: this.helperDef?.effect ?? null, distracting: this.helperDistractUntil !== null };
  }

  private helperStep(): void {
    const h = this.helperDef;
    if (!h || this.helperState === 'none' || this.helperState === 'done') return;
    // 붙잡기 끝(통화 타이머와 같은 시각). 퇴근 구간에 걸쳐도 끝 알림은 냄
    if (this.helperDistractUntil !== null && this.time >= this.helperDistractUntil) {
      this.helperDistractUntil = null;
      this.helperState = 'done';
      this.push({ t: this.time, type: 'helper', stage: 'distractEnd' });
      return;
    }
    if (this.phase === 'leave') {
      // 퇴근 구간에는 새로 등장·효과 시작 없음(blockedDuring leave_phase)
      if (this.helperDistractUntil === null) this.helperState = 'done';
      return;
    }
    if (this.phase !== 'day') return;
    if (this.helperState === 'pending' && this.dayTime >= this.helperAt - h.arriveTellSec) {
      this.helperState = 'tell';
      this.push({ t: this.time, type: 'helper', stage: 'tell' });
    }
    if (this.helperState === 'tell' && this.dayTime >= this.helperAt && !this.frozenAll && this.ceoState !== 'tell' && this.ceoState !== 'talk') {
      this.helperState = 'arrived';
      this.helperArrived = true;
      this.push({ t: this.time, type: 'helper', stage: 'arrive' });
      if (h.effect === 'do_mission') {
        const m = this.helperPickMission();
        this.helperState = 'done';
        if (m) {
          m.state = 'done';
          if (this.pendingMission === m) this.pendingMission = null;
          const pts = m.def.reward.slackPoints * h.slackPointsMul;
          this.addPoints(pts);
          this.push({ t: this.time, type: 'missionDone', id: m.def.id, points: pts });
          this.push({ t: this.time, type: 'helper', stage: 'missionDone', missionId: m.def.id, points: pts });
        }
        return;
      }
    }
    // 팀장 붙잡기 = 기존 '통화 중' 기회와 같은 처리(시선·말걸기 꺼짐). 팀장이 자리에서 기다리는 중일 때 시작(순회·전조 중이면 그 뒤로)
    if (this.helperState === 'arrived' && h.effect === 'distract_lead' && this.helperDistractUntil === null && !this.frozenAll) {
      const tl = this.floor.findNpc((n) => n.def.actorId === 'team_lead' && !!n.def.seated);
      if (tl && tl.mode === 'wait' && !tl.suppressed) {
        tl.startPhone(h.distractSec);
        this.helperDistractUntil = this.time + h.distractSec;
      }
    }
  }

  /** 남은 미션 중 제한 시간이 가장 긴 것(퇴근 제외, 지금 하는 중·들고 오는 중 제외). 열린 미션 우선 [추정: 예상 시간 대신 제한 시간 사용] */
  private helperPickMission(): MissionRuntime | null {
    const cand = this.missions.filter((m) => m !== this.activeMission && (m.state === 'open' || m.state === 'locked') && !this.more?.blocks(m));
    const open = cand.filter((m) => m.state === 'open');
    const pool = open.length > 0 ? open : cand;
    let best: MissionRuntime | null = null;
    for (const m of pool) if (!best || m.def.timeLimitSec > best.def.timeLimitSec) best = m;
    return best;
  }

  /** 플레이어가 게이트 사용 칸 위에 있는가 */
  private playerOnGate(): boolean {
    const t = this.floor.player.tile, g = this.content.leave.gate.spot;
    return t.x === g.x && t.y === g.y;
  }

  /** 경로상 게이트 사용 칸까지 남은 칸 수(게이트 칸 포함 걸음 수). 경로에 게이트가 없으면 null */
  private pathStepsToGate(): number | null {
    const p = this.floor.player;
    const g = this.content.leave.gate.spot;
    const here = p.tile;
    // T-170 직접 조작: 경로가 없으므로 지금 칸에서 게이트 사용 칸까지 최단 걸음 수(같은 스텝 안 캐시)
    // T-428 탭 이동도 최단 걸음 수(짧게 끊어 톡해 경비 구역 판정을 피하지 못하게, 패드와 같은 기준)
    if (!p.onPath || this.floor.tm) {
      if (this.gateStepsCache.step !== this.floor.steps) {
        const path = this.floor.pathTo(g);
        this.gateStepsCache = { step: this.floor.steps, n: path ? path.length : null };
      }
      return this.gateStepsCache.n;
    }
    let steps = 0, last = `${here.x},${here.y}`;
    for (const v of p.remainingPath()) {
      const t = tileOf(v);
      const k = `${t.x},${t.y}`;
      if (k === last) continue;
      last = k;
      steps++;
      if (t.x === g.x && t.y === g.y) return steps;
    }
    return null;
  }

  private gateStepsCache: { step: number; n: number | null } = { step: -1, n: null };

  /** D-107: 경비 말걸기 전조를 지금 시작할 수 있는 구역인가 */
  private inTalkZone(z: TalkZoneDef): boolean {
    if (z.type !== 'gate_approach') return true;
    if (z.noStartWhileAtGate && this.playerOnGate()) return false;
    if (!z.startOnlyInZone) return true;
    if (this.floor.player.mode !== 'moving') return false;
    const n = this.pathStepsToGate();
    // 남은 칸 = 게이트까지 걸음 수(게이트 칸에 서 있으면 0 = 구역 밖). 6칸 = 3.0타일/초로 2.0초(gdd-v3 §3-6 근거와 같은 셈)
    return n !== null && n >= z.pathTilesToGateUse[0] && n <= z.pathTilesToGateUse[1];
  }

  /** D-107: 전조 중 게이트에 도착했으면 위장 판정은 도착 전 마지막 이동 상태 */
  private offGateStill = false;
  private talkDisguisedFor(npc: PatrolNpc): boolean | undefined {
    // T-190(D-161 ③): 위장 = 손 뗀 정지. 퇴근 중 패드를 누른 채 벽·사람에 막혀 멈춘 것(bump 정지)은 위장이 아님 → 말걸기 성립 판정에서 이동 중으로 봄
    if (this.phase === 'leave' && this.padRaw !== null && !this.padLocked) return false;
    // T-428: 퇴근 단계에서 목적지가 남은 길막 대기 = 말걸기 판정상 이동(tapMove.blocked.leaveWaitWithDestIsMoving)
    if (this.phase === 'leave' && this.floor.tm?.blocked.leaveWaitWithDestIsMoving && this.floor.blockWaiting) return false;
    const z = npc.def.actorId ? this.content.actors[npc.def.actorId]?.talkZone : undefined;
    if (!z || this.phase !== 'leave') return undefined;
    // [해석] 길막 자동 대기(경로 보관 중 일시정지, 말을 걸려고 멈춘 경비 자신에게 막힌 경우 포함)는 '멈춤 = 위장'이 아니라 이동 중으로 봄
    if (this.floor.player.paused) return false;
    if (!z.tellSurvivesGateArrival || !this.playerOnGate()) return undefined;
    return this.offGateStill;
  }

  /** 말걸기 성립 후 게이트 단계 보류(막대 정지·시도 미소모) */
  private gateHeldByTalk(): boolean {
    const n = this.floor.talkingNpc;
    if (!n || this.floor.player.mode !== 'talked') return false;
    const z = n.def.actorId ? this.content.actors[n.def.actorId]?.talkZone : undefined;
    return !!z?.gateStageHoldWhileTalk;
  }

  /** carry 변형(carryTalkCatchRadiusAdd): 물건을 집은 뒤 ~ 자리 완료까지 모든 말걸기 액터의 붙잡는 반경 가산(여럿이면 최댓값) */
  private carryTalkCatchAdd(): number {
    let k = 0;
    for (const m of this.missions) if (m.state === 'carry' && typeof m.def.params['carryTalkCatchRadiusAdd'] === 'number') k = Math.max(k, m.def.params['carryTalkCatchRadiusAdd'] as number);
    return k;
  }

  /** BUG-012(§19-3 ③): 퇴근 중 게이트 사용 칸에 멈춰 있음 = 위장(안착 시간 없음). 정체 규칙은 그대로 */
  private atGateWaiting(): boolean {
    const L = this.content.leave;
    if (this.phase !== 'leave' || !L.gate.waitingCountsAsDisguised || this.gateOpen) return false;
    if (this.leaveStage !== 'walk' && this.leaveStage !== 'gate') return false;
    const t = this.floor.player.tile, g = L.gate.spot;
    return t.x === g.x && t.y === g.y;
  }

  private gateBlocked(x: number, y: number): boolean {
    const m = this.floor.map;
    // T-151: 다른 쪽 시설 문 = 플레이어 경로에서 벽(access.otherDoorForPlayer), 청소 중인 내 화장실 문 = 밖에서 못 들어감(C4)
    if (this.facOtherDoors.size > 0 || this.cleaningUntil !== null) {
      const i = y * m.width + x;
      if (this.facOtherDoors.has(i)) return true;
      if (i === this.facMineDoor && this.cleaningActive && !this.facMine.has(this.floor.player.tile.y * m.width + this.floor.player.tile.x)) return true;
    }
    if (this.gateOpen) return false;
    return x >= 0 && y >= 0 && x < m.width && y < m.height && m.gateOnly[y * m.width + x] === 1;
  }

  private onNpcEnded(npc: PatrolNpc): NpcDef | null {
    const next = npc.def.thenPatrol;
    if (next) {
      // 순회 복귀(T-145): '<앉은 순찰>#after_tour' = 앉은 순찰 + 첫 돌아보기 정상 전조
      const [base, tag] = next.split('#');
      const def = this.content.patrols[base!];
      if (def) return tag === 'after_tour' ? { ...def, plainFirstLook: true } : def;
    }
    return null;
  }

  /** 점수 가산(대표님 대화 구간 ×slackMultiplier, GDD §6-3) */
  private addPoints(n: number): void {
    const k = this.ceoTalkWindow ? (this.content.ceoVisit?.talkSlackMultiplier ?? 1) : 1;
    this.points += n * k;
  }

  // ── 단계 ─────────────────────────────────────────────

  private setPhase(p: DayPhase): void {
    this.phase = p;
    this.phaseTime = 0;
    this.push({ t: this.time, type: 'phase', phase: p });
    if (p === 'day') this.tutorial('dayStart');
  }

  /**
   * T-418 P3 불금 상태(QA). wait(퇴근 시작 startAfterSec 뒤 + 17:48 이후, D1) → 팀장이 말걸기·돌아보기·회의 중이면 deferMaxSec까지 미룸(넘으면 off = friCancel)
   * → tell(시선 끔·붙잡힘) → sneak(엘리베이터로, 길막·시선 없음) ⇄ meet(1회, 멈춤) → elev → gone(제거). skip = friSkipInt
   */
  fri: { st: string; t: number; n: PatrolNpc | null; pts: { x: number; y: number }[]; i: number; skip: number } | null = null;
  private friStep(dt: number): void {
    const F = this.fri!, b = this.content.fri!, f = this.floor, n = F.n, ev = (stage: string) => this.push({ t: this.time, type: 'fri', stage });
    F.t += dt;
    if (F.st === 'wait') {
      if (this.leaveTime < b['startAfterSec'] || this.clockMin < this.content.clock.leaveStartMin) { F.t = 0; return; }
      const L = f.findNpc((x) => x.def.actorId === b['actor']['bossId']);
      if (!L || !L.def.seated || L.mode === 'talk' || L.mode === 'tell' || L.mode === 'look' || f.talkingNpc === L || this.lt?.holdsNpc(L) || this.frozenAll) {
        if (F.t > b['deferMaxSec']) { F.st = 'off'; ev('cancel'); }
        return;
      }
      L.suppressed = L.noGlance = true; F.n = L; F.st = 'tell'; F.t = 0; ev('tell');
      return;
    }
    if (!n) return;
    if (F.st === 'tell') {
      if (F.t < b['tell']['sec']) return;
      F.pts = (findPath(f.map, tileOf(n), this.content.leave.exitSpot) ?? []).map(tileCenter);
      n.mode = 'walk'; F.st = 'sneak'; F.t = 0;
    }
    const p = f.player.pos, M = b['meet'];
    const elev = F.st === 'elev';
    if (F.st !== 'gone' && !this.stats.friMeet && f.isOnScreen(n) && Math.hypot(p.x - n.x, p.y - n.y) <= (elev ? b['elevator']['meetRangeTiles'] ?? M['rangeTiles'] : M['rangeTiles']) && hasLineOfSight(f.map, n.pos, p)) {
      // T-420(BUG-102): 엘리베이터 앞 첫 마주침은 at 'elev'(씬이 fri.elev_* 대사)
      this.stats.friMeet = 1; if (elev) this.push({ t: this.time, type: 'fri', stage: 'meet', at: 'elev' }); else ev('meet');
      if (F.st === 'sneak') { F.st = 'meet'; F.t = 0; }
    }
    if (F.st === 'meet' && F.t >= M['leadStopSec']) { F.st = 'sneak'; F.t = 0; }
    if (F.st === 'sneak') {
      for (let d = n.def.speedTilesPerSec * b['walk']['speedMul'] * dt; d > 1e-9 && F.i < F.pts.length;) {
        const q = F.pts[F.i]!, dx = q.x - n.x, dy = q.y - n.y, L = Math.hypot(dx, dy), k = Math.min(1, d / Math.max(L, 1e-9));
        n.x += dx * k; n.y += dy * k; d -= L * k;
        if (L > 1e-9) n.facing = Math.atan2(dy, dx) + (F.t % b['walk']['peekEverySec'] < 0.25 ? (F.i % 2 ? 1 : -1) * Math.PI / 2 : 0);
        if (k >= 1) F.i++;
      }
      if (F.i >= F.pts.length) { F.st = 'elev'; F.t = 0; ev('elev'); }
    } else if (F.st === 'elev' && F.t >= b['elevator']['waitSec']) { f.removeNpc(n); F.st = 'gone'; ev('gone'); }
  }

  private startLeave(): void {
    // 진행 중인 미션은 중단(벌점 없음, 미완료로 남음)
    if (this.activeMission) { this.activeMission.state = 'failed'; this.activeMission = null; this.activity = null; }
    for (const m of this.missions) if (m.state === 'carry' || m.state === 'active') m.state = 'failed';
    this.pendingMission = null;
    this.offer = null;
    this.dismissAccomplice();
    // D-070 INT-05.effect.cancelOnLeaveStart: 퇴근이 시작되면 근태 점검 카운트다운·점검 취소(인사팀은 그대로 퇴장 동선)
    const hr = this.content.interrupts.find((i) => i.category === 'countdown');
    if (hr && hr.effect['cancelOnLeaveStart'] === true && (this.hrCountdown !== null || !this.hrChecked)) {
      if (this.hrCountdown !== null) this.push({ t: this.time, type: 'interrupt', id: hr.id, textKey: '' });
      this.hrCountdown = null;
      this.hrChecked = true;
    }
    if (this.ceoState === 'pending') { this.ceoState = 'cancelled'; this.push({ t: this.time, type: 'ceo', stage: 'cancelled' }); }
    else if (this.ceoState === 'exit' || this.ceoState === 'resume') this.endCeoVisit(true);
    this.seatP?.onLeave();
    this.resumeMission = null;
    this.setPhase('leave');
    this.leaveStage = 'pack';
    if (this.content.fun?.elevatorRush) this.rushDepartAt = this.rushDepartFrom('pack');
    this.push({ t: this.time, type: 'leaveStage', stage: 'pack' });
    const sk = this.sneakStartClock !== null ? this.content.fun?.sneakLeave?.startToastKey : null;
    this.push({ t: this.time, type: 'toast', key: sk ?? 'hud.leave_start' });
    this.tutorial('leaveStart');
    this.lt?.onLeaveStart();
    // T-170: 자리로 자동 이동(ifAwayWalkToSeatFirst)은 폐지 — 1~5일차는 자리 → 게이트 길 안내를 자동으로 켬(control-dpad §4-5)
    this.pendingMission = null;
    this.guideOff('replaced');
    this.autoLeaveGuide();
    // 퇴근 방해: on_leave_start 트리거
    for (const int of this.content.interrupts) {
      if (int.phase !== 'leave') continue;
      const lt = int.triggerDef['leaveTrigger'];
      if (lt === 'on_leave_start') this.startInterrupt(int);
    }
  }

  /**
   * QA 훅(T-175): 지금 판을 즉시 끝냄(결과 화면·야식 버튼 확인용). 씬은 로컬 mock + URL ?qaEnd=에서만 부른다. 판정 경로와 무관
   */
  forceEnd(outcome: 'overtime' | 'caught' | 'leave'): void {
    if (this.phase === 'ended' || this.phase === 'intro') return;
    if (outcome === 'caught') this.endedFrom = null;
    this.excuseRun = null;
    this.end(outcome);
  }

  /** T-175 결과에 붙는 아이템·동료 기록(아이템·동료 없는 판은 빈 객체 = 기존 결과와 같음) */
  private itemResultFields(): { itemsUsed?: import('./items').ItemId[]; cloakUnused?: boolean; helperUsed?: boolean } {
    const it = this.itemsOn;
    const used: import('./items').ItemId[] = [];
    if (it?.missionMul) used.push('mission_boost');
    if (it?.moveMul) used.push('move_boost');
    if (this.cloakUsed) used.push('cloak');
    return {
      ...(used.length > 0 ? { itemsUsed: used } : {}),
      ...(this.cloakRules && !this.cloakUsed ? { cloakUnused: true } : {}),
      ...(this.helperArrived ? { helperUsed: true } : {}),
    };
  }

  private end(outcome: DayOutcome): void {
    this.cloakLeft = 0;
    if (this.phase === 'ended') return;
    this.endedFrom = { phase: this.phase, leaveStage: this.leaveStage };
    this.lt?.onEnd();
    const c = this.content;
    const peak = this.floor.suspicion.peak;
    const done = this.missionsDone();
    let stars = 0;
    let outc = outcome;
    let titleKey = 'result.title_caught';
    if (outcome === 'leave' || outcome === 'leave_short') {
      if (this.work < c.work.quota && !c.protoSeat?.ignoreQuota) { outc = 'overtime'; stars = 1; titleKey = 'result.title_overtime'; }
      else if (done < c.missionsRequired) { outc = 'leave_short'; stars = 1; titleKey = 'result.title_leave_short'; }
      else { stars = peak < c.scoring.star3PeakBelow ? 3 : 2; titleKey = 'result.title_leave'; }
    } else if (outcome === 'overtime') { stars = 1; titleKey = 'result.title_overtime'; }
    const mr = this.more?.resolve(outc, stars) ?? null;
    if (mr) { stars = mr.stars; if (!mr.result.lost) this.points += mr.result.points; }
    if (outcome === 'caught') this.floor.finish('caught');
    else this.floor.finish('escaped');
    const mul = c.scoring.starMultiplier[stars] ?? 0;
    const points = Math.floor(this.points);
    const salary = Math.round(c.scoring.salaryBase * mul) + Math.floor(points / c.scoring.slackPointsPerWon);
    const by = this.caughtBy;
    let reaction = outcome === 'caught' && by ? (c.actors[by]?.reactionKeys[0] ?? null)
      : outcome === 'overtime' ? 'react.leave.overtime' : null;
    if (outcome === 'caught' && this.follower && c.accomplice?.reactionKey) reaction = c.accomplice.reactionKey;
    // T-199 F3: 슬쩍 퇴근 중 근무 시간에 적발 = 전용 리액션·제목(데이터에 있을 때만)
    const sd = c.fun?.sneakLeave;
    if (outcome === 'caught' && sd && this.sneakStartClock !== null) {
      if (sd.caughtReactionKey) reaction = sd.caughtReactionKey;
      if (sd.caughtTitleKey) titleKey = sd.caughtTitleKey;
    }
    // T-205 F8: 추궁에서 틀려 적발 = 전용 리액션·제목(데이터에 있을 때만)
    const xd = c.fun?.excuse;
    if (outcome === 'caught' && xd && this.excuseCaught) {
      if (xd.caughtReactionKey) reaction = xd.caughtReactionKey;
      if (xd.caughtTitleKey) titleKey = xd.caughtTitleKey;
    }
    const ceoVisit: DayResult['ceoVisit'] = this.ceoState === 'none' ? 'none' : this.ceoState === 'skipped' ? 'skipped'
      : this.ceoState === 'cancelled' || this.ceoState === 'pending' ? 'cancelled' : 'done';
    this.result = {
      outcome: outc, stars, titleKey, peakSuspicion: peak, work: this.work, quota: c.work.quota,
      missionsDone: done, missionsTotal: this.missions.length, missionsRequired: c.missionsRequired,
      slackPoints: points, salary, timeSec: this.content.introSec + this.time, clockMin: this.clockMin, caughtBy: by, reactionKey: reaction,
      continued: this.continued, eyeContact: this.eyeContact, ceoVisit,
      ...(this.couponStamps > 0 ? { couponStamps: this.couponStamps } : {}),
      ...(this.craft && this.craft.scoreGot > 0 ? { craftScore: this.craft.scoreGot } : {}),
      ...(this.extraWorkPoints > 0 ? { extraWork: this.extraWorkPoints } : {}),
      ...(mr && mr.result.picked > 0 ? { more: mr.result } : {}),
      ...this.itemResultFields(),
      ...this.funResultFields({ outcome: outc, stars, peakSuspicion: peak, clockMin: this.clockMin, slackPoints: points, timeSec: this.content.introSec + this.time, eyeContact: this.eyeContact, day: c.day }),
    };
    this.phase = 'ended';
    this.push({ t: this.time, type: 'phase', phase: 'ended' });
    this.push({ t: this.time, type: 'result', result: this.result });
  }

  /** T-199: 결과에 붙일 재미 필드(content.fun이 없으면 아무것도 붙이지 않음 = 기존 결과와 같음) */
  private funResultFields(facts: ResultFacts): Partial<Pick<DayResult, 'stats' | 'highlight' | 'titles' | 'sneakLeave'>> {
    const f = this.content.fun;
    if (!f) return {};
    const stats: DayStats = JSON.parse(JSON.stringify(this.stats)) as DayStats;
    const out: { stats: DayStats; highlight?: NonNullable<DayResult['highlight']>; titles?: string[]; sneakLeave?: NonNullable<DayResult['sneakLeave']> } = { stats };
    if (f.highlights) { const h = pickHighlight(f.highlights, stats, facts); if (h) out.highlight = h; }
    if (f.titles) out.titles = earnedTitles(f.titles, stats, facts);
    if (this.sneakStartClock !== null) out.sneakLeave = { startClockMin: this.sneakStartClock, bonus: this.sneakBonusGot };
    return out;
  }

  // ── T-212 v5 1단계(⑥ 길게 보기·시계 가속, ② 걷는 동료) ─────────

  /** 판 스텝 전: 길게 보기 발동, 시계 가속 배율, 걷는 동료 엿보기 예고. 판 RNG 미사용 */
  private v5PreStep(dt: number): void {
    const v = this.content.v5!;
    const f = this.floor;
    const live = this.phase === 'day' && !this.clockPaused && !this.frozenAll;
    const leads = v.longLook || v.clockRush ? f.npcs.filter((n) => n.def.actorId === 'team_lead') : [];
    // ⑥ 시계 보기 가속: 퇴근 구간 시작 startBeforeLeaveSec 전부터 팀장 대기 추첨 × idleMul(전조·보기 불변)
    const cr = v.clockRush;
    if (cr) {
      const onNow = this.phase === 'leave' || (this.phase === 'day' && this.dayTime >= this.content.dayPhaseSec - cr.startBeforeLeaveSec);
      for (const n of leads) n.idleMul = onNow ? cr.idleMul : 1;
      if (onNow && !this.clockRushOn) { this.clockRushOn = true; this.push({ t: this.time, type: 'v5', kind: 'clockRush' }); }
    }
    // ⑥ 길게 보기: 예정 시각이 지났고 팀장이 자리 대기(idle) 중이면 발동. 순회 출발 예정·복귀 ±N초는 미룸
    const ll = v.longLook;
    // T-228 찍힘: 길게 보기 추가 회차(llExtra, 근무 구간 초)도 같은 규칙으로 발동
    const llDue = !!ll && ((this.llIdx < ll.atSec.length && this.dayTime >= ll.atSec[this.llIdx]!) || (this.llExtra.length > 0 && this.dayTime >= this.llExtra[0]!));
    if (ll && live && (this.llIdx < ll.atSec.length || this.llExtra.length > 0)) {
      const seatLead = leads.find((n) => n.def.seated);
      if (!seatLead) this.llLeadAwayAt = this.dayTime;
      else if (llDue && seatLead.seatIdle) {
        const extra = !(this.llIdx < ll.atSec.length && this.dayTime >= ll.atSec[this.llIdx]!);
        const k = extra ? 0 : this.llIdx;
        const near = this.dayTime - this.llLeadAwayAt < ll.notWithinSecOfTour
          || (this.content.bossTours ?? []).some((t) => t.atSec.some((a) => Math.abs(a - this.dayTime) < ll.notWithinSecOfTour));
        if (!near) {
          const wp = seatLead.def.waypoints[seatLead.waypointIndex];
          const dirs = wp?.lookDirs && wp.lookDirs.length > 0 ? wp.lookDirs : (['down'] as const);
          const dir = dirs[Math.min(dirs.length - 1, Math.floor((ll.dirPick[k] ?? 0.5) * dirs.length))]!;
          if (seatLead.longLook(DIR_ANGLE[dir], this.llRng, { tellSec: ll.tellSec, lookSec: ll.lookSec[k] ?? ll.lookSec[0] ?? 2.4, halfAdd: ll.halfAngleDegAdd })) {
            if (extra) this.llExtra.shift(); else this.llIdx++;
            this.push({ t: this.time, type: 'v5', kind: 'longLook', npc: seatLead.def.id });
            this.hint('tutorial.tut_lead_monitor');
          }
        }
      }
    }
    if (v.gifts) this.giftStep(dt, v.gifts);
    // ② 걷는 동료: 첫 출발 때 튜토리얼 1회, 내 자리 뒤 접근 예고(발소리)
    const w = this.v5Walker;
    if (!w) return;
    if (!this.walkerHinted && w.tutorialKey && this.phase === 'day' && f.npcs.some((n) => n.def.role === 'walker' && n.mode === 'walk' && f.isOnScreen(n))) {
      this.walkerHinted = true;
      this.hint(w.tutorialKey);
    }
    const pk = w.peek;
    if (!pk) return;
    const sc = { x: w.seat.x + 0.5, y: w.seat.y + 0.5 };
    for (const n of f.npcs) {
      if (n.def.role !== 'walker') continue;
      const warnR = pk.radiusTiles + n.def.speedTilesPerSec * pk.warnSec;
      const near = live && this.playerAtSeat && Math.hypot(n.x - sc.x, n.y - sc.y) <= warnR + 1e-9 && f.isOnScreen(n);
      if (!near) { this.peekWarn.delete(n); continue; }
      const prev = this.peekWarn.get(n);
      if (prev === undefined) this.push({ t: this.time, type: 'v5', kind: 'peekWarn', npc: n.def.id });
      this.peekWarn.set(n, (prev ?? 0) + dt);
    }
  }

  // ── T-228 긴장 요소(고자질 추격전·찍힘·엘리베이터 타임어택) ──────

  /** 고자질 동료(앉은 기본 동료 또는 T-282 친구 고자질 동료 순찰) */
  private seatSnitch(): PatrolNpc | undefined {
    return this.floor.findNpc((n) => n.def.actorId === 'snitch' && (!!n.def.seated || n.def.patrolId === SNITCH_FRIEND_PATROL));
  }

  /** 고자질 추격 경로가 minRunTiles 이상인가(동료 자리 → 추격 순찰 끝, 하루 한 번 계산) */
  private tattleRunLong(rep: DayInterruptDef): boolean {
    if (this.tattleRunOk !== null) return this.tattleRunOk;
    const td = this.content.fun!.tattle!;
    const sn = this.seatSnitch();
    const goal = this.tattleGoal(rep);
    if (!sn || !goal) { this.tattleRunOk = false; return false; }
    const path = findPath(this.floor.map, tileOf(sn.pos), goal);
    this.reportTotalTiles = path ? path.length - 1 : 0;
    const ok = !!path && path.length - 1 >= td.minRunTiles;
    // T-282 친구 고자질 동료: 들르는 곳마다 추격 거리가 달라 매번 계산(기본 자리 동료는 하루 한 번)
    if (sn.def.patrolId === SNITCH_FRIEND_PATROL) return ok;
    this.tattleRunOk = ok;
    return ok;
  }

  private tattleGoal(rep: DayInterruptDef | undefined): Tile | null {
    const runDef = rep && typeof rep.effect['patrolId'] === 'string' ? this.content.patrols[rep.effect['patrolId'] as string] : undefined;
    // 보고 지점 = holdForReport 웨이포인트(없으면 마지막)
    const g = runDef?.waypoints.find((w) => w.holdForReport) ?? runDef?.waypoints[runDef.waypoints.length - 1];
    return g ? { x: g.x, y: g.y } : null;
  }

  /** 고자질 화면 상태(씬: 점선 경로·남은 거리 바). 없으면 null */
  get tattleView(): { stage: 'tell' | 'run'; npc: string; goal: Tile; left: number; total: number } | null {
    if (!this.content.fun?.tattle) return null;
    const rep = this.content.interrupts.find((i) => i.category === 'report_run');
    const goal = this.tattleGoal(rep);
    if (!goal) return null;
    if (this.tattleTell !== null) {
      const sn = this.seatSnitch();
      return sn ? { stage: 'tell', npc: sn.def.id, goal, left: this.reportTotalTiles, total: Math.max(1, this.reportTotalTiles) } : null;
    }
    if (!this.reportActive || this.reportCancelled || !rep) return null;
    const run = this.floor.findNpc((n) => n.def.patrolId === numStr(rep.effect['patrolId']));
    if (!run) return null;
    const path = findPath(this.floor.map, tileOf(run.pos), goal);
    return { stage: 'run', npc: run.def.id, goal, left: path ? path.length - 1 : 0, total: Math.max(1, this.reportTotalTiles) };
  }

  private enterMarked(): void {
    const d = this.content.fun?.marked;
    if (!d || this.markedOn || this.markedCount >= d.maxPerDay) return;
    this.markedOn = true; this.markedCount++; this.markedArmed = false; this.markedCalm = 0;
    // 길게 보기 하루 +N회(길게 보기가 켜진 날만): 지금부터 5초 뒤 기회부터
    if (d.longLookExtraPerDay > 0 && this.content.v5?.longLook) for (let i = 0; i < d.longLookExtraPerDay; i++) this.llExtra.push(this.dayTime + 5 + i * 8);
    this.push({ t: this.time, type: 'marked', stage: 'enter' });
  }

  /** 찍힘: 팀장 대기 배율(시계 가속과 곱) — 판 스텝 전 */
  private markedPreStep(): void {
    const d = this.content.fun!.marked!;
    const cr = this.content.v5?.clockRush;
    const base = cr && this.clockRushOn ? cr.idleMul : 1;
    for (const n of this.floor.npcs) if (n.def.actorId === 'team_lead') n.idleMul = base * (this.markedOn ? d.leadIdleMul : 1);
  }

  /** 찍힘: 진입(의심 문턱)·풀림(의심 낮고 오르지 않은 시간) — 판 스텝 뒤 */
  private markedPostStep(s0: number, dt: number): void {
    const d = this.content.fun!.marked!;
    const v = this.floor.suspicion.value;
    if (this.phase !== 'day' && this.phase !== 'leave') return;
    if (!this.markedOn) {
      if (v < d.triggerSuspicion - 1e-9) this.markedArmed = true;
      else if (this.markedArmed) this.enterMarked();
      return;
    }
    if (v < d.recoverBelow && !(v > s0 + 1e-9)) this.markedCalm += dt; else this.markedCalm = 0;
    if (this.markedCalm >= d.recoverCalmSec) { this.markedOn = false; this.markedCalm = 0; this.push({ t: this.time, type: 'marked', stage: 'leave' }); }
  }

  /** 엘리베이터 출발 시각(판 시간): 지금 + (짐 싸기) + 출발점→출구 최단 ÷ 기본 속도 × pathMul + 게이트 한 주기 + extraSec */
  private rushDepartFrom(from: 'pack' | 'walk'): number {
    const er = this.content.fun!.elevatorRush!, L = this.content.leave;
    const map = this.floor.map, W = map.width, exit = this.content.floor.level.exitZone;
    const start = from === 'pack' ? this.content.playerSeat : L.gate.spot;
    const dist = new Int32Array(W * map.height).fill(-1);
    const q = [start.y * W + start.x];
    dist[q[0]!] = 0;
    let d = -1;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi]!, x = i % W, y = (i - x) / W;
      if (map.zones[i] === exit) { d = dist[i]!; break; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= map.height) continue;
        const j = ny * W + nx;
        if (dist[j] !== -1 || !(map.walkable[j] || map.zones[j] === exit)) continue;
        dist[j] = dist[i]! + 1; q.push(j);
      }
    }
    // 기본 속도(이동 아이템 배율 제외 — 아이템이 출발 시각을 앞당기지 않게)
    const speed = this.content.floor.rules.playerSpeedTilesPerSec / (this.itemsOn?.moveMul ?? 1);
    // T-235: 직급별 여유(departByRank)가 있으면 그 값, 없으면 공통값
    const rk = er.departByRank[this.content.rankId];
    const walk = d > 0 ? (d / speed) * (rk?.pathMul ?? er.pathMul) : 0;
    return this.time + (from === 'pack' && er.includePack ? L.packSec : 0) + walk + L.gate.markerCycleSec + (rk?.extraSec ?? er.extraSec) + this.leaveInterruptReserveSec(er);
  }

  /** T-257(D-201): 그날 예약된 퇴근 방해(퇴근 단계 방해, exclude id·category 제외) 1건당 여유를 더함. 퇴근 방해가 있는 날 탑승률이 떨어지는 편차 완화 */
  private leaveInterruptReserveSec(er: NonNullable<NonNullable<DayContent['fun']>['elevatorRush']>): number {
    let s = 0;
    for (const int of this.content.interrupts) {
      if (int.phase !== 'leave' || er.leaveInterruptExclude.includes(int.id) || er.leaveInterruptExclude.includes(int.category)) continue;
      s += er.leaveInterruptSecById[int.id] ?? er.leaveInterruptSecDefault;
    }
    return s;
  }

  /** 엘리베이터 출발까지 남은 초(퇴근 중 엘리베이터 단계 전에만, 아니면 null) */
  get elevatorRushLeft(): number | null {
    if (this.rushDepartAt === null || this.phase !== 'leave' || this.leaveStage === 'elevator' || this.leaveStage === 'done') return null;
    return this.rushDepartAt - this.time;
  }

  // ── T-214 ⑦ 동료 선물·부탁(판 안 전용, 시드 확정, 받기 전 내용 공개) ──

  /** 선물·부탁 상태(씬·QA 봇) */
  get giftsView(): { id: string; kind: 'good' | 'ask'; npc: string; stage: string; atSec: number; left: number }[] {
    return this.giftRun.map((g) => ({ id: g.plan.item.id, kind: g.plan.item.kind, npc: g.plan.giverId, stage: g.stage, atSec: g.plan.atSec, left: g.stage === 'hand' ? g.hand : g.left }));
  }

  private giftStep(dt: number, d: import('./v5').GiftsDef): void {
    const f = this.floor, p = f.player.pos;
    const live = (this.phase === 'day' || this.phase === 'leave') && !this.frozenAll && !this.clockPaused;
    if (!live) return;
    for (const g of this.giftRun) {
      const it = g.plan.item;
      if (g.stage === 'got' || g.stage === 'expire') continue;
      const npc = f.findNpc((n) => n.def.id === g.plan.giverId);
      const ev = (stage: 'offer' | 'hand' | 'got' | 'expire') => this.push({ t: this.time, type: 'gift', stage, id: it.id, kind: it.kind, npc: g.plan.giverId });
      if (g.stage === 'pending') {
        if (this.phase !== 'day' || this.dayTime < g.plan.atSec) { if (this.phase === 'leave') g.stage = 'expire'; continue; }
        if (this.dayTime > g.plan.atSec + d.offerSec) { g.stage = 'expire'; continue; }
        if (!npc) continue;
        g.stage = 'offer'; g.left = d.offerSec; ev('offer');
        // T-221: 첫 선물·부탁 때 1회 튜토리얼(본 안내는 seenHints로 다시 안 나옴)
        if (d.tutorialKey) this.hint(d.tutorialKey);
        continue;
      }
      // 퇴근 단계가 되거나 주는 사람이 사라지면 끝(퇴근길 부탁 없음)
      if (!npc || this.phase === 'leave') { g.stage = 'expire'; ev('expire'); continue; }
      const near = Math.hypot(p.x - npc.x, p.y - npc.y) <= d.receiveRadiusTiles + 1e-9;
      if (g.stage === 'offer') {
        g.left -= dt;
        if (near) { g.stage = 'hand'; g.hand = d.handTellSec; ev('hand'); }
        else if (g.left <= 0) { g.stage = 'expire'; ev('expire'); }
        continue;
      }
      // hand: 반경을 벗어나면 취소(피하기), 멈춰도(위장) 계속 진행 = 부탁은 위장으로 못 막음
      if (!near) { g.stage = 'offer'; continue; }
      g.hand -= dt;
      if (g.hand <= 1e-9) { g.stage = 'got'; this.giftApply(g.plan); ev('got'); }
    }
    // 효과 시간
    const end = (id: string, kind: 'good' | 'ask', npc: string, stage: 'end' | 'done' | 'fail') => this.push({ t: this.time, type: 'gift', stage, id, kind, npc });
    if (this.giftFolder) { this.giftFolder.left -= dt; if (this.giftFolder.left <= 0) { this.giftFolder = null; end('gift_folder', 'good', '', 'end'); } }
    const pc = this.giftParcel;
    if (pc) {
      if (this.phase === 'leave' || Math.hypot(p.x - (pc.drop.x + 0.5), p.y - (pc.drop.y + 0.5)) <= 1 + 1e-9) {
        // 놓기(또는 퇴근 시작 = 자동 해제, 퇴근 속도 디버프 없음)
        f.playerSpeedMul = 1;
        this.giftParcel = null;
        if (this.phase !== 'leave') { this.stats.asksDone = (this.stats.asksDone ?? 0) + 1; end(pc.id, 'ask', pc.npc, 'done'); } else end(pc.id, 'ask', pc.npc, 'end');
      }
    }
    const sg = this.giftSign;
    if (sg) {
      if (Math.hypot(p.x - (sg.target.x + 0.5), p.y - (sg.target.y + 0.5)) <= sg.radius + 1e-9) {
        this.giftSign = null; this.stats.asksDone = (this.stats.asksDone ?? 0) + 1; end(sg.id, 'ask', sg.npc, 'done');
      } else if (this.phase === 'leave') { this.giftSign = null; end(sg.id, 'ask', sg.npc, 'end'); }
      else {
        // T-304(BUG-060): 숨기 동작·핑계 대화 중 부탁 기한 정지(꺼진 날 lt = null)
        if (!this.lt?.pausesMissions) sg.left -= dt;
        if (sg.left <= 0) {
          this.giftSign = null;
          this.stats.asksFailed = (this.stats.asksFailed ?? 0) + 1;
          addSuspicion(f.suspicion, this.content.floor.rules.suspicion, sg.fail);
          end(sg.id, 'ask', sg.npc, 'fail');
        }
      }
    }
  }

  private giftApply(plan: import('./v5').GiftOfferPlan): void {
    const e = plan.item.effect;
    if (plan.item.kind === 'good') this.stats.giftsGot = (this.stats.giftsGot ?? 0) + 1;
    else this.stats.asksGot = (this.stats.asksGot ?? 0) + 1;
    switch (e.type) {
      case 'missionProgressMul': this.giftCoffee = { left: e.missions, mul: e.value }; break;
      case 'leadTellAdd': this.giftMemo = { left: e.count, sec: e.sec }; break;
      case 'moveSuspicionMul': this.giftFolder = { left: e.sec, mul: e.value }; break;
      case 'moveSpeedMul': {
        // 놓을 칸: 받은 칸에서 경로 dropWithinPathTiles 칸 안 가장 먼 통행 칸(같으면 시드 해시 순)
        const drop = this.giftDropTile(e.dropWithinPathTiles, plan.item.id);
        if (!drop) break;
        this.floor.playerSpeedMul = e.value;
        this.giftParcel = { id: plan.item.id, npc: plan.giverId, drop };
        break;
      }
      case 'deliverToLead': {
        const seat = this.content.spots['tl_seat']?.tile ?? this.floor.findNpc((n) => n.def.actorId === 'team_lead' && !!n.def.seated)?.def.waypoints[0];
        if (!seat) break;
        this.giftSign = { id: plan.item.id, npc: plan.giverId, left: e.sec, total: e.sec, target: { x: seat.x, y: seat.y }, radius: e.radiusTiles, fail: e.failSuspicion };
        break;
      }
    }
  }

  private giftDropTile(maxD: number, id: string): Tile | null {
    const map = this.floor.map, W = map.width, s = this.floor.player.tile;
    const dist = new Int32Array(W * map.height).fill(-1);
    const q = [s.y * W + s.x];
    dist[q[0]!] = 0;
    let best: { i: number; d: number; h: number } | null = null;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi]!, d = dist[i]!;
      if (d > 0 && map.kinds[i] !== 'seat') {
        const h = (Math.imul(i + 1, 2654435761) ^ id.length) >>> 0;
        if (!best || d > best.d || (d === best.d && h < best.h)) best = { i, d, h };
      }
      if (d >= maxD) continue;
      const x = i % W, y = (i - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= map.height) continue;
        const j = ny * W + nx;
        if (dist[j] !== -1 || !map.walkable[j]) continue;
        dist[j] = d + 1; q.push(j);
      }
    }
    return best ? { x: best.i % W, y: Math.floor(best.i / W) } : null;
  }

  /** ⑦ 믹스커피: 다음 미션 진행 수치 배율(유료 미션 스피드업과 같은 종류 → 큰 값 하나만) */
  private giftMissionParams(m: MissionRuntime, params: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
    const gc = this.giftCoffee;
    // T-225 직급 능력 '첫 미션 익숙함'(같은 종류 → 큰 값 하나만)
    const perk = !this.firstPerkUsed ? perkValue(this.content.growth, 'firstMissionProgressMul') : null;
    if (!gc && perk === null) return params;
    const ops = this.itemsOn?.missionBoosts?.[m.def.id] ?? m.def.itemBoost;
    if (!ops || ops.length === 0) return params;
    let want = 1;
    if (gc) { want = Math.max(want, gc.mul); gc.left--; if (gc.left <= 0) this.giftCoffee = null; }
    if (perk !== null) { want = Math.max(want, perk); this.firstPerkUsed = true; }
    const paid = this.itemsOn?.missionMul ?? 1;
    // 콘텐츠는 이미 유료 배율로 바뀌어 있음 → 선물·능력이 더 클 때만 차이만큼 더(곱하지 않고 큰 값)
    return want > paid ? applyItemBoost(params, ops, want / paid) : params;
  }

  /** ② 자리 뒤 엿보기 시선(FloorSim extraGaze): 예고 warnSec 이상 지난 걷는 동료가 반경 안 + 내가 자리에서 딴짓 활동 중(토글·멈춤 = 0) */
  private peekGaze(): number {
    const pk = this.v5Walker?.peek;
    if (!pk || this.phase !== 'day' || !this.playerAtSeat || this.frozenAll) return 0;
    if (pk.onlyWhileSlackMission && this.posture !== 'activity') return 0;
    if (!pk.onlyWhileSlackMission && (this.posture === 'paused' || this.floor.playerStill)) return 0;
    const sc = { x: this.v5Walker!.seat.x + 0.5, y: this.v5Walker!.seat.y + 0.5 };
    for (const [n, sec] of this.peekWarn) {
      if (sec + 1e-9 >= pk.warnSec && this.floor.npcs.includes(n) && Math.hypot(n.x - sc.x, n.y - sc.y) <= pk.radiusTiles + 1e-9) return pk.gazeMultiplier;
    }
    return 0;
  }

  // ── T-205 F6 연속 땡땡이 콤보(점수만) ─────────────────────

  /** 이 스텝 의심 상승 = 들킴 → 콤보 끊김. 진행 중 미션은 무사고에서 빠짐 */
  private comboStep(s0: number, wasMoving: boolean): void {
    const d = this.content.fun!.combo!;
    const gain = this.floor.suspicion.value - s0;
    if (!(gain > d.breakGain + 1e-9)) return;
    if (d.breakWhen === 'moving' && !(wasMoving || this.floor.player.mode === 'moving')) return;
    for (const m of this.missions) if (m.startedAt !== null && m.state !== 'done' && m.state !== 'failed' && m.state !== 'locked') this.comboDirty.add(m);
    this.comboBreak();
  }

  private comboBreak(): void {
    const d = this.content.fun?.combo;
    if (!d || this.comboStreak === 0) return;
    const prev = this.comboStreak;
    this.comboStreak = 0;
    this.push({ t: this.time, type: 'combo', stage: 'break', streak: prev, mul: 1, bonus: 0 });
  }

  /** 미션 완료: 무사고면 연속 +1, 배율만큼 추가 점수(기본 보상은 이미 더함) */
  private comboOnDone(m: MissionRuntime, base: number): void {
    const d = this.content.fun!.combo!;
    if (this.comboDirty.delete(m)) return;
    this.comboStreak++;
    const mul = comboMultiplier(d, this.comboStreak);
    const bonus = base * (mul - 1);
    if (bonus !== 0) this.addPoints(bonus);
    this.stats.comboMax = Math.max(this.stats.comboMax ?? 0, this.comboStreak);
    this.stats.comboBonus = (this.stats.comboBonus ?? 0) + bonus;
    this.push({ t: this.time, type: 'combo', stage: 'up', streak: this.comboStreak, mul, bonus });
  }

  // ── T-205 F7 등 뒤 통과(점수만) ───────────────────────────

  private backPassStep(s0: number, dt: number): void {
    const d = this.content.fun!.backPass!;
    const f = this.floor, p = f.player;
    const gained = f.suspicion.value > s0 + 1e-9;
    const live = (this.phase === 'day' || this.phase === 'leave') && !this.frozenAll && !this.clockPaused && p.mode !== 'talked';
    for (const [npc, st] of this.bpState) {
      if (!f.npcs.includes(npc)) { this.bpState.delete(npc); continue; }
      if (st.pending === null) continue;
      if (gained) { st.pending = null; continue; }
      st.pending -= dt;
      if (st.pending <= 1e-9) { st.pending = null; this.backPassAward(npc); }
    }
    for (const npc of f.npcs) {
      const actor = npc.def.actorId;
      if (!actor || npc.gazeMultiplier <= 0 || backPassPoints(d, actor) <= 0) continue;
      let st = this.bpState.get(npc);
      const talkTell = npc.mode === 'talk' || (npc.mode === 'tell' && npc.tellKind === 'talk');
      let res = backPassCheck(d, { x: npc.x, y: npc.y, facing: npc.facing, coneOn: npc.coneActive, sees: seesPlayer(f, npc) }, p.pos);
      if (res !== 'out' && (!live || talkTell || !this.gazeAllowed(npc) || gained || (d.requireMoving && p.mode !== 'moving'))) res = 'bad';
      if (res === 'out') {
        if (st?.inside) {
          st.inside = false;
          if (st.valid) { if (d.confirmSec <= 0) this.backPassAward(npc); else st.pending = d.confirmSec; }
        }
        continue;
      }
      if (!st) { st = { inside: false, valid: false, pending: null }; this.bpState.set(npc, st); }
      if (!st.inside) { st.inside = true; st.valid = res === 'ok'; } else if (res === 'bad') st.valid = false;
    }
  }

  private backPassAward(npc: PatrolNpc): void {
    const d = this.content.fun!.backPass!;
    const actor = npc.def.actorId!;
    const n = this.bpBy.get(actor) ?? 0;
    if (n >= d.maxPerActorPerDay || this.bpTotal >= d.maxPerDay || this.phase === 'ended') return;
    const pts = backPassPoints(d, actor);
    this.bpBy.set(actor, n + 1);
    this.bpTotal++;
    this.addPoints(pts);
    this.stats.backPasses = (this.stats.backPasses ?? 0) + 1;
    this.stats.backPassPoints = (this.stats.backPassPoints ?? 0) + pts;
    bump(this.stats.backPassesBy ??= {}, actor);
    this.push({ t: this.time, type: 'backPass', npc: npc.def.id, actor, points: pts, nth: n + 1 });
  }

  // ── T-205 F8 추궁 타임(데이터 on일 때만 적발 결과에 영향) ──────

  /** 추궁 화면 상태(없으면 null) */
  get excuse(): ExcuseView | null {
    const r = this.excuseRun, d = this.content.fun?.excuse;
    if (!r || !d) return null;
    return { npc: r.npc?.def.id ?? null, actor: r.actor, situation: r.situation, askKey: r.askKey, titleKey: d.titleKey, options: r.options, left: Math.max(0, r.left), limit: d.timeLimitSec };
  }

  /** QA 전용: 정답 보기 번호(추궁 중이 아니면 -1). 씬은 쓰지 않는다 */
  excuseAnswerForQa(): number { return this.excuseRun ? this.excuseRun.answer : -1; }

  /** 변명 고르기(보기 번호 또는 변명 id). 추궁 중이 아니면 false */
  chooseExcuse(pick: number | string): boolean {
    const r = this.excuseRun;
    if (!r) return false;
    const i = typeof pick === 'number' ? pick : r.options.findIndex((o) => o.id === pick);
    if (i < 0 || i >= r.options.length) return false;
    this.resolveExcuse(i, false);
    return true;
  }

  private excuseStep(dt: number): void {
    const r = this.excuseRun!;
    r.left -= dt;
    if (r.left <= 1e-9) this.resolveExcuse(-1, true);
  }

  /** 지금 상황(진행 중 미션·구역·소품·단계·자리) */
  private excuseFacts(): import('./fun').ExcuseFacts {
    const ms: string[] = [];
    for (const m of this.missions) {
      if (m === this.activeMission || m.state === 'carry' || (m.startedAt !== null && m.state !== 'done' && m.state !== 'failed' && m.state !== 'locked')) ms.push(m.def.id);
    }
    const t = this.floor.player.tile;
    const zones = this.content.zones.filter((z) => inZone(this.content, z.id, t, null)).map((z) => z.id);
    const lz = zoneAt(this.floor.map, t.x, t.y);
    if (lz && !zones.includes(lz)) zones.push(lz);
    return { missions: ms, zones, carry: this.carryProp(), phase: this.phase, atSeat: this.playerAtSeat };
  }

  /** 발동 조건이면 추궁 시작(판 정지). 반환: 시작함 */
  private maybeExcuse(): boolean {
    const d = this.content.fun?.excuse;
    if (!d) return false;
    const f = this.floor, max = this.content.floor.rules.suspicion.max;
    const th = max * d.triggerRatio - 1e-9;
    if (f.suspicion.value < th) { this.excuseArmed = true; return false; }
    if (!this.excuseArmed || this.excuseUsed >= d.maxPerDay || !d.phases.includes(this.phase)) return false;
    if (this.clockPaused || this.frozenAll || this.qteActive || this.elevatorCeo === 'tell' || this.elevatorCeo === 'qte') return false;
    const sit = matchSituation(d, this.excuseFacts());
    if (!sit) return false;
    // 묻는 상사: 지금 보고 있는 상사(배율 큰 쪽) → 적발 원인 액터 → fallbackActor
    const ok = (a: string | undefined): a is string => !!a && !a.startsWith('background:') && (!d.actors || d.actors.includes(a));
    // T-420(BUG-097): 불금으로 빠진 팀장(전조~퇴장·제거 뒤)은 묻지 않음
    const out = (n: PatrolNpc) => n === this.fri?.n;
    let npc: PatrolNpc | null = null;
    f.npcs.forEach((n, i) => { if (f.seeing[i] && !out(n) && ok(n.def.actorId) && (!npc || n.gazeMultiplier > npc.gazeMultiplier)) npc = n; });
    // T-302(BUG-063): 상사 시선 없이 ① 복귀자 시선으로 문턱에 닿았으면 그 복귀자가 묻는다
    if (!npc && this.lt) f.npcs.forEach((n, i) => { if (!npc && f.seeing[i] && isReturnee(n)) npc = n; });
    // T-420(BUG-097): 배경 인물(탕비실 워커 등) 시선이면 그 인물이 묻는다
    if (!npc) f.npcs.forEach((n, i) => { if (!npc && f.seeing[i] && !out(n) && n.def.actorId?.startsWith('background:')) npc = n; });
    const by = this.caughtBy;
    let asker = npc as PatrolNpc | null;
    if (!asker && ok(by ?? undefined)) asker = f.findNpc((n) => n.def.actorId === by && !out(n)) ?? null;
    if (!asker) asker = f.findNpc((n) => n.def.actorId === d.fallbackActor && !out(n)) ?? null;
    // 불금 날 팀장이 빠져 fallback이 없으면 다른 상사(actors 순), 그래도 없으면 추궁 없이 적발
    if (!asker && this.fri?.n) {
      for (const a of d.actors ?? []) { asker = f.findNpc((n) => n.def.actorId === a && !out(n)) ?? null; if (asker) break; }
      if (!asker) return false;
    }
    // T-420(BUG-097): 기록(이벤트 actor·결과 caughtBy)은 실제로 묻는 인물. 복귀자는 'returnee', 배경 인물은 그 actorId
    const actor = asker ? (asker.def.actorId ?? (isReturnee(asker) ? 'returnee' : d.fallbackActor)) : (ok(by ?? undefined) ? by! : d.fallbackActor);
    // 적발 순간(문턱 1)을 가로챔: 판을 되살리고 이번 스텝의 적발 신호를 지운다
    if (f.outcome === 'caught') {
      f.revive();
      this.floorEvents = this.floorEvents.filter((e) => e.type !== 'caught');
    }
    this.caughtBy = null;
    this.excuseUsed++;
    this.excuseArmed = false;
    this.actionDown = null;
    const seedTag = `${this.seedStr}|${this.excuseUsed}`;
    const options = excuseOptions(d, sit, seedTag);
    const askKey = pickLine(d.askKeys, actor, seedTag, 'ask');
    this.excuseRun = { npc: asker, actor, situation: sit.id, askKey, options, answer: options.findIndex((o) => o.id === sit.answer), left: d.timeLimitSec };
    this.stats.excuse = 1;
    this.push({ t: this.time, type: 'excuse', stage: 'ask', npc: asker?.def.id ?? null, actor, key: askKey });
    if (this.excuseAuto) {
      const a = this.excuseRun.answer;
      this.resolveExcuse(this.excuseAuto === 'correct' ? a : (a === 0 ? 1 : 0), false);
    }
    return true;
  }

  private resolveExcuse(i: number, timeout: boolean): void {
    const r = this.excuseRun, d = this.content.fun?.excuse;
    if (!r || !d) return;
    this.excuseRun = null;
    const sr = this.content.floor.rules.suspicion;
    const npcId = r.npc?.def.id ?? null;
    const seedTag = `${this.seedStr}|${this.excuseUsed}`;
    if (!timeout && i === r.answer) {
      this.stats.excuseOk = 1;
      addSuspicion(this.floor.suspicion, sr, -d.okSuspicionRelief);
      this.push({ t: this.time, type: 'excuse', stage: 'ok', npc: npcId, actor: r.actor, key: pickLine(d.okReplyKeys, r.actor, seedTag, 'ok') });
      return;
    }
    this.stats.excuseWrong = 1;
    const opt = i >= 0 ? r.options[i] : undefined;
    const key = timeout ? (d.timeoutKey ?? pickLine(d.wrongReplyKeys, r.actor, seedTag, 'wrong')) : (opt?.wrongReplyKey ?? pickLine(d.wrongReplyKeys, r.actor, seedTag, 'wrong'));
    const caught = d.wrongOutcome === 'caught' || this.floor.suspicion.value + d.wrongSuspicionAdd >= sr.max - 1e-9;
    this.push({ t: this.time, type: 'excuse', stage: 'wrong', npc: npcId, actor: r.actor, key, ...(timeout ? { timeout: true } : {}), caught });
    if (d.wrongOutcome === 'continue') addSuspicion(this.floor.suspicion, sr, d.wrongSuspicionAdd);
    if (caught) {
      this.floor.suspicion.value = sr.max;
      this.caughtBy = r.actor;
      this.excuseCaught = true;
      this.end('caught');
    }
  }

  // ── F1 버팀 판정(연출·통계 전용, 판정 무관) ──────────────

  /**
   * 상사 시선 구간(seeing false→true→false)마다: 구간 내내 위장(멈춤) + 의심 상승 0이면 '버팀'.
   * 판 RNG·판정 상태를 읽기만 한다(결과 불변). 리액션은 fun.shrug 상한 안에서만 이벤트로 낸다
   */
  private gazeRunStep(s0: number): void {
    const f = this.floor, sus = f.suspicion.value;
    const still = f.playerStill && f.player.mode !== 'talked';
    for (let i = 0; i < f.npcs.length; i++) {
      const npc = f.npcs[i]!;
      const sees = f.seeing[i] === true && npc.gazeMultiplier > 0 && !!npc.def.actorId;
      let r = this.gazeRuns.get(npc);
      if (sees) {
        if (!r) {
          r = { at: this.time, still, gained: sus > s0 + 1e-9, last: sus };
          this.gazeRuns.set(npc, r);
          this.stats.spotted++;
          bump(this.stats.spottedBy, npc.def.actorId!);
        } else {
          if (!still) r.still = false;
          if (sus > r.last + 1e-9) r.gained = true;
          r.last = sus;
        }
      } else if (r) {
        this.gazeRuns.delete(npc);
        this.gazeRunEnd(npc, r);
      }
    }
    if (this.gazeRuns.size > f.npcs.length) for (const n of [...this.gazeRuns.keys()]) if (!f.npcs.includes(n)) this.gazeRuns.delete(n);
  }

  private gazeRunEnd(npc: PatrolNpc, r: { at: number; still: boolean; gained: boolean }): void {
    if (!r.still || r.gained || this.phase === 'ended') return;
    const actor = npc.def.actorId!;
    const d = this.content.fun?.shrug;
    if (this.time - r.at + 1e-9 < (d?.minSeenSec ?? 0)) return;
    this.stats.endured++;
    bump(this.stats.enduredBy, actor);
    if (!d || (d.actors && !d.actors.includes(actor))) return;
    const n = this.shrugBy.get(actor) ?? 0;
    if (n >= d.maxPerActorPerDay || this.shrugTotal >= d.maxPerDay || this.time - this.lastShrugAt < d.cooldownSec) return;
    this.shrugBy.set(actor, n + 1);
    this.shrugTotal++;
    this.lastShrugAt = this.time;
    this.stats.shrugs++;
    this.push({ t: this.time, type: 'shrug', npc: npc.def.id, actor, lineKey: shrugLine(d, actor, this.seedStr, n), sfx: shrugSfxCandidates(d, actor), nth: n + 1 });
  }

  // ── 근무 구간 ─────────────────────────────────────────

  private unlockMissions(): void {
    this.more?.step();
    const chain = this.content.chain, next = chain ? this.missions.find((m) => m.state !== 'done' && m.state !== 'failed') : null;
    if (chain && next?.state !== 'locked') this.chainAt = this.dayTime;
    for (const m of this.missions) {
      if (m.state === 'locked' && (chain ? m === next && this.dayTime >= this.chainAt + chain.gapSec : this.dayTime >= m.def.unlockAtSec)) this.openMission(m);
      // 회의 중 잠김(INT-08 blocksMissions)
      m.blocked = this.missionBlocked(m.def.id);
    }
  }

  private chainAt = 0;
  /** T-446 차례대로 하기: 할 일을 다 끝내고 할당량도 채운 뒤 자리에 앉아 있으면 시계가 빨리 돎(기다림 없음) */
  get chainRushing(): boolean {
    return !!this.content.chain && this.phase === 'day' && this.playerAtSeat && this.floor.playerStill && this.work >= this.content.work.quota
      && this.missions.every((m) => m.state === 'done' || m.state === 'failed');
  }

  /** 미션 열기(시각 도달 또는 T-376 오늘 일정표) */
  private openMission(m: MissionRuntime): void {
    m.state = 'open';
    this.push({ t: this.time, type: 'missionUnlocked', id: m.def.id });
    if (m.def.facilityMission) this.tutorial(`unlock:${m.def.id}`);
    if (!this.firstUnlockSeen) {
      this.firstUnlockSeen = true;
      // 1일차 ③(control-dpad §6-1): 첫 미션이 열리면 패드 안내 + 길 안내 자동(도착까지)
      if (this.floor.tm && !this.seatMission(m)) this.tutorial('useAvailable');
      if (this.content.tutorialIds.includes('tut_pad_move')) this.setGuide(m.def.id, this.missionStartTile(m), Infinity, 'auto');
    }
    if (this.offerTriggerOf(m) === 'unlock') this.maybeOffer(m);
    const cl = this.content.facility?.cleaning;
    if (cl && cl.missionId === m.def.id && this.cleaningUntil === null) {
      this.cleaningUntil = this.time + cl.windowSec;
      this.push({ t: this.time, type: 'facility', stage: 'cleaning' });
    }
  }

  private missionBlocked(id: string, skipMore = false): boolean {
    const m = this.missions.find((x) => x.def.id === id);
    if (!skipMore && m && this.more?.blocks(m)) return true;
    // during_tour(availability while_actor_away): 시작 전에는 그 사람이 순회 중일 때만 칩이 켜짐
    if (m && m.def.availability?.type === 'while_actor_away' && m.startedAt === null && m.state !== 'active' && !this.actorAway(m.def.availability.actorId)) return true;
    // 순회 목적지 locksMissions(회의 중 낮잠): 회의실로 가는 중~회의 끝 전조까지
    for (const lk of this.tourLocks()) if (lk.includes(id)) return true;
    for (const int of this.content.interrupts) {
      const bm = int.effect['blocksMissions'];
      if (!Array.isArray(bm) || !bm.includes(id)) continue;
      const pid = int.effect['patrolId'];
      if (typeof pid === 'string' && this.floor.npcs.some((n) => n.def.patrolId === pid)) return true;
    }
    return false;
  }

  private trackSeat(): void {
    const at = this.playerAtSeat;
    if (this.wasAtSeat && !at) {
      this.leftSeatAt = this.time;
      if (!this.floor.tm && this.pendingMission && this.pendingMission.startedAt === null && this.pendingMission.def.awayFromDesk) this.pendingMission.startedAt = this.time;
      // T-170 공범 제안 시점(control-dpad §4-5): 원정 미션이 열린 뒤 자리에서 처음 일어날 때
      if (this.phase === 'day') for (const m of this.missions) if (m.state === 'open' && !m.blocked && this.offerTriggerOf(m) === 'leave_seat') { this.maybeOffer(m); break; }
    }
    // 자리 도착해 앉음 = 이동 구간 끝(η)
    const still = at && this.floor.player.stoppedAtCenter;
    if (still && !this.wasAtSeatStill) { this.tripEnd(); if (this.leftSeatAt !== null) this.tutorial('seatArrive'); }
    this.wasAtSeatStill = still;
    this.wasAtSeat = at;
  }

  // ── T-462(D-300) 팀장 분노 게이지: 자리를 비우면 차고, 앉으면 식는다. 가득 = 폭발(자리로 끌려옴 + 의심) ──
  /** 0~1 */
  rage = 0;
  /** 오늘 폭발 횟수(표시·측정용) */
  rageBooms = 0;
  /** 폭발 연출이 끝날 때까지 남은 초(0 = 없음) */
  boomLeft = 0;
  private rageWarned = false;
  /** 게이지의 주인: 오늘 돌아다니는 상사(팀장, 없는 날은 선배) */
  get rageBoss(): string { const has = (id: string): boolean => this.floor.npcs.some((n) => n.def.actorId === id); return has('team_lead') ? 'team_lead' : has('senior') ? 'senior' : this.floor.npcs[0]?.def.actorId ?? 'team_lead'; }
  /** 첫날 조작 연습 중: 의심·분노가 한도까지 차지 않고, 할 일이 열려 있는 동안 시계가 멈춤 */
  lesson = false;
  private rageStep(dt: number): void {
    const r = this.content.hideRule?.rage;
    if (!r) return;
    if (this.phase !== 'day') { this.rage = 0; return; } // 정시가 지나면 화낼 일이 아님
    if (this.clockPaused || this.frozenAll) return;
    if (this.playerAtSeat) { this.rage = Math.max(0, this.rage - dt / r.calmSec); if (this.rage < r.warnAt * 0.7) this.rageWarned = false; return; }
    this.rage = Math.min(this.lesson ? 0.8 : 1, this.rage + dt / r.fillSec);
    if (!this.rageWarned && this.rage >= r.warnAt) { this.rageWarned = true; this.push({ t: this.time, type: 'rage', stage: 'warn' }); }
    if (this.rage < 1) return;
    this.rageBooms++; this.boomLeft = r.boomSec;
    this.push({ t: this.time, type: 'rage', stage: 'boom' });
  }
  private boomEnd(): void {
    const r = this.content.hideRule!.rage!;
    this.boomLeft = 0; this.rage = 0; this.rageWarned = false;
    this.backToSeat(this.content.playerSeat);
    this.wasAtSeat = true;
    addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, r.suspicion);
    this.push({ t: this.time, type: 'rage', stage: 'back' });
    if (this.floor.suspicion.value >= this.content.floor.rules.suspicion.max) { this.caughtBy = this.rageBoss; this.end('caught'); }
  }
  /** 하던 일을 접고 그 칸으로(이어하기·폭발 공용). 진행 중이던 할 일은 다시 열림 */
  private backToSeat(tile: Tile): void {
    this.floor.player.teleport(tile);
    this.floor.camera?.snap(this.floor.player.y, this.floor.player.x);
    for (const n of this.floor.npcs) if (n.mode === 'talk' || n.mode === 'tell' || n.mode === 'look') n.interruptLook(this.floor.rngOf(n));
    this.guideState = null; this.trip = null; this.actionDown = null;
    this.resumeMission = null; this.freezeTapAt = -Infinity; this.elevWalk = false; this.lockPaused = false; this.dashOff(); this.floor.autoWalk = false;
    if (this.activeMission) { this.activeMission.state = 'open'; this.activeMission.startedAt = null; delete this.activeMission.run; }
    for (const m of this.missions) if (m.state === 'carry' || m.state === 'active') { m.state = 'open'; m.startedAt = null; delete m.run; }
    this.activity = null; this.activeMission = null; this.pendingMission = null;
  }

  /** T-463 [숨기] 버튼: 가장 가까운 초록 칸으로(이미 그 칸이면 'here') */
  pressHide(): string {
    const here = this.floor.player.tile;
    if (this.activity || this.phase === 'intro' || this.phase === 'ended') return 'ignored';
    if (this.onCoverSpot && this.floor.playerStill) return 'here';
    const best = this.content.coverSpots.map((t) => ({ t, d: t.x === here.x && t.y === here.y ? 0 : this.floor.pathTo(t)?.length ?? 99 })).sort((a, b) => a.d - b.d)[0];
    return best && best.d < 99 ? this.beginMove(best.t, null) : 'unreachable';
  }

  /** D-285 추가 업무: 할당량을 채운 뒤 자리에서 일한 시간만큼 점수(상한 있음, 배율 없음). 할당량이 없는 시험판은 제외 */
  private extraWorkStep(dt: number): void {
    const x = this.content.work.extra;
    if (!x || this.content.protoSeat?.ignoreQuota || this.extraWorkPoints >= x.maxPoints) return;
    this.extraWorkSec += dt;
    if (this.extraWorkSec < x.everySec - 1e-9) return;
    this.extraWorkSec -= x.everySec;
    const pts = Math.min(x.points, x.maxPoints - this.extraWorkPoints);
    this.extraWorkPoints += pts;
    this.points += pts;
    this.push({ t: this.time, type: 'extraWork', points: pts, total: this.extraWorkPoints, done: this.extraWorkPoints >= x.maxPoints });
  }

  private dayAfterStep(dt: number): void {
    const c = this.content;
    // 업무 게이지
    if (this.seatedWorking) {
      if (this.work >= c.work.quota) this.extraWorkStep(dt);
      this.work = Math.min(c.work.max, this.work + c.work.fillPerSec * dt);
      if (!this.seatedWorkSeen && this.dayTime > 1) { this.seatedWorkSeen = true; this.tutorial('firstSeatedWork'); }
    }
    const p = this.floor.player;
    // 미션 행동 진행
    // BUG-033: 막힌 방향으로 누른 채 있다가 길이 열려 실제로 움직이기 시작하면 그때 이탈(안전 자세로 걷는 경우 0)
    if (this.activity && this.activeMission && p.mode === 'moving' && this.restroomPadExit()) this.restroomPadLeave();
    if (this.activity && this.activeMission) {
      if (p.mode !== 'talked') {
        const fx = emptyEffects();
        const st = this.activity.tick(dt, this.activityCtx(), fx);
        this.applyEffects(fx);
        this.resolveActivity(st);
      }
    } else if (p.stoppedAtCenter && !(this.floor.tm && p.paused)) {
      // T-170(control-dpad §4-3): 사용 칸 1칸 보정 도착 → 시작. 그 밖에는 '멈추면 자동'(화장실 칸)만. 위험한 행동은 버튼(pressAction)
      const here = p.tile;
      const pend = this.pendingMission;
      if (pend && this.matchesSpot(pend, here) && pend.state === 'open' && !pend.blocked) this.startActivity(pend);
      else {
        if (pend) { this.pendingMission = null; if (this.floor.tm && pend.revealed && pend.state === 'open' && !pend.blocked) { this.beginMove(this.missionStartTile(pend), pend); return; } }
        const auto = this.controls.autoStartOnStop.includes('restroom_stall');
        const cand = auto ? this.missions.find((m) => m.state === 'open' && !m.blocked && !this.seatMission(m) && this.startByOf(m) === 'auto_on_stop' && this.matchesSpot(m, here)) : undefined;
        if (cand) this.startActivity(cand);
      }
    }
    // 들고 돌아오기 → 자리 도착하면 완료
    for (const m of this.missions) {
      if (m.state === 'carry' && this.playerAtSeat && this.floor.playerStill) this.completeMission(m);
    }
    // 변형 조건 기록(T-144·T-145): 시작 후 의심 증가·시선 시간(액터별 = 화면 안 콘)·밟은 엄폐 칸
    const pt = this.floor.player.tile;
    const onCover = this.coverSet.has(pt.y * this.floor.map.width + pt.x);
    for (const m of this.missions) {
      if (m.startedAt === null || m.state === 'done' || m.state === 'failed' || m.state === 'locked') continue;
      if (!m.run) { this.ensureRun(m); continue; }
      if (this.floor.gazeNow > 0) m.run.seenSec += dt;
      this.floor.npcs.forEach((n, i) => {
        const a = n.def.actorId;
        if (a && n.coneActive && this.floor.isOnScreen(n) && seesPlayer(this.floor, n)) m.run!.seenSecBy[a] = (m.run!.seenSecBy[a] ?? 0) + dt;
        void i;
      });
      if (onCover) m.run.cover.add(pt.y * this.floor.map.width + pt.x);
    }
    // 원격 출력 진행 + 쟁반 노출(다 나온 종이가 trayExposeSec 넘게 있는데 지정 인물이 반경 안이면 들킴)
    for (const m of this.missions) {
      const j = m.job;
      if (!j || m.state === 'done' || m.state === 'failed') continue;
      const wasDone = j.done;
      j.step(dt, this.time);
      if (!wasDone && j.done) this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'printDone' });
      const p = m.def.params;
      if (j.doneAt !== null && !j.grabbed && !this.lt?.pausesMissions && this.time - j.doneAt > (typeof p['trayExposeSec'] === 'number' ? p['trayExposeSec'] as number : 6)) {
        const by = Array.isArray(p['trayExposedBy']) ? (p['trayExposedBy'] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
        const r = typeof p['trayExposedRadiusTiles'] === 'number' ? p['trayExposedRadiusTiles'] as number : 2;
        const sp = m.def.spot;
        const near = this.floor.npcs.some((n) => !!n.def.actorId && by.includes(n.def.actorId) && Math.hypot(n.x - (sp.x + 0.5), n.y - (sp.y + 0.5)) <= r);
        if (near) {
          this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'trayExposed' });
          const pen = typeof p['trayExposedPenalty'] === 'number' ? p['trayExposedPenalty'] as number : m.def.failPenalty;
          if (this.activeMission === m) { this.activity = null; this.activeMission = null; }
          m.state = 'failed';
          if (this.pendingMission === m) this.pendingMission = null;
          if (pen > 0) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, pen);
          this.push({ t: this.time, type: 'missionFail', id: m.def.id, reason: 'fail' });
        }
      }
    }
    // 제한 시간(T-302: 숨기 중 실패 판정 없음)
    for (const m of this.missions) {
      if (this.lt?.pausesMissions) break;
      if ((m.state === 'active' || m.state === 'carry' || (m.state === 'open' && (m === this.pendingMission || !!m.job || this.earlyExited.has(m.def.id)))) && m.startedAt !== null
        && !this.content.hideRule && this.time - m.startedAt > m.def.timeLimitSec) this.failMission(m, 'timeout');
    }
  }

  private matchesSpot(m: MissionRuntime, t: Tile): boolean {
    const atSeat = m.def.startsAt === 'chip_tap_at_seat' || (m.def.mechanic === 'remote_start_fetch' && !m.job);
    const s = atSeat ? this.content.playerSeat : m.def.spot;
    const cl = this.content.facility?.cleaning;
    if (cl?.detourStall && cl.missionId === m.def.id && cl.detourStall.x === t.x && cl.detourStall.y === t.y) return true;
    return s.x === t.x && s.y === t.y;
  }

  private activityCtx(): { seen: boolean; elapsed: number } {
    return { seen: this.floor.gazeNow > 0, elapsed: this.activeMission?.startedAt !== null && this.activeMission ? this.time - (this.activeMission.startedAt ?? this.time) : 0 };
  }

  private startActivity(m: MissionRuntime): void {
    // zone_only: 드러나기 전 장소를 직접 톡해 도착해도 정상 시작(찾은 것으로 침)
    if (m.def.zoneEntry && !m.revealed) { m.revealed = true; this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'revealed' }); }
    this.floor.player.halt();
    // T-170: 칩이 목적지를 정하지 않으므로, 원정 미션 제한 시간은 자리를 뜬 순간부터(옛 tapMission과 같은 기준)
    if (m.startedAt === null) m.startedAt = m.def.awayFromDesk && !this.playerAtSeat ? (this.leftSeatAt ?? this.time) : this.time;
    m.state = 'active';
    if (this.guideState && (this.guideState.id === m.def.id)) this.guideOff('arrive');
    this.tripEnd();
    this.activeMission = m;
    this.pendingMission = null;
    this.activity = this.makeActivity(m);
    this.ensureRun(m);
    this.push({ t: this.time, type: 'missionStart', id: m.def.id });
    if (this.commitRule(m) === 'activity_start') this.commitMission(m);
    this.tutorial(`start:${m.def.id}`);
    if (this.offerTriggerOf(m) === 'start_activity') this.maybeOffer(m);
    if (m.def.mechanic === 'trip_safe_zone') this.fireTrigger('restroom_inside_rest_start');
  }

  /** 미션 행동 생성. 공범 합류 미션이면 accompliceEffect(커피 cupsRequired 덮어쓰기, 간식 한 입 수 배율) 적용 */
  private makeActivity(m: MissionRuntime): ReturnType<typeof createActivity> {
    if (m.def.mechanic === 'remote_start_fetch' && m.job) return createGrabActivity(m.job, m.def.params);
    const fx = m === this.joinedMission ? m.def.accompliceEffect : undefined;
    const p0 = this.giftCoffee || (this.content.growth && !this.firstPerkUsed) ? this.giftMissionParams(m, m.def.params) : m.def.params;
    if (!fx) return createActivity(m.def.mechanic, p0);
    const params = fx.cupsRequired !== undefined ? { ...p0, cupsRequired: fx.cupsRequired } : p0;
    return createActivity(m.def.mechanic, params, fx.bitesRequiredMultiplier !== undefined ? { snackBiteMul: fx.bitesRequiredMultiplier } : {});
  }

  /** 공범 제안 기준 '미션 확정' 시점(npcs.accomplice.offer.missionCommit) */
  private commitRule(m: MissionRuntime): 'activity_start' | 'first_input' {
    const mc = this.content.accomplice?.missionCommit;
    if (!mc) return 'activity_start';
    return m.def.awayFromDesk ? mc.awayFromDesk : mc.atDesk;
  }

  /** 미션 확정: 이 미션에 걸린 제안은 끝(endsAtMissionCommit — forced 포함, 일반은 offerSec와 먼저 오는 쪽) */
  private commitMission(m: MissionRuntime): void {
    if (this.committed.has(m.def.id)) return;
    this.committed.add(m.def.id);
    if (this.offer && this.offer.missionId === m.def.id && this.content.accomplice?.endsAtMissionCommit) {
      this.push({ t: this.time, type: 'offerEnd', missionId: m.def.id, accepted: false });
      this.offer = null;
    }
  }

  private applyEffects(fx: ActivityEffects): void {
    const NOISE = ['snackNoise', 'coffeeOverflow', 'cafeMiss'];
    if ((fx.noise || (fx.event && NOISE.includes(fx.event))) && this.activeMission?.run) this.activeMission.run.noise++;
    if (fx.event && this.activeMission && ['printPause', 'printResume', 'printGrab', 'cupReady', 'cupPicked', 'cafeMiss', 'parcelPicked', 'snackNoise', 'coffeeOverflow'].includes(fx.event)) {
      this.push({ t: this.time, type: 'missionStage', id: this.activeMission.def.id, stage: fx.event });
    }
    if (fx.suspicion !== 0) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, fx.suspicion);
    if (fx.points !== 0) this.addPoints(fx.points);
    if (fx.toastKey) this.push({ t: this.time, type: 'toast', key: fx.toastKey });
    if (fx.noise) {
      const p = this.floor.player.pos;
      for (const n of this.floor.npcs) {
        if (n.def.seated && fx.noise.radius > 0 && Math.hypot(n.x - p.x, n.y - p.y) <= fx.noise.radius) n.shortenIdle(fx.noise.idleTo);
      }
    }
  }

  private resolveActivity(st: 'running' | 'success' | 'fail'): void {
    const m = this.activeMission;
    if (!m || st === 'running') return;
    this.activity = null;
    this.activeMission = null;
    if (st === 'fail') { this.failMission(m, 'fail'); return; }
    if (m.def.mechanic === 'remote_start_fetch' && !m.job) {
      // 자리에서 출력 시작 → 프린터로(출력은 걷는 동안에도 진행)
      const p = m.def.params;
      m.job = new PrintJob(Math.max(1, Math.round(typeof p['pagesRequired'] === 'number' ? p['pagesRequired'] as number : 4)), typeof p['secPerPage'] === 'number' ? p['secPerPage'] as number : 0.7);
      m.state = 'open';
      this.push({ t: this.time, type: 'missionStage', id: m.def.id, stage: 'printStart' });
      // T-170: 프린터로 자동 이동 폐지 → 길 안내(집기는 프린터에서 행동 버튼)
      this.setGuide(m.def.id, this.missionTarget(m), this.controls.guideSec, 'auto');
      return;
    }
    this.push({ t: this.time, type: 'missionSuccess', id: m.def.id });
    if (m.def.completeAt === 'return_to_seat') {
      m.state = 'carry';
      // 1일차 ⑦: 들고 돌아갈 때 '멈추면 앉아요' + 자리로 길 안내 자동
      if (this.content.tutorialIds.includes('tut_sit')) { this.setGuide(`carry:${m.def.id}`, this.content.playerSeat, Infinity, 'auto'); }
    } else this.completeMission(m);
  }

  private completeMission(m: MissionRuntime): void {
    // 변형 조건(T-144): 충족한 변형의 rewardMul을 곱하고, onFail 'fail' 조건을 놓치면 실패 처리
    let modMul = 1;
    let bonus: string[] = [];
    if (m.def.modifiers && m.def.modifiers.length > 0) {
      const r = evaluateMissionConditions(m.def, {
        elapsedSec: m.startedAt !== null ? this.time - m.startedAt : 0,
        suspicionGain: Math.max(0, this.floor.suspicion.value - (m.run?.susAtStart ?? this.floor.suspicion.value)),
        seenSec: m.run?.seenSec ?? 0,
        timeLimitSec: m.def.timeLimitSec,
        seenSecBy: m.run?.seenSecBy ?? {},
        noiseCount: m.run?.noise ?? 0,
        coverTilesVisited: m.run?.cover.size ?? 0,
        closeCalls: m.run?.closeCalls ?? 0,
        startState: { tlAway: m.run?.tlAway ?? false },
        completedAtClock: this.clockMin,
      });
      if (r.fail) { this.failMission(m, 'fail'); return; }
      modMul = r.rewardMul;
      bonus = r.met;
    }
    m.state = 'done';
    this.stats.missionsDone++;
    bump(this.stats.missionDoneBy, m.def.id);
    const mul = (m === this.joinedMission ? (this.content.accomplice?.rewardMultiplier ?? 1) : 1) * modMul;
    if (!this.more?.onDone(m.def.id, m.def.reward.slackPoints)) this.addPoints(m.def.reward.slackPoints * mul);
    if (m.def.reward.snackStock) this.snackStock = Math.min(this.content.scoring.snackStockMax, this.snackStock + m.def.reward.snackStock);
    // 창가: 성공 시 의심 감소 / 카페: 쿠폰 도장(결정적, 성공 1회 = 1)
    if (m.def.reward.suspicionRelief) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, -m.def.reward.suspicionRelief);
    if (m.def.reward.couponStamp) { this.couponStamps += m.def.reward.couponStamp; this.push({ t: this.time, type: 'couponStamp', total: this.couponStamps }); }
    this.push(bonus.length > 0
      ? { t: this.time, type: 'missionDone', id: m.def.id, points: m.def.reward.slackPoints * mul, bonus }
      : { t: this.time, type: 'missionDone', id: m.def.id, points: m.def.reward.slackPoints * mul });
    // T-205 F6: 미션 완료 신호 뒤에 콤보(토스트가 완료 토스트를 잇도록)
    if (this.content.fun?.combo) this.comboOnDone(m, m.def.reward.slackPoints * mul);
    if (m === this.joinedMission) this.dismissAccomplice();
  }

  private failMission(m: MissionRuntime, reason: 'fail' | 'timeout'): void {
    this.more?.onFail(m.def.id);
    if (this.activeMission === m) { this.activity = null; this.activeMission = null; }
    if (this.pendingMission === m) this.pendingMission = null;
    m.state = 'failed';
    this.stats.missionsFailed++;
    this.comboDirty.delete(m);
    if (this.content.fun?.combo?.breakOnMissionFail) this.comboBreak();
    if (m === this.joinedMission) this.dismissAccomplice();
    if (this.offer?.missionId === m.def.id) this.offer = null;
    const pen = reason === 'fail' ? m.def.failPenalty : m.def.timeoutPenalty;
    if (pen > 0) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, pen);
    this.push({ t: this.time, type: 'missionFail', id: m.def.id, reason });
  }

  // ── 퇴근 ─────────────────────────────────────────────

  private leaveAfterStep(dt: number): void {
    const c = this.content, L = c.leave;
    const p = this.floor.player;
    if (this.clockMin >= c.clock.overtimeAtMin && this.leaveStage !== 'elevator') { this.end('overtime'); return; }
    switch (this.leaveStage) {
      case 'pack':
        if (this.playerAtSeat && this.floor.playerStill && p.mode !== 'talked' && !this.packPaused) {
          this.packProgress += dt;
          if (this.packProgress >= L.packSec) { this.setLeaveStage('walk'); this.autoLeaveGuide(); }
        }
        break;
      case 'walk': {
        const t = p.tile, g = L.gate.spot;
        // T-170: 게이트 사용 칸에서 멈추거나 게이트 쪽으로 밀면(범프 = 멈춤) 게이트 단계
        if (p.stoppedAtCenter && t.x === g.x && t.y === g.y) { this.setLeaveStage('gate'); this.gateTime = 0; this.tutorial('gateStart'); this.tripEnd(); }
        break;
      }
      case 'gate': {
        const t = p.tile, g = L.gate.spot;
        if (t.x !== g.x || t.y !== g.y) { this.setLeaveStage('walk'); break; }
        if (this.gateHeldByTalk()) break; // D-107: 말걸기 중 막대 정지(탭은 맞장구로 가므로 시도 소모 없음)
        this.gateTime += dt;
        const ph = (this.gateTime / L.gate.markerCycleSec) % 1;
        this.gateMarker = ph < 0.5 ? ph * 2 : 2 - ph * 2;
        break;
      }
      case 'lobby': {
        const t = p.tile;
        if (zoneAt(this.floor.map, t.x, t.y) === c.floor.level.exitZone && p.mode !== 'moving') {
          this.setLeaveStage('elevator');
          const er = c.fun?.elevatorRush;
          if (er && this.rushDepartAt !== null) {
            // T-228 §3: 출발 시각 안이면 0.8초 뒤 탑승, 놓치면 다음 엘리베이터(3.5초) + 팀장 동승 연출(로비 = 안전)
            this.rushMissed = this.time > this.rushDepartAt + 1e-9;
            this.rushWait = 0; this.rushLeadStage = 0;
            this.elevatorLeft = this.rushMissed ? er.missedWaitSec : er.caughtWaitSec;
            this.push({ t: this.time, type: 'rush', stage: this.rushMissed ? 'missed' : 'caught' });
            if (this.rushMissed && er.missedSuspicion > 0) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, er.missedSuspicion);
          } else {
            const [a, b] = L.elevatorWaitSecRange;
            this.elevatorLeft = a === b ? a : this.floor.rngFor('elevator').range(a, b);
          }
          // T-302 ⑥ 엘리베이터 안의 상사(놓침 판정 뒤 = 탑승률 불변, INT-11 날 생략). 꺼진 날 lt = null
          if (this.lt) this.elevatorLeft = this.lt.onElevator(!!er && this.rushDepartAt !== null && this.rushMissed, this.elevatorLeft, !!c.ceoElevator);
          this.elevatorBoarding = er && this.rushDepartAt !== null ? (this.rushMissed ? 'missed' : 'caught') : 'plain';
        }
        break;
      }
      case 'elevator':
        if (this.content.ceoElevator && this.elevatorCeo === 'none') {
          // D-160 준비: 늦게 통과한 판은 INT-11 생략(데이터 키 없으면 기존 동작)
          const lim = this.content.ceoElevator.skipIfGatePassedAtOrAfterMin;
          if (lim !== undefined && this.gatePassedClockMin !== null && this.gatePassedClockMin >= lim) this.elevatorCeo = 'done';
          else this.startElevatorCeo();
        }
        if (this.elevatorCeo === 'tell' || this.elevatorCeo === 'qte') break; // 대표님 인사가 끝날 때까지 엘리베이터 대기
        this.elevatorLeft -= dt;
        const er2 = c.fun?.elevatorRush;
        if (er2 && this.rushMissed) {
          this.rushWait += dt;
          if (this.rushLeadStage === 0 && this.rushWait >= er2.leadArrivesAtSec - er2.leadTellSec) { this.rushLeadStage = 1; this.push({ t: this.time, type: 'rush', stage: 'leadTell' }); }
          if (this.rushLeadStage === 1 && this.rushWait >= er2.leadArrivesAtSec) { this.rushLeadStage = 2; this.push({ t: this.time, type: 'rush', stage: 'lead' }); }
        }
        if (this.elevatorLeft <= 0) {
          this.addPoints(L.reward);
          if (this.clockMin < c.clock.earlyLeaveBeforeMin && !(er2?.noEarlyLeaveBonus && this.rushMissed)) { this.addPoints(L.earlyLeaveBonusPoints); this.push({ t: this.time, type: 'toast', key: 'event.leave.early_bonus' }); }
          // T-199 F3: 슬쩍 퇴근 성공 = '칼같은 퇴근' 보너스(기준 시각 이전 1분당, 상한)
          const sd = c.fun?.sneakLeave;
          if (sd && this.sneakStartClock !== null) {
            const pts = sneakBonus(sd, this.clockMin);
            if (pts > 0) {
              this.addPoints(pts);
              this.sneakBonusGot = pts;
              this.stats.sneakBonus = pts;
              this.push({ t: this.time, type: 'sneak', stage: 'bonus', points: pts });
              if (sd.bonusToastKey) this.push({ t: this.time, type: 'toast', key: sd.bonusToastKey });
            }
          }
          this.setLeaveStage('done');
          this.end('leave');
        }
        break;
      case 'done':
        break;
    }
  }

  private setLeaveStage(s: LeaveStage): void {
    this.leaveStage = s;
    this.push({ t: this.time, type: 'leaveStage', stage: s });
  }

  /** 게이트 막대 창(배율 반영) */
  get gateWindow(): number {
    const g = this.content.leave.gate;
    const w = Math.min(1, g.windowRatio * (this.gateAttempts < g.firstTryAttempts ? g.firstTryWindowScale : 1));
    // T-288 ② 돌파 대가: 다음 시도 1회만 초록 칸 배율
    return this.lt && this.lt.gateWindowMul !== 1 ? w * this.lt.gateWindowMul : w;
  }

  private gateTap(): void {
    const g = this.content.leave.gate;
    const hit = Math.abs(this.gateMarker - (g.windowCenter ?? 0.5)) <= this.gateWindow / 2;
    this.gateAttempts++;
    this.lt?.onGateAttempt(hit);
    if (hit) {
      this.gateOpen = true;
      this.gatePassedClockMin = this.clockMin;
      this.push({ t: this.time, type: 'gate', result: 'pass' });
      this.setLeaveStage('lobby');
      this.floor.autoWalk = true;
      this.floor.moveTo(this.content.leave.exitSpot);
      return;
    }
    this.push({ t: this.time, type: 'gate', result: 'fail' });
    this.stats.gateFails++;
    addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, g.beepSuspicion);
    if (g.beepAttractsGuardLook) {
      const guard = this.floor.findNpc((n) => n.def.actorId === g.guardActorId);
      if (guard) {
        const p = this.floor.player.pos;
        guard.forceLook(Math.atan2(p.y - guard.y, p.x - guard.x), this.floor.rngOf(guard), { tellSec: guard.def.tellSec, lookSec: guard.def.lookSec });
      }
    }
    if (this.gateAttempts >= g.maxAttempts) this.end('overtime');
    this.gateTime = 0;
  }

  // ── 방해 이벤트 ───────────────────────────────────────

  private runScheduledInterrupts(): void {
    for (const int of this.content.interrupts) {
      if (int.phase !== 'day' || int.atSec <= 0) continue;
      if (this.intState.has(int.id)) continue;
      if (this.dayTime < int.atSec) continue;
      // H7 반대 방향(T-136 ④): 대표님이 층에 있는 동안(전조~퇴장 디스폰) 본부장 등장은 디스폰 뒤로 미룸
      if (this.content.h7?.directorStartWaitsWhileCeoOnFloor && this.ceoPresent && this.interruptSpawns(int, 'director')) continue;
      this.startInterrupt(int);
    }
  }

  /** 대표님 순시 NPC가 층에 있음(전조 시작 ~ 퇴장 디스폰) */
  private get ceoPresent(): boolean {
    return !!this.ceoNpc && this.floor.npcs.includes(this.ceoNpc);
  }

  /** 이 방해가 등장시키는 순찰의 액터 중 actorId가 있는가 */
  private interruptSpawns(int: DayInterruptDef, actorId: string): boolean {
    const e = int.effect;
    const ids: string[] = [];
    for (const k of ['patrolId', 'leaveVariant']) if (typeof e[k] === 'string') ids.push(e[k] as string);
    for (const k of ['patrolVariants', 'patrolIds']) if (Array.isArray(e[k])) for (const x of e[k] as unknown[]) if (typeof x === 'string') ids.push(x);
    return ids.some((id) => this.content.patrols[id]?.actorId === actorId);
  }

  /** 하루 계획의 trigger 이름(예: restroom_inside_rest_start)으로 시작하는 방해 */
  private fireTrigger(name: string): void {
    for (const int of this.content.interrupts) {
      if (int.phase === (this.phase === 'leave' ? 'leave' : 'day') && int.trigger === name && !this.intState.has(int.id)) this.startInterrupt(int);
    }
  }

  private noteInterrupt(id: string): void {
    const st = this.intState.get(id) ?? { started: this.time, count: 0, lastAt: -Infinity };
    st.count++;
    st.lastAt = this.time;
    this.intState.set(id, st);
  }

  private noteTalk(id: string): void {
    const st = this.talkState.get(id) ?? { count: 0, lastAt: -Infinity };
    st.count++;
    st.lastAt = this.time;
    this.talkState.set(id, st);
  }

  /** 오늘 말걸기 성립 횟수(QA·표시용) */
  talkCount(interruptId: string): number { return this.talkState.get(interruptId)?.count ?? 0; }

  /** BUG-019(T-164): 같은 사람이 이미 층을 걷고 있어 미룬 방해(그 사람이 퇴장하면 같은 단계 안에서 시작) */
  private deferredInts: DayInterruptDef[] = [];

  /** 이 방해가 새로 등장시키는(addNpc) 사람이 이미 층에서 걷는 중인가 — 같은 인물(인사팀 등)이 두 곳에 동시에 나오지 않게 */
  private spawnActorBusy(int: DayInterruptDef): boolean {
    if (!['walker', 'walker_talk', 'countdown'].includes(int.category)) return false;
    const e = int.effect;
    const ids: string[] = [];
    for (const k of ['patrolId', 'leaveVariant']) if (typeof e[k] === 'string') ids.push(e[k] as string);
    for (const k of ['patrolVariants']) if (Array.isArray(e[k])) for (const x of e[k] as unknown[]) if (typeof x === 'string') ids.push(x);
    const actors = new Set(ids.map((id) => this.content.patrols[id]?.actorId).filter((a): a is string => !!a));
    return this.floor.npcs.some((n) => !!n.def.actorId && actors.has(n.def.actorId) && !n.def.seated && !n.ended);
  }

  private deferredStep(): void {
    if (this.deferredInts.length === 0) return;
    const ph = this.phase;
    this.deferredInts = this.deferredInts.filter((int) => int.phase === ph);
    for (const int of this.deferredInts.slice()) {
      if (this.spawnActorBusy(int)) continue;
      this.deferredInts.splice(this.deferredInts.indexOf(int), 1);
      this.startInterrupt(int);
    }
  }

  private startInterrupt(int: DayInterruptDef): void {
    // T-418 P3: 팀장이 불금으로 빠진 뒤(전조~퇴장) 팀장이 나오는 퇴근 방해는 건너뜀(friSkipInt)
    if (this.fri?.n && int.phase === 'leave' && this.interruptSpawns(int, 'team_lead')) { this.fri.skip++; return; }
    const pat = this.content.patrols;
    const e = int.effect;
    let started = true;
    if (this.spawnActorBusy(int)) {
      // 같은 사람이 아직 다른 순찰 중 → 퇴장 뒤로 미룸(intState는 그때 기록). 단계가 바뀌면 버림
      if (!this.deferredInts.includes(int)) this.deferredInts.push(int);
      if (!this.intState.has(int.id)) this.intState.set(int.id, { started: this.time, count: 0, lastAt: -Infinity });
      return;
    }
    switch (int.category) {
      case 'walker':
      case 'walker_talk': {
        const variants = Array.isArray(e['patrolVariants']) ? e['patrolVariants'] as string[] : [];
        const id = int.phase === 'leave' && typeof e['leaveVariant'] === 'string' ? e['leaveVariant'] as string
          : typeof e['patrolId'] === 'string' ? e['patrolId'] as string : this.floor.rngFor('patrolVariant').pick(variants);
        const def = id ? pat[id] : undefined;
        if (def) this.floor.addNpc(def); else started = false;
        break;
      }
      case 'walker_opportunity': {
        const id = e['patrolId'];
        const def = typeof id === 'string' ? pat[id] : undefined;
        const actor = def?.actorId;
        const cur = actor ? this.floor.findNpc((n) => n.def.actorId === actor && !!n.def.seated) : undefined;
        if (def && cur) {
          let d = def;
          if (int.phase === 'leave' && typeof e['leaveStartsAt'] === 'string') d = sliceFromStop(def, e['leaveStartsAt'] as string, numOr(e['leaveStopWaitSec'], numOr(e['letoutTellSec'], 1)));
          this.floor.replaceNpc(cur, d);
        } else started = false;
        break;
      }
      case 'countdown': {
        const id = e['patrolId'];
        const def = typeof id === 'string' ? pat[id] : undefined;
        if (!def) { started = false; break; }
        this.floor.addNpc(def);
        this.hrChecked = false;
        this.hrCountdown = Math.max(numOr(e['countdownMinSec'], 0), etaToStop(def, 'stop_inspect', this.floor));
        break;
      }
      case 'block': {
        const ids = Array.isArray(e['patrolIds']) ? e['patrolIds'] as string[] : [];
        let any = false;
        for (const id of ids) {
          let def = pat[id];
          if (!def) continue;
          if (int.phase === 'leave' && e['leavePrePositioned']) def = sliceFromStop(def, numStr(e['leaveStartsAt']) || 'stop_gossip', numOr(e['leaveBlockSec'], def.waypoints[1]?.waitSec ?? 4), true);
          // BUG-055: 근무 INT-04 수다 순찰(같은 액터·같은 순찰)이 아직 걷는 중이면 그 사람을 교체.
          // 같은 사람이 다른 일(보고 달리기 등) 중이면 이 사람은 수다에서 빠짐(같은 사람 두 명 방지)
          const cur = this.floor.findNpc((n) => n.def.actorId === def!.actorId && (!!n.def.seated || n.def.patrolId === SNITCH_FRIEND_PATROL))
            ?? this.floor.findNpc((n) => n.def.actorId === def!.actorId && n.def.patrolId === def!.patrolId);
          if (!cur && def.actorId && this.floor.findNpc((n) => n.def.actorId === def!.actorId)) continue;
          // T-282: 친구 고자질 동료가 자리를 비운 중이면 수다 길막에 끼지 않음(두 명 생김·순간이동 방지)
          if (cur && cur.def.patrolId === SNITCH_FRIEND_PATROL) { const w = cur.def.waypoints[0]!, t = tileOf(cur.pos); if (t.x !== w.x || t.y !== w.y) continue; }
          if (cur) this.floor.replaceNpc(cur, def); else this.floor.addNpc(def);
          any = true;
        }
        started = any;
        break;
      }
      case 'report_run': {
        const id = e['patrolId'];
        let def = typeof id === 'string' ? pat[id] : undefined;
        const cur = this.seatSnitch();
        // T-282 친구 고자질 동료가 자리 밖에서 발견했으면 그 자리에서 출발(순간이동 없음). 보고 뒤에는 기본 자리 동료(thenPatrol)
        if (def && cur && cur.def.patrolId === SNITCH_FRIEND_PATROL) { const t = tileOf(cur.pos); def = { ...def, waypoints: [{ x: t.x, y: t.y, waitSec: 0 }, ...def.waypoints.slice(1)] }; }
        if (def && cur) { this.floor.replaceNpc(cur, def); this.reportActive = true; this.reportWait = 0; this.reportCancelled = false; this.push({ t: this.time, type: 'report', result: 'start' }); }
        else started = false;
        break;
      }
      case 'talk_stop':
        started = false; // 근접형: 말걸기 훅이 처리(talkAllowed)
        break;
      default:
        // freeze(INT-09)·qte(INT-11)·assist(INT-12)는 일정 시각 방해가 아니라 전용 런타임이 처리(ceoPreStep·startElevatorCeo·maybeOffer)
        started = false;
    }
    if (!this.intState.has(int.id)) this.intState.set(int.id, { started: this.time, count: 0, lastAt: -Infinity });
    if (started) {
      this.noteInterrupt(int.id);
      const ev: DayEvent = int.tell.textKey ? { t: this.time, type: 'interrupt', id: int.id, textKey: int.tell.textKey } : { t: this.time, type: 'interrupt', id: int.id };
      this.push(ev);
      this.tutorial(`int:${int.id}`);
      this.scriptHint('interrupt_hint', int.id);
    }
  }

  private afterInterrupts(dt: number): void {
    const p = this.floor.player;
    // 인사팀 근태 점검(INT-05): 점검 지점 도착 시 자리에 없으면 가산
    if (this.hrCountdown !== null) {
      this.hrCountdown = Math.max(0, this.hrCountdown - dt);
      const hr = this.floor.findNpc((n) => n.def.patrolId === 'p_hr_attendance');
      if (!hr) this.hrCountdown = null;
      else if (!this.hrChecked && hr.stopId === 'stop_inspect' && hr.mode !== 'walk' && hr.mode !== 'spawn') {
        this.hrChecked = true;
        this.hrCountdown = null;
        const int = this.content.interrupts.find((i) => i.category === 'countdown');
        if (!this.playerAtSeat && int) {
          addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, numOr(int.effect['absentSuspicion'], 0));
          this.push({ t: this.time, type: 'hrAbsent' });
          this.caughtBy = this.floor.suspicion.value >= 1 ? 'hr_inspector' : this.caughtBy;
        }
      }
    }
    // 정의로운 동료 발견 → 보고 달리기(INT-03)
    const rep = this.content.interrupts.find((i) => i.category === 'report_run' && i.phase === (this.phase === 'leave' ? 'leave' : 'day'));
    if (rep && !this.reportActive) {
      const st = this.intState.get(rep.id);
      const snitch = this.seatSnitch();
      const actor = this.content.actors['snitch'];
      const states = actor?.spot?.triggerStates ?? [];
      const posture = this.posture;
      const trig = (posture === 'activity' && states.includes('activity')) || (this.carryingBag && states.includes('leaving_with_bag'));
      const sees = snitch && snitch.coneActive && this.floor.isOnScreen(snitch) && seesPlayer(this.floor, snitch) && !this.lt?.blocksSnitch;
      const td = this.content.fun?.tattle;
      if (td && this.tattleTell !== null) {
        // T-228 §1 전조(벌떡 일어남 + '!' + 경로 표시) 뒤 출발. 동료가 사라지면 취소
        this.tattleTell -= dt;
        if (!snitch) this.tattleTell = null;
        else if (this.tattleTell <= 1e-9) { this.tattleTell = null; this.tattleLastAt = this.time; this.startInterrupt(rep); if (this.reportActive) this.push({ t: this.time, type: 'tattle', stage: 'run', npc: snitch.def.id }); }
      } else {
        const maxN = td ? (td.maxPerDayByRank[this.content.rankId] ?? rep.maxPerDay) : rep.maxPerDay;
        const okMore = !st || st.count < maxN;
        const okTd = !td || (this.time - this.tattleLastAt >= td.cooldownSec && this.tattleRunLong(rep));
        if (sees && trig && okMore && okTd) {
          this.snitchDwell += dt;
          if (this.snitchDwell >= (actor?.spot?.dwellSec ?? 0.4)) {
            this.snitchDwell = 0;
            if (td) { this.tattleTell = td.tellSec; this.push({ t: this.time, type: 'tattle', stage: 'tell', npc: snitch!.def.id }); }
            else this.startInterrupt(rep);
          }
        } else this.snitchDwell = 0;
      }
    }
    if (this.reportActive && rep) {
      const run = this.floor.findNpc((n) => n.def.patrolId === numStr(rep.effect['patrolId']));
      if (!run) { this.reportActive = false; return; }
      // 몸으로 막기: 간식이 있으면 옆에 서서 나눠 주기
      if (!this.reportCancelled && run.mode === 'walk' && this.snackStock > 0 && Math.hypot(run.x - p.x, run.y - p.y) <= 1.1) {
        this.snackStock--;
        this.reportCancelled = true;
        this.push({ t: this.time, type: 'report', result: 'blocked' });
        this.push({ t: this.time, type: 'toast', key: 'npc.snitch.snack_thanks' });
      }
      // T-228 §1 맨몸 가로막기: 간식이 없어도 옆에 holdSec 붙어 있으면 '잠깐만요!'로 무마
      const ic = this.content.fun?.tattle?.intercept;
      if (ic && !this.reportCancelled && run.mode === 'walk' && this.snackStock <= 0) {
        if (Math.hypot(run.x - p.x, run.y - p.y) <= ic.radiusTiles + 1e-9) {
          this.tattleHold += dt;
          if (this.tattleHold >= ic.holdSec) {
            this.reportCancelled = true; this.tattleHold = 0;
            this.push({ t: this.time, type: 'report', result: 'blocked' });
            this.push({ t: this.time, type: 'toast', key: ic.lineKey });
          }
        } else this.tattleHold = 0;
      }
      if (run.mode === 'hold') {
        const tl = this.floor.findNpc((n) => n.def.actorId === 'team_lead');
        const busy = !tl || !tl.def.seated || tl.mode === 'phone' || tl.mode === 'talk' || tl.suppressed;
        if (this.reportCancelled) { run.release(); this.reportActive = false; return; }
        if (busy) {
          this.reportWait += dt;
          if (this.reportWait >= numOr(rep.effect['waitIfReceiverSuppressedMaxSec'], 8)) {
            this.push({ t: this.time, type: 'report', result: 'giveUp' });
            this.push({ t: this.time, type: 'toast', key: 'npc.snitch.give_up' });
            run.release(); this.reportActive = false;
          }
          return;
        }
        const tdA = this.content.fun?.tattle;
        if (this.playerAtSeat && this.floor.playerStill && this.activity === null && (!tdA || this.seatStillSec + 1e-9 >= tdA.seatDisguiseSec)) {
          this.push({ t: this.time, type: 'report', result: 'doubt' });
          this.push({ t: this.time, type: 'toast', key: 'react.snitch.doubt' });
        } else {
          this.push({ t: this.time, type: 'report', result: 'arrive' });
          addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, this.content.fun?.tattle?.arrivalSuspicion ?? numOr(rep.effect['arrivalSuspicion'], 0));
          // T-228 §2: 고자질 도착 = 찍힘
          if (this.content.fun?.tattle?.marks && this.content.fun.marked?.alsoOnTattleArrival) this.enterMarked();
          const fl = rep.effect['forcedLook'] as Record<string, unknown> | undefined;
          if (tl && fl) {
            const pp = this.floor.player.pos;
            const o: { tellSec: number; lookSec: number; coneRange?: number } = { tellSec: numOr(fl['tellSec'], 0.5), lookSec: numOr(fl['lookSec'], 2.5) };
            if (typeof fl['coneRange'] === 'number') o.coneRange = fl['coneRange'];
            tl.forceLook(Math.atan2(pp.y - tl.y, pp.x - tl.x), this.floor.rngOf(tl), o);
          }
          if (this.floor.suspicion.value >= 1) this.caughtBy = 'snitch';
        }
        run.release();
        this.reportActive = false;
      }
    }
    // 퇴근: 구역 진입 트리거(INT-06, INT-10)
    if (this.phase === 'leave') {
      const t = p.tile;
      const z = zoneAt(this.floor.map, t.x, t.y);
      for (const int of this.content.interrupts) {
        if (int.phase !== 'leave' || this.intState.has(int.id)) continue;
        if (int.triggerDef['leaveTrigger'] === 'player_enters_zone' && inZone(this.content, int.triggerDef['leaveZone'], t, z)) this.startInterrupt(int);
      }
    }
  }

  // ── 스크립트(튜토리얼 연출) ─────────────────────────────

  private runScripted(): void {
    this.content.scripted.forEach((b, i) => {
      if (this.scriptDone.has(i)) return;
      const at = typeof b['atSec'] === 'number' ? b['atSec'] as number : null;
      if (at === null || this.dayTime < at) return;
      if (b.type === 'boss_look') {
        const npc = this.floor.findNpc((n) => n.def.actorId === b['actor']);
        if (!npc) { this.scriptDone.add(i); return; }
        const wp = npc.def.waypoints[0];
        const dir = wp?.lookDirs?.[0] ?? 'down';
        const ang = dir === 'down' ? Math.PI / 2 : dir === 'up' ? -Math.PI / 2 : dir === 'left' ? Math.PI : 0;
        const o: { tellSec: number; lookSec: number; gazeScale?: number } = { tellSec: numOr(b['tellSec'], npc.def.tellSec), lookSec: npc.def.lookSec };
        if (typeof b['gazeMultiplierScale'] === 'number') o.gazeScale = b['gazeMultiplierScale'] as number;
        if (npc.forceLook(ang, this.floor.rngOf(npc), o)) {
          this.scriptDone.add(i);
          if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
          this.slowMo(b['slowMo'], o.tellSec);
        }
      } else if (b.type === 'boss_opportunity' && b['opportunity'] === 'phone_call') {
        const npc = this.floor.findNpc((n) => n.def.actorId === b['actor']);
        // 통화 기회는 자리에 앉아 있을 때만(T-164: 순회 목적지 대기 중 통화 → 자리 비움이 4초 늘어 퇴근 전 복귀를 못 지킴). 순회 중이면 복귀 뒤로 미룸
        if (npc && npc.mode === 'wait' && npc.def.seated) { npc.startPhone(numOr(b['durationSec'], 3)); this.scriptDone.add(i); }
      } else this.scriptDone.add(i);
    });
  }

  /** 조건형 스크립트(atSec 없음): 매 스텝 조건 검사, maxTimes까지 */
  private scriptWatchers(): void {
    const c = this.content, f = this.floor, p = f.player;
    c.scripted.forEach((b, i) => {
      const used = this.scriptCount.get(i) ?? 0;
      const max = typeof b['maxTimes'] === 'number' ? b['maxTimes'] as number : 1;
      if (used >= max) return;
      const fire = () => this.scriptCount.set(i, used + 1);
      switch (b.type) {
        case 'boss_look_when': {
          // day1: 걷는 중 선배가 돌아볼 방향의 콘이 나를 덮을 수 있으면 스크립트 시선(전조 tellSec, 상승 배율, 슬로모)
          if (this.phase !== 'day' || b['condition'] !== 'player_moving_in_cone_path' || p.mode !== 'moving') return;
          const npc = f.findNpc((n) => n.def.actorId === b['actor']);
          if (!npc || npc.mode !== 'wait' || f.hooks.npcFrozen?.(npc)) return;
          const dir: Dir = npc.def.waypoints[0]?.lookDirs?.[0] ?? 'down';
          if (!canSee(f.map, npc.pos, DIR_ANGLE[dir], npc.cone, p.pos)) return;
          const o: { tellSec: number; lookSec: number; gazeScale?: number } = { tellSec: numOr(b['tellSec'], npc.def.tellSec), lookSec: npc.def.lookSec };
          if (typeof b['gazeMultiplierScale'] === 'number') o.gazeScale = b['gazeMultiplierScale'] as number;
          if (npc.forceLook(DIR_ANGLE[dir], f.rngOf(npc), o)) {
            fire();
            if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
            this.slowMo(b['slowMo'], o.tellSec);
          }
          return;
        }
        case 'offscreen_demo': {
          if (b['when'] !== 'player_in_zone') return;
          const z = zoneAt(f.map, p.tile.x, p.tile.y);
          if (!inZone(c, b['zone'], p.tile, z)) return;
          const npc = f.findNpc((n) => n.def.actorId === b['actor']);
          if (!npc || f.isOnScreen(npc)) return;
          fire();
          if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
          this.push({ t: this.time, type: 'offscreenDemo', actor: numStr(b['actor']), sec: 2.5 });
          return;
        }
        case 'snitch_spot': {
          // day8: 첫 행동 중 반드시 발견(시선 체류 없이), 없으면 fallbackAtSec에 발견
          if (this.phase !== 'day' || this.reportActive || this.frozenAll) return;
          const rep = c.interrupts.find((x) => x.category === 'report_run' && x.phase === 'day');
          if (!rep) { fire(); return; }
          const trig = this.posture === 'activity' || (typeof b['fallbackAtSec'] === 'number' && this.dayTime >= (b['fallbackAtSec'] as number));
          if (!trig) return;
          fire();
          // BUG-057: 친구 고자질 동료 판은 강제 발견을 생략(친구 동료 유지, 평소 고자질 규칙만 적용)
          if (this.seatSnitch()?.def.patrolId === SNITCH_FRIEND_PATROL) return;
          if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
          this.startInterrupt(rep);
          return;
        }
        default: return;
      }
    });
  }

  /** day3 cover_hint: 전조가 시작될 때 엄폐 칸 radiusTiles 안이면 안내 */
  private coverHintOnTell(npcId: string): void {
    const c = this.content;
    const npc = this.floor.findNpc((n) => n.def.id === npcId);
    if (!npc || npc.gazeMultiplier <= 0 || npc.tellKind === 'talk') return;
    c.scripted.forEach((b, i) => {
      if (b.type !== 'cover_hint' || b['when'] !== 'tell_starts_near_cover') return;
      const used = this.scriptCount.get(i) ?? 0;
      if (used >= numOr(b['maxTimes'], 1)) return;
      const r = numOr(b['radiusTiles'], 3);
      const t = this.floor.player.tile;
      if (!c.coverSpots.some((cs) => Math.abs(cs.x - t.x) + Math.abs(cs.y - t.y) <= r)) return;
      this.scriptCount.set(i, used + 1);
      if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
    });
  }

  /** day2 route_hint: 미션 칩을 누르면 지름길(주의)과 우회로(힌트)를 점선으로 보여 줌(maps.playerRoutes via) */
  private routeHintFor(m: MissionRuntime): void {
    const c = this.content;
    c.scripted.forEach((b, i) => {
      if (b.type !== 'route_hint' || b['missionId'] !== m.def.id || this.scriptCount.has(i)) return;
      this.scriptCount.set(i, 1);
      const goal = m.def.startsAt === 'chip_tap_at_seat' ? c.playerSeat : m.def.spot;
      const ids = Array.isArray(b['showRoutes']) ? (b['showRoutes'] as unknown[]).map(String) : [];
      const routes: { id: string; kind: 'hint' | 'caution'; tiles: Tile[] }[] = [];
      for (const id of ids) {
        const r = c.routes?.find((x) => x.id === id);
        const pts: Tile[] = [this.floor.player.tile, ...(r?.via ?? []), goal];
        const tiles: Tile[] = [];
        let ok = true;
        for (let k = 0; k < pts.length - 1 && ok; k++) {
          const seg = findPath(this.floor.map, pts[k]!, pts[k + 1]!, this.floor.blockedForPlayer);
          if (!seg) ok = false; else tiles.push(...seg);
        }
        if (ok) routes.push({ id, kind: (r?.via.length ?? 0) === 0 ? 'caution' : 'hint', tiles });
      }
      if (typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
      if (routes.length > 0) this.push({ t: this.time, type: 'routeHint', routes, sec: 4 });
    });
  }

  private slowMo(scale: unknown, sec: number): void {
    if (typeof scale !== 'number' || scale <= 0 || scale >= 1) return;
    this.slowMoScale = scale;
    this.slowMoLeft = sec;
  }

  // ── 대표님 순시(INT-09, bosses.ceo.visit, GDD §8-3) ─────────────────

  /** 시작 판정: 예정 시각 이후 '내가 자리에 앉아 있는 첫 순간'. H7: 본부장이 층에 있으면 기다림 */
  private ceoPreStep(): void {
    const v = this.content.ceoVisit;
    if (!v || this.ceoState !== 'pending' || this.dayTime < v.atSec) return;
    const p = this.floor.player;
    if (!this.playerAtSeat || p.mode === 'moving' || p.mode === 'talked' || this.reportActive) return;
    if (this.content.h7?.ceoStartWaitsWhileDirectorOnFloor !== false && this.floor.findNpc((n) => n.def.actorId === 'director')) return;
    // leadRoaming.conflicts: 순시 시작 조건에 '팀장이 자리에 앉아 있음' 추가(순회 중이면 복귀까지 대기)
    if (this.content.bossTours?.some((t) => t.ceoWaitsForSeat && this.actorAway(t.actorId))) return;
    const def = this.content.patrols[v.patrolId];
    if (!def) { this.ceoState = 'cancelled'; return; }
    this.ceoNpc = this.floor.addNpc(def);
    this.frozenAll = true;
    this.ceoStarted = true;
    this.ceoGain = 0;
    this.ceoQteOk = false;
    this.ceoTimer = 0;
    this.setCeo('tell');
    const int = this.content.interrupts.find((x) => x.id === 'INT-09');
    this.push(v.tellTextKey ? { t: this.time, type: 'interrupt', id: 'INT-09', textKey: v.tellTextKey } : { t: this.time, type: 'interrupt', id: 'INT-09' });
    void int;
    this.tutorial('ceoTell');
    if (v.slowMoTell > 0 && v.slowMoTell < 1) this.slowMo(v.slowMoTell, v.tellSec);
    // 대화 중이던 사람·미션 제안 정리
    this.offer = null;
  }

  private setCeo(st: CeoVisitState): void {
    this.ceoState = st;
    this.ceoTimer = 0;
    this.push({ t: this.time, type: 'ceo', stage: st });
  }

  private ceoPostStep(dt: number, wasMoving: boolean): void {
    const v = this.content.ceoVisit;
    if (!v) return;
    const st = this.ceoState;
    if (st === 'none' || st === 'pending' || st === 'skipped' || st === 'done' || st === 'cancelled') return;
    this.ceoTimer += dt;
    const npc = this.ceoNpc && this.floor.npcs.includes(this.ceoNpc) ? this.ceoNpc : null;
    switch (st) {
      case 'tell':
        if (npc && npc.mode !== 'spawn') { this.setCeo('freeze'); this.wasMovingInFreeze = wasMoving; }
        break;
      case 'freeze': {
        // 얼음 전역 규칙: 움직이기 시작하는 순간 +moveStartInstant, 이동·행동 중 movingPerSec × 대표님 배율
        const sr = this.content.floor.rules.suspicion;
        const moving = this.floor.player.mode === 'moving';
        if (moving && !this.wasMovingInFreeze) addSuspicion(this.floor.suspicion, sr, v.moveStartInstantSuspicion);
        this.wasMovingInFreeze = moving;
        const pos = this.posture;
        if (pos === 'moving' || pos === 'activity') addSuspicion(this.floor.suspicion, sr, sr.movingPerSec * v.freezeGazeMultiplier * dt);
        const atGreet = npc && npc.mode === 'hold' && npc.stopId === v.greetStop;
        if (atGreet || !npc || this.ceoTimer >= v.freezeMaxSec + 3) this.startCeoQte(); // freezeMaxSec 초과는 경로 지연 안전장치
        break;
      }
      case 'qte':
        this.stepQte(dt);
        break;
      case 'talk': {
        // 대화 구간: 대화 지점 도착 ~ 떠날 때. 시계는 대표님이 대화 지점을 떠날 때까지 멈춤
        // T-162: 입장 지연으로 QTE가 안전장치(freezeMaxSec + 3)에서 먼저 시작되면 결과 처리의 release()가 걷는 중이라 무시됨 →
        // 뒤늦게 인사 지점(holdForQte)에 닿아 영원히 멈추고 근무 시계도 멈췄음(대표님 날 순회 미출발의 원인 중 하나). QTE가 끝났으니 바로 놓아 줌
        if (npc && npc.mode === 'hold') npc.release();
        const atTalk = !!npc && npc.stopId === v.talkStop && npc.mode !== 'walk';
        if (atTalk && !this.ceoTalkWindow) { this.ceoTalkWindow = true; this.tutorial('ceoTalk'); }
        if (!npc || (this.ceoTalkWindow && !atTalk)) { this.ceoTalkWindow = false; this.setCeo('exit'); }
        break;
      }
      case 'exit':
        if (!npc) { this.ceoNpc = null; this.setCeo('resume'); }
        break;
      case 'resume':
        if (this.ceoTimer >= v.exitResumeDelaySec) this.endCeoVisit(true);
        break;
      default: break;
    }
  }

  private startCeoQte(): void {
    const v = this.content.ceoVisit!;
    this.setCeo('qte');
    this.qte = new GreetQte(v.qte, this.floor.rngFor('qte'), v.qteWindowScale);
    this.qteSource = 'ceo';
    this.push({ t: this.time, type: 'qte', source: 'ceo', stage: 'precue' });
  }

  private stepQte(dt: number): void {
    const q = this.qte;
    if (!q || q.phase === 'done') return;
    const before = q.phase;
    const r = q.step(dt);
    if (before === 'precue' && q.phase === 'window') this.push({ t: this.time, type: 'qte', source: this.qteSource ?? 'ceo', stage: 'cue' });
    if (r) this.resolveQte(r);
  }

  private resolveQte(r: QteResult): void {
    const q = this.qte;
    const src = this.qteSource;
    if (!q || !src) return;
    this.push({ t: this.time, type: 'qte', source: src, stage: 'result', result: r });
    const sr = this.content.floor.rules.suspicion;
    if (src === 'ceo') {
      const v = this.content.ceoVisit!;
      const pen = q.penaltyOf(r);
      if (pen > 0) addSuspicion(this.floor.suspicion, sr, pen);
      this.ceoQteOk = r === 'success';
      const npc = this.ceoNpc;
      if (npc) {
        const key = r === 'success' ? 'boss.ceo.talk' : r === 'early' ? v.reactionEarly : r === 'long' ? v.reactionLong : 'boss.ceo.question';
        if (key) this.push({ t: this.time, type: 'say', npc: npc.def.id, key, sec: 1.6 });
        npc.release();
      }
      if (this.floor.suspicion.value >= sr.max) this.caughtBy = 'ceo';
      this.setCeo('talk');
    } else {
      const e = this.content.ceoElevator!;
      const npc = this.elevNpc;
      if (r === 'success') this.addPoints(e.successPoints);
      else {
        // 실패해도 적발로는 이어지지 않음(INT-11 _designNote): 상한 바로 아래까지만
        const room = Math.max(0, sr.max - this.floor.suspicion.value - 1e-6);
        addSuspicion(this.floor.suspicion, sr, Math.min(e.failSuspicion, room));
      }
      const key = r === 'success' ? e.successLineKey : e.failLineKey;
      if (npc && key) this.push({ t: this.time, type: 'say', npc: npc.def.id, key, sec: 1.8 });
      npc?.release();
      this.elevatorCeo = 'done';
    }
    this.qte = null;
    this.qteSource = null;
  }

  /** 순시 종료: 하위 상사·NPC 복귀(다음 시선은 전조부터), 눈도장 판정 */
  private endCeoVisit(evaluate: boolean): void {
    if (!this.ceoStarted) return;
    const v = this.content.ceoVisit;
    if (this.ceoNpc && this.floor.npcs.includes(this.ceoNpc)) this.floor.removeNpc(this.ceoNpc);
    this.ceoNpc = null;
    if (this.frozenAll) {
      this.frozenAll = false;
      for (const n of this.floor.npcs) n.interruptLook(this.floor.rngOf(n));
    }
    this.ceoTalkWindow = false;
    if (this.qteSource === 'ceo') { this.qte = null; this.qteSource = null; }
    this.ceoStarted = false;
    if (evaluate && v) {
      const ok = this.ceoGain < v.survivalMaxGain && (!v.survivalRequiresQte || this.ceoQteOk);
      if (ok) {
        this.eyeContact = true;
        this.points += v.eyeContactPoints;
        this.push({ t: this.time, type: 'eyeContact', points: v.eyeContactPoints });
        this.push({ t: this.time, type: 'toast', key: 'boss.ceo.eye_contact' });
      }
    }
    this.ceoState = 'done';
    this.push({ t: this.time, type: 'ceo', stage: 'done' });
  }

  // ── 엘리베이터 대표님(INT-11) ─────────────────────────

  private startElevatorCeo(): void {
    const e = this.content.ceoElevator!;
    const def = this.content.patrols[e.patrolId];
    if (!def) { this.elevatorCeo = 'done'; return; }
    this.elevNpc = this.floor.addNpc(def);
    this.elevatorCeo = 'tell';
    this.push(e.tellTextKey ? { t: this.time, type: 'interrupt', id: 'INT-11', textKey: e.tellTextKey } : { t: this.time, type: 'interrupt', id: 'INT-11' });
    this.tutorial('int:INT-11');
  }

  private elevatorCeoStep(): void {
    if (this.elevatorCeo === 'none' || this.elevatorCeo === 'done') return;
    const npc = this.elevNpc;
    if (!npc || !this.floor.npcs.includes(npc)) { this.elevatorCeo = 'done'; return; }
    if (this.elevatorCeo === 'tell' && npc.mode === 'hold') {
      this.elevatorCeo = 'qte';
      this.qte = new GreetQte(this.content.ceoElevator!.qte, this.floor.rngFor('qte'), 1);
      this.qteSource = 'elevator';
      this.push({ t: this.time, type: 'qte', source: 'elevator', stage: 'precue' });
    } else if (this.elevatorCeo === 'qte') this.stepQte(this.content.floor.rules.fixedStepSec);
  }

  // ── 공범 동료(INT-12) ────────────────────────────────

  /** T-170 제안 시점(npcs.accomplice.offer.trigger): forced = 열림, 원정 = 자리에서 일어날 때, 자리 미션 = 시작할 때 */
  private offerTriggerOf(m: MissionRuntime): string | null {
    const acc = this.content.accomplice;
    const o = acc?.offers.find((x) => x.eventId === m.def.id);
    if (!acc || !o) return null;
    const tr = acc.offerTrigger ?? {};
    if (o.forced) return tr['forced'] ?? 'unlock';
    return tr[m.def.id] ?? (m.def.awayFromDesk ? 'leave_seat' : 'start_activity');
  }

  private maybeOffer(m: MissionRuntime): void {
    const acc = this.content.accomplice;
    if (!acc || this.offer || this.follower || this.offered.has(m.def.id) || this.frozenAll) return;
    const o = acc.offers.find((x) => x.eventId === m.def.id);
    if (!o) return;
    const seat = this.floor.findNpc((n) => n.def.actorId === 'accomplice' && !!n.def.seated);
    if (!seat || seat.mode === 'talk') return;
    this.offered.add(m.def.id);
    const textKey = acc.offerTextKeys[m.def.id] ?? 'npc.accomplice.offer';
    this.offer = { missionId: m.def.id, left: o.forced ? Infinity : acc.offerSec, forced: o.forced, textKey };
    this.push({ t: this.time, type: 'offer', missionId: m.def.id, textKey, forced: o.forced });
    this.push({ t: this.time, type: 'interrupt', id: 'INT-12' });
    this.tutorial('offer');
  }

  private accompliceStep(dt: number): void {
    const acc = this.content.accomplice;
    // T-170: 강제 제안은 열리는 순간부터 확정 때까지(다른 제안·얼음에 막혔으면 다시 시도)
    if (acc && !this.offer && !this.follower && this.phase === 'day') {
      for (const m of this.missions) if (m.state === 'open' && !this.offered.has(m.def.id) && this.offerTriggerOf(m) === 'unlock') { this.maybeOffer(m); break; }
    }
    if (this.offer) {
      const m = this.missions.find((x) => x.def.id === this.offer!.missionId);
      this.offer.left -= dt;
      // 확정(commit)으로 끝나는 경우는 commitMission이 처리. endsAtMissionCommit가 없으면 T-133 동작(forced 원정 미션은 활동 시작에서 종료)
      const gone = !m || m.state === 'done' || m.state === 'failed'
        || (!acc?.endsAtMissionCommit && this.offer.forced && m.state === 'active' && m.def.awayFromDesk);
      if (this.offer.left <= 0 || gone || this.phase !== 'day') {
        this.push({ t: this.time, type: 'offerEnd', missionId: this.offer.missionId, accepted: false });
        this.offer = null;
      }
    }
    const f = this.follower;
    if (!f || !acc) return;
    f.step(dt, this.floor.player.pos, this.frozenAll);
    // 망보기: 반경 안 앉은 상사의 전조 lookoutCoughLeadSec 전에 헛기침
    const pp = this.floor.player.pos;
    for (const n of this.floor.npcs) {
      if (n.def.role !== BOSS_ROLE) continue;
      const left = n.upcomingTellSec;
      if (left === null) { this.coughed.delete(n); continue; }
      if (left <= acc.lookoutCoughLeadSec && !this.coughed.has(n) && Math.hypot(n.x - pp.x, n.y - pp.y) <= acc.lookoutRadiusTiles) {
        this.coughed.add(n);
        this.push({ t: this.time, type: 'accomplice', action: 'cough' });
      }
    }
  }

  /** 공범이 걸려도 나로 계산(hitboxIncludesAccomplice): 공범 위치를 보는 시선 배율 */
  private followerGaze(): number {
    const f = this.follower;
    if (!f || !this.content.accomplice?.hitboxIncludesAccomplice) return 0;
    let m = 0;
    for (const n of this.floor.npcs) if (n.gazeMultiplier > m && this.floor.npcSees(n, f.pos)) m = n.gazeMultiplier;
    return m;
  }

  /** 공범 복귀: 지금 위치에서 자리로 걸어가 앉음(시선·길막 없음) */
  private dismissAccomplice(): void {
    const f = this.follower, acc = this.content.accomplice;
    if (!f || !acc) { this.follower = null; this.joinedMission = null; return; }
    this.follower = null;
    this.joinedMission = null;
    const seatDef = this.content.patrols[acc.seatPatrolId];
    if (seatDef) {
      const seat = seatDef.waypoints[0]!;
      const from = tileOf(f.pos);
      const ok = !!findPath(this.floor.map, from, seat);
      const back: NpcDef = {
        ...seatDef, id: `${seatDef.id}_return`, patrolId: `${acc.seatPatrolId}_return`, seated: false, loop: false, coneOff: true, passable: true,
        speedTilesPerSec: acc.speedTilesPerSec, thenPatrol: acc.seatPatrolId,
        waypoints: [{ x: from.x, y: from.y, waitSec: 0 }, { x: seat.x, y: seat.y, waitSec: 0 }],
      };
      const { phone: _p, talk: _t, ...rest } = back;
      this.floor.addNpc(ok ? rest : seatDef);
    }
    this.push({ t: this.time, type: 'accomplice', action: 'leave' });
  }

  // ── 팀장 순회(D-075, T-144) ─────────────────────────────

  /** 지금 순회 중인 상사 NPC(표시·QA용) */
  touringNpcs(): PatrolNpc[] {
    const out: PatrolNpc[] = [];
    for (const st of this.tours.values()) if (st.npc && this.floor.npcs.includes(st.npc)) out.push(st.npc);
    return out;
  }

  /** 오늘 시작한 순회 횟수(actorId별, QA용) */
  tourCount(actorId: string): number {
    let n = 0;
    for (const [def, st] of this.tours) if (def.actorId === actorId) n += st.index;
    return n;
  }

  /** 지금 칸에서 자리로 곧장 돌아갈 때 걸리는 시간 = 복귀 전조 + 걷기 + 모퉁이 전조(조건부지만 상한으로 모두 셈) + 앉기 */
  private tourReturnSec(def: BossTourDef, npc: PatrolNpc, here: { x: number; y: number }, seat: { x: number; y: number }, withTell: boolean): number {
    return this.walkSecTo(npc, here, seat) + (withTell ? def.returnTellSec ?? 0 : 0) + (def.sitSec ?? 0);
  }

  /** here → to 걷기 시간(지연 없음) = 걷기 + 모퉁이 전조(상한으로 모두 셈) + 고정 스텝 오차 */
  private walkSecTo(npc: PatrolNpc, here: { x: number; y: number }, to: { x: number; y: number }): number {
    // BUG-087: findPath는 출발 칸을 빼고 돌려준다 → 걸음 수 = path.length(옛 계산은 1칸 적게 셌음), 모퉁이도 출발 칸부터 셈
    const found = findPath(this.floor.map, here, to);
    const path = found ? [here, ...found] : null;
    let corners = 0;
    if (path) for (let i = 2; i < path.length; i++) if (path[i]!.x - path[i - 1]!.x !== path[i - 1]!.x - path[i - 2]!.x || path[i]!.y - path[i - 1]!.y !== path[i - 1]!.y - path[i - 2]!.y) corners++;
    // (4 + 2×모퉁이)스텝 = 고정 스텝 오차(전조 끝마다 1스텝 look, 앉기 끝 → 앉은 순찰 교체 다음 스텝 등)
    return (4 + 2 * corners) * this.content.floor.rules.fixedStepSec + (found ? found.length : 0) / Math.max(0.1, npc.def.speedTilesPerSec) + corners * (npc.def.turnTellSec ?? npc.def.tellSec);
  }

  /**
   * BUG-088(T-400): 순회 중 상사를 sec 동안 붙잡아도(숨기 확인: 끝나면 원래 좌표로 돌아옴) 퇴근 mustBeSeatedBeforeLeaveSec 전에 앉을 수 있는가.
   * 순회 NPC가 아니거나 규칙 밖(근무 단계 아님·must 없음)이면 true. 여유 = 복귀 + 지연 1회 최대(tourReturnEarly '급함' 기준과 같음)
   */
  tourHoldOk(npc: PatrolNpc, sec: number): boolean {
    for (const [def, st] of this.tours) {
      if (st.npc !== npc) continue;
      const must = def.mustBeSeatedBeforeLeaveSec;
      if (must === undefined || this.phase !== 'day') return true;
      const left = this.content.dayPhaseSec - this.dayTime;
      const nw = npc.def.waypoints.length;
      const homeward = npc.stopId === 'stop_tour_sit' || npc.waypointIndex >= nw - 1 || (npc.waypointIndex >= nw - 2 && npc.mode !== 'wait');
      return left - sec > must + this.tourReturnSec(def, npc, tileOf(npc), npc.def.waypoints[nw - 1]!, !homeward && !st.cutShort) + this.tourDelayMaxSec(npc);
    }
    return true;
  }

  /** BUG-088(T-400): 퇴근 직전(must + 25초 안) 인사 중인 NPC — 붙잡으면 안 됨 */
  private greetLateNpc(npc: PatrolNpc): boolean {
    const g = this.content.greeting;
    if (!g || this.greetState === 'idle' || npc.def.actorId !== g.greeterActorId || npc.def.seated) return false;
    const must = this.greetMustSec(g.greeterActorId);
    return must !== null && this.content.dayPhaseSec - this.dayTime <= must + 25;
  }

  /** BUG-088(T-400): 인사(INT-10 teamLeadGreeting)하는 액터의 퇴근 전 착석 규칙(그 액터 순회의 mustBeSeatedBeforeLeaveSec). 없으면 null */
  private greetMustSec(actorId: string): number | null {
    if (this.phase !== 'day') return null;
    const def = this.content.bossTours?.find((t) => t.actorId === actorId && t.mustBeSeatedBeforeLeaveSec !== undefined);
    return def?.mustBeSeatedBeforeLeaveSec ?? null;
  }

  /**
   * BUG-087(T-395): 끊을 수 없는 지연(뒤돌아보기·말걸기) 1회의 최대 길이(데이터 범위 상한).
   * 퇴근 전 복귀 여유가 이보다 적으면 새 지연을 시작하지 않는다
   */
  private tourDelayMaxSec(npc: PatrolNpc): number {
    const d = npc.def;
    const tell = Math.max(d.stopLookTellSec ?? 0, d.tellSecRange?.[1] ?? d.tellSec, d.turnTellSec ?? 0);
    const look = d.lookSecRange?.[1] ?? d.lookSec;
    const dl = d.doubleLook;
    const glance = tell + look + (dl ? (dl.gapSec ?? 0) + (dl.secondTellSec ?? tell) + (dl.secondLookSecRange?.[1] ?? look) : 0) + (d.returnSec ?? 0);
    const t = d.talk;
    const talk = t ? Math.max(t.tellSec ?? t.warnSec ?? 0, d.tellSec) + t.durationSec : 0;
    return Math.max(glance, talk);
  }

  /**
   * 퇴근 mustBeSeatedBeforeLeaveSec 전 복귀(leadRoaming.schedule.rule): 목적지 대기 중 남은 시간이 부족하면 체류를 끊고 바로 자리로.
   * BUG-087(T-395): 걷기 지연(뒤돌아보기·말걸기)으로 계획보다 늦어진 경우도 보장 —
   *  ① 남은 시간 ≤ 복귀 + 4초 + 지연 1회 최대면 '급함': 새 뒤돌아보기·말걸기 없음(이미 시작한 것은 끝까지)
   *  ② 가는 길(목적지 도착 전) 걷는 중 칸 중심에서 남은 시간 ≤ 복귀 + 4초 + 2칸이면 그 자리에서 복귀 전조 뒤 돌아감
   *  ③ 끊고 돌아가는 순찰은 뒤돌아보기 없음
   */
  private tourReturnEarly(def: BossTourDef, st: TourState): void {
    const npc = st.npc!;
    const must = def.mustBeSeatedBeforeLeaveSec;
    if (must === undefined || this.phase !== 'day') return;
    const left = this.content.dayPhaseSec - this.dayTime;
    if (left > must + 25) return;
    const seatWp = npc.def.waypoints[npc.def.waypoints.length - 1]!;
    const here = tileOf(npc);
    const nw = npc.def.waypoints.length;
    const lastLeg = npc.stopId === 'stop_tour_sit' || npc.waypointIndex >= nw - 1;
    // 마지막 목적지를 떠나 자리로 가는 중(복귀 전조·걷기): 끊지 않고, 복귀 전조도 다시 셈하지 않음
    const homeward = lastLeg || (npc.waypointIndex >= nw - 2 && npc.mode !== 'wait');
    if (!st.hurry && left <= must + this.tourReturnSec(def, npc, here, seatWp, !homeward && !st.cutShort) + this.tourDelayMaxSec(npc)) {
      st.hurry = true;
      npc.noGlance = true;
    }
    if (st.cutShort || lastLeg) return;
    if (st.hurry && npc.mode === 'walk' && homeward) return;
    const rt = def.returnTellSec ?? 0;
    const cwp = npc.def.waypoints[npc.waypointIndex];
    let cut = false;
    if (npc.mode === 'wait' && npc.stopId !== 'stop_tour_stand') {
      // T-164: 목적지 칸이 아닌 곳의 멈춤(걷는 중 말걸기 뒤 대기 등)에서는 끊지 않음
      if (!cwp || cwp.x !== here.x || cwp.y !== here.y) return;
      cut = left <= must + this.tourReturnSec(def, npc, here, seatWp, true);
    } else if (npc.mode === 'walk' && st.hurry && npc.waypointIndex + 1 < nw - 1) {
      // ② 가는 길: 칸 중심(이번 스텝 이동량 이내)에서만 돌아섬
      const c = tileCenter(here);
      const eps = npc.def.speedTilesPerSec * this.content.floor.rules.fixedStepSec + 1e-6;
      if (Math.abs(npc.x - c.x) > eps || Math.abs(npc.y - c.y) > eps) return;
      cut = left <= must + this.tourReturnSec(def, npc, here, seatWp, true) + 2 / Math.max(0.1, npc.def.speedTilesPerSec); // 한 칸 더 가면 그 칸에서 돌아오는 길도 한 칸 늘어남
    }
    if (!cut) return;
    // BUG-018: 바로 걷지 않고 복귀 전조(몸 돌림, 시선 없음) 뒤 출발
    const back: NpcDef = {
      ...npc.def, id: `${npc.def.id}_back`, glanceBackChancePerTile: 0,
      waypoints: [{ x: here.x, y: here.y, waitSec: 0, lookChance: 0, ...(rt > 0 ? { departTellSec: rt, stopId: 'stop_tour_return' } : {}) }, seatWp],
    };
    try { st.npc = this.floor.replaceNpc(npc, back); st.npc.noGlance = true; st.cutShort = true; st.hurry = true; st.route = []; } catch { /* 경로 없음: 그대로 */ }
  }

  /** 미션 진행 기록 시작(T-145 MissionRunStats) */
  private ensureRun(m: MissionRuntime): void {
    if (m.run) return;
    m.run = { susAtStart: this.floor.suspicion.value, seenSec: 0, seenSecBy: {}, noise: 0, cover: new Set(), closeCalls: 0, tlAway: this.actorAway('team_lead') };
  }

  /** 이 액터가 지금 순회 중(자리 비움)인가 */
  actorAway(actorId: string): boolean {
    for (const [def, st] of this.tours) if (def.actorId === actorId && st.npc && this.floor.npcs.includes(st.npc)) return true;
    return false;
  }

  /** 지금 순회 경로에서 잠긴 미션 목록(목적지 locksMissions: 출발 ~ 그 목적지 복귀 전조 끝) */
  private tourLocks(): (readonly string[])[] {
    const out: (readonly string[])[] = [];
    for (const st of this.tours.values()) {
      if (!st.npc || !this.floor.npcs.includes(st.npc)) continue;
      const wi = st.npc.waypointIndex;
      st.route.forEach((s, i) => { if (s.locksMissions && wi <= this.stopWpIndex(st.route, i, true)) out.push(s.locksMissions); });
    }
    return out;
  }

  /** 순회 웨이포인트 배치: 0 = 일어나기, 그다음 목적지마다 [도착 대기, (복귀 전조)], 마지막 = 자리. last=true면 그 목적지의 마지막 웨이포인트 */
  private stopWpIndex(route: BossTourDef['routes'][number], i: number, last: boolean): number {
    let k = 1;
    for (let j = 0; j < i; j++) k += route[j]!.endTell ? 2 : 1;
    return last && route[i]!.endTell ? k + 1 : k;
  }

  /** 회의실 문 '사용 중' 표시(순회 목적지 meetingDoorBusy에 머무는 중) — 표시용 */
  meetingDoorBusy(): boolean {
    for (const st of this.tours.values()) {
      if (!st.npc || !this.floor.npcs.includes(st.npc)) continue;
      const wi = st.npc.waypointIndex;
      if (st.route.some((s, i) => s.meetingDoorBusy && wi >= this.stopWpIndex(st.route, i, false) && wi <= this.stopWpIndex(st.route, i, true) && st.npc!.mode !== 'walk')) return true;
    }
    return false;
  }

  /** 순회 중인 상사의 지금 목적지(표시: 바닥 대기 표시·포즈) */
  tourStopOf(npc: PatrolNpc): BossTourDef['routes'][number][number] | null {
    for (const st of this.tours.values()) {
      if (st.npc !== npc) continue;
      const wi = npc.waypointIndex;
      for (let i = 0; i < st.route.length; i++) if (wi >= this.stopWpIndex(st.route, i, false) && wi <= this.stopWpIndex(st.route, i, true)) return st.route[i]!;
    }
    return null;
  }

  /**
   * 앉은 상사 순회. 예정 시각이 지나면 '앉아서 대기(wait) 중'일 때만 출발한다(전조·돌아보기·통화·말걸기 중이면 다음 스텝으로 미룸).
   * 출발 = 앉은 순찰을 순회 순찰로 교체: 0번 웨이포인트(자리)에서 standTellSec 동안 시선 없이 서 있음(일어나기 전조 + 의자 소리 + 목적지 아이콘) →
   * 목적지(대기 → 있으면 복귀 전조 endTell) → 자리 → '<앉은 순찰>#after_tour'(첫 돌아보기 정상 전조)로 복귀.
   * 회차별 출발 마감(latestStartByTour)을 넘기면 그 회차는 취소(퇴근 mustBeSeatedBeforeLeaveSec 전 복귀 보장).
   */
  private tourStep(): void {
    const defs = this.content.bossTours;
    if (!defs || defs.length === 0) return;
    for (const def of defs) {
      let st = this.tours.get(def);
      if (!st) { st = { next: 0, npc: null, index: 0, route: [], endTellShown: new Set() }; this.tours.set(def, st); }
      if (st.npc) {
        if (this.floor.npcs.includes(st.npc)) {
          this.tourReturnEarly(def, st);
          // 복귀 전조 시작 알림(표시·사운드)
          st.route.forEach((s, i) => {
            if (st!.endTellShown.has(i)) return;
            const n = st!.npc!;
            if (n.waypointIndex !== this.stopWpIndex(st!.route, i, true)) return;
            if (s.endTell && n.mode !== 'walk') {
              st!.endTellShown.add(i);
              this.push({ t: this.time, type: 'tourEndTell', npc: n.def.id, ...(s.endTell.lineKey ? { lineKey: s.endTell.lineKey } : {}), ...(s.endTell.sfx ? { sfx: s.endTell.sfx } : {}) });
            } else if (!s.endTell && n.mode === 'tell' && n.tellKind === 'turn' && def.returnTellLineKey) {
              // endTell 없는 목적지의 복귀 전조(BUG-018) 말풍선
              st!.endTellShown.add(i);
              this.push({ t: this.time, type: 'tourEndTell', npc: n.def.id, lineKey: def.returnTellLineKey });
            }
          });
          continue;
        }
        // 교체됨(thenPatrol로 앉음 또는 다른 규칙이 바꿈)
        const back = this.floor.findNpc((n) => n.def.actorId === def.actorId && !!n.def.seated && n.def.patrolId === def.seatPatrolId);
        st.npc = null;
        if (back) this.push({ t: this.time, type: 'tour', actor: def.actorId, stage: 'seated', index: st.index - 1, npc: back.def.id });
        continue;
      }
      if (this.phase !== 'day' || st.next >= def.atSec.length) continue;
      if (this.dayTime < def.atSec[st.next]!) continue;
      const latest = Math.min(def.latestStartSec, def.latestStartByTour?.[st.next] ?? Infinity);
      if (this.dayTime > latest) {
        this.push({ t: this.time, type: 'tour', actor: def.actorId, stage: 'skipped', index: st.next });
        st.next++;
        continue;
      }
      if (this.frozenAll || this.qteActive || this.greetState !== 'idle') continue;
      if (this.ceoState !== 'none' && this.ceoState !== 'pending' && this.ceoState !== 'skipped' && this.ceoState !== 'done' && this.ceoState !== 'cancelled') continue;
      const seat = this.floor.findNpc((n) => n.def.actorId === def.actorId && !!n.def.seated && n.def.patrolId === def.seatPatrolId);
      // T-162: 통화(phone, 시선 없음) 중이면 끝날 때까지 기다리되, 이번 스텝이 출발 마감의 마지막 기회면 통화를 끊고 출발(계획 = 출발).
      // 돌아보기·전조 중에는 마감이어도 끊지 않음(시선 규칙 유지)
      const lastChance = this.dayTime + this.content.floor.rules.fixedStepSec > latest;
      if (!seat || seat.suppressed || !(seat.mode === 'wait' || (seat.mode === 'phone' && lastChance))) continue;
      const route = def.routes[st.next] ?? def.routes[def.routes.length - 1] ?? [];
      if (route.length === 0) { st.next++; continue; }
      const sw = seat.def.waypoints[0]!;
      // BUG-018: 일어나기·목적지 대기·복귀 전조의 끝은 모두 '걷기 방향 몸 돌림 전조'(departTellSec, 시선 없음, 화면 밖 화살표 선행)로 끝난다
      const rt = def.returnTellSec ?? 0;
      const wps: WaypointDef[] = [
        { x: sw.x, y: sw.y, waitSec: def.standTellSec, departTellSec: def.standTellSec, lookChance: 0, coneOff: true, stopId: 'stop_tour_stand', ...(sw.facing ? { facing: sw.facing } : {}) },
      ];
      for (const s of route) {
        wps.push({
          x: s.tile.x, y: s.tile.y, waitSec: s.waitSec, lookChance: s.lookChance ?? 0, stopId: `stop_tour_${s.id}`,
          ...(!s.endTell && rt > 0 ? { departTellSec: rt } : {}),
          ...(s.facing ? { facing: s.facing } : {}),
        });
        // 복귀 전조(endTell): 같은 칸에서 sec 동안 시선 없이 몸 돌림 전조
        if (s.endTell) wps.push({ x: s.tile.x, y: s.tile.y, waitSec: s.endTell.sec, departTellSec: s.endTell.sec, lookChance: 0, coneOff: true, stopId: `stop_tour_end_${s.id}`, ...(s.facing ? { facing: s.facing } : {}) });
      }
      // 자리 도착 → 앉기(sitSec, 콘 없음, T-155). 없으면 바로 앉은 순찰로 교체
      wps.push({ x: sw.x, y: sw.y, waitSec: def.sitSec ?? 0, lookChance: 0, ...(def.sitSec ? { coneOff: true, stopId: 'stop_tour_sit', ...(sw.facing ? { facing: sw.facing } : {}) } : {}) });
      const { phone: _p, coneActiveIn: _c, idleSecRange: _i, ...base } = seat.def;
      const tour: NpcDef = {
        ...base, id: `${seat.def.id}_tour`, patrolId: `${def.seatPatrolId}_tour`, seated: false, loop: false,
        thenPatrol: def.firstLookPlain ? `${def.seatPatrolId}#after_tour` : def.seatPatrolId, waypoints: wps,
        ...(def.speedTilesPerSec !== undefined ? { speedTilesPerSec: def.speedTilesPerSec } : {}),
        ...(def.coneActiveIn ? { coneActiveIn: def.coneActiveIn } : {}),
        ...(def.glanceBackChancePerTile !== undefined ? { glanceBackChancePerTile: def.glanceBackChancePerTile } : {}),
      };
      let npc: PatrolNpc;
      try { npc = this.floor.replaceNpc(seat, tour); } catch { st.next++; continue; } // 경로 없음(생성 층 오류) → 이 회차 건너뜀
      const from = def.fromInterrupt?.[st.next] ?? null;
      st.npc = npc;
      st.route = route;
      st.endTellShown = new Set();
      st.cutShort = false;
      st.hurry = false;
      st.next++;
      st.index++;
      const first = route[0]!;
      this.push({
        t: this.time, type: 'tour', actor: def.actorId, stage: 'stand', index: st.index - 1, npc: npc.def.id,
        ...(first.bubbleIcon ? { icon: first.bubbleIcon } : {}), ...(first.lineKey ? { lineKey: first.lineKey } : {}), ...(def.standSfx ? { sfx: def.standSfx } : {}),
      });
      this.tutorial('tourStand');
      if (from) { this.noteInterrupt(from); this.tutorial(`int:${from}`); }
    }
  }

  // ── 위계 연쇄 H1·H2(본부장 → 팀장 인사·길막) ─────────────────

  private greetingStep(dt: number): void {
    const g = this.content.greeting;
    if (!g || this.frozenAll) return;
    const boss = this.floor.findNpc((n) => n.def.actorId === g.bossActorId && n.mode !== 'spawn');
    const z = this.content.zones.find((zz) => zz.id === g.zoneId);
    const inZ = !!boss && !!z && (() => { const t = tileOf(boss); const [x, y, w, h] = z.rect; return t.x >= x && t.y >= y && t.x < x + w && t.y < y + h; })();
    if (this.greetSeat) this.greetSeatStep(dt, inZ, g);
    if (this.greetState === 'idle') {
      if (!inZ) { this.greetSkipUntilLeave = false; return; }
      if (this.greetSkipUntilLeave) return;
      const tl = this.floor.findNpc((n) => n.def.actorId === g.greeterActorId && !!n.def.seated && n.def.patrolId === this.content.patrols['p_tl_seat']?.patrolId);
      if (!tl || tl.mode === 'talk' || (tl.mode === 'tell' && tl.tellKind === 'talk')) return;
      const seat = tl.def.waypoints[0]!;
      // BUG-088(T-400): 퇴근 must 전에 인사 지점까지 갔다 자리로 돌아올 수 없으면 인사 생략(본부장이 구역을 나갈 때까지 다시 안 봄)
      const must = this.greetMustSec(g.greeterActorId);
      const late = must !== null && this.content.dayPhaseSec - this.dayTime <= must + 25;
      if (late) {
        const out = this.walkSecTo(tl, seat, g.greetSpot), back = this.walkSecTo(tl, g.greetSpot, seat);
        if (this.content.dayPhaseSec - this.dayTime <= must! + out + back) {
          // BUG-089(T-408): 생략 대신 자리에서 인사(착석 유지, 콘 꺼짐). 본부장이 구역을 나갈 때까지 다시 안 봄
          this.greetSkipUntilLeave = true;
          if (this.greetSeat) return;
          this.greetSeat = { npc: null, t: 0, out, back, held: 0, resume: 0, done: -1 };
          this.greetSeatStep(0, inZ, g);
          if (g.lineKey) this.push({ t: this.time, type: 'say', npc: tl.def.id, key: g.lineKey, sec: 1.8 });
          return;
        }
      }
      const def: NpcDef = {
        ...tl.def, id: `${tl.def.id}_greet`, patrolId: `${tl.def.patrolId ?? 'tl'}_greet`, seated: false, loop: false, coneOff: true,
        thenPatrol: tl.def.patrolId ?? 'p_tl_seat',
        waypoints: [
          { x: seat.x, y: seat.y, waitSec: 0 },
          { x: g.greetSpot.x, y: g.greetSpot.y, waitSec: 0, stopId: 'stop_tl_greet', holdForReport: true, facing: 'down', coneOff: true },
          { x: seat.x, y: seat.y, waitSec: 0 },
        ],
      };
      const { talk: _t, phone: _p, fake: _f, doubleLook: _d, ...rest } = def;
      const n = this.floor.replaceNpc(tl, rest);
      if (late) n.noGlance = true; // BUG-088: 퇴근 직전 인사는 걷는 중 새 돌아보기 없음(복귀 시간 보장, 순회 '급함'과 같은 처리)
      this.greetState = 'greeting';
      this.greetTimer = 0;
      this.greetHeld = 0;
      if (g.lineKey) this.push({ t: this.time, type: 'say', npc: n.def.id, key: g.lineKey, sec: 1.8 });
      return;
    }
    const greeter = this.floor.findNpc((n) => n.def.actorId === g.greeterActorId);
    if (!greeter || greeter.def.seated) { this.greetState = 'idle'; return; }
    if (this.greetState === 'greeting') {
      if (greeter.mode === 'hold') this.greetHeld += dt;
      const cap = this.content.greeting?.holdMaxSec;
      if (cap !== undefined && greeter.mode === 'hold' && this.greetHeld >= cap) {
        greeter.release(); this.greetState = 'returning'; this.greetSkipUntilLeave = inZ;
        return;
      }
      // BUG-088(T-400): 퇴근 must 전 착석에 필요한 복귀 시간만 남으면 인사 대기를 끊고 자리로
      const must = this.greetMustSec(g.greeterActorId);
      const backSec = must === null ? 0 : this.walkSecTo(greeter, tileOf(greeter), greeter.def.waypoints[greeter.def.waypoints.length - 1]!);
      if (must !== null && greeter.mode === 'hold' && this.content.dayPhaseSec - this.dayTime <= must + 25
        && this.content.dayPhaseSec - this.dayTime <= must + backSec + this.content.floor.rules.fixedStepSec) {
        greeter.noGlance = true; greeter.release(); this.greetState = 'returning'; this.greetSkipUntilLeave = inZ;
        // BUG-089(T-408): 남은 인사(본부장이 구역에 있는 동안, 상한까지)는 자리에 앉은 뒤 이어서(콘 꺼짐). 앉기 전에 끝나면 그대로 해제
        if (!this.greetSeat) this.greetSeat = { npc: null, t: 0, out: 0, back: backSec, held: this.greetHeld, resume: inZ ? 0 : this.greetTimer, done: -1 };
        return;
      }
      if (inZ) { this.greetTimer = 0; return; }
      this.greetTimer += dt;
      if (this.greetTimer >= g.resumeDelaySec && greeter.mode === 'hold') { greeter.release(); this.greetState = 'returning'; }
    }
  }

  /** BUG-089(T-408): 자리에서 인사 진행 — 가는 걸음 → 대기(구역 안이면 계속, holdMaxSec 상한) → resumeDelaySec → 돌아오는 걸음 → 콘 복귀 */
  private greetSeatStep(dt: number, inZ: boolean, g: GreetingDef): void {
    const s = this.greetSeat!;
    s.t += dt;
    let fin = false;
    if (s.t >= s.out) {
      if (s.done < 0) {
        const capped = g.holdMaxSec !== undefined && s.held >= g.holdMaxSec;
        if (inZ && !capped) { s.held += dt; s.resume = 0; }
        else if (!capped && (s.resume += dt) < g.resumeDelaySec) { /* 본부장 떠난 뒤 잠깐 더 */ }
        else s.done = s.t;
      }
      fin = s.done >= 0 && s.t - s.done >= s.back;
    }
    if (s.npc && !this.floor.npcs.includes(s.npc)) s.npc = null; // 다른 교체(퇴근 단계 인사 등)로 사라짐
    if (!s.npc) {
      if (fin) { this.greetSeat = null; return; }
      // 끊고 돌아온 인사: 자리에 앉으면 그때부터 자리에서 인사
      const tl = this.floor.findNpc((n) => n.def.actorId === g.greeterActorId && !!n.def.seated && n.def.patrolId === this.content.patrols['p_tl_seat']?.patrolId);
      if (!tl || tl.mode === 'talk' || tl.suppressed) return;
      s.npc = tl;
      tl.suppressed = true;
      tl.mode = 'hold'; // 인사하는 동안 자리 돌아보기·전조 없음(걸어서 인사할 때와 같음). 끝나면 새 자리 순찰로 교체
      return;
    }
    // 길게 보기(v5 ⑥)는 걸어서 인사하고 돌아왔을 때처럼 '자리 비움 직후'로 셈(복귀하자마자 길게 보기 방지)
    if (this.phase === 'day') this.llLeadAwayAt = this.dayTime;
    if (!fin) return;
    this.greetSeat = null;
    // 걸어서 인사 → 자리 복귀(thenPatrol = patrols[patrolId])와 같게 새 자리 순찰로 교체(같은 id·자리라 착석 위치는 그대로)
    this.floor.replaceNpc(s.npc, this.content.patrols[s.npc.def.patrolId ?? 'p_tl_seat'] ?? s.npc.def);
  }

  // ── T-151 성별 시설 ─────────────────────────────────────

  private playerInMineFacility(): boolean {
    if (this.facMine.size === 0) return false;
    const t = this.floor.player.tile;
    return this.facMine.has(t.y * this.floor.map.width + t.x);
  }

  /** C4 청소 중인가 */
  get cleaningActive(): boolean { return this.cleaningUntil !== null && this.time < this.cleaningUntil; }
  /** C4 청소 남은 초(표지·칩 표시) */
  get cleaningLeftSec(): number { return this.cleaningUntil === null ? 0 : Math.max(0, this.cleaningUntil - this.time); }

  /** 청소 중 이 미션의 목적지: 우회 칸 / undefined = 평소대로 / null = 갈 곳 없음(기다리기) */
  private cleaningDetourFor(m: MissionRuntime): Tile | undefined | null {
    const cl = this.content.facility?.cleaning;
    if (!cl || cl.missionId !== m.def.id || !this.cleaningActive || this.playerInMineFacility()) return undefined;
    return cl.detourStall ?? null;
  }

  private cleaningToast(): void {
    const cl = this.content.facility?.cleaning;
    if (cl) this.push({ t: this.time, type: 'toast', key: cl.signKey });
  }

  /** 다른 쪽 시설(문·안) 탭 = 안내만, 경로 없음. 청소 중인 내 화장실 탭 = 표지 안내 */
  private facilityTapBlocked(tx: number, ty: number): boolean {
    const fac = this.content.facility;
    if (!fac) return false;
    const i = ty * this.floor.map.width + tx;
    if (this.facOther.has(i)) { this.push({ t: this.time, type: 'toast', key: fac.otherDoorHintKey }); return true; }
    if (this.cleaningActive && !this.playerInMineFacility() && fac.restroom.mine.tiles.some((t) => t.x === tx && t.y === ty)) { this.cleaningToast(); return true; }
    return false;
  }

  /** 말걸기 전조 중 내 쪽 시설 문을 지나면 취소(D-054 시설 버전, S-05: 말 걸던 인물은 제자리 정지 후 원래 경로) */
  private facilityTalkCancel(): void {
    const fac = this.content.facility;
    if (!fac?.talkCancelAtMineDoor || !this.playerInMineFacility()) return;
    for (const n of this.floor.npcs) {
      if (n.mode === 'tell' && n.tellKind === 'talk' && n.cancelTalkInPlace(this.content.facility?.talkCancelNpcHoldMinSec ?? 0)) {
        this.floor.pushEvent({ t: this.time, type: 'talkCancel', npc: n.def.id, reason: 'door' });
        this.push({ t: this.time, type: 'say', npc: n.def.id, key: fac.talkCancelLineKey, sec: 1.4 });
      }
    }
  }

  /** 지금 본부장 화장실 들름 중인 NPC와 상태(표시: 같은/다른 성별 표식, 머리 위 '!', 문 '!') */
  facilityStopView(): { npc: PatrolNpc; relation: 'same' | 'other'; stage: 'tell' | 'walk' | 'inside'; cue: boolean; door: Tile } | null {
    const st = this.content.facility?.stop;
    if (!st || !this.facRun) return null;
    return { npc: this.facRun.npc, relation: st.relation, stage: this.facRun.stage, cue: this.facCueLeft > 0, door: st.target.door };
  }

  /** INT-10 facilityStop: 길목 노드 → (전조 tellSec) → 문 → 세면대 insideSec → 문 → 노드 → 원래 경로 */
  private facilityStopStep(): void {
    const st = this.content.facility?.stop;
    if (!st) return;
    const inTarget = (t: Tile) => st.target.tiles.some((q) => q.x === t.x && q.y === t.y);
    const run = this.facRun;
    if (run) {
      const npc = run.npc;
      if (!this.floor.npcs.includes(npc)) { this.facRun = null; return; }
      const nt = tileOf(npc);
      const inside = inTarget(nt);
      if (run.stage === 'tell' && npc.waypointIndex >= 1) run.stage = 'walk';
      if (inside && run.stage !== 'inside') {
        run.stage = 'inside';
        npc.suppressed = true; // 시설 안: 층 콘 끔 + 콘 그래픽 없음(S-01, insideCone.renderCone false)
        this.push({ t: this.time, type: 'facility', stage: 'enter', relation: st.relation, npc: npc.def.id });
        if (st.relation === 'other' && st.awayToastKey) this.push({ t: this.time, type: 'toast', key: st.awayToastKey });
      } else if (!inside && run.stage === 'inside') {
        npc.suppressed = false;
        this.push({ t: this.time, type: 'facility', stage: 'exit', relation: st.relation, npc: npc.def.id });
        this.facRun = null;
        return;
      }
      // C3 판정만(콘 그래픽 없음): 같은 성별 날, 내 화장실 세면대·바닥(칸 제외)에서 판정용 시선에 걸리면 한 번만
      if (run.stage === 'inside' && st.relation === 'same' && !run.seen) {
        const p = this.floor.player;
        const pt = p.tile;
        const inStall = pt.x === st.target.stall.x && pt.y === st.target.stall.y;
        if (inTarget(pt) && !inStall && canSee(this.floor.map, npc.pos, npc.facing, st.cone, p.pos)) {
          run.seen = true;
          if (st.suspicionOnce > 0) addSuspicion(this.floor.suspicion, this.content.floor.rules.suspicion, st.suspicionOnce);
          this.facCueLeft = Math.max(st.cueMinSec, st.stopSec);
          if (st.stopSec > 0) p.forceTalk(st.stopSec);
          this.push({ t: this.time, type: 'facility', stage: 'seen', relation: 'same', npc: npc.def.id });
          if (st.meetLineKey) this.push({ t: this.time, type: 'say', npc: npc.def.id, key: st.meetLineKey, sec: Math.max(st.stopSec, st.cueMinSec) });
          if (st.reactionKey) this.push({ t: this.time, type: 'toast', key: st.reactionKey });
          if (this.floor.suspicion.value >= this.content.floor.rules.suspicion.max) this.caughtBy = 'director';
        }
      }
      return;
    }
    if (this.phase !== 'day' || this.facStops >= st.maxPerDay || this.frozenAll) return;
    if (st.skipIfCeo && this.ceoOnFloor) return;
    const dt = this.content.floor.rules.fixedStepSec;
    for (const npc of this.floor.npcs) {
      if (npc.def.actorId !== 'director' || npc.mode !== 'walk' || npc.def.seated) continue;
      // T-157 trigger enter_node_tile: 노드 칸(floor) 기준. 'center'면 기존(노드 중심 통과)
      const node = st.triggerMode === 'tile'
        ? st.nodes.find((q) => Math.floor(npc.x) === q.x && Math.floor(npc.y) === q.y)
        : st.nodes.find((q) => Math.hypot(npc.x - (q.x + 0.5), npc.y - (q.y + 0.5)) <= npc.def.speedTilesPerSec * dt + 1e-6);
      if (!node) continue;
      const d = npc.def;
      const rest = d.waypoints.slice(npc.waypointIndex + 1);
      const sink = st.target.sink ?? st.target.stall;
      const at = (t: Tile, waitSec: number, extra: Partial<WaypointDef> = {}): WaypointDef => ({ x: t.x, y: t.y, waitSec, lookChance: 0, ...extra });
      const wps: WaypointDef[] = [
        at(node, st.tellSec), at(st.target.door, 0), at(sink, st.insideSec, st.sinkFacing ? { facing: st.sinkFacing } : {}), at(st.target.door, 0), at(node, 0), ...rest,
      ];
      const { spawnTellSec: _s, ...base } = d;
      const nd: NpcDef = { ...base, waypoints: wps, loop: false, despawnAtEnd: d.despawnAtEnd === true || d.loop === false };
      const nn = this.floor.replaceNpc(npc, nd);
      this.facRun = { npc: nn, stage: 'tell', seen: false };
      this.facStops++;
      this.push({ t: this.time, type: 'facility', stage: 'tell', relation: st.relation, npc: nn.def.id });
      if (st.relation === 'same') this.tutorial('facilityTell:same');
      return;
    }
  }

  private scriptHint(type: string, interruptId: string): void {
    for (const b of this.content.scripted) {
      if (b.type === type && b['interruptId'] === interruptId && typeof b['hintKey'] === 'string') this.hint(b['hintKey'] as string);
    }
  }

  private tutorial(trigger: string): void {
    // T-428: 탭 모드에는 '자리에서 멈추면 앉아요'(tut_sit)를 띄우지 않음(tapMove._stringSwapNote)
    for (const id of this.content.tutorialIds) if (tutorialTrigger(id) === trigger && !(this.floor.tm && id === 'tut_sit')) this.hint(`tutorial.${id}`);
  }

  private hint(key: string): void {
    if (this.hintsShown.has(key)) return;
    this.hintsShown.add(key);
    this.push({ t: this.time, type: 'hint', key });
  }

  // ── FloorSim 이벤트 후처리 ──────────────────────────────

  private floorEvents: SimEvent[] = [];

  /** FloorSim 이벤트(이번 스텝). 표시 쪽이 사운드·연출에 씀 */
  drainFloorEvents(): SimEvent[] { const e = this.floorEvents; this.floorEvents = []; return e; }

  private collectFloorEvents(): void {
    for (const e of this.floor.drainEvents()) {
      this.floorEvents.push(e);
      if (e.type === 'bump') {
        // M9: 다른 쪽 시설 문·청소 중인 내 화장실 문에 부딪히면 기존 안내 토스트
        const [vx, vy] = DIR_VEC[e.dir];
        this.facilityTapBlocked(e.x + vx, e.y + vy);
      } else if (e.type === 'blockedStop') {
        this.resumeMission = this.pendingMission; this.pendingMission = null; this.dashOff();
        const k = this.floor.tm?.blocked.hintKey;
        if (k) this.push({ t: this.time, type: 'toast', key: k });
      } else if (e.type === 'closeCall') {
        for (const m of this.missions) if (m.run && m.startedAt !== null && (m.state === 'active' || m.state === 'carry' || m.state === 'open')) m.run.closeCalls++;
        this.addPoints(this.content.scoring.closeCallBonusPoints);
        this.push({ t: this.time, type: 'closeCall', points: this.content.scoring.closeCallBonusPoints });
        this.stats.closeCalls++;
        this.lastSafeAt = this.time;
        this.push({ t: this.time, type: 'safe', nth: this.stats.closeCalls, scored: true });
      } else if (e.type === 'closeCallOver') {
        // T-199 F2: 점수 상한을 넘은 아슬아슬도 연출·통계는 매번(점수·미션 변형 조건 불변)
        this.stats.closeCalls++;
        this.lastSafeAt = this.time;
        this.push({ t: this.time, type: 'safe', nth: this.stats.closeCalls, scored: false });
      } else if (e.type === 'talkCancel') {
        this.stats.talkDodged++;
      } else if (e.type === 'talkWarn') {
        const npc = this.floor.findNpc((n) => n.def.id === e.npc);
        const intId = npc?.def.actorId ? this.content.actors[npc.def.actorId]?.talkEnabledBy : undefined;
        if (intId) this.scriptHint('talk_hint', intId);
      } else if (e.type === 'talk') {
        this.stats.talked++;
        if (this.content.fun?.combo?.breakOnTalked) this.comboBreak();
        const npc = this.floor.findNpc((n) => n.def.id === e.npc);
        const intId = npc?.def.actorId ? this.content.actors[npc.def.actorId]?.talkEnabledBy : undefined;
        if (intId) {
          this.noteTalk(intId);
          const int = this.content.interrupts.find((i) => i.id === intId);
          const pts = int ? numOr(int.effect['earlyLeavePoints'], 0) : 0;
          if (pts > 0) this.addPoints(pts);
        }
      } else if (e.type === 'tell') {
        this.coverHintOnTell(e.npc);
        // T-214 ⑦ 포스트잇: 팀장 돌아보기 전조 count회 +sec초(길게 보기 포함)
        const gm = this.giftMemo;
        // T-376 백미러 메모: 대표님 외 전체 +v초. 포스트잇 선물과 같은 종류 → 겹치면 큰 값 하나(꺼진 판 craft = null → 0)
        const cn = this.craft ? this.floor.findNpc((x) => x.def.id === e.npc) : undefined;
        const ca = cn && cn !== this.ceoNpc && cn !== this.elevNpc ? this.craft!.tellAdd(cn.def.actorId) : 0;
        if (gm) {
          const n = this.floor.findNpc((x) => x.def.id === e.npc);
          if (n && n.def.actorId === 'team_lead' && n.extendTell(Math.max(gm.sec, ca)) && --gm.left <= 0) { this.giftMemo = null; this.push({ t: this.time, type: 'gift', stage: 'end', id: 'gift_memo', kind: 'good', npc: '' }); }
          else if (ca > 0 && n && n.def.actorId !== 'team_lead') n.extendTell(ca);
        } else if (ca > 0 && cn) cn.extendTell(ca);
      } else if (e.type === 'caught') {
        let best: PatrolNpc | null = null;
        this.floor.npcs.forEach((n, i) => { if (this.floor.seeing[i] && (!best || n.gazeMultiplier > best.gazeMultiplier)) best = n; });
        const b = best as PatrolNpc | null;
        if (b) this.caughtBy = b.def.actorId ?? null;
      }
    }
  }

  private push(e: DayEvent): void { this.events.push(e); }
}

// ── 보조 함수 ─────────────────────────────────────────────

/** 말걸기 시계 조건(데이터 이름 → 범위). 기준 시각 = content.clock.earlyLeaveBeforeMin. *_early_leave는 이름 변경 대비 별칭 */
const EARLY_LEAVE_CONDS: Readonly<Record<string, 'leave' | 'any'>> = {
  leave_phase_before_1800: 'leave', clock_before_1800: 'any',
  leave_phase_before_early_leave: 'leave', clock_before_early_leave: 'any',
};

function numOr(v: unknown, d: number): number { return typeof v === 'number' ? v : d; }
function numStr(v: unknown): string { return typeof v === 'string' ? v : ''; }

function seesPlayer(floor: FloorSim, npc: PatrolNpc): boolean {
  const i = floor.npcs.indexOf(npc);
  return i >= 0 && floor.seeing[i] === true;
}

function inZone(c: DayContent, zoneId: unknown, t: Tile, legendZone: string | null): boolean {
  if (typeof zoneId !== 'string') return false;
  if (legendZone === zoneId) return true;
  const z = c.zones.find((zz) => zz.id === zoneId);
  if (!z) return false;
  const [x, y, w, h] = z.rect;
  return t.x >= x && t.y >= y && t.x < x + w && t.y < y + h;
}

/** stopId 웨이포인트부터 시작하는 순찰(퇴근 '미리 서 있음'·'회의 끝'), 그 지점 대기 = waitSec */
function sliceFromStop(def: NpcDef, stopId: string, waitSec: number, dropSpawnTell = true): NpcDef {
  const i = def.waypoints.findIndex((w) => w.stopId === stopId);
  if (i < 0) return def;
  const wps: WaypointDef[] = def.waypoints.slice(i).map((w, k) => (k === 0 ? { ...w, waitSec } : w));
  const out: NpcDef = { ...def, waypoints: wps };
  if (dropSpawnTell) { const { spawnTellSec: _s, ...rest } = out; return rest; }
  return out;
}

/** 순찰이 stopId에 도착하기까지 예상 시간(등장 전조 + 경로 길이 ÷ 속도 + 앞 정지 대기) */
function etaToStop(def: NpcDef, stopId: string, floor: FloorSim): number {
  let sec = def.spawnTellSec ?? 0;
  const wps = def.waypoints;
  for (let i = 0; i < wps.length - 1; i++) {
    if (wps[i]!.stopId === stopId) break;
    if (i > 0) sec += wps[i]!.waitSec;
    const a = wps[i]!, b = wps[i + 1]!;
    sec += pathLen(floor, a, b) / def.speedTilesPerSec;
    if (b.stopId === stopId) break;
  }
  return sec;
}

function pathLen(floor: FloorSim, a: Tile, b: Tile): number {
  // NPC는 동적 차단 없이 지도만 본다
  const path = floorPath(floor, a, b);
  return path ?? Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function floorPath(floor: FloorSim, a: Tile, b: Tile): number | null {
  const p = findPath(floor.map, a, b);
  return p ? p.length : null;
}

/**
 * T-175 아이템을 판 콘텐츠에 적용(새 객체, 원본 캐시는 그대로).
 * - 이동: playerSpeedTilesPerSec × moveMul + 화면 밖 화살표 '접촉까지 남은 시간' 선행 조건(contactLeadSec)
 * - 미션: itemBoost 진행 수치 × missionMul(퇴근 제외)
 */
/** T-282 ③친구 고자질 동료 순찰 id(live/snitch.ts가 만듦). 이 id가 없으면(기본) 동작은 기존과 같다 */
export const SNITCH_FRIEND_PATROL = 'p_snitch_friend';

/** T-282: 판 콘텐츠에 친구 고자질 동료 순찰을 끼움(앉은 기본 동료 자리를 대신함). 층·판정 수치는 그대로 */
export function withSnitchRoute(c: DayContent, def: NpcDef): DayContent {
  const npcs = c.floor.level.npcs.map((n) => (n.actorId === 'snitch' && n.seated ? def : n));
  return { ...c, floor: { ...c.floor, level: { ...c.floor.level, npcs } } };
}

export function contentWithItems(c: DayContent, it: DayItems | undefined): DayContent {
  if (!it) return c;
  let out = c;
  if (it.moveMul && it.moveMul !== 1) {
    const r = c.floor.rules;
    out = { ...out, floor: { ...out.floor, rules: {
      ...r, playerSpeedTilesPerSec: r.playerSpeedTilesPerSec * it.moveMul,
      ...(it.contactLeadSec !== undefined ? { contactLeadSec: it.contactLeadSec } : {}),
      // BUG-034(D-163 ②): 화면 밖 위·아래 접근 가산 칸도 이동 배율만큼 늘리고, 방향 전환 전조 중인 인물도 새 방향으로 판정(더 빨리 다가가도 선행 시간이 줄지 않게). 배율 1(아이템 없음)은 불변
      ...(r.belowApproach ? { belowApproach: { ...r.belowApproach, extraRangeTiles: r.belowApproach.extraRangeTiles * it.moveMul, includeTurnTell: it.moveMul > 1 || !!r.belowApproach.includeTurnTell } } : {}),
      ...(r.aboveApproach ? { aboveApproach: { ...r.aboveApproach, extraRangeTiles: r.aboveApproach.extraRangeTiles * it.moveMul, includeTurnTell: it.moveMul > 1 || !!r.aboveApproach.includeTurnTell } } : {}),
    } } };
  }
  if (it.missionMul && it.missionMul !== 1) {
    const k = it.missionMul;
    out = { ...out, missions: out.missions.map((m) => {
      const ops = it.missionBoosts?.[m.id] ?? m.itemBoost;
      return !ops || ops.length === 0 ? m : { ...m, params: applyItemBoost(m.params, ops, k) };
    }) };
  }
  return out;
}
