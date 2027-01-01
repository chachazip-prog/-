import Phaser from 'phaser';
import { animate } from '../render/animate';
import { AdFlow } from '../ads/adFlow';
import { audio, bgmHysteresisSec } from '../audio/audio';
import { buildSoundCues, tellSfxFor, type SoundCues } from '../audio/cues';
import { DangerStageTracker, stageThresholdsFromCues, type DangerStage } from '../audio/dangerStage';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, cameraViewNow, deckBottomPx, deckLiftPx, topLinePx, topSafePx } from '../config/display';
import { HEAD_COMMENT_WRAP_PX, placeHeadComment } from '../ui/headCaption';
import { CraftFx } from './craftFx';
import { FunXFx, stampFx, stampToday } from './funXFx';
import type { SeatProtoFx, SeatFxHost } from './seatProtoFx';
import type { FailTarget, RetryProto } from './retryProtoFx';
import type { MoreFxHost, MoreProtoFx } from './moreProtoFx';
import { protoHooks } from '../core/day/protoHooks';
import { takeCraftAttempt } from '../state/craftAttempts';
import { getStrings, lastAuthoredDay, loadDayContent, loadRaceContent } from '../content';
import { DaySim, conePolygon, isGateOnly, withSnitchRoute, zoneAt, type DayEvent, type PatrolNpc, type SimEvent, type Threat } from '../core';
import type { ActionKind } from '../core/day/daySim';
import { onPlayfield, tapTile } from '../input/tapTile';
import { controlHandOr } from '../state/controlHand';
import { BoomFx } from './boomScenes';
import { MotionFx } from './motionFx';
import { RageMeter, ThumbBar, thumbDeck } from './thumbFx';
import { LessonFx, lessonWanted } from './lessonFx';
import { deckLayout, type DeckLayout } from '../ui/deckLayout';
import { TapBar } from '../ui/tapBar';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { applyDayResult, loadProgress, saveProgress } from '../state/progress';
import { UiButton } from '../ui/button';
import { color, overlay, pulseAlpha } from '../render/palette';
import { ATLAS_KEY, coneOverlayKeys, edgeArrowKey, facing4, spriteKeyFor, type Facing4 } from '../render/sprites';
import { TILE, buildTileLayout, missingArt } from '../render/tilemap';
import { bakeFloorLight } from '../render/floorLight';
import { iconFallback } from '../render/sprites';
import { clampHeadMarkY, halfWiden, headLift, REF_CHAR_H, charSizeOf } from '../render/charMetrics';
import { CoworkerExpression, PlayerExpression, exprCfgOf, isCoworkerKey, watcherExpression, type CoworkerExpr, type ExprCfg, type PlayerExpr, type WatcherExpr } from '../render/expression';
import { FaceOverlay } from '../render/faceOverlay';
import { FaceWindow } from '../render/faceWindow';
import type { Mood } from '../render/bigHead';
import { evoNow } from '../render/evoSprite';
import { danger } from '../core/day/hideDanger';
import { Hud, missionChipLabel, type BorderStage } from '../ui/hud';
import type { PlayerVariant } from '../content/gender';
import { addPixelText, fitPanel, placeText, setGap, setPixelText, setWrap, textBox, type UIText } from '../ui/pixelText';
import { SceneKey } from './keys';
import type { ItemId } from '../core/day/items';
import type { HelperCode } from '../meta/invite';
import type { HelperEffect } from '../meta/config';
import { gameV4Init, GameV4 } from './gameV4';
import { FunFx } from './funFx';
import { V5Fx } from './v5Fx';
import { GrowthFx } from './growthFx';
import { evoOf, evoLookOfRank } from '../content/evoRules';
import { openEvoCard, saveLookSeen, type EvoCard } from '../ui/evoCard';
import { TensionFx } from './tensionFx';
import { LocalTensionFx, RETURNEE_SPRITES } from './localTensionFx';
import { growthOf } from '../content/growthRules';
import { addTitles, loadTitles } from '../state/progress';
import { v4, companyNameNow } from '../state/v4';
import { removeAdsEntitled } from '../state/services';
import { onAdGrant } from '../meta/inventory';
import { loadInventory, loadProfile, saveInventory } from '../state/progress';
import { openPicker } from '../ui/v4ui';
import type { CompanySceneData } from './CompanyScene';
import type { StageSelectData } from './StageSelectScene';
import type { PrepSceneData } from './PrepScene';
import { liveLeague, liveRace, takeRaceRun, todayVariant, type RaceRun } from '../live';
import type { DailyVariant } from '../live/daily';
import { armGhostRun, challengeLine, counterShareN, social, takeGhostRun, type GhostRun } from '../social';
import { habitDebut, hideDef } from '../content/hideDay';
import { teaserLine } from '../content/teaser';
import { ALBUM, loadAlbum, saveAlbum, shotOf, type CaughtFacts } from '../meta/album';
import { addTry, armTodayRun, loadToday, mdOf, saveToday, takeTodayRun, todayContent, todayShare, type TodayRun } from '../meta/today';
import { buildResultShare } from '../meta/resultShare';
import { PHOTO, capturePhoto, drawPhotoCard } from '../ui/photoCard';
import type { SocialFx } from '../social/fx';
import { tk } from '../ui/v4ui';
import type { CinePlayer, CineHost } from './cinePlayer';
import { cineOn, goalMarks, goalsToday, logGoals, startCine, startIntro } from './cineFlow';
import { drawGoalRow, GOAL_ROW, goalRowInPanel } from './goalRow';
import { goalBoardOf, type DayGoals } from '../content/goals';
import { scenarioDisplay } from './scenarioUi';
import { debugParam } from '../config/debugQuery';
import { MomentFx } from './momentFx';
import { caughtFull, momentsOf, startFull, winFull } from '../content/momentsRules';
import { bumpFatigue, fatigueNow, reduceFxNow, vibrate } from '../state/fxSettings';
import { cinematicsOf, endlessStartDay, rankFirstDays } from '../content/cinematics';
import { cineSettingNow } from '../state/cine';
import { exitPath, habitBoss, leadHabit, prologueMarks, prologueOf, type ProMark, type ProPlay, type PrologueDef } from '../content/prologue';
import { MapRecall, ProloguePlayer } from './prologueFx';

/** v4 결과 화면을 쓰는가(출근부·랭킹·회사 이름·아이템·동료 중 하나라도 켜짐). 모두 꺼져 있으면 지금 결과 화면 그대로 */
function v4ResultOn(): boolean { const f = v4().flags; return f.stages || f.leaderboard || f.company || f.items || f.helper; }


/** 렌더링 기준값 (게임플레이 수치 아님) */
const CONE_RAYS = 14;
/** 캐릭터 발밑이 타일 중심보다 아래로 내려오는 px (스타일 가이드 §4: depth = 발밑 y) */
const FOOT_PX = 6;
/** T-374: 앞 가구가 뒤 줄 사람의 발을 이만큼(px) 넘게 덮으면 반투명 대상(표시 전용) */
const OCCLUDE_MIN_PX = 4;
/** 말걸기 전조 시 NPC가 플레이어 쪽으로 다가서는 표시 거리(px) — 판정 위치는 그대로 */
const TALK_LEAN_PX = 2;
const ARROW_MARGIN = 9;
const TOAST_SEC = 1.4;
const D = { ground: -1000, cover: -950, shadow: -900, cone: -800, path: -700, overhead: 5000 } as const;
/** 오버레이(컷인·이어하기 제안·결과) 깊이 */
const OV = 12000;
/** 결과 화면: 광고 버튼 줄 높이(두 줄 문구 기준)·글자 아래 필요한 높이(월급 20 + 광고 32 + 4 + 버튼 두 줄 32·6·32) */
/** T-459 별 줄. 0개면 줄 없음 */
const starText = (n: number): string => (n > 0 ? '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n)) : '');
const RESULT_AD_ROW_PX = 32;
const RESULT_BELOW_PX = 20 + RESULT_AD_ROW_PX + 4 + 32 + 6 + 32;
/** 의심 루프 시작 임계·rate 식(sound-list: 0.5부터, rate = 1 + (의심 − 0.5) × 0.8, 최대 1.4) */
const SUSP_LOOP_FROM = 0.5;
/** T-379 동료 표정 상태 키: 액터 id(없으면 순찰 id). 따라오는 공범·자리 공범은 'accomplice'로 같음 */
function coId(n: PatrolNpc): string { return n.def.actorId ?? n.def.id; }
/** 화면 안에 들어오는 가운데 x(토스트 폭 기준) */
function textBoxCenterX(t: UIText, cx: number): number { const hw = textBox(t).w / 2 + 5; return Math.min(LOGICAL_WIDTH - hw, Math.max(hw, cx)); }

export interface GameSceneData {
  day?: number; skipCeo?: boolean; seenHints?: readonly string[]; playerVariant?: PlayerVariant | null;
  // ── T-175 ──
  /** 이번 판 효과 아이템(출근 준비에서 소모 확정. 망토는 예약) */
  items?: readonly ItemId[];
  /** QA·로컬: 망토 자동 켬 sim 시각 */
  cloakAutoAtSec?: number;
  /** 부른 동료(코드·효과) */
  helper?: { code: HelperCode; effect: HelperEffect };
  /** 출근 준비에서 보상형(아이템 광고·CEO 패스)을 봤음 → 이 판 뒤 전면광고 건너뜀(D-031 ⑧, features-v4 §7-2) */
  rewardedBefore?: boolean;
  /** T-441 실패 화면 [바로 다시]로 시작한 판(시험판만) */
  quick?: boolean;
  /** T-457 오늘의 사무실: 오늘 이미 한 횟수(0 = 지도부터 차근차근) */
  todayTry?: number;
}

type Overlay = 'none' | 'cutin' | 'offer' | 'result' | 'busy' | 'excuse' | 'cine' | 'moment';

const PLAYER_EXPRS: readonly (PlayerExpr | 'normal')[] = ['normal', 'tense', 'relief', 'caught'];
const WATCHER_EXPRS: readonly WatcherExpr[] = ['look', 'suspect', 'found'];
const COWORKER_EXPRS: readonly CoworkerExpr[] = ['happy', 'surprised', 'worried'];

interface ActorView {
  sprite: Phaser.GameObjects.Sprite;
  mark: Phaser.GameObjects.Sprite;
  bubble: UIText;
  bubbleBg: Phaser.GameObjects.Rectangle;
  base: string;
  lanyard: string;
  /** T-374: 기준(16×20)보다 큰 키(px)·넓이 절반(px) */
  lift: number;
  widen: number;
  /** T-374: 정면 표정 오버레이(표정 그림이 있는 인물만) */
  face: FaceOverlay | null;
  bgIdle?: { anims: readonly string[]; next: number; range: readonly [number, number] };
}

/** T-329: 디버그 쿼리(?day·?seed·?qaEnd·?qaBot 등)는 개발 서버·미리보기 전용 빌드만 */
function urlParam(name: string): string | null {
  return debugParam(name);
}

/**
 * 하루 한 판 씬 (T-129): DaySim(core)이 판정·상태를 소유하고, 씬은 입력 전달과 표시만 한다.
 * 카메라 위치도 코어 CameraModel 값을 그대로 써서 '화면 밖 판정(X10)'과 화면이 일치한다.
 */
export class GameScene extends Phaser.Scene {
  private sim!: DaySim;
  private day = 1;
  private offsetX = 0;
  private hud!: Hud;
  private views = new Map<PatrolNpc, ActorView>();
  private player!: Phaser.GameObjects.Sprite;
  private playerLabel!: UIText;
  private playerLabelBg!: Phaser.GameObjects.Rectangle;
  private shadows!: Phaser.GameObjects.Graphics;
  private cones!: Phaser.GameObjects.Graphics;
  private fx!: Phaser.GameObjects.Graphics;
  private pathDots: Phaser.GameObjects.Image[] = [];
  private arrows: Phaser.GameObjects.Image[] = [];
  private stalls: { img: Phaser.GameObjects.Image; x: number; y: number; base: string; hiding: string }[] = [];
  /** 전높이 칸막이·큐비클(D-080): 플레이어가 뒤(rect)에 서면 알파 0.5 */
  private occluders: { img: Phaser.GameObjects.Image; rect: readonly [number, number, number, number] }[] = [];
  /** 회의실 문 '사용 중' 덮개(순회 meeting 중) */
  private busyDoors: Phaser.GameObjects.Image[] = [];
  /** 순회 '메모 남기기' 책상 메모지(D-120): 팀장이 메모를 붙이고 떠난 뒤 그날 끝까지 표시 */
  private memoProps: Phaser.GameObjects.Image[] = [];
  /** 팀장 출발 말풍선 아이콘(목적지) */
  private tourIcon!: Phaser.GameObjects.Image;
  private tourIconFor: { npc: string; left: number; frame: string } | null = null;
  private awayBadge!: UIText;
  private awayBadgeBg!: Phaser.GameObjects.Rectangle;
  private carryIcon!: Phaser.GameObjects.Image;
  private gateTiles: { x: number; y: number }[] = [];
  private toast!: UIText;
  private toastBg!: Phaser.GameObjects.Rectangle;
  private toastLeft = 0;
  private banner!: UIText;
  private bannerBg!: Phaser.GameObjects.Rectangle;
  private bannerRow: Phaser.GameObjects.GameObject[] = [];
  private showBannerRow(on: boolean): void { for (const o of this.bannerRow) (o as unknown as { setVisible(v: boolean): void }).setVisible(on); }
  private result: UIText | null = null;
  private resultAge = 0;
  private t = 0;
  private gateFlash: { key: string; left: number; flashes: number; on: number; off: number; icon: string } | null = null;
  private gateIcon!: Phaser.GameObjects.Image;
  private hasAtlas = false;
  /** T-374 표정(표시 전용): 플레이어 표정 상태기·얼굴 오버레이, 직전 의심도 */
  private playerExpr = new PlayerExpression();
  private playerFace: FaceOverlay | null = null;
  private faceWin: FaceWindow | null = null;
  /** T-379 동료 표정(fun.json expr, expression-map §2·§3). 공범 따라오기·도우미 얼굴 */
  private exprCfg: ExprCfg = exprCfgOf({});
  private coExpr = new CoworkerExpression();
  private lastPlayerExpr: PlayerExpr | null = null;
  private followerFace: FaceOverlay | null = null;
  private helperFace: { face: FaceOverlay; sprite: Phaser.GameObjects.Sprite } | null = null;
  private prevSusp = 0;
  // ── T-133 ──
  private skipCeo = false;
  private seenHints = new Set<string>();
  private cues!: SoundCues;
  private stage!: DangerStageTracker;
  private ads!: AdFlow;
  private rewardedThisGame = false;
  private salaryDoubled = false;
  private moreFx: MoreProtoFx | null = null;
  private motion: MotionFx | null = null;
  private thumb: ThumbBar | null = null;
  private rageFx: RageMeter | null = null;
  private boomFx: BoomFx | null = null;
  private lesson: LessonFx | null = null;
  private overlay: Overlay = 'none';
  private overlayAge = 0;
  private cutinLeft = 0;
  private ovObjects: Phaser.GameObjects.GameObject[] = [];
  private buttons: { b: UiButton; act: () => void }[] = [];
  private vignette!: Phaser.GameObjects.Graphics;
  private centerText!: UIText;
  private centerBg!: Phaser.GameObjects.Rectangle;
  private follower: Phaser.GameObjects.Sprite | null = null;
  private followerBase = 'accomplice';
  private routeDots: { img: Phaser.GameObjects.Image }[] = [];
  private routeLeft = 0;
  private demo: { actor: string; left: number } | null = null;
  private missionArrows: Phaser.GameObjects.Image[] = [];
  /** zone_only 장소 반짝임(fx/zone_hint, 드러난 뒤 그 미션이 끝날 때까지) */
  private zoneHints = new Map<string, Phaser.GameObjects.Sprite>();
  // ── T-428 탭 입력·하단 줄 ──
  private deck!: DeckLayout;
  private bar!: TapBar;
  /** 게임 화면을 누른 터치(뗄 때 판정하는 행동용)와 누른 시각 */
  private fieldPtr: { id: number; at: number } | null = null;
  private btnPressed = 0;
  /** 경로 미리보기: 남은 표시 시간, 위험 칸(경로 끝에서부터 센 순서) */
  private previewLeft = 0;
  private previewRisk: boolean[] = [];
  private destMark!: Phaser.GameObjects.Sprite;
  private useHint!: Phaser.GameObjects.Sprite;
  private bumpFx!: Phaser.GameObjects.Sprite;
  private headIcon!: Phaser.GameObjects.Image;
  private headIconLeft = 0;
  private lastActionIcon = '';
  private stepBackLeft = 0;
  private prevPlayerMode = 'idle';
  private debugText: UIText | null = null;
  private domCleanup: (() => void) | null = null;
  private prevMode = new Map<PatrolNpc, string>();

  private salaryText: UIText | null = null;
  private centerLeft = 0;
  /** T-199 재미 1차 연출(갸웃·세이프·슬쩍 퇴근 소리·칭호 리본) */
  private fun!: FunFx;
  /** T-212 v5 1단계 연출(길 찾기·팀장 모니터·걷는 동료) */
  private v5fx: V5Fx | null = null;
  /** T-225 직급 외형(옷 색·소품·책상 장식) */
  private growthFx: GrowthFx | null = null;
  private evoCard: EvoCard | null = null;
  /** T-228 긴장 요소 연출(고자질·찍힘·엘리베이터·심장·발소리) */
  private tensionFx: TensionFx | null = null;
  /** T-339 긴장 순간 연출(moments.enabled일 때만) */
  private momentFx: MomentFx | null = null;
  private lastTurnSee = false;
  /** T-288 로컬 긴장 ①② 연출(켜진 판만) */
  private ltFx: LocalTensionFx | null = null;
  /** 마지막 panel() 배경(칭호 리본 위치) */
  private lastPanel: Phaser.GameObjects.Rectangle | null = null;
  /** T-205 F8 추궁 제한 시간 막대(가득 = 남은 시간 전부) */
  private excuseBar: { bar: Phaser.GameObjects.Rectangle; w: number } | null = null;
  // ── T-242 서버 소셜(기능이 꺼져 있으면 모두 null = 지금과 같음) ──
  /** 받은 도전장으로 하는 판(체험 판 포함) */
  private ghostRun: GhostRun | null = null;
  /** 고스트 재생·경로 기록·바닥 쪽지(동적 import) */
  private socialFx: SocialFx | null = null;
  private socialCounted = false;
  /** T-274 오늘의 사무실(고스트 레이스) 판. 체험 판 규칙 그대로(ghostRace.runRules = ghost.practice) */
  private raceRun: RaceRun | null = null;
  /** D-198 체험 판: 진행·별·월급·랭킹·도감·칭호·미션 기록·카운터 반영 없음, 이어하기·전면광고 없음. 레이스 판도 같음 */
  /** T-457 오늘의 사무실 판. 체험 판처럼 기록·보상·광고 없음 */
  private todayRun: TodayRun | null = null;
  private get practice(): boolean { return this.ghostRun?.practice === true || this.raceRun !== null || this.todayRun !== null; }
  /** T-376 주섬주섬 표시(켜진 판만) */
  private craftFx: CraftFx | null = null;
  private fxx: FunXFx | null = null;
  /** T-423 시험판(?proto=seat 판만) */
  private seatFx: SeatProtoFx | null = null;
  /** T-441 재도전 시험판(?proto=retry 판만). null이면 기존 흐름 그대로 */
  private rp: RetryProto | null = null;
  private seatChair: Phaser.GameObjects.Image | null = null;
  private me: [string, number] = ['', 0];
  /** T-271 이 판에 고정된 오늘의 변형(없으면 null) */
  private dailyVariant: DailyVariant | null = null;

  constructor() { super(SceneKey.Game); }

  init(data: GameSceneData): void {
    const q = Number(urlParam('day'));
    this.day = Math.max(1, Math.floor(data.day ?? (Number.isFinite(q) && q > 0 ? q : 1)));
    this.skipCeo = data.skipCeo === true;
    this.seenHints = new Set(data.seenHints ?? []);
    this.variant = data.playerVariant ?? null;
    this.v4data = data;
  }

  private qaEnd: { outcome: 'overtime' | 'caught' | 'leave'; sec: number } | null = null;
  /**
   * QA 훅(T-199, 개발 서버 + mock 전용, T-327부터 프로덕션 빌드 제외): ?qaBot=1|sneak → 개발용 봇(src/dev/padBot, 동적 import라 초기 번들 밖)이 판을 진행.
   * 표시 시간 배율(슬로모)을 지키며 1프레임 = 고정 스텝 1개 기준으로 돌림. 재미 이벤트는 콘솔 '[qa] …'로 알림(스크린샷 타이밍용)
   */
  private qaBot: { step: () => void; acc: number } | null = null;
  /** BUG-051: 봇 모듈을 받는 동안 판을 멈춤. 봇은 i % 6 박자로 움직이므로 붙기 전 진행된 스텝 수(동적 import가 끝나는 프레임)에 따라 걸린 시간이 1프레임씩 흔들렸음 */
  private qaBotPending = false;
  private qaSneakReady = false;
  /** T-175 v4 확장(아이템·망토·동료·결과 화면). 판 데이터 그대로 보관 */
  private v4data: GameSceneData = {};
  private v4x!: GameV4;

  /** 이번 판 외형(그림 전용). 판 도중에는 바뀌지 않음(D-088 다음 판부터) */
  private variant: PlayerVariant | null = null;
  /** T-151 시설 표시: 화장실 문 위 '!'·그림자(C3 전조), 청소 중 표지·남은 초 */
  private doorAlert!: Phaser.GameObjects.Image;
  private cleanSign: Phaser.GameObjects.Image | null = null;
  private cleanLabel!: UIText;
  private cleanLabelBg!: Phaser.GameObjects.Rectangle;

  create(): void {
    const str = getStrings();
    this.raceRun = takeRaceRun(this.day);
    this.todayRun = this.raceRun ? null : takeTodayRun(this.day);
    this.ghostRun = this.raceRun || this.todayRun ? null : takeGhostRun(this.day);
    this.caughtFacts = null; this.shotDone = false; this.sendShare = null;
    // T-271: 오늘의 변형은 판 시작 때 고정(체험 판 제외, 레이스 판은 적용 — scope.runKinds ghost_race). 꺼짐·없음 = null = 기본 난이도. 적용 판도 리더보드 포함(D-207)
    this.dailyVariant = this.ghostRun?.practice || this.todayRun ? null : todayVariant();
    // T-274: 레이스 판 = 가상 일차 수치 + race-{ymd} 층(전국 공통)
    const content0 = this.todayRun ? todayContent(this.todayRun, this.variant) : this.raceRun ? loadRaceContent(this.day, this.raceRun.seed, this.variant, this.dailyVariant) : loadDayContent(this.day, this.variant, this.dailyVariant);
    // T-282: 친구 고자질 동료 판 = 앉은 기본 동료 대신 친구가 들른 곳을 도는 순찰(없으면 기본 동료 그대로)
    const sr = this.ghostRun?.snitch?.route;
    // T-438 지도 프롤로그가 켜진 판(레이스 제외)은 근무 시작까지 introAfterSec만(지도 시간은 판 길이에 넣지 않음)
    const lesson = lessonWanted(this.day) && !this.practice && !this.raceRun && !this.todayRun && !this.qaBot;
    const pdef = this.raceRun || lesson ? null : prologueOf(getDataTables()); // 첫날은 지도 대신 해 보며 배움
    this.prologue = pdef;
    const content1 = sr ? withSnitchRoute(content0, sr) : content0;
    const content2 = pdef ? { ...content1, introSec: pdef.introAfterSec } : lesson ? { ...content1, introSec: 0.6 } : content1;
    // T-441 재도전 시험판(출시 빌드에는 등록 없음 = null). 도전 횟수는 주섬주섬과 함께 한 판에 한 번만 셈
    this.rp?.destroy();
    this.rp = this.practice || this.raceRun ? null : (protoHooks.retry as ((day: number, quick: boolean) => RetryProto | null) | undefined)?.(this.day, this.v4data.quick === true) ?? null;
    const attempt = this.raceRun || !(content2.craft || this.rp) ? 0 : takeCraftAttempt(this.day);
    const content = this.rp ? this.rp.content(content2, attempt) : content2;
    this.socialFx?.destroy();
    this.socialFx = null;
    this.socialCounted = false;
    const v4opts = gameV4Init(this.day, this.practice ? {} : this.v4data);
    const qe = urlParam('qaEnd');
    this.qaEnd = getPlatform().name === 'mock' && (qe === 'overtime' || qe === 'caught' || qe === 'leave') ? { outcome: qe, sec: Number(urlParam('qaEndSec')) || 2 } : null;
    // T-376 주섬주섬: 켜진 판만 도전 횟수 k(일차별 기기 저장, 이 판 시작 때 +1. 이어하기는 같은 씬이라 증가 없음). 레이스 판은 race 시드 a0 고정
    const craftOpts = content.craft ? { craftK: attempt, ...(this.raceRun ? { craftRaceSeed: this.raceRun.seed } : {}) } : {};
    this.sim = new DaySim(content, { view: cameraViewNow(), skipCeoVisit: this.skipCeo, seenHints: this.seenHints, ...v4opts, ...craftOpts }, urlParam('seed') ?? (this.raceRun ? this.raceRun.seed : this.todayRun ? this.todayRun.seed : content.seed));
    this.qaBot = null;
    this.qaBotPending = false;
    this.qaSneakReady = false;
    this.titleShown = null;
    const qb = urlParam('qaBot');
    // T-327: QA 봇은 개발 서버 전용(프로덕션 빌드에서는 분기째 빠져 봇 청크도 없음)
    if (import.meta.env.DEV && getPlatform().name === 'mock' && qb) {
      const sim = this.sim;
      this.qaBotPending = true;
      void import('../dev/tapBot').then(({ TapBot }) => {
        const bot = new TapBot(sim, { workBeforeMission: Number(urlParam('qaBotWork') ?? '0.5'), sneakLeave: qb === 'sneak' });
        let i = 0;
        if (this.sim === sim) { this.qaBot = { acc: 0, step: () => { bot.beforeStep(); sim.step(); bot.afterStep(i++); } }; this.qaBotPending = false; }
      }).catch(() => { if (this.sim === sim) this.qaBotPending = false; });
    }
    this.cues = buildSoundCues(getDataTables());
    // 위험 단계 임계(rules.visualCues: suspicionHigh.threshold·dangerBorder.alertSuspicionMin, T-136). 없으면 경고 후 단계 상승 없음(적발 1.0만)
    const th = stageThresholdsFromCues(content.visualCues);
    if (!th) console.warn('[data] rules.visualCues 임계값 없음(suspicionHigh.threshold / dangerBorder.alertSuspicionMin)');
    this.stage = new DangerStageTracker(th ?? { dangerSuspicion: 1, alertSuspicion: 1 }, bgmHysteresisSec());
    this.ads = new AdFlow(getPlatform());
    this.rewardedThisGame = this.v4data.rewardedBefore === true;
    this.salaryDoubled = false;
    this.overlay = 'none';
    this.ovObjects = [];
    this.buttons = [];
    this.routeDots = [];
    this.missionArrows = [];
    this.zoneHints = new Map();
    this.follower = null;
    this.demo = null;
    this.fieldPtr = null; this.btnPressed = 0; this.previewLeft = 0; this.previewRisk = [];
    this.headIconLeft = 0; this.lastActionIcon = ''; this.stepBackLeft = 0; this.prevPlayerMode = 'idle';
    this.debugText = null;
    this.prevMode = new Map();
    this.sayLeft = new Map(); this.wasOnCall = new Set(); this.gagSpots = new Map(); this.photo = null;
    this.salaryText = null;
    this.hasAtlas = this.textures.exists(ATLAS_KEY);
    this.views = new Map();
    this.pathDots = [];
    this.arrows = [];
    this.stalls = [];
    this.seatChair = null;
    this.occluders = [];
    this.busyDoors = [];
    this.memoProps = [];
    this.tourIconFor = null;
    this.gateTiles = [];
    this.result = null;
    this.resultAge = 0;
    this.t = 0;
    this.toastLeft = 0;
    const map = this.sim.floor.map;
    // T-214: 화면보다 넓은 층(wide·ㄷ자)은 왼쪽 정렬 + 카메라 가로 스크롤
    this.offsetX = map.width * TILE > LOGICAL_WIDTH ? 0 : Math.floor((LOGICAL_WIDTH - map.width * TILE) / 2);
    this.cameras.main.setBackgroundColor(color('dark'));

    this.buildMap();
    this.shadows = this.add.graphics().setDepth(D.shadow);
    this.cones = this.add.graphics().setDepth(D.cone);
    this.fx = this.add.graphics().setDepth(D.cover + 1);
    for (let i = 0; i < 64; i++) this.pathDots.push(this.img(0, 0, 'dot/path').setDepth(D.path).setVisible(false));
    // T-428 목적지 표시(fx/dest), 사용 가능 표시(fx/use_hint), 범프 먼지(fx/bump), 머리 위 행동 아이콘
    const has = (f: string) => this.atlasHas(f);
    this.destMark = this.add.sprite(0, 0, ATLAS_KEY, has('fx/dest_0') ? 'fx/dest_0' : 'dot/hint').setDepth(D.path + 1).setVisible(false);
    if (this.anims.exists('fx/dest')) this.destMark.play('fx/dest');
    this.useHint = this.add.sprite(0, 0, ATLAS_KEY, has('fx/use_hint_0') ? 'fx/use_hint_0' : 'ui/suspect').setDepth(D.overhead - 1).setVisible(false);
    if (this.anims.exists('fx/use_hint')) this.useHint.play('fx/use_hint');
    this.bumpFx = this.add.sprite(0, 0, ATLAS_KEY, has('fx/bump_0') ? 'fx/bump_0' : 'ui/suspect').setDepth(D.overhead - 1).setVisible(false);
    this.bumpFx.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.bumpFx.setVisible(false));
    this.headIcon = this.img(0, 0, has('fx/head_icon/idle') ? 'fx/head_icon/idle' : 'ui/suspect').setDepth(D.overhead + 2).setVisible(false);

    // T-151: 선택한 외형(content.skins.player). 아틀라스에 없으면 대체 그림(playerSelection.fallbackSprite)
    const sk = content.skins;
    this.playerKey = sk && this.atlasHas(`${sk.player}/idle_down`) ? sk.player : (sk?.playerFallback ?? content.playerSpriteKey ?? 'player');
    this.player = this.add.sprite(0, 0, ATLAS_KEY, `${this.playerKey}/idle_up`).setOrigin(0.5, 1);
    this.exprCfg = exprCfgOf(getDataTables());
    this.playerExpr = new PlayerExpression(this.exprCfg);
    this.coExpr = new CoworkerExpression(this.exprCfg);
    this.lastPlayerExpr = null; this.followerFace = null; this.helperFace = null;
    this.playerFace = this.hasAtlas && FaceOverlay.hasAny(this, this.playerKey, PLAYER_EXPRS) ? new FaceOverlay(this, this.playerKey) : null;
    this.prevSusp = 0;
    this.events.once('v4-ready', () => this.v4x.attachPlayer(this.player));
    this.growthFx?.destroy();
    this.evoCard = null;
    this.growthFx = new GrowthFx(this, this.sim, this.player, this.playerKey, this.offsetX);
    this.fun = new FunFx(this, this.sim);
    this.v5fx?.destroy();
    this.v5fx = new V5Fx(this, this.sim, () => this.offsetX, (t, sec) => this.showToast(t, sec));
    this.tensionFx?.destroy();
    this.tensionFx = new TensionFx(this, this.sim, () => this.offsetX, () => this.cameraLeft(), (t, sec) => this.showToast(t, sec), () => this.hud.hintBottomPx());
    this.ltFx?.destroy();
    this.ltFx = content.localTension ? new LocalTensionFx(this, this.sim, () => this.offsetX, () => this.cameraLeft(), () => this.cameraTop(), (t, sec) => this.showToast(t, sec), () => ({ x: this.player.x, y: this.player.y, lift: this.pLift })) : null;
    this.ownedTitles = null;
    if (content.fun?.titles) void loadTitles(getPlatform().storage).then((v) => { this.ownedTitles = v; });
    for (let i = 0; i < 96; i++) this.routeDots.push({ img: this.img(0, 0, 'dot/hint').setDepth(D.path).setVisible(false) });
    for (let i = 0; i < 4; i++) this.missionArrows.push(this.img(0, 0, 'ui/edge_down').setScrollFactor(0).setDepth(9000).setVisible(false));
    this.playerLabelBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.85).setDepth(D.overhead);
    this.playerLabel = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(D.overhead + 1);
    this.toastBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setDepth(D.overhead + 2);
    this.toast = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline'), align: 'center' }).setDepth(D.overhead + 3);
    // T-151: 긴 반응 문구(시설 리액션 등)가 화면 폭을 넘지 않게 줄바꿈
    setWrap(this.toast, HEAD_COMMENT_WRAP_PX);
    this.gateIcon = this.img(0, 0, 'ui/gate_fail').setDepth(D.overhead + 4).setVisible(false);
    this.followerBubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(D.overhead + 1).setStrokeStyle(1, color('dark')).setVisible(false);
    this.followerBubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(D.overhead + 2).setVisible(false);
    this.followerSay = 0;
    for (let i = 0; i < 8; i++) this.arrows.push(this.img(0, 0, 'edge_boss/down_2').setScrollFactor(0).setDepth(9000).setVisible(false));
    this.tourIcon = this.img(0, 0, 'ui/suspect').setDepth(D.overhead + 3).setVisible(false);
    this.carryIcon = this.img(0, 0, 'ui/suspect').setDepth(D.overhead).setVisible(false);
    this.awayBadgeBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setScrollFactor(0).setDepth(9001).setStrokeStyle(1, color('dark')).setVisible(false);
    this.doorAlert = this.img(0, 0, this.atlasHas('icon_door_alert') ? 'icon_door_alert' : 'ui/alert').setDepth(D.overhead + 3).setVisible(false);
    this.cleanLabelBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(D.overhead + 1).setStrokeStyle(1, color('dark')).setVisible(false);
    this.cleanLabel = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(D.overhead + 2).setVisible(false);
    if (content.facility?.cleaning && this.atlasHas('furn2/sign_wet')) {
      const d = content.facility.restroom.mine.door;
      this.cleanSign = this.img(this.offsetX + d.x * TILE + TILE / 2, (d.y + 1) * TILE, 'furn2/sign_wet').setOrigin(0.5, 1).setDepth((d.y + 1) * TILE + 1).setVisible(false);
    }
    this.awayBadge = addPixelText(this, 0, 0, str.t('hud.tl_away'), { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9002).setVisible(false);

    // T-428 하단 칩 한 줄(세이프 에어리어만큼 올림) + 상황 버튼(버튼 위치 설정 쪽). 시험판은 '내 자리' 칩 1개 추가
    const seatChip = this.sim.seatProto && this.sim.floor.tm?.seatChip ? 1 : 0;
    this.deck = deckLayout(content.controls.handSetting ? controlHandOr(content.controls.defaultHand) : content.controls.defaultHand, deckLiftPx(), this.sim.missions.length + seatChip);
    if (this.sim.content.hideRule) this.deck = thumbDeck(this.deck); // T-463 엄지 버튼 3개
    this.bar = new TapBar(this, this.deck, this.sim.floor.tm?.contextSizePx ?? 36);
    this.v4x = new GameV4(this, this.sim, this.day, this.v4data);
    this.hud = new Hud(this, this.sim, str, this.deck, this.todayRun ? {} : this.v4x.hudOptions());
    this.craftFx?.destroy();
    this.fxx = this.sim.jr || this.sim.fri ? new FunXFx(this, this.sim, { practice: this.practice, wx: (x) => this.offsetX + x * TILE, sprite: (n) => this.views.get(n)?.sprite, say: (n, t, sec) => this.npcSay(n, t, sec), me: (t, sec) => { this.me = [t, sec]; }, hint: (k) => this.hud.hint(k) }) : null;
    const mkSeatFx = protoHooks.seatFx as ((s: Phaser.Scene, sim: DaySim, h: SeatFxHost) => SeatProtoFx) | undefined;
    this.seatFx = this.sim.seatProto && mkSeatFx ? mkSeatFx(this, this.sim, { offsetX: this.offsetX, sprite: (n) => this.views.get(n)?.sprite, say: (n, t, sec) => this.npcSay(n, t, sec), me: (t, sec) => { this.me = [t, sec]; }, toast: (t) => this.showToast(t), hint: (k) => this.hud.hint(k), topY: () => this.topReservedBottom() }) : null;
    this.craftFx = this.sim.craft ? new CraftFx(this, this.sim, this.deck, () => this.offsetX, (t, sec) => this.showToast(t, sec), () => this.hud.bottomPanelsTop()) : null;
    this.faceWin = this.sim.content.hideRule && this.playerFace ? new FaceWindow(this, this.playerKey, evoNow()?.look.hair ?? 0, LOGICAL_WIDTH - 2, this.deck.top - 2) : null;
    const hideDay = !!this.sim.content.hideRule;
    this.motion = this.hasAtlas ? new MotionFx(this, this.sim, this.player, this.playerKey, this.playerFace, this.views, (x, y) => { const w = this.toWorld(x, y), c = this.cameras.main; return w.y - c.scrollY > HUD_TOP_PX + 10 && w.y - c.scrollY < this.deck.top - 4; }) : null;
    this.thumb = hideDay ? new ThumbBar(this, this.sim, this.deck, (t) => this.showToast(t)) : null;
    this.rageFx = hideDay && this.sim.content.hideRule?.rage && this.hasAtlas ? new RageMeter(this, this.sim, this.rageSprite()) : null;
    this.boomFx = this.rageFx ? new BoomFx(this, this.rageSprite(), this.playerKey, evoNow()?.look.hair ?? 0) : null;
    this.lesson = this.thumb && this.rageFx && lesson ? new LessonFx(this, this.sim, this.thumb, this.rageFx, this.deck.top, (tx, ty) => { const w = this.toWorld(tx + 0.5, ty + 0.5); return { x: w.x - this.cameras.main.scrollX, y: w.y - this.cameras.main.scrollY }; }) : null;
    this.hud.muteHints = hideDay;
    const mkMore = protoHooks.moreFx as ((s: Phaser.Scene, sim: DaySim, h: MoreFxHost) => MoreProtoFx) | undefined;
    this.moreFx = this.sim.more && mkMore ? mkMore(this, this.sim, { bottomY: this.deck.top - 21, hint: (k) => this.hud.hint(k), toast: (t) => this.showToast(t), preview: () => this.showPreview(), topY: () => this.topReservedBottom() }) : null;
    this.bannerBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.94).setScrollFactor(0).setDepth(11000).setStrokeStyle(1, color('dark'));
    this.banner = addPixelText(this, 0, 0, '', { role: 'body', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(11001);
    const weekday = str.t(`day.weekday.${content.weekday}`);
    const title = str.variants(content.titleKey) > 1 ? str.t(content.titleKey, undefined, content.day) : str.t(content.titleKey);
    const practiceLine = this.raceRun ? '' : this.practice ? `\n${tk(str, social().ghost.practiceLabelKey)}\n${tk(str, social().ghost.practiceNoteKey)}` : '';
    // T-274 레이스: 가상 일차 번호 대신 '오늘의 사무실 퇴근 경주' + 반영 안내(진행·별 미반영, 기록 2일 노출)
    setPixelText(this.banner, this.raceRun ? `${tk(str, 'live.race.title')}\n${tk(str, 'live.race.note')}` : `${str.t('day.intro', { n: content.day, weekday })}\n${title}${practiceLine}`);
    placeText(this.banner, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.42, 0.5, 0.5);
    fitPanel(this.bannerBg, this.banner, 10, 7);
    // T-343 근무 시작 배너 아래 목표 아이콘 줄(글자 없음, 추가 시간 0). 근무 시작 도장(배너 자리)과 겹치지 않게 아래
    this.bannerRow = [];
    if (!pdef && !this.practice && !this.raceRun && (goalBoardOf(getDataTables())?.bannerRow ?? false) !== false) {
      const g = goalsToday(content);
      if (g && g.lines.length) this.bannerRow = drawGoalRow(this, LOGICAL_WIDTH / 2, this.bannerBg.y + this.bannerBg.height + 14, g, 11000, null, true);
    }

    this.vignette = this.add.graphics().setScrollFactor(0).setDepth(9500);
    this.setupMoments();
    this.attachRetry();
    this.centerBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setScrollFactor(0).setDepth(9600).setStrokeStyle(1, color('point')).setVisible(false);
    this.centerText = addPixelText(this, 0, 0, '', { role: 'body', color: color('point'), align: 'center', scale: 2 }).setScrollFactor(0).setDepth(9601).setVisible(false);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
    this.bindDomInput();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { audio.stopBgm(); this.domCleanup?.(); this.domCleanup = null; this.momentFx?.destroy(); this.momentFx = null; this.closeRecall(); });
    if (import.meta.env.DEV) this.debugText = addPixelText(this, 2, HUD_TOP_PX + 1, '', { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9700);
    audio.startBgm();
    // 개발 빌드 전용: 자동화(스크린샷·수동 디버그) 훅. 프로덕션 번들에서는 제거됨
    if (import.meta.env.DEV) (window as unknown as { __mtDay?: DaySim; __mtScene?: GameScene }).__mtDay = this.sim;
    if (import.meta.env.DEV) (window as unknown as { __mtScene?: GameScene }).__mtScene = this;
    if (import.meta.env.DEV) (this as unknown as { __craftTapFirst?: (c?: boolean) => string }).__craftTapFirst = (c?: boolean) => this.craftFx?.devTapFirst(c !== false) ?? 'off';
    this.events.emit('v4-ready');
    this.startSocialFx();
    this.syncView(0);
    // T-312 인트로 연출(체험·레이스 판 제외). 끝나면 기존 introSec 흐름
    this.cine = null;
    this.outroDone = false;
    this.closeRecall();
    if (pdef) {
      this.cine = 'wait';
      const sim = this.sim;
      void startIntro(this.day, this.cineHost('intro'), pdef, (play, done) => this.makePrologue(this.rp ? this.rp.prologue(pdef) : pdef, play, done),
        (p) => { if (this.sim !== sim) return; this.cine = p; if (!p) this.player.setVisible(true); }, { practice: this.practice, ...(this.todayRun ? { play: (this.v4data.todayTry ?? 0) > 0 ? 'retry' as const : 'slow' as const } : {}) });
    } else if (!lesson && !this.practice && !this.raceRun && cineOn()) {
      this.cine = 'wait';
      void startCine('intro', this.day, this.cineHost('intro'), () => { this.cine = null; this.player.setVisible(true); }, undefined, this.sim.content).then((p) => { if (p && p.active) this.cine = p; else if ((this.cine as unknown) === 'wait') this.cine = null; });
    }
  }

  private prologue: PrologueDef | null = null;
  private recall: MapRecall | null = null;

  private makePrologue(def: PrologueDef, play: ProPlay, done: () => void): ProloguePlayer {
    const c = this.sim.content, str = getStrings();
    const practice = this.practice, T = getDataTables(), habit = leadHabit(this.sim), merge = (this.day > 2 || !!this.todayRun) && !!hideDef(T);
    // T-459 버릇은 처음 나오는 날(과 오늘의 사무실)만 한 쪽으로, 그 뒤에는 위쪽 한 줄
    const intro = habit !== '' && (!merge || !!this.todayRun || habitDebut(T, this.day));
    const marks = prologueMarks(this.sim, def, this.playerKey).map((m) => (!intro && m.step === 'habit' ? { ...m, step: 'seat' as const } : m));
    const habitSub = merge && habit && !intro ? str.t(`habit.${habit}`, { who: str.t(`habit.who.${habitBoss(this.sim)}`) }) : '';
    return new ProloguePlayer(def, {
      scene: this, map: this.sim.floor.map, marks, play, path: exitPath(this.sim, c.playerSeat, c.leave.gate.spot),
      title: this.todayRun ? str.t('today.title', { d: mdOf(this.todayRun.ymd) }) : practice ? tk(str, social().ghost.practiceLabelKey) : this.dayTitle(), goals: practice || hideDef(T) ? null : goalsToday(c), merge, need: c.missionsRequired, chain: !!c.chain,
      jacketSec: c.protoSeat ? c.protoSeat.barSec : null, note: this.todayRun ? '' : practice ? tk(str, social().ghost.practiceNoteKey) : this.rp?.note ?? '', ...(this.rp?.sub ? { sub: this.rp.sub } : this.todayRun ? { sub: str.t('today.note') } : habitSub ? { sub: habitSub } : {}), needNames: this.needNames(marks), habit, habitWho: habitBoss(this.sim), auto: debugParam('qaBot') !== null || debugParam('qaEnd') !== null, reduceFx: reduceFxNow(),
      target: () => ({ x: this.player.x - this.cameraLeft(), y: this.player.y - this.cameraTop() - 10 }),
    }, done);
  }
  /** 지도에 글자로 보여 줄 꼭 할 일(숨긴 장소가 있거나 3개 이상이면 개수 문구) */
  private needNames(marks: readonly ProMark[]): string[] {
    const need = marks.filter((m) => m.kind === 'need');
    if (!need.length || need.length > 2 || need.some((m) => m.icon[0] === 'icon_unknown')) return [];
    return need.map((m) => getStrings().t(this.sim.content.missions.find((x) => x.id === m.id)!.nameKey));
  }
  private dayTitle(): string { return getStrings().t('today.day', { n: this.sim.content.day }); }

  /** 미니맵 톡: 다시 보기. 시계는 멈추지 않음 */
  private tapMini(): void {
    const def = this.prologue, sim = this.sim;
    if (!def?.recall) return;
    if (sim.floor.player.mode === 'moving') { this.showToast(getStrings().t('prol.recall_moving'), 1.2); return; }
    if (this.recallBlocked()) return;
    this.recall = new MapRecall(this, def, sim.floor.map, prologueMarks(sim, def, this.playerKey, true));
  }
  /** 다시 보기를 열 수 없거나 바로 닫을 상태(말걸기·인사·게이트·대표님·할 일 중·팀장 전조·이동) */
  private recallBlocked(): boolean {
    const s = this.sim, f = s.floor;
    return (s.phase !== 'day' && s.phase !== 'leave') || this.overlay !== 'none' || this.cine !== null || f.player.mode === 'moving' || f.player.mode === 'talked' || s.frozen || s.clockPaused
      || s.qteActive || !!s.excuse || s.playfieldFocus || s.posture === 'activity' || f.npcs.some((n) => n.def.actorId === 'team_lead' && n.mode === 'tell');
  }
  private closeRecall(): void { this.recall?.destroy(); this.recall = null; }

  /** T-312 연출 호스트: 초점(스팟·플레이어·데뷔 상사), 그림 키(성별 변형 그대로), 문구(키만) */
  private cineHost(slot: 'intro' | 'outro', outcome?: string): CineHost {
    const c = this.sim.content;
    const has = (f: string) => this.atlasHas(f);
    const tileFoot = (t: { x: number; y: number }) => ({ x: this.offsetX + t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 + FOOT_PX });
    const actorKey = (id: string | null | undefined): string => {
      if (!id) return this.playerKey;
      const sk = c.skins;
      const cand = [sk?.byActor[id], id === 'team_lead_2' ? sk?.byPatrol['p_tl2_seat'] : undefined, c.actors[id]?.spriteKey, id === 'team_lead_2' ? 'teamlead' : id];
      return cand.find((k): k is string => !!k && has(`${k}/idle_down`)) ?? 'player';
    };
    const debut = scenarioDisplay.debutBoss(this.day);
    const str = getStrings();
    return {
      scene: this,
      focusPx: (name) => {
        if (name === 'player') return { x: this.player.x, y: this.player.y };
        if (name === 'debut_boss') {
          const n = this.sim.floor.findNpc((x) => (debut === 'team_lead_2' ? x.def.patrolId === 'p_tl2_seat' : x.def.actorId === debut));
          if (n) return { x: this.offsetX + n.x * TILE, y: n.y * TILE + FOOT_PX };
          const sp = c.spots[debut === 'team_lead_2' ? 'tl2_seat' : 'exec_seat'];
          return sp ? tileFoot(sp.tile) : null;
        }
        if (name === 'team') return tileFoot(c.spots['player_seat']?.tile ?? c.playerSeat);
        const sp = c.spots[name];
        return sp ? tileFoot(sp.tile) : null;
      },
      spriteKey: (name) => {
        if (name === 'player') return this.playerKey;
        if (name === '{caughtBy}') return actorKey(this.sim.result?.caughtBy);
        if (name === '{debutBoss}') return actorKey(debut);
        if (name === 'teamlead') return actorKey('team_lead');
        if (name === 'accomplice') return actorKey('accomplice');
        const bgk = c.skins?.background ? Object.values(c.skins.background).find((k) => k.startsWith(name)) : undefined;
        if (bgk && has(`${bgk}/idle_down`)) return bgk;
        // T-343 도장 인물(상사 id: director·ceo·team_lead_2 등)
        return has(`${name}/idle_down`) ? name : actorKey(name);
      },
      text: (key, card) => {
        if (key === 'day.intro') {
          const title = str.variants(c.titleKey) > 1 ? str.t(c.titleKey, undefined, c.day) : str.t(c.titleKey);
          const mode = scenarioDisplay.modeLine(str, this.day);
          return [str.t('day.intro', { n: c.day, weekday: str.t(`day.weekday.${c.weekday}`) }), mode ?? title].join('\n');
        }
        if (!str.has(key)) return '';
        const v = { name: str.t('ui.player_default_name'), n: c.day };
        return card && key.startsWith('promo.look.') ? str.t(key) : str.t(key, v);
      },
      sky: slot === 'intro' ? 'wall' : outcome === 'overtime' || outcome === 'caught' ? 'dark' : outcome === 'leave' ? 'point2' : 'light',
    };
  }

  /** T-242: 고스트 재생·경로 기록·쪽지 표시. 도전 판이 아니고 고스트·쪽지가 모두 꺼져 있으면 아무것도 안 함 */
  private startSocialFx(): void {
    const S = social();
    if (!this.ghostRun && !this.raceRun && !S.ghost.on && !S.notes.on) return;
    const sim = this.sim;
    const race = this.raceRun;
    void import('../social/fx').then((m) => {
      if (this.sim !== sim || !this.scene.isActive()) return;
      const str = getStrings();
      // T-274 레이스 고스트: 상위는 프리셋 별명, 친구는 '{별명}의 오늘 기록'. 표시 전용(판정·소리·충돌·NPC 시야 영향 0)
      const opts = race ? { race: { ghosts: (race.pick?.ghosts ?? []).map((g) => {
        const nick = m.SocialFx.nickText(g.entry.look, g.entry.nick);
        return { track: g.track, look: g.entry.look, nick: g.entry.nick, tag: g.kind === 'friend' ? tk(str, 'live.race.friend_tag', { helper: nick }) : nick };
      }) } } : {};
      this.socialFx = new m.SocialFx({
        scene: this, sim, toWorld: (x, y) => this.toWorld(x, y), textY: this.deck.top - 4,
        overlayBusy: () => this.overlay !== 'none', toast: (t, sec) => this.showToast(t, sec),
      }, this.ghostRun, opts);
    }).catch(() => { /* 소셜 표시 없이 진행 */ });
  }

  private img(x: number, y: number, frame: string): Phaser.GameObjects.Image {
    return this.hasAtlas ? this.add.image(x, y, ATLAS_KEY, frame) : this.add.image(x, y, '__WHITE');
  }

  // ── 지도 ─────────────────────────────────────────────

  private buildMap(): void {
    const c = this.sim.content;
    const map = this.sim.floor.map;
    const tex = this.hasAtlas ? this.textures.get(ATLAS_KEY) : null;
    const layout = buildTileLayout(c, (f) => !!tex && tex.has(f));
    if (import.meta.env.DEV && missingArt.size > 0) console.info(`[art] 없는 키 → 기존 키로 대체: ${[...missingArt].join(', ')}`);
    const rt = this.add.renderTexture(this.offsetX, 0, map.width * TILE, map.height * TILE).setOrigin(0, 0).setDepth(D.ground);
    if (this.hasAtlas) {
      layout.ground.forEach((frame, i) => {
        const x = i % map.width, y = Math.floor(i / map.width);
        rt.drawFrame(ATLAS_KEY, frame, x * TILE, y * TILE);
      });
      bakeFloorLight(this, rt, map, layout.ground);
    }
    for (const o of layout.objects) {
      const im = this.img(this.offsetX + o.x, o.y, o.frame).setOrigin(0.5, 1).setFlipX(o.flipX === true);
      im.setDepth(o.y + (o.depthBias ?? 0));
      if ((o.frame === 'tall/stall' || o.frame === 'tile2/shower_stall') && o.tile) this.stalls.push({ img: im, x: o.tile.x, y: o.tile.y, base: o.frame, hiding: o.frame === 'tall/stall' ? 'tall/stall_hiding' : 'tile2/shower_stall_hiding' });
      if (o.occlude) {
        // T-374: 그림이 더 높아지면(전높이 칸막이 36 → 42 등) 그 위 줄에 선 사람의 발도 4px 넘게 덮음 → 가림 칸을 위로 늘림(16×20 시트·기존 그림이면 변화 없음)
        let [rx, ry, rw, rh] = o.occlude;
        while (ry > 0 && (ry - 1) * TILE + TILE / 2 + FOOT_PX - OCCLUDE_MIN_PX > o.y - im.height && (ry - 1) * TILE + TILE / 2 + FOOT_PX < o.y) { ry--; rh++; }
        this.occluders.push({ img: im, rect: [rx, ry, rw, rh] as const });
      }
      if (this.rp && o.frame === 'furn/chair' && o.x === c.playerSeat.x * TILE + TILE / 2 && o.y === (c.playerSeat.y + 1) * TILE) this.seatChair = im;
      if (o.memo) { im.setVisible(false); this.memoProps.push(im); }
      if (o.meetingDoor && tex?.has('tall2/glass_door_busy')) {
        this.busyDoors.push(this.img(this.offsetX + o.x, o.y, 'tall2/glass_door_busy').setOrigin(0.5, 1).setDepth(o.y + 0.5).setVisible(false));
      }
    }
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (isGateOnly(map, x, y)) this.gateTiles.push({ x, y });
    // 세로 유리벽(D-053: 이동 차단·시선 통과)은 아트 T-135 스프라이트(tilemap.ts objects)로 그림
    // 엄폐 칸(maps.coverSpots): 바닥 반짝임
    for (const s of this.coverSpots()) {
      const sp = this.add.sprite(this.offsetX + s.x * TILE + TILE / 2, s.y * TILE + TILE / 2, ATLAS_KEY, 'fx/cover_glint_0').setDepth(D.cover + 2);
      if (this.anims.exists('fx/cover_glint')) sp.play({ key: 'fx/cover_glint', startFrame: (s.x + s.y) % 4 });
      if (this.sim.content.hideRule && this.atlasHas('gag/box_floor')) {
        const near = [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([dx, dy]) => this.sim.floor.kindAt(s.x + dx!, s.y + dy!) ?? '');
        const plant = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => this.sim.floor.kindAt(s.x + dx, s.y + dy) === 'plant'));
        const kind = plant ? 'leaf' : near.some((k) => /copier|cabinet|printer|locker|vending|counter|booth/.test(k)) ? 'box' : (s.x + s.y) % 3 === 0 ? 'box' : 'paper';
        this.gagSpots.set(`${s.x},${s.y}`, { kind, im: this.img(this.offsetX + s.x * TILE + 8, s.y * TILE + 9, `gag/${kind}_floor`).setOrigin(0.5, 0.5).setDepth(D.cover + 3) });
      }
    }
  }

  private coverSpots(): readonly { x: number; y: number }[] { return this.sim.content.coverSpots; }

  // ── 입력 ─────────────────────────────────────────────

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const sim = this.sim;
    // T-312 연출 중: 아무 곳 1탭 = 건너뛰기(시작 0.2초 안 탭은 무시). 판 입력 없음
    if (this.cine) { if (this.cine !== 'wait') this.cine.tap(); return; }
    if (this.modal) { this.modal.hit(pointer.x, pointer.y); return; }
    // T-438 지도 다시 보기: 아무 데나 톡 = 닫힘
    if (this.recall) { this.closeRecall(); return; }
    if (this.socialFx?.hit(pointer.x, pointer.y)) return;
    if (this.overlay === 'moment') { this.momentFx?.skipWin(); return; }
    if (this.overlay !== 'none') {
      // 오버레이 버튼만 받음. 결과·제안 화면이 뜬 직후 보호 시간(rules.input.resultInputGuardSec, BUG-006)
      if (this.overlay === 'cutin' || this.overlay === 'busy' || this.overlayAge < sim.content.resultInputGuardSec) return;
      // T-429 승진 전후 카드: 톡 = 닫힘, 버튼 위 톡은 그대로 버튼으로
      this.evoCard?.close();
      this.evoCard = null;
      const hit = this.buttons.find((x) => x.b.contains(pointer.x, pointer.y));
      if (hit) { audio.sfx('sfx_tap'); hit.act(); }
      return;
    }
    if (sim.phase === 'ended' || sim.boomLeft > 0) return;
    const x = pointer.x, y = pointer.y, id = pointer.id;
    // T-385(BUG-082) 고르기 띠 밖 탭(패드·행동 버튼 포함)은 띠를 먼저 닫고, 그 탭은 아래에서 평소대로 처리
    this.craftFx?.dismissBandOutside(x, y);
    if (this.lesson?.tap(x, y)) { audio.sfx('sfx_tap', 0.6); return; }
    // ⓪ 엄지 버튼(T-463)
    const th = this.thumb?.hit(x, y);
    if (th) {
      const r = th === 'hide' ? sim.pressHide() : sim.tapChip(th === 'seat' ? 'seat' : sim.phase === 'leave' ? 'leave' : sim.missions.find((m) => m.state !== 'done' && m.state !== 'failed')?.def.id ?? '') ? 'moving' : 'ignored';
      if (r === 'moving') { audio.sfx('sfx_tap', 0.6); this.showPreview(); } else audio.sfx('sfx_pop', 0.4);
      return;
    }
    // ① 상황 버튼(미끼·숨기·나가기·계단·슬쩍 퇴근)
    if (this.bar.hitButton(x, y)) {
      this.btnPressed = 0.15;
      this.afterAction(sim.pressAction('context'));
      return;
    }
    // T-175 망토 버튼(HUD 오른쪽 끝). HUD 톡은 이동을 멈추지 않음(hudTapDoesNotStop)
    if (this.v4x.hitCloak(x, y)) return;
    if (this.moreFx?.tap(x, y)) return;
    if (this.rp?.tap(x, y) === 'seat') { if (sim.tapChip('seat')) { audio.sfx('sfx_tap', 0.6); this.showPreview(); } return; }
    if (this.prologue?.recall && this.v5fx?.hitMini(x, y)) { this.tapMini(); return; }
    // T-376 가방·조합 띠(HUD 탭: 정지로 치지 않음). 띠 밖 탭은 띠만 닫고 평소대로 처리
    if (this.craftFx?.hit(x, y)) return;
    // ③ HUD(칩·제안 말풍선·안내 상자)
    const hit = this.hud.hitTest(x, y);
    if (hit === 'offer') { if (sim.acceptOffer()) audio.sfx('sfx_pop'); return; }
    if (hit === 'hint') { this.hud.dismissHint(); return; }
    // 집중 상황(인사·네네·미션 행동·게이트·짐 싸기)은 하단 줄을 눌러도 그 행동. 아니면 칩 = 그 자리로 이동
    const inBar = this.bar.inBar(y);
    if (!(inBar && sim.playfieldFocus)) {
      if (hit?.startsWith('chip:')) {
        if (sim.tapChip(hit.slice(5))) { audio.sfx('sfx_tap', 0.6); this.showPreview(); }
        return;
      }
      // ③ HUD·하단 줄은 지도로 새지 않음(이동·정지 없음)
      if (hit === 'hud' || inBar || !onPlayfield(y)) return;
    }
    // ④ 게임 화면: 걷는 중 = 정지, 멈춤 = 그 칸으로, 집중 상황 = 그 행동(누름·뗌 판정). 한 손가락만 받음
    if (this.fieldPtr !== null) return;
    this.fieldPtr = { id, at: this.time.now };
    const c = this.cameras.main, tt = tapTile(x, y, { scrollX: c.scrollX, scrollY: c.scrollY, offsetX: this.offsetX });
    this.onTapResult(sim.pressWorld(tt.x, tt.y));
  }

  /** 화면 톡 결과 피드백(소리·미리보기·안내) */
  private onTapResult(r: string): void {
    switch (r) {
      case 'moving': case 'walkIn': case 'dash': audio.sfx('sfx_tap', 0.6); this.showPreview(); break;
      case 'stopped': audio.sfx('sfx_pop', 0.7); this.previewLeft = 0; break;
      case 'unreachable': this.showToast(getStrings().t('tap.unreachable'), 0.8); break;
      case 'here': case 'freeze': break;
      default: this.afterAction(r as ActionKind | 'ignored');
    }
  }

  /** 경로 미리보기 시작(rules.input.tapMove.pathPreview): 점선 + 시선이 닿을 수 있는 칸은 주황 */
  private showPreview(): void {
    this.previewLeft = this.sim.floor.tm?.preview.sec ?? 0;
    this.previewRisk = this.sim.pathRisk().reverse();
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.cine instanceof ProloguePlayer) this.cine.release();
    if (this.fieldPtr?.id === pointer.id) this.releaseAllInput();
  }

  /** 뗌 또는 입력 끊김(pointercancel·앱 전환·창 blur): 뗄 때 판정하는 행동만 마무리. 이동은 그대로(누르고 있는 입력이 아님) */
  private releaseAllInput(): void {
    const d = this.fieldPtr;
    this.fieldPtr = null;
    if (d) this.sim.releasePlayfield((this.time.now - d.at) / 1000);
  }

  /** WebView 터치 설정(control-dpad §8-4): 끊김 = 떼기, 길게 누름 메뉴 차단 */
  private bindDomInput(): void {
    const canvas = this.game.canvas;
    const cancel = () => this.releaseAllInput();
    const vis = () => { if (document.visibilityState !== 'visible') cancel(); };
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('touchcancel', cancel);
    canvas.addEventListener('contextmenu', noMenu);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', vis);
    this.domCleanup = () => {
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('touchcancel', cancel);
      canvas.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', vis);
    };
  }

  private afterAction(k: ActionKind | 'ignored'): void {
    if (k === 'none' || k === 'ignored') return;
    if (k !== 'greet') audio.sfx('sfx_tap', 0.8);
    if (k === 'nod') this.momentFx?.onNod();
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    this.t += dt;
    // 튜토리얼 슬로모(표시 시간만 늦춤, 판정은 같은 고정 스텝)
    // T-199 F2 세이프 슬로모도 같은 방식(표시 시간 배율, 작은 쪽). 소리는 원래 속도
    const scale = Math.min(this.sim.timeScale, this.fun.timeScale, this.ltFx?.timeScale ?? 1);
    // T-205 F8: 추궁 중에도 판은 진행 호출(판 자체가 멈추고 고르기 제한 시간만 흐름, 슬로모 없음)
    const run = (this.overlay === 'none' || this.overlay === 'excuse') && this.cine === null;
    const sc = this.overlay === 'excuse' ? 1 : scale * (this.moreFx?.speed ?? 1);
    if (run && this.qaBot) {
      this.qaBot.acc += sc;
      while (this.qaBot.acc >= 1 - 1e-9 && this.sim.phase !== 'ended') { this.qaBot.acc -= 1; this.qaBot.step(); }
    } else if (run && !this.qaBotPending) this.sim.advance(dt * sc);
    if (this.excuseBar) { const v = this.sim.excuse; this.excuseBar.bar.width = v ? Math.max(0, Math.round(this.excuseBar.w * v.left / v.limit)) : 0; }
    // QA 훅(로컬 mock 전용): ?qaEnd=overtime|leave|caught&qaEndSec=3 → 근무 시작 뒤 n초에 판을 끝냄(결과 화면 확인용)
    if (this.qaEnd && this.sim.phase === 'day' && this.sim.dayTime >= this.qaEnd.sec) { this.sim.forceEnd(this.qaEnd.outcome); this.qaEnd = null; }
    for (const e of this.sim.drainEvents()) this.onDayEvent(e);
    for (const e of this.sim.drainFloorEvents()) this.onFloorEvent(e);
    this.socialFx?.update(dt);
    this.craftFx?.update(dt);
    this.fxx?.update(dt);
    this.seatFx?.update(dt);
    if (this.result) this.resultAge += dt;
    this.overlayAge += dt;
    if (this.overlay === 'cutin') { this.cutinLeft -= dt; if (this.cutinLeft <= 0) void this.afterCutin(); }
    this.syncView(dt);
    // T-312: 연출은 판 화면 위에 그림(카메라를 연출이 덮어씀). floor 장면이면 실제 플레이어는 숨김(연출 인물이 그림)
    const cp = this.cine;
    if (cp && cp !== 'wait') {
      cp.update(dt);
      this.player.setVisible(cp.active ? !cp.floorScene : true);
    }
    // 인트로 날짜 배너·층 안내도는 연출이 끝난 뒤에(겹침 방지). 연출이 없으면 그대로
    if (this.sim.phase === 'intro') { const on = this.cine === null && !this.prologue; this.banner.setVisible(on); this.bannerBg.setVisible(on); this.showBannerRow(on); }
    if (this.recall && (!this.recall.update(dt) || this.recallBlocked())) this.closeRecall();
    this.updateMoments(dt);
    this.rp?.update(dt);
    this.moreFx?.update(dt);
    this.syncThumb(dt);
  }

  /** T-462·T-463·T-464 엄지 버튼·분노 게이지·폭발·첫날 연습 */
  private syncThumb(dt: number): void {
    const sim = this.sim, cam = this.cameras.main, clear = this.overlay === 'none' && this.cine === null && !this.modal;
    this.lesson?.update(dt, clear);
    this.thumb?.update(dt, this.t, this.bar.prompting, this.lesson?.active ? this.lesson.only : null);
    if (this.rageFx) {
      const at = (p: { x: number; y: number }): boolean => { const w = this.toWorld(p.x, p.y); return this.rageFx!.hides(w.x - cam.scrollX, w.y - cam.scrollY); };
      this.rageFx.update(dt, this.t, this.overlay === 'none' && sim.boomLeft <= 0, at(sim.floor.player) || sim.floor.npcs.some(at));
    }
    this.boomFx?.update(dt);
  }

  // ── T-339 긴장 순간(그리기·소리·진동만, 판정 무관) ──

  private setupMoments(): void {
    this.momentFx?.destroy();
    this.momentFx = null;
    const T = getDataTables();
    const def = momentsOf(T);
    if (!def) return;
    const fx = new MomentFx({
      scene: this, sim: this.sim, day: this.day, player: this.player,
      view: (n) => this.views.get(n),
      npcSprites: () => [...this.views.values()].map((v) => v.sprite),
      stampY: () => this.bannerBg.y + this.bannerBg.height / 2,
      topReservedBottom: () => this.topReservedBottom(),
    }, def);
    fx.decideStart = () => {
      const f = fatigueNow();
      const cd = cinematicsOf(T);
      const full = startFull(def, f, { cineOff: !!cd && cineSettingNow(cd.settingDefault) === 'off', rankFirstDay: rankFirstDays(T).has(this.day), sameDayRetry: f.lastStartDay === this.day });
      bumpFatigue((x) => ({ ...x, start: x.start + 1, lastStartDay: this.day }));
      if (import.meta.env.DEV) console.info(`[moments] start ${full ? 'full' : 'short'}`);
      return full;
    };
    this.momentFx = fx;
  }

  private updateMoments(dt: number): void {
    const fx = this.momentFx;
    if (!fx) return;
    const sim = this.sim;
    const skipSpotted = this.overlay !== 'none' || sim.floor.player.mode === 'talked' || !!sim.localTension?.hideView || sim.qteActive || !!sim.excuse || this.cine !== null;
    fx.update(dt, { t: this.t, overlayNone: this.overlay === 'none' || this.overlay === 'excuse', cine: this.cine !== null, threat: this.lastTurnSee, skipSpotted, skipStart: this.practice || this.raceRun !== null });
    if (fx.stampShown && sim.phase === 'intro') { this.banner.setVisible(false); this.bannerBg.setVisible(false); }
    this.hud.clockAlert = fx.clockAlert;
    this.hud.suppressDangerBorder = fx.replacesDanger;
    // '네네' 안내(처음 N번)
    const hk = fx.wantsNodHint(fatigueNow().hint);
    if (hk && !this.nodHintShown && getStrings().has(hk)) { this.nodHintShown = true; this.hud.hint(hk); bumpFatigue((x) => ({ ...x, hint: x.hint + 1 })); }
    if (sim.floor.player.mode !== 'talked') this.nodHintShown = false;
  }
  private nodHintShown = false;

  /** T-441 재도전 시험판 연결. 실패 화면 버튼은 기존 오버레이 버튼 목록(0.6초 보호·'busy' 잠금)을 그대로 씀 */
  private attachRetry(): void {
    const rp = this.rp;
    if (!rp) return;
    if (this.momentFx) this.momentFx.onRelief = (peak) => rp.onRelief(peak);
    rp.attach({
      scene: this, sim: this.sim, day: this.day, offsetX: this.offsetX, playerKey: this.playerKey, player: this.player, seatFx: this.seatFx, chair: this.seatChair, ads: this.ads,
      rewarded: () => this.rewardedThisGame,
      hideFace: () => { this.playerFace?.hide(); this.growthFx?.sync(this.player, this.sim.floor.player.facing); },
      topY: () => this.topReservedBottom(),
      open: () => { this.overlay = 'busy'; this.sayLeft.clear(); this.toastLeft = 0; this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false); },
      ready: () => { this.overlay = 'offer'; this.overlayAge = 0; },
      own: (o) => this.ovObjects.push(o),
      button: (b, act) => this.buttons.push({ b, act }),
      continueAd: (free) => { void (free ? this.freeContinue() : this.watchContinue()); },
      detail: () => { this.clearOverlay(); this.outroDone = true; this.showResult(); },
      finish: (target, adOk) => { void this.finishFail(target, adOk); },
    });
  }

  /** 실패 화면에서 나가기: 결과 저장(한 번) → 월급·광고 판정 → 다음 화면. 칭호·오늘의 도장 기록도 결과 화면과 같이 남김 */
  private async finishFail(target: FailTarget, adOk: boolean): Promise<void> {
    const r = this.sim.result;
    if (!r || this.overlay === 'busy') return;
    this.overlay = 'busy';
    for (const b of this.buttons) b.b.setEnabled(false);
    this.todayTitleName();
    if (v4ResultOn()) {
      await stampToday(this.day, 'sneak', this.sim.content, r.stats, { ...r, eyeContact: !!r.eyeContact, day: this.day }, { continued: r.continued });
      await this.v4x.commitResult(r);
    }
    await this.finishDay(target, adOk);
  }

  private rageSprite(): string { const k = this.sim.content.skins?.byActor[this.sim.rageBoss]; return k && this.atlasHas(`head/${k}_front`) ? k : this.bossSprite(); }
  private onRage(stage: 'warn' | 'boom' | 'back'): void {
    if (stage === 'warn') { audio.sfx('sfx_senior_hmm'); vibrate('tickWeak'); return; }
    if (stage === 'boom') { for (const k of this.boomFx?.start() ?? []) audio.sfx(k); vibrate('basicMedium'); return; }
    this.boomFx?.end();
    this.sayLeft.clear();
  }

  private onDayEvent(e: DayEvent): void {
    const str = getStrings();
    this.v5fx?.onDayEvent(e);
    this.motion?.onEvent(e);
    if (e.type === 'rage') { this.onRage(e.stage); return; }
    this.tensionFx?.onDayEvent(e);
    this.moreFx?.onEvent(e);
    if (this.rp?.onEvent(e) !== true) this.ltFx?.onDayEvent(e);
    if (this.craftFx && e.type.startsWith('craft')) this.craftFx.onEvent(e);
    this.fxx?.onEvent(e);
    this.seatFx?.onEvent(e);
    if (this.qaBot && (e.type === 'shrug' || e.type === 'safe' || e.type === 'sneak' || e.type === 'result' || e.type === 'combo' || e.type === 'backPass' || e.type === 'excuse')) console.info(`[qa] ${e.type} ${e.type === 'result' ? e.result.outcome : ''}`);
    switch (e.type) {
      case 'hint':
        // 튜토리얼 문구 키가 'tutorial.<id>'에 없고 '<id>'(missions.stringsKo)에 있으면 그것(T-145)
        if (e.key.startsWith('tutorial.') && !str.has(e.key) && !str.has(e.key.slice(9))) break; // 문구 없는 튜토리얼(기획 추가 대기)은 생략
        this.hud.hint(!str.has(e.key) && e.key.startsWith('tutorial.') && str.has(e.key.slice(9)) ? e.key.slice(9) : e.key);
        if ((e.key.startsWith('tutorial.') || e.key === 'hint.sneak_ready') && !this.seenHints.has(e.key)) { this.seenHints.add(e.key); this.saveSeenHints(); }
        break;
      case 'toast': this.showToast(str.t(e.key)); break;
      // T-199 F2: 세이프 연출이 켜진 날은 도장이 토스트를 대신함
      case 'closeCall': this.playerExpr.onRelief(); if (!this.sim.content.fun?.safe) this.showToast(str.t('hud.close_call')); break;
      case 'graze': this.playerExpr.onRelief(); break;
      case 'safe': this.coworkerSignal('safe', 'near'); this.playerExpr.onRelief(); this.fun.onSafe(e, { x: this.player.x, y: this.player.y - 6 }); this.momentFx?.onSafe(); break;
      case 'sneak': if (e.stage === 'start' && audio.knows('sfx_chair_push')) audio.sfx('sfx_chair_push'); break;
      case 'shrug': this.fun.onShrug(e, (npc, text, sec) => this.npcSay(npc, text, sec)); break;
      // T-205 재미 2차
      case 'combo': this.fun.onCombo(e, (t) => this.showToast(t)); break;
      case 'backPass': this.fun.onBackPass(e, (t) => this.showToast(t)); break;
      case 'excuse': this.onExcuse(e); break;
      case 'extraWork': this.extraWorkPop(e.points, e.total, e.done); break;
      case 'missionDone':
        this.showToast(str.t('hud.mission_done')); audio.sfx('sfx_mission_complete');
        // T-379: 수다 성공 = 옆 팀 동기 기뻐함, 커피 성공 + 공범 동행 = 공범 기뻐함
        if (e.id === 'chat') for (const [n, v] of this.views) if (v.base.startsWith('bg_buddy')) this.coExpr.signal(coId(n), 'happy');
        if (e.id === 'coffee' && this.sim.follower) this.coExpr.signal('accomplice', 'happy');
        break;
      case 'ceo':
        if (e.stage === 'tell') this.showCenter(str.t('hud.ceo_freeze'), 2.2);
        break;
      case 'qte':
        if (e.stage === 'cue') audio.sfx('sfx_pop');
        if (e.stage === 'result' && e.result === 'success') this.showToast(str.t(e.source === 'ceo' ? 'hud.mission_done' : 'hud.gate_ok'));
        break;
      case 'eyeContact': audio.sfx('sfx_mission_complete'); break;
      case 'offer': audio.sfx(this.cues.interrupt['INT-12'] ?? 'sfx_pop'); break;
      case 'accomplice':
        if (e.action === 'cough') { audio.sfx('sfx_cough'); this.npcSayFollower(str.t('npc.accomplice.cough')); this.coExpr.signal('accomplice', 'cough'); }
        break;
      case 'say': this.npcSay(this.sim.floor.findNpc((n) => n.def.id === e.npc), str.t(e.key, { name: str.t('ui.player_default_name') }), e.sec); break;
      case 'routeHint': this.showRoutes(e.routes, e.sec); break;
      case 'offscreenDemo': this.demo = { actor: e.actor, left: e.sec }; break;
      case 'continued': this.stage.update(0, { stopped: false, freeze: false, turningOrSeeing: false, suspicion: 0, leavePhase: false, offscreenApproaching: 0 }); break;
      case 'missionFail': {
        const m = this.sim.content.missions.find((x) => x.id === e.id);
        this.showToast(str.t(e.reason === 'timeout' ? 'event.result.timeout' : 'event.result.fail', undefined, Math.floor(this.t)));
        void m;
        break;
      }
      case 'interrupt':
        if (e.textKey) this.showToast(str.t(e.textKey, { name: str.t('ui.player_default_name') }));
        if (e.id !== 'INT-12') audio.sfx(this.cues.interrupt[e.id]);
        break;
      case 'gate': {
        const cue = (this.sim.content.visualCues[e.result === 'pass' ? 'gateOk' : 'gateFail'] ?? {}) as Record<string, unknown>;
        const n = (k: string, d: number) => (typeof cue[k] === 'number' ? cue[k] as number : d);
        const flashes = n('flashes', e.result === 'pass' ? 1 : 3);
        const dur = n('durationSec', 0.6);
        this.gateFlash = { key: e.result === 'pass' ? 'gate_pass_flash' : 'gate_fail_flash', left: dur, flashes, on: dur / (flashes * 2), off: dur / (flashes * 2), icon: typeof cue['overlayIcon'] === 'string' ? cue['overlayIcon'] as string : 'ui/gate_fail' };
        if (e.result === 'pass') this.showToast(str.t(typeof cue['textKey'] === 'string' ? cue['textKey'] as string : 'hud.gate_ok'));
        else this.showToast(str.t('hud.gate_attempts_left', { n: this.sim.content.leave.gate.maxAttempts - this.sim.gateAttempts }));
        audio.sfx(typeof cue['pairsWith'] === 'string' ? cue['pairsWith'] as string : undefined);
        break;
      }
      case 'hrAbsent': this.showToast(str.t('react.hr_inspector.absent')); break;
      case 'tour':
        if (e.stage === 'stand') {
          // 출발 전조(D-075 확장): 의자 미는 소리(화면 밖이어도 1회) + 목적지 아이콘 말풍선 + 대사
          const sfx = (e.sfx ?? []).find((k) => audio.knows(k));
          if (sfx) audio.sfx(sfx);
          const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
          const sec = (this.sim.content.bossTours?.[0]?.standTellSec ?? 1) + 0.6;
          // 처음 보는 아이콘(아트 미도착)은 대체표(iconFallback) → 그것도 없으면 아이콘 없이 대사만
          if (e.icon) this.tourIconFor = { npc: e.npc ?? '', left: sec, frame: this.atlasHas(e.icon) ? e.icon : this.atlasHas(iconFallback(e.icon)) ? iconFallback(e.icon) : '' };
          if (e.lineKey) this.npcSay(npc, str.t(e.lineKey), sec);
        }
        break;
      case 'tourEndTell': {
        const sfx = (e.sfx ?? []).find((k) => audio.knows(k));
        if (sfx) audio.sfx(sfx);
        if (e.lineKey) this.npcSay(this.sim.floor.findNpc((n) => n.def.id === e.npc), str.t(e.lineKey), 1.2);
        break;
      }
      case 'missionStage': {
        const SFX: Record<string, string> = { cupReady: 'sfx_cup_ready', parcelPicked: 'sfx_locker_open', printGrab: 'sfx_pop', cupPicked: 'sfx_pop' };
        let k = SFX[e.stage];
        if (e.stage === 'snackNoise' && e.id === 'chat') k = 'sfx_laugh_burst';
        if (e.stage === 'coffeeOverflow' && e.id === 'window') k = 'sfx_sneeze';
        if (e.stage === 'trayExposed') this.showToast(str.t('react.print.found'));
        if (e.stage === 'cupReady') this.showToast(str.t('event.cafe.name'));
        if (k) audio.sfx(k);
        break;
      }
      case 'couponStamp': audio.sfx('sfx_stamp'); break;
      case 'missionUnlocked': {
        // 변형이 붙은 미션: '미션 이름 · 변형 라벨'(시설 미션은 facilityLabelKey, S-04)
        const m = this.sim.content.missions.find((x) => x.id === e.id);
        if (m?.modifierLabels?.length) this.showToast(missionChipLabel(str, m));
        break;
      }
      case 'facility': {
        // C3 전조: 발소리 크레셴도(칸 안에서도 들림, audibleInsideStall) + 문구. other 날은 경고 없음(누가 쓰는지 알리지 않음, T-17)
        const st = this.sim.content.facility?.stop;
        if (e.stage === 'tell' && e.relation === 'same') {
          audio.sfx('sfx_footsteps_crescendo');
          if (st?.tellTextKey) this.showToast(str.t(st.tellTextKey));
        }
        break;
      }
      case 'phase': if (e.phase === 'day') { this.banner.setVisible(false); this.bannerBg.setVisible(false); this.showBannerRow(false); } break;
      case 'result': {
        // T-379: 들킴 = near 안 동료 놀람 → 걱정(끝까지), 퇴근 성공 = 화면 안 동료 기뻐함(끝까지)
        const oc = e.result.outcome;
        if (oc === 'caught') this.coworkerSignal('caught', 'near');
        else if (oc === 'leave' || oc === 'leave_short') this.coworkerSignal('leave', 'screen');
        this.onResult();
        break;
      }
      case 'cloak':
      case 'helper': if (e.stage === 'missionDone' || e.stage === 'distractEnd') this.coExpr.signal('helper', 'happy'); this.v4x.onEvent(e, (npc, text, sec) => this.npcSay(npc, text, sec), (t) => this.showToast(t)); break;
      default: break;
    }
  }

  private onFloorEvent(e: SimEvent): void {
    const str = getStrings();
    this.v5fx?.onFloorEvent(e);
    if (e.type === 'tell') {
      // 전조 효과음: 앉은 상사 고유음 / 걷는 사람 walkTellSfx(화면 안일 때만, 화면 밖은 화살표 깜빡임)
      const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
      // 순회 일어나기 전조(stop_tour_stand)는 의자 미는 소리가 이미 나므로 회전음 생략(BUG-018 출발 전조)
      if (npc && npc.gazeMultiplier > 0 && npc.tellKind !== 'talk' && npc.def.actorId && npc.stopId !== 'stop_tour_stand') {
        const actor = npc.def.actorId ?? '';
        const onlyOn = this.cues.walkTellOnScreenOnly[actor] !== false;
        const recheck = npc.tellKind === 'look' && npc.def.waypoints[npc.waypointIndex]?.lookIsRecheck === true;
        if (npc.def.seated || !onlyOn || this.sim.floor.isOnScreen(npc)) audio.sfx(tellSfxFor(this.cues, actor, !!npc.def.seated, npc.tellKind === 'turn' ? 'turn' : 'look', recheck));
      }
    } else if (e.type === 'talkWarn') {
      const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
      const intId = npc?.def.actorId ? this.sim.content.actors[npc.def.actorId]?.talkEnabledBy : undefined;
      if (intId) audio.sfx(this.cues.interrupt[intId]);
      if (npc) this.momentFx?.onTalkWarn(npc);
    } else if (e.type === 'caught') {
      // T-339: 들킴 연출이 켜졌으면 컷인 타임라인이 페이드 인(0.05초)으로 같은 소리를 냄
      if (!this.momentFx?.def.caught) audio.sfx('sfx_caught');
    } else if (e.type === 'tap' && e.result === 'nod') {
      this.momentFx?.onNod();
    } else if (e.type === 'talkCancel') {
      this.momentFx?.onTalkCancel();
      const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
      const actor = npc?.def.actorId ? this.sim.content.actors[npc.def.actorId] : undefined;
      // T-134 ④: 혼잣말은 조용한 취소(위장·그냥 지나감)에만. 들어왔다 피하면 돌아보기만 함
      if (e.reason === 'disguised' || e.reason === 'missed') this.npcSay(npc, str.t(actor?.dodgedLineKey ?? 'talk.dodged_default'), 1.4);
    } else if (e.type === 'talk') {
      const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
      const actor = npc?.def.actorId ? this.sim.content.actors[npc.def.actorId] : undefined;
      const int = actor?.talkEnabledBy ? this.sim.content.interrupts.find((i) => i.id === actor.talkEnabledBy) : undefined;
      const lineKey = int ? (this.sim.phase === 'leave' && typeof int.effect['leaveLineKey'] === 'string' ? int.effect['leaveLineKey'] : int.effect['talkLineKey']) : undefined;
      if (typeof lineKey === 'string') this.npcSay(npc, str.t(lineKey, { name: str.t('ui.player_default_name') }, Math.floor(this.sim.time)), npc?.def.talk?.durationSec ?? 1.5);
      if (npc) this.momentFx?.onTalk(npc);
    } else if (e.type === 'bump') {
      // M6 범프: '툭' 먼지(fx/bump, 무음 대응) + sfx_tap −6반음 별칭(sfx_bump, 없으면 sfx_tap 작게)
      const [vx, vy] = e.dir === 'up' ? [0, -1] : e.dir === 'down' ? [0, 1] : e.dir === 'left' ? [-1, 0] : [1, 0];
      const w = this.toWorld(e.x + 0.5 + vx! * 0.45, e.y + 0.5 + vy! * 0.45);
      this.bumpFx.setPosition(Math.round(w.x), Math.round(w.y)).setVisible(true);
      if (this.anims.exists('fx/bump')) this.bumpFx.play('fx/bump'); else this.time.delayedCall(200, () => this.bumpFx.setVisible(false));
      if (audio.knows('sfx_bump')) audio.sfx('sfx_bump'); else audio.sfx('sfx_tap', 0.4);
    }
  }

  private sayLeft = new Map<PatrolNpc, number>();
  private wasOnCall = new Set<PatrolNpc>();
  /** T-454 숨는 칸마다 소품(바닥 그림). 숨으면 바닥 것은 사라지고 몸에 걸침 */
  private gagSpots = new Map<string, { kind: string; im: Phaser.GameObjects.Image }>();
  /** T-312 연출(인트로·결과). 'wait' = 변형 고르는 중(판 진행 멈춤) */
  private cine: CinePlayer | ProloguePlayer | 'wait' | null = null;
  private outroDone = false;
  private playerKey = 'player';
  private followerSay = 0;
  private followerBubble!: UIText;
  private followerBubbleBg!: Phaser.GameObjects.Rectangle;
  private npcSay(npc: PatrolNpc | undefined, text: string, sec: number): void {
    if (!npc) return;
    const v = this.viewFor(npc);
    setPixelText(v.bubble, text);
    this.sayLeft.set(npc, sec);
  }

  /** T-351: 상단에 떠 있는 줄(안내 상자·찍힘 배지·엘리베이터 띠·자리 비움 배지)의 가장 아래 변(화면 px). 없으면 null */
  private topReservedBottom(): number | null {
    let b: number | null = null;
    const add = (v: number | null | undefined) => { if (typeof v === 'number') b = Math.max(b ?? 0, v); };
    add(this.hud.hintBottomPx());
    add(this.tensionFx?.topRowBottomPx());
    if (this.awayBadgeBg?.visible) add(this.awayBadgeBg.getBounds().bottom);
    return b;
  }

  private showToast(text: string, sec = TOAST_SEC): void {
    if (this.lesson?.active) return; // T-464 연습 중에는 안내를 한 가지만
    setPixelText(this.toast, text);
    this.toastLeft = sec;
  }

  // ── 표시 ─────────────────────────────────────────────

  private toWorld(x: number, y: number): { x: number; y: number } {
    return { x: this.offsetX + x * TILE, y: y * TILE };
  }

  private viewFor(npc: PatrolNpc): ActorView {
    let v = this.views.get(npc);
    if (v) return v;
    const actorId = npc.def.actorId ?? '';
    const bg = actorId.startsWith('background:') ? this.sim.content.background.find((b) => b.npc.id === npc.def.id) : undefined;
    // 외형 = 액터 + 변형(T-145). 변형 키가 아틀라스에 없으면 기본 외형
    const has = (f: string) => this.atlasHas(f);
    const info = this.sim.content.actors[actorId];
    // T-288 ① 야근 팀 복귀자: 배경 동료 그림(회차마다 남녀 번갈아). 그림이 없으면 기본 배경 그림
    const ri = npc.def.role === 'returnee' ? Math.max(0, this.sim.localTension?.returneeIndex(npc) ?? 0) : -1;
    const rk = ri >= 0 ? RETURNEE_SPRITES[ri % RETURNEE_SPRITES.length]! : '';
    const base0 = ri >= 0 ? (has(`${rk}/idle_down`) ? rk : 'bg_b') : bg ? spriteKeyFor(undefined, bg.sprite, bg.variant, has) : spriteKeyFor(actorId, info?.spriteKey, info?.spriteVariant, has);
    // T-151 남녀 변형(D-103: <역할>_<m|f>/<프레임>, 데이터 spriteKey 우선). 그림이 없으면 기존 외형
    const sk = this.sim.content.skins;
    const want = sk ? (bg ? sk.background[npc.def.id] : sk.byPatrol[npc.def.patrolId ?? ''] ?? sk.byActor[actorId]) : undefined;
    const base = want && has(`${want}/idle_down`) ? want : base0;
    // T-212 걷는 동료: 사원증 줄 'walker'(화면 밖 화살표 = 회색으로 칠한 기존 화살표)
    const lanyard = npc.def.role === 'walker' ? 'walker' : bg ? 'background' : (this.sim.content.actors[actorId]?.lanyard ?? 'background');
    const sprite = this.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_down`).setOrigin(0.5, 1);
    // T-159 K-02: 머리 위 표식('!'·말풍선 아이콘·같은/다른 성별 표식)은 모든 말풍선·토스트(D.overhead + 1~3)보다 위
    const mark = this.add.sprite(0, 0, ATLAS_KEY, 'ui/suspect').setOrigin(0.5, 1).setDepth(D.overhead + 4).setVisible(false);
    const bubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(D.overhead + 1).setStrokeStyle(1, color('dark')).setVisible(false);
    const bubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(D.overhead + 2).setVisible(false);
    setWrap(bubble, 110);
    const tex = this.textures.get(ATLAS_KEY);
    const face = this.hasAtlas && FaceOverlay.hasAny(this, base, isCoworkerKey(base) ? COWORKER_EXPRS : WATCHER_EXPRS) ? new FaceOverlay(this, base) : null;
    v = { sprite, mark, bubble, bubbleBg, base, lanyard, lift: this.hasAtlas ? headLift(tex, base) : 0, widen: this.hasAtlas ? halfWiden(tex, base) : 0, face };
    if (bg && bg.behavior !== 'walk' && bg.idleAnims.length > 0) v.bgIdle = { anims: bg.idleAnims, next: 0, range: bg.idleAnimEverySecRange };
    this.views.set(npc, v);
    return v;
  }

  private playAnim(s: Phaser.GameObjects.Sprite, key: string, fallbackFrame?: string): void {
    if (this.anims.exists(key)) {
      if (s.anims.currentAnim?.key !== key || !s.anims.isPlaying) s.play(key, true);
    } else if (fallbackFrame && this.textures.get(ATLAS_KEY).has(fallbackFrame)) {
      s.anims.stop();
      s.setFrame(fallbackFrame);
    }
  }

  /** T-214 가로 스크롤(px). 폭 11 이하 층은 0 */
  private cameraLeft(): number {
    const cam = this.sim.floor.camera;
    return cam?.scrollsHorizontally ? Math.round(cam.left * TILE) : 0;
  }

  private cameraTop(): number {
    const cam = this.sim.floor.camera;
    return cam ? Math.round(cam.top * TILE) : 0;
  }

  private syncView(dt: number): void {
    const sim = this.sim, floor = sim.floor;
    const t = this.t;
    const str = getStrings();
    this.cameras.main.scrollY = this.cameraTop();
    this.cameras.main.scrollX = this.cameraLeft();

    // 위험 단계: BGM 2스템과 화면 테두리가 같은 단계·같은 히스테리시스(visualCues.dangerBorder.followsBgmHysteresis)
    const threats = new Map<PatrolNpc, Threat>();
    for (const n of floor.npcs) threats.set(n, floor.threatOfNpc(n));
    const offApproach = [...threats.entries()].filter(([n, th]) => (th === 'turning' || th === 'approaching') && n.gazeMultiplier > 0 && !floor.isOnScreen(n)).length;
    const turnSee = floor.gazeNow > 0 || [...threats.entries()].some(([n, th]) => th === 'turning' && n.gazeMultiplier > 0);
    this.lastTurnSee = turnSee;
    // T-423 시험판: 팀장 자리 확인 = danger(추격 BGM), 자리 비움 + 막대 30% 이하 = alert(긴장 스템). 꺼진 판은 둘 다 false
    const sb = this.seatFx?.stageBoost;
    const ds: DangerStage = this.stage.update(dt, {
      stopped: sim.phase === 'ended' || this.overlay !== 'none', freeze: sim.frozen, turningOrSeeing: turnSee || sb?.chase === true,
      suspicion: sim.suspicion, leavePhase: sim.phase === 'leave', offscreenApproaching: offApproach + (sb?.alert ? 1 : 0),
    });
    audio.setStage(ds);
    const stage: BorderStage = sim.phase === 'intro' || ds === 'stopped' || ds === 'freeze' ? 'calm' : ds;
    // 의심 루프(보는 중 + 의심 0.5 이상)
    const loopOn = floor.gazeNow > 0 && sim.suspicion >= SUSP_LOOP_FROM && sim.phase !== 'ended';
    audio.loop('sfx_suspicion_loop', loopOn, Math.min(1.4, 1 + (sim.suspicion - SUSP_LOOP_FROM) * 0.8));

    // ── 플레이어 ──
    const p = floor.player;
    const pw = this.toWorld(p.x, p.y);
    // 손을 떼어 뒤쪽 칸 중심으로 붙는 순간(이동 방향 반대로 붙음) = 흠칫 반걸음(carry 중엔 건너뜀)
    if (this.prevPlayerMode === 'moving' && p.mode === 'disguised' && !p.centered && !sim.carryProp()) {
      const c = { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
      const back = Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.y - p.y) < 0;
      if (back && this.atlasHas(`${this.playerKey}/disguise_step_back_${facing4(p.facing)}_0`)) this.stepBackLeft = 2 / 14;
    }
    if (p.mode === 'moving' || p.mode === 'talked') this.stepBackLeft = 0;
    this.prevPlayerMode = p.mode;
    const hidden = sim.activity?.mechanic === 'trip_safe_zone';
    this.player.setPosition(Math.round(pw.x), Math.round(pw.y) + FOOT_PX).setDepth(Math.round(pw.y) + FOOT_PX).setVisible(!hidden);
    this.noteFacts();
    const pdir = this.gagNow() ? 'down' : facing4(p.facing); // 숨을 때는 앞을 보고 소품을 듦
    this.growthFx?.sync(this.player, p.facing);
    let label = '';
    const pk = this.playerKey;
    // T-295 ④ 숨기(들어가기·숨음·나오기): 가구 뒤 머리끝(<player>/hide). 아틀라스에 없으면 위장 자세
    const hideV = sim.localTension?.hideView ?? null;
    if (sim.phase === 'ended' && sim.result?.outcome === 'caught') this.playAnim(this.player, `${pk}/caught`, `${pk}/caught`);
    else if (hideV && hideV.state !== 'exit') this.playAnim(this.player, `${pk}/hide`, `${pk}/disguise`);
    else if (p.mode === 'moving') this.playAnim(this.player, `${pk}/walk_${pdir}`);
    else if (p.mode === 'talked') {
      this.playAnim(this.player, `${pk}/idle_${pdir}`);
      // T-159 K-02: 화장실 마주침 정지(본부장 대사 + 반응 토스트가 이미 있음)에는 '듣는 중…' 라벨을 더하지 않음
      const fsv0 = sim.facilityStopView();
      if (!(fsv0 && fsv0.relation === 'same' && fsv0.stage === 'inside')) label = str.t('player.mode.talked');
    }
    else if (sim.activity || sim.seatedWorking || (sim.phase === 'leave' && sim.leaveStage === 'pack' && sim.playerAtSeat)) this.playAnim(this.player, `${pk}/idle_up`);
    else if (this.stepBackLeft > 0 && floor.playerStill && !sim.gateOpen) {
      // M3 뒤로 붙기 = '흠칫 반걸음'(player/disguise_step_back_<dir>, 14fps 1회) → 이어서 위장 자세
      this.stepBackLeft -= dt;
      this.playAnim(this.player, `${pk}/disguise_step_back_${pdir}`, `${pk}/disguise`);
    } else if (floor.playerStill && !(sim.gateOpen)) {
      const pose = this.poseId();
      const d2 = pdir === 'up' ? 'down' : pdir;
      this.playAnim(this.player, `${pk}/pose_${pose}_${d2}`, `${pk}/disguise`);
      if (p.mode === 'disguised') label = str.t('player.mode.disguised');
    } else this.playAnim(this.player, `${pk}/idle_${pdir}`);
    // T-374 플레이어 표정: 들킴 > 의심 상승(긴장) > 위기 통과(안도) > 시선 근접(긴장)
    {
      const susp = sim.suspicion;
      const pe: PlayerExpr | null = this.playerExpr.update(dt, {
        caught: sim.phase === 'ended' && sim.result?.outcome === 'caught',
        suspicionRising: susp > this.prevSusp + 1e-9,
        gazeNear: this.lastTurnSee || this.rp?.tense === true || [...threats.entries()].some(([n, th]) => th === 'approaching' && n.gazeMultiplier > 0),
      });
      this.prevSusp = susp;
      const hint = this.playerMood();
      this.playerFace?.sync(this.player, pe, hint);
      this.playerFace?.setGag(this.syncGag());
      if (this.faceWin) {
        const risk = sim.phase === 'day' && danger(sim), safe = risk && sim.onCoverSpot && floor.playerStill;
        const mood: Mood = pe === 'caught' || (pe === 'tense' && susp > 0.65) ? 'panic' : pe === 'relief' ? 'relief' : pe === 'tense' || (risk && !safe) ? 'tense' : safe ? 'poker' : sim.catchingBreath && sim.onCoverSpot && susp > 0.1 ? 'relief' : hint ?? 'calm';
        const cam = this.cameras.main;
        this.faceWin.update(mood, safe ? 'safe' : risk ? 'danger' : 'calm', (sim.phase === 'day' || sim.phase === 'leave') && this.overlay === 'none',
          this.faceWin.hides(pw.x - cam.scrollX, pw.y - cam.scrollY) || floor.npcs.some((n) => { const w = this.toWorld(n.x, n.y); return this.faceWin!.hides(w.x - cam.scrollX, w.y - cam.scrollY); }));
      }
      this.lastPlayerExpr = pe;
      this.coExpr.update(dt);
      this.syncHelperFace();
    }
    // T-418 혼잣말(관찰 일지·불금 마주침): 기존 플레이어 줄을 잠깐 씀
    if ((this.me[1] -= dt) > 0) label = this.me[0];
    setPixelText(this.playerLabel, label).setVisible(label !== '' && !hidden);
    placeText(this.playerLabel, pw.x, Math.round(pw.y) + FOOT_PX - 22 - this.pLift, 0.5, 1);
    fitPanel(this.playerLabelBg, this.playerLabel, 2, 1);
    // 칸 안 플레이어는 그리지 않고 닫힌 문 + '사용 중'(하늘색 표시창)으로(S-02·artRules.occupantInStall)
    for (const s of this.stalls) { const on = hidden && p.tile.x === s.x && p.tile.y === s.y; s.img.setFrame(on && this.atlasHas(s.hiding) ? s.hiding : s.base); }

    // 토스트(플레이어 머리 위)
    if (this.toastLeft > 0) this.toastLeft -= dt;
    this.toast.setVisible(this.toastLeft > 0 && sim.phase !== 'ended');
    // T-351: 머리 위가 상단 안전선(HUD·세이프 에어리어)·상단 줄에 걸리면 발아래로(예: 맨 위 엘리베이터 앞 '엘리베이터를 놓쳤다…'가 HUD 뒤로 숨던 문제)
    if (this.toast.visible) placeHeadComment(this.toast, this.cameras.main, pw.x, Math.round(pw.y) - 26 - this.pLift - (label ? 12 : 0), Math.round(pw.y) + FOOT_PX + 4, this.topReservedBottom());
    fitPanel(this.toastBg, this.toast, 3, 2);

    // ── 경로 점선·목적지 ──
    const path = p.remainingPath();
    this.previewLeft = Math.max(0, this.previewLeft - dt);
    const going = (p.mode === 'moving' || p.paused) && sim.phase !== 'ended' && path.length > 0;
    const showPath = going && this.previewLeft > 0;
    const dots = this.hasAtlas;
    this.pathDots.forEach((d, i) => {
      const n = path[i];
      d.setVisible(showPath && !!n && i < path.length - 1);
      if (!n || !showPath) return;
      const w = this.toWorld(n.x, n.y); d.setPosition(Math.round(w.x), Math.round(w.y));
      if (dots) d.setFrame(this.previewRisk[path.length - 1 - i] ? 'dot/caution' : 'dot/path');
    });
    const end = path[path.length - 1];
    this.destMark.setVisible(going && !!end);
    if (end) { const w = this.toWorld(end.x, end.y); this.destMark.setPosition(Math.round(w.x), Math.round(w.y)); }
    this.syncTapExtras(dt, pw);

    // ── NPC + 시선 콘 + 그림자 ──
    this.shadows.clear();
    this.cones.clear();
    this.fx.clear();
    const sh = overlay('shadow');
    this.shadows.fillStyle(sh.color, sh.alpha);
    if (!hidden) this.shadows.fillEllipse(Math.round(pw.x), Math.round(pw.y) + FOOT_PX - 1, 11 + 2 * this.pWiden, 4);
    const seen = new Set<PatrolNpc>();
    const blink = Math.floor(t / 0.25) % 2 === 0;
    let arrowIdx = 0;
    const camTop = this.cameraTop();
    const rsv = this.topReservedBottom();
    const markMinTop = this.cameras.main.scrollY + Math.max(topSafePx(), rsv !== null ? Math.ceil(rsv) + 2 : 0);
    const markBodyLine = this.cameras.main.scrollY + topSafePx();
    for (let i = 0; i < floor.npcs.length; i++) {
      const npc = floor.npcs[i]!;
      seen.add(npc);
      const v = this.viewFor(npc);
      const w = this.toWorld(npc.x, npc.y);
      const talkWarn = npc.mode === 'tell' && npc.tellKind === 'talk';
      const lean = talkWarn && npc.pendingFacing !== null ? Math.min(1, npc.modeTime / 0.25) * TALK_LEAN_PX : 0;
      const lx = npc.pendingFacing !== null ? Math.cos(npc.pendingFacing) * lean : 0;
      const ly = npc.pendingFacing !== null ? Math.sin(npc.pendingFacing) * lean : 0;
      // 대표님 재확인 전조(bosses.ceo.sim.fake.visual 'stop_and_shoulder', T-136 ③): 멈춘 채 어깨 들썩 = 1px 위아래(약 3Hz).
      // [임시] 전용 프레임이 아트에 없어 스프라이트 위치로 표현
      const shrug = npc.mode === 'tell' && npc.tellKind === 'look' && npc.def.waypoints[npc.waypointIndex]?.lookIsRecheck === true
        && Math.floor(npc.modeTime / 0.17) % 2 === 1 ? -1 : 0;
      const sx = Math.round(w.x + lx), sy = Math.round(w.y + ly) + FOOT_PX + shrug;
      v.sprite.setPosition(sx, sy).setDepth(sy).setVisible(npc.mode !== 'spawn');
      const dir: Facing4 = npc.tellKind === 'turn' && npc.pendingFacing !== null ? facing4(npc.pendingFacing) : facing4(npc.facing);
      const isFrozen = sim.frozen && npc !== sim.ceoOnFloor;
      // T-295 ④ 확인하러 오는 상사(붙잡힘: 걷기·들여다보기 lean_right, 왼쪽은 좌우 반전)
      const chkV = sim.localTension?.checkView;
      const checking = !!chkV && chkV.npc === npc;
      const leanKey = `${v.base}/lean_right`;
      const leaning = checking && (chkV.stage === 'peekTell' || chkV.stage === 'peek') && (this.anims.exists(leanKey) || this.atlasHas(leanKey));
      v.sprite.setFlipX(leaning && chkV!.leanLeft);
      // T-302 ⑦ 같이 걷는 동료(붙잡힘): 걷기·서 있기(앉은 자세 아님)
      const cwv = sim.localTension?.coWalkView;
      if (cwv && cwv.npc === npc) {
        if (cwv.moving) this.playAnim(v.sprite, `${v.base}/walk_${dir}`);
        else this.playAnim(v.sprite, `${v.base}/idle_${dir}`);
      } else if (checking) {
        if (leaning) this.playAnim(v.sprite, leanKey, leanKey);
        else if (chkV.moving) this.playAnim(v.sprite, `${v.base}/walk_${dir}`);
        else this.playAnim(v.sprite, `${v.base}/idle_${dir}`);
      } else if (isFrozen) {
        // 얼음(H3·H4): 모두 멈추고 고개 듦(정면). 배경 동료도 연출로 얼음
        v.sprite.anims.stop();
        const f = `${v.base}/idle_down`;
        if (this.textures.get(ATLAS_KEY).has(f)) v.sprite.setFrame(f);
      } else if (v.bgIdle && npc.mode !== 'walk') {
        if (t >= v.bgIdle.next) {
          const k = v.bgIdle.anims[Math.floor(t) % v.bgIdle.anims.length]!;
          const key = `${v.base}/${k.replace(/_\d+$/, '')}`;
          this.playAnim(v.sprite, key, `${v.base}/${k}`);
          // 1회 재생 애니(sit_stretch 등, repeat 0)는 끝나면 첫 번째 반복 애니(sit_type)로 복귀 (art §12)
          const a = this.anims.get(key);
          if (a && a.repeat === 0) {
            const loopKey = `${v.base}/${v.bgIdle.anims[0]!.replace(/_\d+$/, '')}`;
            v.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => { if (loopKey !== key) this.playAnim(v.sprite, loopKey); });
          }
          v.bgIdle.next = t + v.bgIdle.range[0] + ((Math.floor(t * 7) % 10) / 10) * (v.bgIdle.range[1] - v.bgIdle.range[0]);
        }
      } else if (npc.mode === 'walk') this.playAnim(v.sprite, `${v.base}/walk_${dir}`);
      else {
        // 팀장 순회 프레임(아트 §13-6): 앉음 sit_up/sit_down(dy −3), 출발 전조 rise_*(1회), 목적지 대기 포즈(wait_up). 애니가 없는 캐릭터는 idle
        const sd = dir === 'down' ? 'down' : dir === 'up' ? 'up' : null;
        const stop = sim.tourStopOf(npc);
        // 일어나기는 걷기 방향 전조(BUG-018) 중에도 자리 방향(facing) 기준으로 재생
        const f0 = facing4(npc.facing);
        const sdStand = f0 === 'down' ? 'down' : f0 === 'up' ? 'up' : null;
        const rise = sdStand ? `${v.base}/rise_${sdStand}` : '';
        const pose = stop?.pose && npc.mode === 'wait' ? this.poseAnim(v.base, stop.pose, f0) : null;
        if (npc.stopId === 'stop_tour_stand' && sdStand && this.anims.exists(rise)) {
          if (v.sprite.anims.currentAnim?.key !== rise) v.sprite.play(rise);
        } else if ((npc.def.seated || npc.stopId === 'stop_tour_sit') && sd && this.anims.exists(`${v.base}/sit_${sd}`)) {
          this.playAnim(v.sprite, `${v.base}/sit_${sd}`);
          v.sprite.setY(sy - 3);
        } else if (pose) this.playAnim(v.sprite, pose);
        // T-375·T-374: 정면으로 서서 플레이어를 보는 중이면 발견 포즈(<키>/found, 정면 1장). 없으면 idle
        else if (dir === 'down' && floor.seeing[i] === true && npc.gazeMultiplier > 0 && this.anims.exists(`${v.base}/found`)) this.playAnim(v.sprite, `${v.base}/found`);
        else this.playAnim(v.sprite, `${v.base}/idle_${dir}`);
      }
      // T-374 상사·시선 인물 표정(두리번·의심·발견). 얼음·붙잡힘 중에는 없음
      if (v.face && isCoworkerKey(v.base)) {
        // T-379 동료(같은 편): 플레이어 긴장 + near 안 = 걱정. 대표님 정지 중이면 걱정만
        const id = coId(npc);
        if (this.lastPlayerExpr === 'tense' && this.nearPlayer(npc.x, npc.y)) this.coExpr.tenseNow(id);
        v.face.sync(v.sprite, this.coExpr.get(id, isFrozen));
      } else if (v.face) {
        const we: WatcherExpr | null = isFrozen ? null : watcherExpression({ seeing: floor.seeing[i] === true && npc.gazeMultiplier > 0, mode: npc.mode, checking });
        v.face.sync(v.sprite, we, npc.mode === 'phone' || npc.mode === 'talk' || npc.onCall ? 'nod' : npc.stopId === 'habit_cup' && npc.mode === 'wait' ? 'yum' : null);
        // T-453 오늘의 버릇
        const hb = npc.def.habit;
        if (hb) {
          v.face.setSign(isFrozen ? null : npc.onCall ? 'call' : hb === 'cup' && npc.stopId === 'habit_cup' && npc.mode === 'wait' ? 'cup' : hb === 'quiet' && npc.mode === 'walk' ? 'hush' : hb === 'grudge' && npc.mode === 'tell' && npc.tellKind === 'look' ? 'back' : null);
          const was = this.wasOnCall.has(npc);
          if (npc.onCall !== was) {
            if (npc.onCall) this.wasOnCall.add(npc); else this.wasOnCall.delete(npc);
            this.npcSay(npc, str.t(npc.onCall ? 'boss.team_lead.phone' : 'habit.call_end'), 1.3);
          }
        }
      }
      // 페이크(헛기침) 효과음: tell → fake 전환
      const pm = this.prevMode.get(npc);
      if (pm === 'tell' && npc.mode === 'fake' && npc.def.actorId) audio.sfx(this.cues.fake[npc.def.actorId] ?? 'sfx_cough');
      this.prevMode.set(npc, npc.mode);
      if (npc.mode !== 'spawn') this.shadows.fillEllipse(sx, sy - 1, 11 + 2 * v.widen, 4);

      const seeing = floor.seeing[i] === true && npc.gazeMultiplier > 0;
      const keys = coneOverlayKeys(v.lanyard);
      // 얼음 중 대표님 콘은 판정에 들어가지 않으므로 그리지 않음(보이는 콘 = 판정, 전역 규칙은 비네트로 표시)
      const ceoGlobal = npc === sim.ceoOnFloor && (sim.ceoState === 'tell' || sim.ceoState === 'freeze' || sim.ceoState === 'qte');
      // T-302: 로컬 긴장이 붙잡은 인물(④ 확인 상사·⑦ 같이 걷는 동료)은 판정에 콘이 없으므로 그리지 않음(보이는 콘 = 판정)
      const ltHeld = sim.localTension?.holdsNpc(npc) === true;
      if (npc.coneActive && !ceoGlobal && !ltHeld) {
        const o = overlay(seeing ? 'cone_alert' : keys.normal);
        const a = seeing && !blink ? o.alpha * 0.6 : o.alpha;
        const poly = conePolygon(floor.map, npc.pos, npc.facing, npc.cone, CONE_RAYS).map((q) => new Phaser.Math.Vector2(this.offsetX + q.x * TILE, q.y * TILE));
        this.cones.fillStyle(o.color, a).fillPoints(poly, true);
        this.cones.lineStyle(1, o.color, o.edgeAlpha).strokePoints(poly, true);
      }
      // 전조: 돌아볼 방향 점선 콘(cone_tell, 2px 칠·2px 띄움, 0.1초마다 1px 흐름)
      if (npc.mode === 'tell' && npc.pendingFacing !== null && npc.cone.range > 0 && npc.def.gazeMultiplier > 0 && !ltHeld) {
        const o = overlay(keys.tell);
        const poly = conePolygon(floor.map, npc.pos, npc.pendingFacing, npc.cone, CONE_RAYS).map((q) => ({ x: this.offsetX + q.x * TILE, y: q.y * TILE }));
        this.cones.fillStyle(o.color, o.alpha).fillPoints(poly.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
        this.dashedPoly(poly, o.color, o.edgeAlpha, o.dash ?? [2, 2], Math.floor(t / 0.1));
      }
      // 머리 위 표시: 말걸기 전조 = 말풍선(hud/talk) + 문구, 돌아보기 전조 = '!'(hud.tell_mark 대신 아트 ui/suspect), 보는 중 = ui/alert
      // T-374: 키 큰 그림(20×26)이면 그만큼 위로, 몸이 화면에 보이면 상단 HUD·예약 줄 아래로 제한(공정성 tell이 HUD 뒤로 숨지 않게)
      const headY = clampHeadMarkY(sy - 21 - v.lift, v.mark.height, sy, markMinTop, markBodyLine);
      const qteHere = sim.qteActive && npc === sim.ceoOnFloor;
      if (qteHere) {
        // 인사 QTE: '?'(예고) → '!'(지금 톡)
        const cue = sim.qte!.phase === 'window';
        v.mark.anims.stop(); v.mark.setFrame(cue ? 'ui/alert' : 'ui/suspect').setVisible(true).setPosition(sx, headY);
        if (!this.sayLeft.has(npc)) setPixelText(v.bubble, str.t(cue ? 'boss.ceo.cue' : 'boss.ceo.question'));
      } else if (isFrozen) {
        v.mark.setVisible(false);
      } else if (talkWarn) {
        this.playAnim(v.mark, 'hud/talk', 'hud/talk_0');
        v.mark.setVisible(true).setPosition(sx, headY);
        const actor = npc.def.actorId ? this.sim.content.actors[npc.def.actorId] : undefined;
        if (!this.sayLeft.has(npc)) setPixelText(v.bubble, str.t(actor?.warnLineKey ?? 'talk.warn_default', { name: str.t('ui.player_default_name') }));
      } else if (seeing) {
        v.mark.anims.stop(); v.mark.setFrame('ui/alert').setVisible(true).setPosition(sx, headY);
      } else if ((npc.mode === 'tell' || (npc.mode === 'wait' && npc.stopId === 'stop_tour_stand')) && npc.def.gazeMultiplier > 0) {
        // 팀장 순회 '일어나기 전조'(D-075, T-144)도 돌아보기 전조와 같은 '!' 깜빡임 [임시 표시 — 아트 전용 프레임 생기면 교체]
        v.mark.anims.stop(); v.mark.setFrame('ui/suspect').setVisible(blink).setPosition(sx, headY);
      } else if (npc.mode === 'talk' || npc.mode === 'phone') {
        v.mark.anims.stop(); v.mark.setFrame(npc.mode === 'phone' ? 'hud/hey' : 'hud/talk_2').setVisible(npc.mode === 'talk').setPosition(sx, headY);
      } else v.mark.setVisible(false);
      // T-199 F1: 갸웃 '?'(fx/huh)가 떠 있는 동안은 같은 자리의 기존 표식을 숨김
      if (this.fun.huhOn(npc) && !seeing && !talkWarn && !qteHere) v.mark.setVisible(false);
      // T-151 본부장 화장실 들름: 판정에 걸리는 순간 머리 위 '!'(insideCue ≥ 0.4초, 콘 대신), 들름 동안 같은/다른 성별 표식(D-093)
      const fsv = sim.facilityStopView();
      if (fsv && fsv.npc === npc && !isFrozen) {
        const mk = fsv.cue ? (this.atlasHas('icon_door_alert') ? 'icon_door_alert' : 'ui/alert') : sim.content.skins?.mark[fsv.relation];
        if (mk && this.atlasHas(mk)) { v.mark.anims.stop(); v.mark.setFrame(mk).setVisible(true).setPosition(sx, headY); }
      }
      // T-374: 이번 프레임에 바뀐 표식 높이로 상단 제한을 다시 적용(프레임마다 표식 그림 높이가 달라 1프레임 늦게 걸리던 것 방지)
      if (v.mark.visible) v.mark.setY(clampHeadMarkY(v.mark.y, v.mark.height, sy, markMinTop, markBodyLine));
      // 대사 말풍선
      const say = this.sayLeft.get(npc);
      if (say !== undefined) { const left = say - dt; if (left <= 0) this.sayLeft.delete(npc); else this.sayLeft.set(npc, left); }
      // T-159 K-02: 본부장 화장실 들름 장면에서는 본부장 말풍선만(+ 플레이어 토스트 = 최대 2개). 다른 인물의 말걸기 전조는 머리 위 아이콘(mark)으로 남음
      const facQuiet = !!fsv && fsv.npc !== npc && fsv.relation === 'same' && fsv.stage !== 'walk';
      const bubbleOn = (this.sayLeft.has(npc) || talkWarn || qteHere) && !facQuiet;
      v.bubble.setVisible(bubbleOn);
      if (bubbleOn) {
        { const cl = this.cameraLeft(); placeText(v.bubble, Math.min(cl + LOGICAL_WIDTH - 58, Math.max(cl + 58, sx)), headY - 13, 0.5, 1); }
        fitPanel(v.bubbleBg, v.bubble, 3, 2);
      } else v.bubbleBg.setVisible(false);

      // 화면 밖 경고 화살표(D-034, 색 = 사원증 줄, 크기 = 거리 3단계)
      const th = threats.get(npc) ?? 'none';
      const ak = v.lanyard === 'walker' ? (this.sim.content.v5?.walker?.offscreenArrow ? 'edge_boss' : null) : edgeArrowKey(v.lanyard);
      const demo = this.demo && npc.def.actorId === this.demo.actor;
      if (ak && !floor.isOnScreen(npc) && (demo || th === 'turning' || th === 'approaching') && npc.gazeMultiplier >= 0 && arrowIdx < this.arrows.length) {
        if ((th === 'turning' || demo) && !blink) continue;
        const camL = this.cameraLeft();
        // T-214: 세로로는 보이는데 좌우 밖이면 좌우 가장자리 화살표(같은 프레임 회전)
        const cm = floor.camera;
        if (cm?.scrollsHorizontally && npc.y >= cm.visibleTop && npc.y <= cm.visibleBottom) {
          const right = npc.x > cm.visibleRight;
          const dist = right ? npc.x - cm.visibleRight : cm.visibleLeft - npc.x;
          const ar = this.arrows[arrowIdx++]!;
          if (v.lanyard === 'walker') ar.setTint(color('mid')); else ar.clearTint();
          ar.setFrame(`${ak}/down_${dist < 3 ? 3 : dist < 7 ? 2 : 1}`).setVisible(true).setAngle(right ? -90 : 90)
            .setPosition(right ? LOGICAL_WIDTH - ARROW_MARGIN : ARROW_MARGIN, Math.round(Phaser.Math.Clamp(sy - this.cameraTop(), HUD_TOP_PX + ARROW_MARGIN, LOGICAL_HEIGHT - deckBottomPx() - ARROW_MARGIN)));
          continue;
        }
        const above = npc.y < (floor.camera?.visibleTop ?? 0);
        const edgeTiles = above ? (floor.camera?.visibleTop ?? 0) - npc.y : npc.y - (floor.camera?.visibleBottom ?? 0);
        const size = edgeTiles < 3 ? 3 : edgeTiles < 7 ? 2 : 1;
        const ar = this.arrows[arrowIdx++]!;
        const ay = above ? HUD_TOP_PX + ARROW_MARGIN : LOGICAL_HEIGHT - deckBottomPx() - ARROW_MARGIN;
        if (v.lanyard === 'walker') ar.setTint(color('mid')); else ar.clearTint();
        ar.setFrame(`${ak}/down_${size}`).setVisible(true).setAngle(above ? 180 : 0)
          .setPosition(Math.round(Phaser.Math.Clamp(sx - camL, ARROW_MARGIN, LOGICAL_WIDTH - ARROW_MARGIN)), ay);
      }
      void camTop;
    }
    for (let k = arrowIdx; k < this.arrows.length; k++) this.arrows[k]!.setVisible(false);
    // T-159 K-02: 화장실 마주침에서 반응 토스트(플레이어 머리 위)가 본부장 말풍선과 겹치면 토스트를 말풍선 위로 올림(말풍선 2개가 포개지지 않게)
    const fsvT = sim.facilityStopView();
    const dv = fsvT && fsvT.relation === 'same' ? this.views.get(fsvT.npc) : undefined;
    if (dv && dv.bubbleBg.visible && this.toast.visible) {
      const a = this.toastBg.getBounds(), b = dv.bubbleBg.getBounds();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) { // (Phaser.Geom은 커스텀 빌드에 없음)
        placeText(this.toast, textBoxCenterX(this.toast, a.centerX), Math.max(Math.floor(b.top) - 4, this.cameras.main.scrollY + topSafePx() + 2 + textBox(this.toast).h), 0.5, 1);
        fitPanel(this.toastBg, this.toast, 3, 2);
      }
    }
    if (this.demo) { this.demo.left -= dt; if (this.demo.left <= 0) this.demo = null; }
    this.syncExtras(dt, pw);
    // 사라진 NPC 정리
    for (const [npc, v] of this.views) {
      if (seen.has(npc)) continue;
      v.sprite.destroy(); v.mark.destroy(); v.bubble.destroy(); v.bubbleBg.destroy(); v.face?.destroy();
      this.views.delete(npc);
      this.sayLeft.delete(npc);
    }

    // 엄폐 칸 바닥 맥동(cover_tile)
    const ct = overlay('cover_tile');
    this.fx.fillStyle(ct.color, pulseAlpha(ct, t));
    for (const s of this.coverSpots()) this.fx.fillRect(this.offsetX + s.x * TILE + 1, s.y * TILE + 1, TILE - 2, TILE - 2);
    if (this.sim.content.hideRule) { // T-447 숨을 자리는 또렷한 테두리
      this.fx.lineStyle(2, color('green_sh'), 1);
      for (const s of this.coverSpots()) this.fx.strokeRect(this.offsetX + s.x * TILE + 1, s.y * TILE + 1, TILE - 2, TILE - 2);
    }
    // 게이트 깜빡임(visualCues gateFail/gateOk)
    this.gateIcon.setVisible(false);
    if (this.gateFlash) {
      const gf = this.gateFlash;
      const o = overlay(gf.key);
      const cyc = gf.on + gf.off;
      if (cyc <= 0 || (gf.left % cyc) > gf.off) {
        this.cones.fillStyle(o.color, o.alpha);
        for (const g of this.gateTiles) this.cones.fillRect(this.offsetX + g.x * TILE, g.y * TILE, TILE, TILE);
      }
      const gs = sim.content.leave.gate.spot;
      this.gateIcon.setFrame(gf.icon).setVisible(true).setPosition(this.offsetX + gs.x * TILE + TILE / 2, gs.y * TILE - 6 - (gf.key === 'gate_pass_flash' ? Math.round((1 - gf.left / 0.6) * 4) : 0));
      gf.left -= dt;
      if (gf.left <= 0) this.gateFlash = null;
    }

    this.fun.sync(dt, this.player, (n) => this.views.get(n)?.sprite);
    this.v5fx?.sync(dt, this.overlay !== 'none', (n) => this.views.get(n)?.sprite);
    this.tensionFx?.sync(dt, this.overlay !== 'none', (n) => this.views.get(n)?.sprite);
    this.ltFx?.sync(dt, this.overlay !== 'none');
    if (this.ltFx || this.thumb) this.declutterBubbles();
    this.motion?.update(dt, t, this.overlay !== 'none' || this.cine !== null || !!this.modal);
    this.growthFx?.follow(this.player);
    this.hud.update(dt, t, stage);
    this.v4x.sync(dt, pw);
  }

  /**
   * BUG-064(T-302): 로컬 긴장 판에서 인물 말풍선·플레이어 토스트·스침 캡션이 겹치면 아래 것을 두고 겹친 것을 위로 쌓음.
   * 화면 위 안내 상자(튜토리얼·힌트)에 가리는 인물 말풍선은 그 인물 발밑으로 내림. 그리기 전용(판정 무관)
   */
  private declutterBubbles(): void {
    type Box = { l: number; r: number; top: number; bot: number };
    type It = { t: UIText; bg: Phaser.GameObjects.Rectangle | null; below: number | null; down: boolean };
    const items: It[] = [];
    for (const v of this.views.values()) if (v.bubble.visible && v.bubbleBg.visible) items.push({ t: v.bubble, bg: v.bubbleBg, below: v.sprite.y + 3, down: false });
    // T-304(BUG-064): 플레이어 토스트·캡션도 안내 상자에 걸리면 플레이어 발밑으로(차례로 아래에 쌓음)
    const feet = this.player.y + 3;
    if (this.toast.visible && this.toastBg.visible) items.push({ t: this.toast, bg: this.toastBg, below: feet, down: false });
    const cap = this.ltFx?.captionText;
    if (cap) items.push({ t: cap, bg: this.ltFx?.captionPanel ?? null, below: feet, down: false });
    if (items.length === 0) return;
    const PAD_X = 3, PAD_Y = 2;
    const box = (it: It): Box => { const b = textBox(it.t); const px = it.bg ? PAD_X : 0, py = it.bg ? PAD_Y : 0; return { l: b.x - px, r: b.x + b.w + px, top: b.y - py, bot: b.y + b.h + py }; };
    const hit = (b: Box, q: Box) => b.l < q.r && q.l < b.r && b.top < q.bot && q.top < b.bot;
    const hb = this.hud.hintBottomPx();
    const camTop = this.cameraTop();
    const placed: Box[] = [];
    if (hb !== null) {
      for (const it of items) {
        if (it.below === null) continue;
        let b = box(it);
        if (b.top - camTop >= hb) continue;
        placeText(it.t, (b.l + b.r) / 2, it.below + PAD_Y, 0.5, 0);
        b = box(it);
        // 내린 것끼리는 아래로 비킴
        for (let guard = 0; guard < 6; guard++) {
          const h = placed.find((q) => hit(b, q));
          if (!h) break;
          it.t.y += Math.ceil(h.bot + 1 - b.top);
          b = box(it);
        }
        if (it.bg) fitPanel(it.bg, it.t, PAD_X, PAD_Y);
        it.down = true;
        placed.push(b);
      }
    }
    const rest = items.filter((it) => !it.down);
    if (items.length < 2 || rest.length === 0) return;
    // 아래(바닥 y가 큰 것)부터 자리 잡고, 겹치면 위로 올림
    rest.sort((a, b) => box(b).bot - box(a).bot);
    for (const it of rest) {
      let b = box(it);
      for (let guard = 0; guard < 6; guard++) {
        const h = placed.find((q) => hit(b, q));
        if (!h) break;
        it.t.y += Math.floor(h.top - 1 - b.bot);
        b = box(it);
      }
      if (it.bg) fitPanel(it.bg, it.t, PAD_X, PAD_Y);
      placed.push(b);
    }
  }

  /** T-133 표시: 공범, 얼음 비네트, 중앙 문구, 경로 힌트, 화면 밖 미션 장소 화살표 */
  /** T-428 하단 줄(집중 상황 안내)·상황 버튼·머리 위 행동 아이콘·디버그 오버레이 */
  private syncTapExtras(dt: number, pw: { x: number; y: number }): void {
    const sim = this.sim, str = getStrings();
    const playing = sim.phase !== 'ended' && this.overlay === 'none';
    const act = sim.actionState(), ctx = playing ? sim.contextAction() : null;
    if (this.qaBot && ctx?.kind === 'sneak' && !this.qaSneakReady) { this.qaSneakReady = true; console.info('[qa] sneakReady'); }
    const view = (a: typeof act) => ({ icon: a.icon, missionIcon: a.missionIcon, label: a.labelKey && str.has(a.labelKey) ? str.t(a.labelKey) : '', enabled: a.enabled });
    const hk = this.hud.hintKey, nodHz = act.kind === 'nod' ? this.momentFx?.nodPulseHz ?? 0 : 0;
    this.btnPressed = Math.max(0, this.btnPressed - dt);
    this.bar.update(this.t, {
      button: ctx && view(ctx),
      pressed: this.btnPressed > 0,
      prompt: playing && act.focus ? view(act) : null,
      center: !!this.thumb,
      pulseHz: nodHz || (this.thumb && sim.activity && danger(sim) ? 4 : 0) || (hk === 'tutorial.tut_gate' || hk === 'tutorial.tut_coffee' ? 2 : 0),
      panelTop: ((p, q) => (p === null ? q : q === null ? p : Math.min(p, q)))(this.hud.bottomPanelsTop(), this.moreFx?.top ?? null),
    });
    // 사용 가능한 사물 위 작은 흰 화살표(fx/use_hint): 도착하면 시작할 미션
    const ut = playing && sim.phase === 'day' && sim.pendingMission ? sim.missionTarget(sim.pendingMission) : null;
    this.useHint.setVisible(!!ut);
    if (ut) this.useHint.setPosition(this.offsetX + ut.x * TILE + TILE / 2, ut.y * TILE - 4);
    // 행동 아이콘이 바뀌면 머리 위에도 0.6초(엄지에 버튼이 가려도 알 수 있게, §8-2)
    const iconKey = act.kind === 'none' ? '' : act.icon;
    if (iconKey !== this.lastActionIcon) { this.lastActionIcon = iconKey; if (iconKey) this.headIconLeft = 0.6; }
    if (this.headIconLeft > 0) this.headIconLeft -= dt;
    const hf = `fx/head_icon/${iconKey}`;
    const showHead = playing && this.headIconLeft > 0 && !!iconKey && this.atlasHas(hf) && this.player.visible;
    this.headIcon.setVisible(showHead);
    if (showHead) this.headIcon.setFrame(hf).setPosition(Math.round(pw.x), Math.round(pw.y) - 18 - this.pLift);
    // 개발 빌드 전용: 탭 이동 횟수
    if (this.debugText) {
      const ts = sim.floor.tapStats;
      setPixelText(this.debugText, `move ${ts.moves} stop ${ts.stops} resume ${ts.resumes} blocked ${ts.blockedStops}`);
    }
  }

  private atlasHas(frame: string): boolean { return this.hasAtlas && this.textures.get(ATLAS_KEY).has(frame); }

  // ── T-374 캐릭터 크기(시트 메타 기준, 표시 전용) ──
  private get pHeight(): number { return this.hasAtlas ? charSizeOf(this.textures.get(ATLAS_KEY), this.playerKey).h : REF_CHAR_H; }
  /** T-451 상황 얼굴: 딴짓 종류·일하는 척 */
  /** T-454 초록 칸에 숨는 중이면 그 칸의 소품 프레임. 눈은 가장 가까운 상사 쪽 */
  private gagNow(): { kind: string; im: Phaser.GameObjects.Image } | null {
    const sim = this.sim, t = sim.floor.player.tile;
    return sim.onCoverSpot && sim.floor.playerStill && !sim.activity && !sim.playerAtSeat && !sim.gateOpen && (sim.phase === 'day' || sim.phase === 'leave') ? this.gagSpots.get(`${t.x},${t.y}`) ?? null : null;
  }
  private syncGag(): string | null {
    const now = this.gagNow();
    for (const g of this.gagSpots.values()) g.im.setVisible(g !== now);
    if (!now) return null;
    const p = this.sim.floor.player, boss = this.sim.floor.npcs.filter((n) => n.gazeMultiplier > 0).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    return `gag/${now.kind}_${now.kind === 'leaf' ? Math.floor(this.time.now / 400) % 2 : boss && boss.x > p.x ? 1 : 0}`;
  }

  private playerMood(): Mood | null {
    const sim = this.sim, a = sim.activity;
    if (a) {
      const v = sim.activityView();
      if (v?.kind === 'shop') return v.shopping ? 'smug' : 'poker';
      const id = sim.missions.find((m) => m.state === 'active')?.def.id ?? '';
      return id === 'nap' ? 'sleepy' : id === 'snack' || id === 'coffee' || id === 'cafe' ? 'yum' : 'smug';
    }
    return sim.floor.player.mode === 'disguised' && !sim.playerAtSeat ? 'poker' : null;
  }

  private get pLift(): number { return this.hasAtlas ? headLift(this.textures.get(ATLAS_KEY), this.playerKey) : 0; }
  private get pWiden(): number { return this.hasAtlas ? halfWiden(this.textures.get(ATLAS_KEY), this.playerKey) : 0; }

  /**
   * 순회 목적지 대기 포즈(데이터 pose 'teamlead/wait_up', 'teamlead/wait_side' 등) → 이 인물 외형의 애니 키(T-164).
   * 접두(캐릭터)는 데이터 값 대신 지금 외형(v.base: teamlead_m/_f)으로 바꾸고(D-087·D-088: 그림만 다르고 판정 같음),
   * 그 이름이 없으면 바라보는 방향 접미('_left'·'_right'·'_up'·'_down')를 붙여 찾는다. 다 없으면 데이터 원본 키, 그래도 없으면 null(idle)
   */
  private poseAnim(base: string, pose: string, facing: Facing4): string | null {
    const name = pose.includes('/') ? pose.slice(pose.indexOf('/') + 1) : pose;
    const cands = [`${base}/${name}`, `${base}/${name}_${facing}`, pose, `${pose}_${facing}`];
    return cands.find((k) => this.anims.exists(k)) ?? null;
  }

  private syncExtras(dt: number, pw: { x: number; y: number }): void {
    const sim = this.sim, floor = sim.floor;
    // T-151 C3 전조(same 날): 내 화장실 문 위 '!' + 문 그림자(칸 안에서도 보임). other 날은 경고 없음
    const fsv = sim.facilityStopView();
    const alertOn = !!fsv && fsv.relation === 'same' && fsv.stage !== 'inside';
    this.doorAlert.setVisible(alertOn && Math.floor(this.t / 0.25) % 2 === 0);
    if (alertOn) {
      const d = fsv!.door;
      this.doorAlert.setPosition(this.offsetX + d.x * TILE + TILE / 2, d.y * TILE - 2);
      const sh = overlay('shadow');
      this.fx.fillStyle(sh.color, Math.min(0.6, sh.alpha * 2)).fillRect(this.offsetX + d.x * TILE + 2, d.y * TILE + 10, TILE - 4, 5);
    }
    // T-151 C4: 청소 중 표지 + 남은 초(미화팀 인물 없음, tone-guide #9)
    const cl = sim.content.facility?.cleaning;
    const clOn = !!cl && sim.cleaningActive && sim.phase === 'day';
    this.cleanSign?.setVisible(clOn);
    this.cleanLabel.setVisible(clOn);
    if (clOn) {
      const d = sim.content.facility!.restroom.mine.door;
      setPixelText(this.cleanLabel, getStrings().t(cl!.signKey, { n: Math.ceil(sim.cleaningLeftSec) }));
      placeText(this.cleanLabel, Math.min(LOGICAL_WIDTH - 40, Math.max(40, this.offsetX + d.x * TILE + TILE / 2)), d.y * TILE - 4, 0.5, 1);
      fitPanel(this.cleanLabelBg, this.cleanLabel, 2, 1);
    } else this.cleanLabelBg.setVisible(false);
    // D-080: 전높이 칸막이·큐비클 뒤에 선 플레이어 → 칸막이 알파 0.5
    const pt = floor.player.tile;
    for (const o of this.occluders) {
      const [rx, ry, rw, rh] = o.rect;
      o.img.setAlpha(pt.x >= rx && pt.x < rx + rw && pt.y >= ry && pt.y < ry + rh ? 0.5 : 1);
    }
    // 회의실 문 '사용 중'(순회 meeting, 통행은 유지)
    const busy = sim.meetingDoorBusy();
    for (const d of this.busyDoors) d.setVisible(busy);
    // 메모 남기기: 목적지 대기를 마치고 복귀 전조(몸 돌림)에 들어가면 메모지 표시(이후 그날 유지)
    if (this.memoProps.length > 0 && !this.memoProps[0]!.visible
      && sim.touringNpcs().some((n) => sim.tourStopOf(n)?.id === 'desk_memo' && n.mode === 'tell' && n.tellKind === 'turn')) {
      for (const m of this.memoProps) m.setVisible(true);
    }
    // 팀장 출발 말풍선 아이콘
    if (this.tourIconFor) {
      this.tourIconFor.left -= dt;
      const npc = floor.findNpc((n) => n.def.id === this.tourIconFor!.npc);
      const v = npc ? this.views.get(npc) : undefined;
      if (!v || this.tourIconFor.left <= 0 || !this.tourIconFor.frame) { this.tourIcon.setVisible(false); if (!v || this.tourIconFor.left <= 0) this.tourIconFor = null; }
      else {
        // BUG-023: 대사 말풍선이 떠 있으면 아이콘을 말풍선 위(가운데)에 둬 문구를 가리지 않음. 말풍선이 없으면 머리 위
        const bub = v.bubbleBg.visible ? v.bubbleBg.getBounds() : null;
        const iy = bub ? Math.round(bub.top) - Math.ceil(this.tourIcon.displayHeight / 2) - 1 : v.sprite.y - 30 - v.lift;
        const ix = bub ? Math.round(bub.centerX) : v.sprite.x;
        this.tourIcon.setFrame(this.tourIconFor.frame).setPosition(ix, iy).setVisible(true);
      }
    } else this.tourIcon.setVisible(false);
    // HUD '자리 비움' 배지(남은 시간은 표시 안 함)
    // 자리 비움 = 의자를 떠난 뒤(일어나기 전조 중에는 아직 자리)
    const away = sim.phase === 'day' && sim.touringNpcs().some((n) => !(n.stopId === 'stop_tour_stand' && n.mode !== 'walk'));
    this.awayBadge.setVisible(away);
    // T-155: 튜토리얼·안내 상자(같은 HUD_TOP_PX + 6 줄, 화면 폭 전체)가 떠 있으면 그 아래로 내려 겹치지 않게
    if (away) {
      const hb = this.hud.hintBottomPx();
      placeText(this.awayBadge, LOGICAL_WIDTH - 6, hb !== null ? Math.ceil(hb) + 5 : topLinePx() + 6, 1, 0);
      fitPanel(this.awayBadgeBg, this.awayBadge, 3, 2);
    } else this.awayBadgeBg.setVisible(false);
    // 들고 오는 소품(아트 player/carry_* 전 임시: 미션 아이콘을 머리 위에)
    const prop = sim.phase === 'day' ? sim.carryProp() : null;
    const carryM = prop ? sim.missions.find((m) => m.state === 'carry') : undefined;
    const icon = carryM && this.atlasHas(carryM.def.iconSprite) ? carryM.def.iconSprite : carryM ? iconFallback(carryM.def.iconSprite) : null;
    this.carryIcon.setVisible(!!icon && this.atlasHas(icon));
    if (icon && this.atlasHas(icon)) this.carryIcon.setFrame(icon).setPosition(Math.round(pw.x), Math.round(pw.y) - Math.round(14 * this.pHeight / REF_CHAR_H));
    // 출력 진행 루프(sfx_printer_run: 시작 loop true, 완료·일시정지 false)
    audio.loop('sfx_printer_run', sim.printing && this.overlay === 'none');
    // 공범 동료(따라오기)
    const f = sim.follower;
    if (f && !this.follower) {
      // D-152: 공범도 회전 인물일 수 있음 → 자리에 앉아 있던 공범과 같은 외형(content.skins.byActor). 그림이 없으면 기존 'accomplice'
      const want = sim.content.skins?.byActor['accomplice'];
      this.followerBase = want && this.atlasHas(`${want}/idle_down`) ? want : 'accomplice';
      this.follower = this.add.sprite(0, 0, ATLAS_KEY, `${this.followerBase}/idle_down`).setOrigin(0.5, 1);
      this.followerFace = this.hasAtlas && FaceOverlay.hasAny(this, this.followerBase, COWORKER_EXPRS) ? new FaceOverlay(this, this.followerBase) : null;
    }
    if (!f && this.follower) { this.follower.destroy(); this.follower = null; this.followerFace?.destroy(); this.followerFace = null; }
    if (f && this.follower) {
      const w = this.toWorld(f.x, f.y);
      const sy = Math.round(w.y) + FOOT_PX;
      this.follower.setPosition(Math.round(w.x), sy).setDepth(sy);
      const d = facing4(f.facing);
      const fb = this.followerBase;
      this.playAnim(this.follower, f.moving ? `${fb}/walk_${d}` : `${fb}/idle_${d}`, `${fb}/idle_${d}`);
      if (this.followerFace) {
        if (this.lastPlayerExpr === 'tense' && this.nearPlayer(f.x, f.y)) this.coExpr.tenseNow('accomplice');
        this.followerFace.sync(this.follower, this.coExpr.get('accomplice', sim.frozen));
      }
      this.shadows.fillEllipse(Math.round(w.x), sy - 1, 11 + 2 * this.pWiden, 4);
      if (this.followerSay > 0) {
        this.followerSay -= dt;
        placeText(this.followerBubble, Math.min(LOGICAL_WIDTH - 50, Math.max(50, w.x)), sy - 34 - this.pLift, 0.5, 1);
        this.followerBubble.setVisible(this.followerSay > 0);
        fitPanel(this.followerBubbleBg, this.followerBubble, 3, 2);
      }
    }
    if (!f || this.followerSay <= 0) { this.followerBubble.setVisible(false); this.followerBubbleBg.setVisible(false); }
    // 대표님 순시 비네트(all_heads_up_vignette, 무음에서도 BGM 정지와 같은 정보). 색은 팔레트 dark
    const vg = this.vignette;
    vg.clear();
    if (sim.frozen) {
      const top = HUD_TOP_PX, bot = LOGICAL_HEIGHT - deckBottomPx(), h = bot - top;
      // 화면 전체를 살짝 어둡게 + 가장자리 4단 띠(바깥일수록 진함). 깜빡임 없음
      vg.fillStyle(color('dark'), 0.16).fillRect(0, top, LOGICAL_WIDTH, h);
      for (let i = 0; i < 4; i++) {
        const e = 10 * (i + 1);
        vg.fillStyle(color('dark'), 0.16);
        vg.fillRect(0, top, LOGICAL_WIDTH, e).fillRect(0, bot - e, LOGICAL_WIDTH, e);
        vg.fillRect(0, top + e, e, h - 2 * e).fillRect(LOGICAL_WIDTH - e, top + e, e, h - 2 * e);
      }
    }
    // 중앙 큰 문구('얼음!', QTE '!')
    if (sim.qteActive && sim.qte!.phase === 'window') this.showCenter(getStrings().t('hud.tell_mark'), 0.05);
    if (this.centerLeft > 0) this.centerLeft -= dt;
    const showC = this.centerLeft > 0 && this.overlay === 'none';
    this.centerText.setVisible(showC);
    if (showC) { placeText(this.centerText, LOGICAL_WIDTH / 2, topLinePx() + 64, 0.5, 0.5); fitPanel(this.centerBg, this.centerText, 6, 4); }
    else this.centerBg.setVisible(false);
    // 경로 힌트 점선(dot/hint = 우회, dot/caution = 지름길)
    if (this.routeLeft > 0) { this.routeLeft -= dt; if (this.routeLeft <= 0) for (const d of this.routeDots) d.img.setVisible(false); }
    // zone_only(T-155): 드러난 장소 반짝임(하늘색 점선 링)
    for (const m of sim.missions) {
      if (!m.def.zoneEntry) continue;
      const on = sim.phase === 'day' && !!m.revealed && (m.state === 'open' || m.state === 'locked');
      let zh = this.zoneHints.get(m.def.id);
      if (on && !zh && this.atlasHas('fx/zone_hint')) {
        zh = this.add.sprite(this.offsetX + m.def.spot.x * TILE + TILE / 2, m.def.spot.y * TILE + TILE / 2, ATLAS_KEY, 'fx/zone_hint').setDepth(D.cover + 3);
        if (this.anims.exists('fx/zone_hint')) zh.play('fx/zone_hint');
        this.zoneHints.set(m.def.id, zh);
      }
      zh?.setVisible(on);
    }
    // 화면 밖 미션 장소(흰 화살표, offscreenWarning.missionMarkerArrows)
    let ai = 0;
    const cam = floor.camera;
    if (cam && (sim.phase === 'day' || (sim.phase === 'leave' && this.day <= (sim.content.controls.leaveGuideAutoUntilDay ?? 0)))) {
      const targets: { x: number; y: number }[] = [];
      for (const m of sim.missions) {
        if (m.state === 'carry') targets.push(sim.content.playerSeat);
        else if ((m.state === 'open' && !m.blocked && m.def.startsAt === 'arrive_spot') || sim.pendingMission === m) targets.push(sim.missionTarget(m));
      }
      // 퇴근 단계 목적지(게이트·엘리베이터)가 화면 밖이면 흰 화살표(초반 일차만)
      const gg = sim.leaveGoal();
      if (gg && !targets.some((q) => q.x === gg.x && q.y === gg.y)) targets.unshift(gg);
      for (const tg of targets) {
        if (ai >= this.missionArrows.length) break;
        const cy = tg.y + 0.5;
        if (cy >= cam.visibleTop && cy <= cam.visibleBottom) continue;
        const above = cy < cam.visibleTop;
        const ar = this.missionArrows[ai++]!;
        const x = Phaser.Math.Clamp(this.offsetX + tg.x * TILE + TILE / 2 - this.cameraLeft(), ARROW_MARGIN, LOGICAL_WIDTH - ARROW_MARGIN);
        ar.setVisible(true).setAngle(above ? 180 : 0).setPosition(Math.round(x), above ? HUD_TOP_PX + ARROW_MARGIN + 10 : LOGICAL_HEIGHT - deckBottomPx() - ARROW_MARGIN - 10);
      }
    }
    for (let k = ai; k < this.missionArrows.length; k++) this.missionArrows[k]!.setVisible(false);
    void pw;
  }

  private showRoutes(routes: readonly { kind: 'hint' | 'caution'; tiles: readonly { x: number; y: number }[] }[], sec: number): void {
    let i = 0;
    for (const r of routes) {
      for (let k = 0; k < r.tiles.length; k += 1) {
        const d = this.routeDots[i++];
        if (!d) break;
        const tt = r.tiles[k]!;
        d.img.setFrame(r.kind === 'hint' ? 'dot/hint' : 'dot/caution').setVisible(true)
          .setPosition(this.offsetX + tt.x * TILE + TILE / 2, tt.y * TILE + TILE / 2);
      }
    }
    for (; i < this.routeDots.length; i++) this.routeDots[i]!.img.setVisible(false);
    this.routeLeft = sec;
  }

  private showCenter(text: string, sec: number): void {
    setPixelText(this.centerText, text);
    this.centerLeft = Math.max(this.centerLeft, sec);
  }

  private npcSayFollower(text: string): void {
    setPixelText(this.followerBubble, text);
    this.followerSay = 1.2;
  }

  private saveSeenHints(): void {
    if (this.practice) return;
    const st = getPlatform().storage;
    const keys = [...this.seenHints];
    void loadProgress(st).then((p) => saveProgress(st, { ...p, seenHints: keys }));
  }

  /** 위장 포즈 id (rules.disguise.poseByZone, 아트 §11-1) */
  private poseId(): string {
    const pz = this.sim.content.poseByZone;
    const map = this.sim.floor.map;
    const tt = this.sim.floor.player.tile;
    const nearKind = (k: string) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.sim.floor.kindAt(tt.x + dx!, tt.y + dy!) === k);
    let key = 'default';
    if (nearKind('copier')) key = 'near_copier';
    else if (nearKind('plant')) key = 'near_plant';
    else {
      const z = zoneAt(map, tt.x, tt.y) ?? this.sim.content.zones.find((zz) => tt.x >= zz.rect[0] && tt.y >= zz.rect[1] && tt.x < zz.rect[0] + zz.rect[2] && tt.y < zz.rect[1] + zz.rect[3])?.id;
      if (z === 'pantry') key = 'pantry';
      else if (z === 'lobby' || z === 'gate_hall') key = 'lobby';
      else if (z === 'corridor_mid') key = 'corridor';
    }
    return pz[key] ?? pz['default'] ?? 'read_document';
  }

  private dashedPoly(pts: { x: number; y: number }[], col: number, alpha: number, dash: readonly [number, number], phase: number): void {
    const [on, off] = dash;
    const period = on + off;
    let acc = phase % period;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i]!, b = pts[(i + 1) % n]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = 0; d < len; d += 1) {
        if ((acc + d) % period < on) this.cones.fillStyle(col, alpha).fillRect(Math.round(a.x + ((b.x - a.x) * d) / len), Math.round(a.y + ((b.y - a.y) * d) / len), 1, 1);
      }
      acc = (acc + len) % period;
    }
  }

  // ── 판 종료: 적발 컷인(플레이 상태) → 이어하기 제안(D-050) → 결과(월급·2배 버튼) → 전면광고 예고(D-031) → 다음 날 ──

  private onResult(): void {
    const r = this.sim.result;
    if (!r) return;
    this.releaseAllInput();
    audio.loop('sfx_suspicion_loop', false);
    if (r.outcome === 'caught') {
      // 컷인(rules.caughtCutin.durationSec): 잡은 사람의 리액션. 이 동안은 플레이 상태라 광고·광고 제안 없음(ads.global.playStates caught_cutin, D-023·D-050 ①)
      this.overlay = 'cutin';
      this.overlayAge = 0;
      this.cutinLeft = this.sim.content.caughtCutinSec ?? 0;
      const str = getStrings();
      const react = r.reactionKey ? str.t(r.reactionKey, { name: str.t('ui.player_default_name') }, Math.floor(r.timeSec)) : '';
      // T-451: 놀란 얼굴이 가려지지 않게 주인공 반대쪽(위/아래)에
      const py = this.player.y - this.cameras.main.scrollY, cy = py > LOGICAL_HEIGHT * 0.42 ? 0.24 : 0.68;
      this.panel([str.t('result.title_caught'), react].filter((x) => x).join('\n\n'), LOGICAL_HEIGHT * cy);
      // T-339 ③: 컷인 2.0초 안 타임라인(정지·띠·두 사람만·제목 한 자씩·리액션 지연). 컷인 길이는 그대로
      const fx = this.momentFx, cd = fx?.def.caught;
      const pt = this.ovObjects[this.ovObjects.length - 1];
      if (fx && cd && pt && (pt instanceof Phaser.GameObjects.BitmapText || pt instanceof Phaser.GameObjects.Text)) {
        const f = fatigueNow();
        const full = !this.rp && caughtFull(fx.def, f, this.day);
        bumpFatigue((x) => ({ ...x, caught: x.caught + 1, caughtDay: this.day, caughtToday: x.caughtDay === this.day ? x.caughtToday + 1 : 1 }));
        const by = r.caughtBy;
        const catcher = by ? this.sim.floor.findNpc((n) => n.def.actorId === by && this.sim.floor.isOnScreen(n)) ?? null : null;
        fx.startCaught({ full, pt, title: str.t('result.title_caught'), react, catcher, own: (o) => this.ovObjects.push(o) });
      }
      return;
    }
    if (this.rp) {
      this.rp.settle();
      // 실패(★1 이하): 성공 연출·팡파르·결과 연출 없이 바로 실패 화면
      if (this.rp.wantsFail()) { void this.rp.showFail(false, false); return; }
    }
    // T-339 ②: 결과 확정 뒤 성공 연출(최대 1.2초, 짧은 판 0.5초) → 결과 연출·결과 화면. 탭 = 건너뛰기
    const fx = this.momentFx, wd = fx?.def.win;
    if (fx && wd && wd.outcomes.includes(r.outcome)) {
      const T = getDataTables(), f = fatigueNow(), cd = cinematicsOf(T);
      const full = winFull(fx.def, f, { stars: r.stars, cineOff: !!cd && cineSettingNow(cd.settingDefault) === 'off', rankFirstDay: rankFirstDays(T).has(this.day), firstEndlessResult: this.day === endlessStartDay(T) && !f.endlessSeen });
      bumpFatigue((x) => ({ ...x, win: x.win + 1, star3: x.star3 || r.stars >= 3, endlessSeen: x.endlessSeen || this.day === endlessStartDay(T) }));
      this.overlay = 'moment';
      this.overlayAge = 0;
      if (fx.startWin({ outcome: r.outcome, stars: r.stars, full, onFanfare: () => this.fun.playClockout(), onDone: () => { if (this.overlay === 'moment') this.overlay = 'none'; this.showResult(); } })) return;
      this.overlay = 'none';
    }
    this.fun.playClockout();
    this.showResult();
  }

  private async afterCutin(): Promise<void> {
    if (this.overlay !== 'cutin') return;
    this.overlay = 'busy';
    this.momentFx?.endCaught();
    const sim = this.sim;
    // ⑥ 광고 미지원·하루 상한이면 제안 화면을 건너뜀(누를 수 없는 버튼 금지)
    // T-175(D-138): 광고 제거 권리자는 광고 없이 '바로 이어하기'(하루 한도는 이어하기 자리와 공유)
    const free = !this.practice && sim.canContinue && ((await removeAdsEntitled()) || (await this.ads.freeBecauseNoAds())); // D-305: 광고가 안 나오는 기간도 하루 1번 무료
    const can = !this.practice && sim.canContinue && (free ? await this.ads.canFreeContinue() : await this.ads.canOffer('continue'));
    if (!this.scene.isActive()) return;
    this.clearOverlay();
    if (this.rp) void this.rp.showFail(can, free);
    else if (can) this.showContinueOffer(free); else this.showResult();
  }

  /**
   * T-205 F8 추궁 타임: 하단 패널(상사 질문) + 변명 버튼 2~4개 + 제한 시간 막대. 기존 패널·버튼 재사용, 새 그림 없음.
   * 판은 DaySim이 멈춰 두고 제한 시간만 흐름(시간 초과 = 오답). 광고 금지 구간(플레이 상태)
   */
  private onExcuse(e: Extract<DayEvent, { type: 'excuse' }>): void {
    const str = getStrings();
    const line = this.fun.onExcuse(e);
    const npc = e.npc ? this.sim.floor.findNpc((n) => n.def.id === e.npc) : undefined;
    const sec = this.sim.content.fun?.excuse?.bubbleSec ?? 1.6;
    if (e.stage !== 'ask') {
      if (this.overlay === 'excuse') { this.clearOverlay(); this.excuseBar = null; this.overlay = 'none'; }
      if (line) { if (npc && e.stage === 'ok') this.npcSay(npc, line, sec); else this.showToast(line); }
      return;
    }
    const v = this.sim.excuse;
    if (!v) return;
    this.releaseAllInput();
    this.overlay = 'excuse';
    this.overlayAge = 0;
    // [임시] 문구 키가 없으면 개발 대체 문구(기획 T-206이 strings에 키 추가)
    const ask = line ?? `${str.t('ui.player_default_name')} 씨, 지금 뭐 해요?`;
    if (npc) this.npcSay(npc, ask, v.limit);
    const title = str.has(v.titleKey) ? str.t(v.titleKey) : '추궁 타임!';
    const bottom = this.panel(`${title}\n${ask}`, LOGICAL_HEIGHT * 0.5, 10 + v.options.length * 30);
    const bg = this.lastPanel;
    const w = bg ? Math.round(bg.width - 16) : LOGICAL_WIDTH - 60;
    const bar = this.add.rectangle(LOGICAL_WIDTH / 2 - w / 2, bottom + 5, w, 3, color('point2'), 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(OV + 2);
    this.ovObjects.push(bar);
    this.excuseBar = { bar, w };
    let y = bottom + 12;
    v.options.forEach((o, i) => {
      const b = this.addButton(y, str.has(o.textKey) ? str.t(o.textKey, { name: str.t('ui.player_default_name') }) : o.id, () => {
        if (!this.sim.chooseExcuse(i)) return;
      });
      y += b.h + 4;
    });
  }

  private clearOverlay(): void {
    this.excuseBar = null;
    for (const o of this.ovObjects) o.destroy();
    for (const b of this.buttons) b.b.destroy();
    this.ovObjects = [];
    this.buttons = [];
    this.salaryText = null;
  }

  /** 중앙 패널 + 여러 줄 글자. 반환: 글자 아래 y */
  /**
   * fit(T-322 BUG-069): 패널 위 끝이 minTop보다 위로 나가면 아래로 내리고, 그래도 글자 아래 + below가 화면 아래를 넘으면
   * 줄 간격을 줄이고 그래도 넘으면 위로 다시 올린다(위 끝은 minTop 유지). 주지 않으면 기존 배치 그대로
   */
  private panel(text: string, cy: number, extraBottom = 0, fit?: { minTop: number; below: number }): number {
    const bg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.96).setScrollFactor(0).setDepth(OV).setStrokeStyle(1, color('dark'));
    const t = addPixelText(this, 0, 0, text, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(OV + 1);
    setWrap(t, LOGICAL_WIDTH - 36);
    placeText(t, LOGICAL_WIDTH / 2, cy, 0.5, 0.5);
    fitPanel(bg, t, 10, 8);
    if (fit) {
      const PAD_Y = 8;
      const fits = () => textBox(t).y + textBox(t).h + fit.below <= LOGICAL_HEIGHT - 2;
      if (bg.y < fit.minTop) { placeText(t, LOGICAL_WIDTH / 2, fit.minTop + PAD_Y, 0.5, 0); fitPanel(bg, t, 10, PAD_Y); }
      if (!fits()) { setGap(t, 1); placeText(t, LOGICAL_WIDTH / 2, Math.max(fit.minTop + PAD_Y, textBox(t).y), 0.5, 0); fitPanel(bg, t, 10, PAD_Y); }
      if (!fits()) { placeText(t, LOGICAL_WIDTH / 2, Math.max(fit.minTop + PAD_Y, LOGICAL_HEIGHT - 2 - fit.below - textBox(t).h), 0.5, 0); fitPanel(bg, t, 10, PAD_Y); }
    }
    bg.setSize(bg.width, bg.height + extraBottom);
    this.ovObjects.push(bg, t);
    this.lastPanel = bg;
    const b = t.getBounds();
    return Math.round(b.bottom);
  }

  private addButton(y: number, text: string, act: () => void): UiButton {
    // D-050 ②: 제안 화면의 두 버튼은 같은 크기·같은 스타일(normal)
    const b = new UiButton(this, 22, y, LOGICAL_WIDTH - 44, 26, text, { depth: OV + 2, style: 'normal', role: 'label' });
    this.buttons.push({ b, act });
    return b;
  }

  /**
   * 이어하기 제안(D-050 ①~⑦): 탭 전 광고 없음, 같은 크기 거절 버튼, 카운트다운 없음, 광고·보상 명시,
   * 보상 수령 때만 재개(실패·중도 종료 = 결과 + 안내, 자동 재시도 없음), 중립적 거절 문구.
   */
  private showContinueOffer(free = false): void {
    const str = getStrings();
    const pl = this.ads.placement('continue');
    this.overlay = 'offer';
    this.overlayAge = 0;
    const raw = pl as unknown as Record<string, unknown> | undefined;
    const freeDesc = typeof raw?.['freeDescKey'] === 'string' ? raw['freeDescKey'] as string : 'continue.free_desc';
    const freeLabel = typeof raw?.['freeLabelKey'] === 'string' ? raw['freeLabelKey'] as string : 'continue.free';
    const lines = [str.t('result.title_caught'), '', str.t(free ? freeDesc : (pl?.descKey ?? 'ad.continue_desc'))];
    const bottom = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.32, 72);
    const y1 = bottom + 14;
    // D-050 ②③⑦: 같은 크기·카운트다운 없음·중립 거절. 바로 이어하기는 광고 아이콘·광고 없음
    const yes = this.addButton(y1, str.t(free ? freeLabel : (pl?.labelKey ?? 'ad.continue')), () => { void (free ? this.freeContinue() : this.watchContinue()); });
    this.addButton(y1 + yes.h + 8, str.t(pl?.declineLabelKey ?? 'ad.continue_decline'), () => { this.clearOverlay(); this.showResult(); });
  }

  private async freeContinue(): Promise<void> {
    this.overlay = 'busy';
    for (const b of this.buttons) b.b.setEnabled(false);
    await this.ads.recordFreeContinue();
    if (!this.scene.isActive()) return;
    this.clearOverlay();
    if (this.sim.continueFromCheckpoint()) { this.overlay = 'none'; this.result = null; this.outroDone = false; return; }
    this.showResult();
  }

  private async watchContinue(): Promise<void> {
    const str = getStrings();
    const pl = this.ads.placement('continue');
    this.overlay = 'busy';
    for (const b of this.buttons) b.b.setEnabled(false);
    const r = await this.ads.showRewarded('continue');
    if (!this.scene.isActive()) return;
    this.clearOverlay();
    if (r === 'rewarded' && this.sim.continueFromCheckpoint()) {
      this.rewardedThisGame = true;
      this.overlay = 'none';
      this.result = null;
      this.outroDone = false;
      return;
    }
    // ⑤ 중도 종료·실패: 결과 화면 + 안내(자동 재시도·다른 광고 없음)
    this.showResult();
    this.showOverlayToast(str.t(r === 'not_completed' ? (pl?.notCompletedKey ?? 'ad.continue_not_completed') : (pl?.unavailableKey ?? 'ad.continue_unavailable')));
  }

  private salaryNow(): number {
    const r = this.sim.result;
    return r ? r.salary * (this.salaryDoubled ? 2 : 1) : 0;
  }

  /** T-343 결과 화면 목표 줄(연습·레이스 제외, goalBoard.resultRow). 기존 몰래 할 일·업무 두 줄 대체 */
  private resultGoals(): { g: DayGoals; done: boolean[]; mark: string | null; caught: boolean } | null {
    const r = this.sim.result;
    if (!r || this.practice || this.raceRun || !(goalBoardOf(getDataTables())?.resultRow ?? false) !== false) return null;
    const g = goalsToday(this.sim.content);
    if (!g || g.lines.length === 0) return null;
    const m = goalMarks(g, r);
    logGoals('result', g, r);
    return { g, done: m.done, mark: m.mark ? getStrings().t(`goal.mark.${m.mark}`) : null, caught: m.mark === 'caught' };
  }

  private placeGoalRow(lines: readonly string[], gm: { g: DayGoals; done: boolean[]; mark: string | null; caught: boolean }): void {
    this.ovObjects.push(...goalRowInPanel(this, this.ovObjects[this.ovObjects.length - 1] as UIText, lines, gm.g, OV + 1, gm));
  }

  private showResult(): void {
    if (this.raceRun) { this.showRaceResult(this.raceRun); return; }
    this.keepShot();
    if (this.todayRun) { this.showTodayResult(this.todayRun); return; }
    if (this.practice) { this.showPracticeResult(); return; }
    if (this.rp?.wantsFail()) { void this.rp.showFail(false, false); return; }
    // T-312 결과 연출: 컷인·이어하기 제안 뒤, 결과 화면 앞에 한 번(입력 보호 0.6초는 결과 화면에서 그대로)
    const r0 = this.sim.result;
    if (r0 && !this.outroDone && cineOn()) {
      this.outroDone = true;
      this.overlay = 'cine';
      this.cine = 'wait';
      const done = () => { this.cine = null; this.player.setVisible(true); this.overlay = 'none'; this.showResult(); };
      void startCine('outro', this.day, this.cineHost('outro', r0.outcome), done, { outcome: r0.outcome, stars: r0.stars, caughtBy: r0.caughtBy }, this.sim.content, r0)
        .then((p) => { if (p && p.active) this.cine = p; });
      return;
    }
    if (v4ResultOn()) { this.showResultV4(); return; }
    const r = this.sim.result;
    if (!r) return;
    const str = getStrings();
    this.overlay = 'result';
    this.overlayAge = 0;
    this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false);
    this.resultAge = 0;
    const reaction = r.outcome !== 'caught' && r.reactionKey ? str.t(r.reactionKey, { name: str.t('ui.player_default_name') }, Math.floor(r.timeSec)) : '';
    const titleName = this.todayTitleName();
    const gm = this.resultGoals();
    const lines = [
      titleName ? ' ' : '', titleName ? str.t('result.new_title') : '',
      str.t(r.titleKey),
      gm ? GOAL_ROW : '',
      this.highlightLine(),
      this.sneakBonusLine(),
      this.craftScoreLine(),
      this.extraWorkLine(),
      str.t('result.stars', { n: r.stars }),
      reaction,
      r.eyeContact ? str.t('boss.ceo.eye_contact') : '',
      str.t('result.peak_suspicion', { n: Math.round(r.peakSuspicion * 100) }),
      gm ? '' : str.t('result.missions', { n: r.missionsDone, total: r.missionsTotal }),
      gm ? '' : `${str.t('hud.work')} ${Math.round(r.work * 100)}% / ${Math.round(r.quota * 100)}%`,
      str.t('result.slack_points', { n: r.slackPoints }),
      str.t('result.play_time', { n: r.timeSec.toFixed(1) }),
      challengeLine(str, this.ghostRun, r),
      r.continued ? str.t('result.leaderboard_skipped_continue') : '',
    ].filter((l) => l !== '');
    const bottom = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.36, 86);
    if (gm) this.placeGoalRow(lines, gm);
    this.placeTitleRibbon(titleName);
    // 월급(닢, D-061)은 따로 크게
    const sal = addPixelText(this, 0, 0, str.t('result.salary', { n: this.salaryNow() }), { role: 'body', color: color('outline') }).setScrollFactor(0).setDepth(OV + 1);
    placeText(sal, LOGICAL_WIDTH / 2, bottom + 12, 0.5, 0.5);
    this.ovObjects.push(sal);
    this.salaryText = sal;
    let y = bottom + 24;
    // ⑧ 월급 2배는 버튼으로만(팝업 자동 제안 없음). 이어하기를 본 판에도 버튼은 둘 수 있음(전면만 생략)
    const pl = this.ads.placement('salary_double');
    const nextLabel = str.t(r.stars >= 1 ? 'ui.next_day' : 'ui.retry');
    const half = Math.floor((LOGICAL_WIDTH - 44 - 6) / 2);
    const next = this.addButtonAt(22, y + 32, half, nextLabel, () => { void this.finishDay(); });
    this.addShareButton(22 + half + 6, y + 32, half, titleName);
    void (async () => {
      const ok = r.salary > 0 && (await this.ads.canOffer('salary_double'));
      if (!ok || !this.scene.isActive() || this.overlay !== 'result') return;
      this.addButton(y, str.t(pl?.labelKey ?? 'ad.salary_double'), () => { void this.watchSalaryDouble(); });
    })();
    void next;
    this.mountSocial();
    // '오늘 광고 끝'(D-031·D-066): 하루 보상형 상한이면 보상형 버튼은 canOffer에서 숨겨지고, 안내 토스트는 하루 1회
    void this.notifyDailyCap();
    y += 0;
  }

  /** 야식 광고·아이템 고르기 창(모달) */
  private modal: { hit: (x: number, y: number) => boolean; destroy: () => void } | null = null;

  /**
   * BUG-076(D-241) 결과 글자 세로 맞춤. maxH 안에 들어갈 때까지 ① 줄 간격 3 → 1(panel이 적용) ② 승진 안내를 머리 문장 하나로
   * ③ 그래도 넘으면 부가 줄을 덜 중요한 것부터 뺌. 진행바·목표 줄·제목·별·승진 머리 문장은 남김. 목표 줄은 이미 한 줄
   * full의 빈 문자열은 없는 줄. 반환 = 남은 줄
   */
  private fitResultLines(full: readonly string[], maxH: number, optional: readonly string[], promo: { from: number; n: number; short: string } | null): string[] {
    const probe = addPixelText(this, 0, 0, '가', { role: 'label', align: 'center', lineSpacing: 1 });
    setWrap(probe, LOGICAL_WIDTH - 36);
    const out = [...full];
    const kept = () => out.filter((l) => l !== '');
    const fits = () => { setPixelText(probe, kept().join('\n')); return textBox(probe).h <= maxH; };
    // 승진 안내: 다시 하기 통과 문장·외형·능력을 접고 머리 문장 하나만
    if (promo && !fits()) out.splice(promo.from, promo.n, promo.short, ...Array<string>(promo.n - 1).fill(''));
    for (const line of optional) {
      if (fits()) break;
      const i = line === '' ? -1 : out.indexOf(line);
      if (i >= 0) out[i] = '';
    }
    probe.destroy();
    return kept();
  }

  /**
   * T-175 결과 화면(features-v4 §2-3·§5·§8): 회사 부제, 기존 결과 줄, 커리어 점수(제출 성공 뒤에만 '랭킹 반영'), 승진·재심사, 안 쓴 망토 반환 안내.
   * 버튼: [보상형 1개(야근 = 야식, 그 외 = 월급 2배)] / [다음 날 출근] / [다시 하기][출근부]
   */
  private showResultV4(): void {
    const r = this.sim.result;
    if (!r) return;
    const str = getStrings();
    const V = v4();
    this.overlay = 'busy';
    this.overlayAge = 0;
    this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false);
    this.resultAge = 0;
    // T-418 P4: 결과 저장 전 진행으로 판정(기록 제외 판은 null)
    const stampP = stampToday(this.day, 'sneak', this.sim.content, r.stats, { ...r, eyeContact: !!r.eyeContact, day: this.day }, { trial: this.ghostRun?.practice, race: !!this.raceRun, practice: this.practice, continued: r.continued });
    void this.v4x.commitResult(r).then(async (res) => {
      if (!this.scene.isActive()) return;
      const stamp = await stampP;
      this.overlay = 'result';
      this.overlayAge = 0;
      const extra: string[] = [];
      // BUG-076: extra 안 승진 안내 묶음(머리 문장 + 외형·능력). 화면이 모자라면 머리 문장 하나로 접음
      let promo: { at: number; n: number; short: string } | null = null;
      let evoCard: (() => void) | null = null;
      if (res.promotedTo) {
        const prev = V.stages.ranks.find((x) => x.order < res.promotedTo!.order && x.to !== null && x.to + 1 === res.promotedTo!.from);
        const at = extra.length;
        const head = res.promotedOnReplay ? `${str.t('result.promotion_passed_replay')}
` : '';
        const headline = V.flags.company ? str.t('promo.title_company', { company: companyNameNow(), rank: str.t(res.promotedTo.nameKey) }) : str.t(prev ? `rank.${prev.id}.promotion` : 'result.promotion_ready');
        extra.push(head + headline);
        // T-225: 새 직급 외형·능력 안내(ranks look.promoKey·perk). [임시] 문구 키가 없으면 대체 문구
        const gw = growthOf(getDataTables(), res.promotedTo.id);
        // T-429 진화가 켜지면 새 외형 문구(evo.promo.*) + 전후 카드
        const def = evoOf(getDataTables()), to = def ? evoLookOfRank(def, res.promotedTo.id) : undefined;
        const from = def && to ? def.looks[def.looks.indexOf(to) - 1] : undefined;
        if (def && to?.promoKey) {
          const line = str.t(to.promoKey);
          // T-459 외형 설명은 전후 카드에만
          if (def.promo.on && from) evoCard = () => {
            this.evoCard = openEvoCard(this, { playerKey: this.playerKey, def, from, to, title: str.t(def.promo.lineKey, { rank: str.t(to.nameKey) }), line, cy: LOGICAL_HEIGHT * 0.3, depth: OV + 20 });
            if (this.evoCard) void saveLookSeen(getPlatform().storage, def, to.order);
          };
        }
        for (const pk of gw?.newPerks ?? []) {
          const nm = str.has(pk.nameKey) ? str.t(pk.nameKey) : pk.id;
          extra.push(str.has('perk.new') ? str.t('perk.new', { name: nm }) : `새 능력: ${nm}`);
        }
        promo = { at, n: extra.length - at, short: headline };
      } else if (res.promoWaitStars !== undefined && res.promoWaitStars > 0) extra.push(str.t('result.promotion_short', { n: res.promoWaitStars }));
      if (r.cloakUnused) extra.push(str.t('item.cloak.unused_return'));
      const titleName = this.todayTitleName();
      const gm = this.resultGoals();
      const challenge = challengeLine(str, this.ghostRun, r);
      const chal = stamp ? str.t('chal.done', { text: str.t(stamp) }) : '';
      // T-459(D-297) 글 줄이기: 결과 · 목표 그림 · 별 · (있을 때만) 승진·도전·망토 · 내일. 점수·의심도·대사·부제·진행 막대는 뺌
      const full = [titleName ? ' ' : '', str.t(r.titleKey), gm ? GOAL_ROW : '', starText(r.stars), challenge, chal, ...extra, res.promotedTo ? '' : teaserLine(getDataTables(), this.day, str)];
      // BUG-069·076: 칭호 띠와 아래 버튼 자리를 먼저 두고 글자를 남은 높이에 맞춤. 넘치면 승진 안내를 한 줄로
      const minTop = titleName ? this.ribbonOverhang() + 1 : 2;
      const below = RESULT_BELOW_PX + deckLiftPx();
      const lines = this.fitResultLines(full, LOGICAL_HEIGHT - 2 - below - minTop - 8, [challenge, chal], promo ? { from: full.length - 1 - extra.length + promo.at, n: promo.n, short: promo.short } : null);
      const bottom = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.32, 96, { minTop, below });
      if (gm) this.placeGoalRow(lines, gm);
      this.placeTitleRibbon(titleName);
      if (stamp && this.lastPanel) stampFx(this, this.lastPanel, OV + 4, (o) => this.ovObjects.push(o));
      const sal = addPixelText(this, 0, 0, str.t('result.salary', { n: this.salaryNow() }), { role: 'body', color: color('outline') }).setScrollFactor(0).setDepth(OV + 1);
      placeText(sal, LOGICAL_WIDTH / 2, bottom + 10, 0.5, 0.5);
      this.ovObjects.push(sal);
      this.salaryText = sal;
      const adY = bottom + 20;
      // T-322(BUG-069): 광고 버튼(두 줄 문구 가능, 높이 약 32) 자리를 두고, 줄마다 실제 버튼 높이대로 쌓는다(두 줄 '다음 날 출근' 겹침 방지)
      const nav = adY + RESULT_AD_ROW_PX + 4;
      const half = Math.floor((LOGICAL_WIDTH - 44 - 6) / 2);
      const nextOk = res.progress.unlockedDay >= this.day + 1;
      const rowBottom = (from: number) => Math.max(0, ...this.buttons.slice(from).map((b) => b.b.y + b.b.h));
      // T-263: 결과 공유(보상 없음)는 첫 줄 오른쪽 절반. 다음 날이 막혀 있으면 [다시 하기][출근부] 아래 줄 전체(줄 수는 그대로 2줄)
      if (V.flags.stages) {
        let ry = nav;
        if (nextOk) {
          const n0 = this.buttons.length;
          this.addButtonAt(22, nav, half, str.t('ui.next_day'), () => { void this.finishDay('next'); });
          this.addShareButton(22 + half + 6, nav, half, titleName);
          ry = rowBottom(n0) + 6;
        }
        const n1 = this.buttons.length;
        this.addButtonAt(22, ry, half, str.t('result.replay'), () => { void this.finishDay('replay'); });
        this.addButtonAt(22 + half + 6, ry, half, str.t('result.to_select'), () => { void this.finishDay('select'); });
        if (!nextOk) this.addShareButton(22, rowBottom(n1) + 6, LOGICAL_WIDTH - 44, titleName);
      } else {
        this.addButtonAt(22, nav, half, str.t(r.stars >= 1 ? 'ui.next_day' : 'ui.retry'), () => { void this.finishDay(r.stars >= 1 ? 'next' : 'replay'); });
        this.addShareButton(22 + half + 6, nav, half, titleName);
      }
      // 패널 배경을 마지막 버튼 아래까지(BUG-069)
      const lp = this.lastPanel;
      if (lp) lp.setSize(lp.width, Math.max(lp.height, Math.ceil(rowBottom(0) + 6 - lp.y)));
      this.mountSocial();
      (evoCard as (() => void) | null)?.();
      // 보상형 버튼은 하나만: 야근 결과 = 야식(아이템 해금 뒤), 아니면 월급 2배. 팝업 자동 제안 없음(버튼만)
      const snack = r.outcome === 'overtime' && V.flags.items && this.day >= V.items.unlockDay && (await this.canNightSnack());
      if (!this.scene.isActive() || this.overlay !== 'result') return;
      if (snack) this.addButton(adY, str.t('ad.night_snack'), () => { void this.watchNightSnack(); });
      else if (r.salary > 0 && (await this.ads.canOffer('salary_double')) && this.scene.isActive() && this.overlay === 'result') {
        this.addButton(adY, str.t(this.ads.placement('salary_double')?.labelKey ?? 'ad.salary_double'), () => { void this.watchSalaryDouble(); });
      }
      void this.notifyDailyCap();
    });
  }

  /**
   * T-242 체험 판 결과(D-198): 기록을 남기지 않음 — 진행·별·월급·랭킹·칭호 저장, 리더보드 제출, 전면광고 판정 모두 건너뜀.
   * 도전 비교·한마디 회신은 평소와 같음(소셜 묶음). 버튼: 다시 도전 / 돌아가기
   */
  private showPracticeResult(): void {
    const r = this.sim.result;
    if (!r) return;
    const str = getStrings();
    this.overlay = 'result';
    this.overlayAge = 0;
    this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false);
    this.resultAge = 0;
    const lines = [tk(str, social().ghost.practiceLabelKey), str.t(r.titleKey), str.t('result.play_time', { n: r.timeSec.toFixed(1) }), challengeLine(str, this.ghostRun, r)].filter((l) => l !== '');
    const bottom = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.3, 40);
    const half = Math.floor((LOGICAL_WIDTH - 44 - 6) / 2);
    const run = this.ghostRun;
    this.addButtonAt(22, bottom + 14, half, str.t('result.replay'), () => {
      if (!run) return;
      armGhostRun(run);
      this.scene.restart({ day: this.day, playerVariant: this.variant, seenHints: [...(this.v4data.seenHints ?? [])] } satisfies GameSceneData);
    });
    this.addButtonAt(22 + half + 6, bottom + 14, half, tk(str, 'settings.back'), () => { this.scene.start(SceneKey.Title, {}); });
    this.mountSocial();
  }

  /**
   * T-274 레이스 결과: 내 기록·전국 3등과 차이·(상위 3 안이면) 순위만. 보상 없음, 진행·별·월급·랭킹·카운터 반영 없음, 전면광고 판정 없음.
   * screenRules: 광고·결제·상점 버튼과 '다시 도전' 재촉 없음 → [돌아가기] 하나. 기록 올리기는 조용히(실패해도 안내 없음, 다음 레이스 때 1회 재시도)
   */
  private showRaceResult(run: RaceRun): void {
    const r = this.sim.result;
    if (!r) return;
    const str = getStrings();
    this.overlay = 'result';
    this.overlayAge = 0;
    this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false);
    this.resultAge = 0;
    this.socialFx?.endRun();
    const escaped = r.outcome === 'leave' || r.outcome === 'leave_short';
    const panelAt = (lines: string[]) => {
      const bottom = this.panel(lines.filter((l) => l !== '').join('\n'), LOGICAL_HEIGHT * 0.3, 40);
      this.addButtonAt(22, bottom + 14, LOGICAL_WIDTH - 44, tk(str, 'settings.back'), () => {
        this.scene.start(SceneKey.StageSelect, { playerVariant: this.variant } satisfies StageSelectData);
      });
    };
    const head = [tk(str, 'live.race.title'), str.t(r.titleKey)];
    void import('../live/race').then((m) => {
      if (!this.scene.isActive() || this.sim.result !== r) return;
      // 레이스 시간 = 판 시간(인트로 제외) — 경로 표본·서버 형식 검사와 같은 기준
      const sec = m.raceSec(r, this.sim.content.introSec);
      const cmp = m.compareRace(liveRace(), escaped, sec, run.pick?.validTop ?? [], run.ownPath);
      panelAt([
        ...head,
        cmp.myDs !== null ? tk(str, 'live.race.result_mine', { sec: (cmp.myDs / 10).toFixed(1) }) : '',
        cmp.gapDs !== null ? tk(str, 'live.race.result_gap', { sec: (cmp.gapDs / 10).toFixed(1) }) : '',
        cmp.rank !== null ? tk(str, 'live.race.result_top', { n: cmp.rank }) : '',
        run.unavailable ? tk(str, 'live.race.unavailable') : '',
      ]);
      const rec = this.socialFx?.recorder ?? null;
      const path = escaped && rec && !rec.truncated && rec.sampleCount > 0 ? rec.encode() : null;
      void Promise.all([import('../live/raceNet'), import('../social/ghostPath')]).then(([net, gp]) =>
        net.uploadRace(run.ymd, run.key, Math.round(sec * 10), path ? gp.toBase64(path) : null)).catch(() => {});
    }).catch(() => { if (this.scene.isActive()) panelAt(head); });
  }

  /** T-242 결과 화면 소셜 묶음(도전 비교·회신·도전장·쪽지·카운터). 꺼져 있으면 아무것도 안 함 */
  private mountSocial(): void {
    const r = this.sim.result;
    const S = social();
    if (!r || (!this.ghostRun && !S.ghost.on && !S.notes.on && !S.counter.on && !liveLeague().on)) return;
    this.socialFx?.endRun();
    const count = !this.socialCounted;
    this.socialCounted = true;
    void import('../social/resultUi').then((m) => {
      if (!this.scene.isActive() || this.sim.result !== r) return;
      const ui = new m.ResultSocial({
        scene: this, day: this.day, result: r, practice: this.practice, run: this.ghostRun, fx: this.socialFx, depth: OV,
        addButtonAt: (x, y, w, t, a) => this.addButtonAt(x, y, w, t, a),
        addObject: (o) => { this.ovObjects.push(o); },
        bottomY: () => Math.max(0, ...this.buttons.filter((b) => b.b.bg.visible).map((b) => b.b.y + b.b.h)),
        panel: () => this.lastPanel,
        toast: (t) => this.showOverlayToast(t),
        setModal: (md) => { this.modal = md; },
        active: () => this.scene.isActive() && (this.overlay === 'result' || this.overlay === 'busy') && this.sim.result === r,
      });
      void ui.mount(count);
    }).catch(() => { /* 소셜 없이 결과 화면 */ });
  }

  /**
   * T-263(D-204, REQ-012) 보상 없는 일반 결과 공유. 일반 공유 어댑터(shareText·createLink)만 씀, 공유 리워드 SDK 없음.
   * 공유 미지원이면 버튼 없음. 공유해도 아무것도 주지 않음(D-021)
   */
  private addShareButton(x: number, y: number, w: number, titleName: string): void {
    const share = getPlatform().share;
    const r = this.sim.result;
    if (!r || !share.isSupported()) return;
    const str = getStrings();
    let busy = false;
    const b = this.addButtonAt(x, y, w, str.t('ui.share'), () => {
      if (busy) return;
      if (r.outcome === 'caught' && this.hasAtlas && !this.photo) { this.openPhoto(sendText); return; }
      sendText();
    });
    const sendText = () => {
      if (busy) return;
      busy = true; b.setEnabled(false);
      void (async () => {
        const counterN = await counterShareN();
        const link = await share.createLink('').catch(() => null);
        const ok = await share.shareText(buildResultShare(str, { day: this.day, titleKey: r.titleKey, outcome: r.outcome, stars: r.stars, titleName: titleName || this.latestTitleName(), counterN }, link)).catch(() => false);
        busy = false;
        if (!this.scene.isActive() || this.sim.result !== r) return;
        b.setEnabled(true);
        if (!ok) this.showOverlayToast(tk(str, 'share.failed'));
      })();
    };
    this.sendShare = sendText;
  }

  // ── T-458 들킨 사진첩 ──
  private caughtFacts: CaughtFacts | null = null;
  private shotDone = false;
  private sendShare: (() => void) | null = null;
  /** 들키기 직전 상황(매 프레임). 적발 뒤에는 판 상태가 정리되므로 미리 적어 둠 */
  private noteFacts(): void {
    const s = this.sim, p = s.floor.player.tile;
    if (s.phase !== 'day' && s.phase !== 'leave') return;
    this.caughtFacts = {
      by: null, habit: leadHabit(s), leaving: s.phase === 'leave', busy: !!s.activity, sec: s.dayTime,
      nearCover: !s.onCoverSpot && s.content.coverSpots.some((c) => Math.abs(c.x - p.x) + Math.abs(c.y - p.y) === 1),
    };
  }
  private bossSprite(): string {
    const by = this.sim.result?.caughtBy, who = by ? [...this.views].find(([p]) => p.def.actorId === by)?.[1].base ?? this.sim.content.skins?.byActor[by] : undefined;
    return who && this.atlasHas(`head/${who}_front`) ? who : this.sim.content.skins?.byActor['team_lead'] ?? 'teamlead_f';
  }
  /** 들킨 판마다 한 번: 사진첩에 담고, 새 사진이면 결과 화면이 뜬 뒤 바로 보여 줌 */
  private keepShot(): void {
    const r = this.sim.result;
    if (this.shotDone || !r || r.outcome !== 'caught' || !this.caughtFacts || this.ghostRun?.practice || this.raceRun) return;
    this.shotDone = true;
    const st = getPlatform().storage, facts = { ...this.caughtFacts, by: r.caughtBy }, boss = this.bossSprite(), day = this.day;
    void loadAlbum(st).then(async (a) => {
      const id = shotOf(facts, a);
      if (!id || a[id]) return;
      const next = { ...a, [id]: { day, boss } };
      await saveAlbum(st, next);
      const show = (left: number): void => {
        if (!this.scene.isActive() || this.sim.result !== r) return;
        if (this.overlay !== 'result' || this.cine || this.modal) { if (left > 0) this.time.delayedCall(200, () => show(left - 1)); return; }
        const str = getStrings();
        this.openPhoto(this.sendShare, { name: str.t(`album.${id}`), n: ALBUM.filter((x) => next[x.id]).length });
      };
      show(150);
    });
  }

  // ── T-457 오늘의 사무실 결과 ──
  private showTodayResult(run: TodayRun): void {
    const r = this.sim.result!, str = getStrings(), st = getPlatform().storage, share = getPlatform().share;
    this.overlay = 'busy';
    this.overlayAge = 0;
    this.result = this.result ?? addPixelText(this, -100, -100, '', { role: 'label' }).setVisible(false);
    this.resultAge = 0;
    const out = r.outcome === 'leave' || r.outcome === 'leave_short', sec = r.timeSec - this.sim.content.introSec;
    void loadToday(st, run.ymd).then(async (l0) => {
      const l = addTry(l0, out, sec);
      await saveToday(st, l);
      if (!this.scene.isActive() || this.sim.result !== r) return;
      this.overlay = 'result';
      const lines = [
        str.t('today.title', { d: mdOf(run.ymd) }), str.t(`today.habit.${run.habit}`), ' ',
        out ? str.t('today.out', { sec: sec.toFixed(1) }) : str.t(r.outcome === 'caught' ? 'today.fail.caught' : 'today.fail.time'),
        out && l.best < (l0.best || Infinity) ? str.t('today.new_best') : '',
        l.best ? str.t('today.best', { sec: l.best.toFixed(1) }) : str.t('today.no_best'), str.t('today.tries', { n: l.tries }),
      ].filter((x) => x !== '');
      const bottom = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.32, 80);
      // 도전 칸: 초록 = 퇴근, 빨강 = 실패
      const g = this.add.graphics().setScrollFactor(0).setDepth(OV + 1), n = l.marks.length, x0 = Math.round(LOGICAL_WIDTH / 2 - (n * 10 - 2) / 2);
      [...l.marks].forEach((c, i) => { g.fillStyle(c === 'o' ? 0x3ea55c : color('point'), 1).fillRect(x0 + i * 10, bottom + 7, 8, 8); });
      this.ovObjects.push(g);
      const half = Math.floor((LOGICAL_WIDTH - 44 - 6) / 2), y = bottom + 22;
      const again = (): void => { armTodayRun(run); this.scene.restart({ day: run.day, playerVariant: this.variant, seenHints: [...(this.v4data.seenHints ?? [])], todayTry: l.tries } satisfies GameSceneData); };
      this.addButtonAt(22, y, half, str.t('today.again'), again);
      if (share.isSupported()) {
        const send = (): void => {
          b.setEnabled(false);
          void share.createLink('').catch(() => null).then((link) => share.shareText(todayShare(str, l, run.habit, link))).catch(() => false).then((ok) => { if (!this.scene.isActive() || this.sim.result !== r) return; b.setEnabled(true); if (!ok) this.showOverlayToast(tk(str, 'share.failed')); });
        };
        this.sendShare = send;
        const b = this.addButtonAt(22 + half + 6, y, half, str.t('ui.share'), send);
      }
      this.addButtonAt(22, y + 32, LOGICAL_WIDTH - 44, str.t('today.exit'), () => { this.scene.start(SceneKey.Title, {}); });
    });
  }

  /** T-455 들킨 순간 사진. 여는 동안 결과 버튼은 잠시 치워 둠 */
  private photo: (() => void) | null = null;
  private openPhoto(sendText: (() => void) | null, fresh?: { name: string; n: number }): void {
    const str = getStrings(), share = getPlatform().share, V = OV + 20, n = this.day % 4;
    const boss = this.bossSprite();
    const wipe = drawPhotoCard(this, V, this.playerKey, boss, { title: fresh ? str.t('album.new', { name: fresh.name }) : this.todayRun ? str.t('today.fail.caught') : str.t('photo.title', { n: this.day }), boss: str.t(`photo.boss.${n}`), me: str.t(`photo.me.${n}`), foot: fresh ? str.t('album.foot', { n: fresh.n, total: ALBUM.length }) : str.t('photo.foot') });
    const keep = this.buttons, own: UiButton[] = [];
    this.buttons = [];
    const btn = (x: number, y: number, w: number, key: string, act: () => void) => { const b = new UiButton(this, x, y, w, 26, str.t(key), { depth: V + 9, role: 'label' }); own.push(b); this.buttons.push({ b, act }); return b; };
    const y0 = PHOTO.y + PHOTO.h + 8;
    if (share.saveImage) {
      const save = btn(12, y0, 75, 'photo.save', () => {
        save.setEnabled(false);
        void (async () => {
          const data = await capturePhoto(this), res = data ? await share.saveImage!(data, `molrae-toegeun-${this.day}.png`) : 'failed';
          if (!this.photo) return;
          save.setEnabled(true);
          this.showOverlayToast(str.t(`photo.${res}`));
        })();
      });
    }
    if (sendText) btn(share.saveImage ? 93 : 12, y0, share.saveImage ? 75 : 156, 'photo.text', sendText);
    btn(12, y0 + 32, 156, 'photo.close', () => this.photo?.());
    this.photo = () => { this.photo = null; wipe(); this.buttons = [...keep, ...this.buttons.filter((x) => !own.includes(x.b))]; for (const b of own) b.destroy(); };
  }

  private addButtonAt(x: number, y: number, w: number, text: string, act: () => void): UiButton {
    const b = new UiButton(this, x, y, w, 26, text, { depth: OV + 2, style: 'normal', role: 'label' });
    this.buttons.push({ b, act });
    return b;
  }

  private async canNightSnack(): Promise<boolean> {
    if (!(await this.ads.canOffer('night_snack'))) return false;
    const inv = await loadInventory(getPlatform().storage);
    const max = this.ads.placement('night_snack')?.maxPerDay ?? 1;
    return inv.nightSnackToday < max;
  }

  /** 야식 광고(D-139·D-141): 보상 수령 후 아이템 3종 중 하나를 직접 고름(확률 0). 중도 종료면 안내 후 버튼 다시 활성 */
  private async watchNightSnack(): Promise<void> {
    const str = getStrings();
    const V = v4();
    const label = str.t('ad.night_snack');
    const btn = this.buttons.find((x) => x.b.label.text === label);
    this.overlay = 'busy';
    btn?.b.setEnabled(false);
    const r = await this.ads.showRewarded('night_snack');
    if (!this.scene.isActive()) return;
    this.overlay = 'result';
    if (r !== 'rewarded') {
      btn?.b.setEnabled(true);
      const pl = this.ads.placement('night_snack');
      const k = r === 'not_completed' ? (pl?.notCompletedKey ?? 'ad.night_snack_not_completed') : (pl?.unavailableKey ?? 'ad.continue_unavailable');
      if (r === 'unavailable') btn?.b.setVisible(false);
      this.showOverlayToast(str.t(k));
      return;
    }
    this.rewardedThisGame = true;
    if (btn) { btn.b.setVisible(false); btn.b.enabled = false; }
    const pickKey = (this.ads.placement('night_snack') as unknown as Record<string, unknown> | undefined)?.['pickTitleKey'];
    const inv0 = await loadInventory(getPlatform().storage);
    this.modal = openPicker(this, str.t(typeof pickKey === 'string' ? pickKey : 'night.pick_title'), V.items.items.map((d) => ({
      id: d.id, label: str.t(d.nameKey), sub: str.t('item.stock', { n: inv0.items[d.id] }), icon: [`icon_item_${d.id}`], enabled: inv0.items[d.id] < V.items.inventoryMaxPerType,
    })), (id) => {
      this.modal = null;
      void (async () => {
        const st = getPlatform().storage;
        const g = onAdGrant(await loadInventory(st), V.items, id as ItemId, 'night_snack');
        await saveInventory(st, g.inv);
        if (!this.scene.isActive()) return;
        const name = str.t(V.items.items.find((d) => d.id === id)!.nameKey);
        this.showOverlayToast(`${str.t('item.granted_toast', { item: name })}\n${str.t('night.done_line')}`);
      })();
    }, { depth: OV + 20 });
    void this.notifyDailyCap();
  }

  // ── T-199 F5 하이라이트·칭호 ──

  /** 결과 화면 '오늘의 하이라이트' 한 줄(문구가 데이터에 있을 때만) */
  private highlightLine(): string {
    const h = this.sim.result?.highlight;
    const str = getStrings();
    if (!h || !str.has(h.textKey)) return '';
    return `“${str.t(h.textKey, { n: h.n, name: str.t('ui.player_default_name') }, this.day)}”`;
  }

  /**
   * 오늘 보여 줄 칭호 이름: 오늘 조건을 만족한 칭호 중 '처음 얻은 것'(mt.titles.v1 대조, 우선순위 1위)만. 없으면 ''.
   * 받은 칭호는 기기에 모아 둠(같은 결과 화면을 다시 그려도 한 번 정한 이름 유지)
   */
  /** T-263 공유 문구 {title}: 오늘 새 칭호가 없으면 가장 최근에 얻은 칭호 이름 */
  private latestTitleName(): string {
    const def = this.sim.content.fun?.titles, str = getStrings();
    const owned = this.ownedTitles ?? [];
    for (let i = owned.length - 1; i >= 0; i--) {
      const t = def?.list.find((x) => x.id === owned[i]);
      if (t && str.has(t.nameKey)) return str.t(t.nameKey);
    }
    return '';
  }

  private todayTitleName(): string {
    if (this.titleShown !== null) return this.titleShown;
    const r = this.sim.result, def = this.sim.content.fun?.titles;
    const str = getStrings();
    if (!r?.titles?.length || !def) return (this.titleShown = '');
    const owned = this.ownedTitles ?? [];
    const fresh = r.titles.filter((id) => !owned.includes(id));
    void addTitles(getPlatform().storage, r.titles);
    this.ownedTitles = [...owned, ...fresh];
    const t = fresh.length ? def.list.find((x) => x.id === fresh[0]) : undefined;
    return (this.titleShown = t && str.has(t.nameKey) ? str.t(t.nameKey) : '');
  }

  /** 슬쩍 퇴근 보너스 줄(result.sneak_bonus) */
  /** T-379 플레이어와 중심 거리(타일) ≤ fun.expr.near */
  private nearPlayer(x: number, y: number): boolean {
    const p = this.sim.floor.player;
    return Math.hypot(p.x - x, p.y - y) <= this.exprCfg.nearTiles + 1e-9;
  }

  /** T-379 동료 전체에 신호(near = 플레이어 근처, screen = 화면 안). 공범 따라오기·도우미 포함 */
  private coworkerSignal(s: 'safe' | 'caught' | 'leave', scope: 'near' | 'screen'): void {
    const floor = this.sim.floor;
    const ok = (x: number, y: number) => (scope === 'near' ? this.nearPlayer(x, y) : !floor.camera || floor.camera.isOnScreen(y, x));
    for (const [n, v] of this.views) if (isCoworkerKey(v.base) && floor.npcs.includes(n) && ok(n.x, n.y)) this.coExpr.signal(coId(n), s);
    const f = this.sim.follower;
    if (f && ok(f.x, f.y)) this.coExpr.signal('accomplice', s);
    const h = this.v4x.helperView;
    if (h) { const tx = (h.sprite.x - this.offsetX) / TILE, ty = (h.sprite.y - FOOT_PX) / TILE; if (ok(tx, ty)) this.coExpr.signal('helper', s); }
  }

  /** T-379 도우미 얼굴(정면으로 선 도우미) */
  private syncHelperFace(): void {
    const h = this.v4x.helperView;
    if (!h) { this.helperFace?.face.destroy(); this.helperFace = null; return; }
    if (!this.helperFace || this.helperFace.sprite !== h.sprite) {
      this.helperFace?.face.destroy();
      this.helperFace = this.hasAtlas && FaceOverlay.hasAny(this, h.base, COWORKER_EXPRS) ? { face: new FaceOverlay(this, h.base), sprite: h.sprite } : null;
    }
    if (!this.helperFace) return;
    const tx = (h.sprite.x - this.offsetX) / TILE, ty = (h.sprite.y - FOOT_PX) / TILE;
    if (this.lastPlayerExpr === 'tense' && this.nearPlayer(tx, ty)) this.coExpr.tenseNow('helper');
    this.helperFace.face.sync(h.sprite, this.coExpr.get('helper', this.sim.frozen));
  }

  /** D-285 추가 업무 점수 한 줄(받은 판만) */
  private extraWorkLine(): string {
    const m = this.sim.result?.more;
    if (m) return m.lost || m.done === 0 ? '' : getStrings().t('proto.more.result', { k: m.done, m: Number.isInteger(m.mul) ? `${m.mul}.0` : m.mul, n: m.points });
    const n = this.sim.result?.extraWork ?? 0;
    return n > 0 ? getStrings().t('result.extra_work', { n }) : '';
  }

  /** D-285 머리 위로 떠오르는 작은 점수. 처음에는 이름을, 상한에 닿으면 끝났음을 알림 */
  private extraWorkPop(points: number, total: number, done: boolean): void {
    const str = getStrings();
    const text = done ? str.t('hud.extra_work_done', { n: total }) : total <= points ? str.t('hud.extra_work', { n: points }) : `+${points}`;
    const t = placeText(addPixelText(this, 0, 0, text, { role: 'label', color: color('green_sh') }), Phaser.Math.Clamp(this.player.x, 44, this.scale.gameSize.width - 44), this.player.y - 40, 0.5, 0.5);
    t.setDepth(5006);
    const y0 = t.y;
    animate(this, t, done ? 1600 : 1000, (k) => t.setY(Math.round(y0 - 10 * k)).setAlpha(Math.min(1, 2 * (1 - k))), () => t.destroy());
  }

  /** T-376 칼퇴 결재판 점수 한 줄(쓴 판만). 전용 문구 키(result.craft_report)가 없으면 '{이름} +n' */
  private craftScoreLine(): string {
    const n = this.sim.result?.craftScore ?? 0;
    if (n <= 0) return '';
    const str = getStrings();
    return str.has('result.craft_report') ? str.t('result.craft_report', { n }) : `${str.t('craft.i.report.name')} +${n}`;
  }

  private sneakBonusLine(): string {
    const b = this.sim.result?.sneakLeave?.bonus ?? 0;
    const str = getStrings();
    return b > 0 && str.has('result.sneak_bonus') ? str.t('result.sneak_bonus', { n: b }) : '';
  }

  private ownedTitles: string[] | null = null;
  private titleShown: string | null = null;

  /** 칭호 리본을 결과 패널 위 테두리 가운데에(ui/title_ribbon, 없으면 도형) */
  /** 칭호 띠가 패널 위 끝 위로 튀어나오는 높이(px). 띠 그림 중심 = 패널 위 + 4 */
  private ribbonOverhang(): number {
    const frame = this.sim.content.fun?.titles?.badgeFrame ?? 'ui/title_ribbon';
    const tex = this.textures.exists(ATLAS_KEY) ? this.textures.get(ATLAS_KEY) : null;
    const h = tex?.has(frame) ? tex.get(frame).height : 14;
    return Math.max(0, Math.ceil(h / 2) - 4);
  }

  private placeTitleRibbon(name: string): void {
    const bg = this.lastPanel;
    if (!name || !bg) return;
    const top = Math.round(bg.getBounds().top);
    this.ovObjects.push(...this.fun.titleRibbon(LOGICAL_WIDTH / 2, top + 4, name, OV + 3));
  }

  private async watchSalaryDouble(): Promise<void> {
    const str = getStrings();
    const btn = this.buttons.find((x) => x.b.label.text === str.t(this.ads.placement('salary_double')?.labelKey ?? 'ad.salary_double'));
    this.overlay = 'busy';
    btn?.b.setEnabled(false);
    const r = await this.ads.showRewarded('salary_double');
    if (!this.scene.isActive()) return;
    this.overlay = 'result';
    if (r === 'rewarded') {
      this.salaryDoubled = true;
      this.rewardedThisGame = true;
      if (btn) { btn.b.setVisible(false); btn.b.enabled = false; }
      void this.notifyDailyCap();
      if (this.salaryText) { setPixelText(this.salaryText, str.t('result.salary', { n: this.salaryNow() })); placeText(this.salaryText, LOGICAL_WIDTH / 2, this.salaryText.y + 6, 0.5, 0.5); }
    } else if (r === 'unavailable') {
      // A-08: 로드 실패·미지원 = 버튼 숨김(재시도 간격 동안 다시 제안하지 않음), 보상 없음
      if (btn) { btn.b.setVisible(false); btn.b.enabled = false; }
      this.showOverlayToast(str.t('ad.continue_unavailable'));
    } else btn?.b.setEnabled(true);
  }

  /** D-066: 하루 보상형 상한 도달 안내(ads.rewarded.dailyCapReachedKey). 같은 날 1회 */
  private async notifyDailyCap(): Promise<void> {
    const key = await this.ads.dailyCapNoticeKey();
    if (!key || !this.scene.isActive() || this.overlay !== 'result') return;
    const str = getStrings();
    if (str.has(key)) this.showOverlayToast(str.t(key));
  }

  private toastOv: { t: UIText; bg: Phaser.GameObjects.Rectangle; left: number } | null = null;
  private showOverlayToast(text: string, sec = 2.2): void {
    if (this.toastOv) { this.toastOv.t.destroy(); this.toastOv.bg.destroy(); }
    const bg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.97).setScrollFactor(0).setDepth(OV + 40).setStrokeStyle(1, color('point2'));
    const t = addPixelText(this, 0, 0, text, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(OV + 41);
    setWrap(t, LOGICAL_WIDTH - 40);
    placeText(t, LOGICAL_WIDTH / 2, topLinePx() + 14, 0.5, 0);
    fitPanel(bg, t, 5, 4);
    // BUG-024: 결과·제안 패널(오버레이 첫 사각형)과 겹치면 패널 위쪽 여백으로 올림(위가 모자라면 화면 맨 위 2px부터, 그래도 겹치면 패널 아래)
    const pane = this.ovObjects.find((o): o is Phaser.GameObjects.Rectangle => o instanceof Phaser.GameObjects.Rectangle && o.visible);
    if (pane) {
      const pb = pane.getBounds(), tb = bg.getBounds();
      if (tb.bottom > pb.top - 2 && tb.top < pb.bottom) {
        const h = tb.height;
        const top = Math.round(pb.top) - 3 - h;
        const below = Math.round(pb.bottom) + 3;
        const y = top >= 2 ? top : below + h <= LOGICAL_HEIGHT - 2 ? below : 2;
        placeText(t, LOGICAL_WIDTH / 2, y + 4, 0.5, 0);
        fitPanel(bg, t, 5, 4);
      }
    }
    this.toastOv = { t, bg, left: sec };
    this.time.delayedCall(sec * 1000, () => { if (this.toastOv?.t === t) { t.destroy(); bg.destroy(); this.toastOv = null; } });
  }

  /** 다음 날(또는 다시): 진행·월급 저장 → 리더보드(이어간 판 제외, D-056) → 전면광고 판정·예고 → 출근 준비 */
  private async finishDay(target: FailTarget = 'next', adOk = true): Promise<void> {
    const r = this.sim.result;
    if (!r) return;
    this.overlay = 'busy';
    for (const b of this.buttons) b.b.setEnabled(false);
    const platform = getPlatform();
    const prog = await loadProgress(platform.storage);
    const v4on = v4ResultOn();
    // T-175: v4 결과 화면은 결과 확정 때 진행을 이미 반영(commitResult) → 여기서는 월급·본 안내만
    await saveProgress(platform.storage, { ...(v4on ? prog : applyDayResult(prog, this.day, r.stars)), wallet: prog.wallet + this.salaryNow(), seenHints: [...this.seenHints] });
    // 리더보드: rules.leaderboard가 켜지면 커리어 점수(결과 확정 때 제출), 꺼져 있으면 지금 경로(판 점수, 이어간 판 제외)
    const submit = !v4().flags.leaderboard && (!r.continued || this.sim.content.continueAd?.submitScoreToLeaderboard === true);
    if (submit && platform.leaderboard.isSupported() && r.slackPoints > 0) void platform.leaderboard.submitScore(r.slackPoints);
    this.events.emit('day-finished', { day: this.day, result: r });
    this.game.events.emit('mt-day-finished', { day: this.day, result: r });
    // D-276·D-277(오너): 전면광고는 실패(★2 미만) 뒤 같은 날을 다시 할 때만. 다음 날·출근부로 가거나 성공한 날을 다시 하면 없음
    const retryAd = r.stars < 2 && target !== 'select' && (target !== 'next' || r.stars < 1);
    // ⑧: 이 판에 보상형(이어하기·월급 2배)을 봤으면 전면광고 없음(interstitial.skipIfRewardedWatchedThisGame)
    await this.ads.afterGame(this.rewardedThisGame, (key, sec) => new Promise<void>((res) => {
      this.showOverlayToast(getStrings().t(key), sec);
      this.time.delayedCall(sec * 1000, () => res());
    }), await removeAdsEntitled(), r.timeSec, adOk && retryAd);
    if (target === 'quick') { this.scene.start(SceneKey.Game, { day: this.day, playerVariant: this.variant, seenHints: [...this.seenHints], quick: true } satisfies GameSceneData); return; }
    if (!v4on) {
      const next = r.stars >= 1 ? Math.min(this.day + 1, Math.max(lastAuthoredDay() + 50, this.day + 1)) : this.day;
      this.scene.start(SceneKey.Prep, { day: next, playerVariant: this.variant });
      return;
    }
    const nextDay = target === 'next' ? this.day + 1 : this.day;
    const prep: PrepSceneData = { day: nextDay, playerVariant: this.variant };
    // 회사 이름: 1일차 첫 퇴근 성공 결과 직후 한 번(건너뛰기 가능, D-146 Q10 A)
    if (v4().flags.company && this.day === 1 && r.stars >= 1 && !(await loadProfile(platform.storage)).companyAsked) {
      this.scene.start(SceneKey.Company, { mode: 'welcome', next: prep } satisfies CompanySceneData);
      return;
    }
    if (target === 'select') this.scene.start(SceneKey.StageSelect, { playerVariant: this.variant, day: this.day } satisfies StageSelectData);
    else this.scene.start(SceneKey.Prep, prep);
  }
}
