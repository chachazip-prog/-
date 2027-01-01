import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, integerZoomFor, setDeckLiftPx, setTopLiftPx } from './config/display';
import { loadControlHand } from './state/controlHand';
import { audio } from './audio/audio';
import { AdFlow } from './ads/adFlow';
import { initPlatform } from './platform';
import { loadProgress } from './state/progress';
import { applyHiRes } from './render/hiRes';
import { loadUiFont } from './ui/bitmapFonts';
import { loadBooms } from './scenes/boomScenes';
import { loadLesson } from './scenes/lessonFx';
import { AudioScene } from './scenes/AudioScene';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { PrepScene } from './scenes/PrepScene';
import { CharSelectScene } from './scenes/CharSelectScene';
import { TitleScene } from './scenes/TitleScene';
import { StageSelectScene } from './scenes/StageSelectScene';
import { CompanyScene } from './scenes/CompanyScene';
import { SettingsScene } from './scenes/SettingsScene';
import { InviteScene } from './scenes/InviteScene';
import { ShopScene } from './scenes/ShopScene';
import { GhostScene } from './scenes/GhostScene';
import { CrackdownScene } from './scenes/CrackdownScene';
import { forceScenario } from './content/scenarioRules';
import { forcePacing } from './content/pacing';
import { forceCinematics } from './content/cinematics';
import { loadCineSetting } from './state/cine';
import { loadFxSettings } from './state/fxSettings';
import { loadCraftAttempts } from './state/craftAttempts';
import { forceCraft } from './content/craftRules';
import { forceMoments } from './content/momentsRules';
import { intakeInviteLink, startupIap } from './state/services';
import { refreshCompanyName } from './state/v4';
import { patchTouchCancel } from './input/touchCancelPatch';
import { cloudStartBackground, cloudStartupLocal } from './cloud';
import { liveStartupLocal } from './live';
import { debugParam } from './config/debugQuery';
import { getDataTables, replaceTables } from './data/loader';
import { enableProtoSeat, protoSeatTables } from './content/protoSeat';
import { enableSeatProtoFx } from './scenes/seatProtoFx';
import { protoRetryTables } from './content/protoRetry';
import { enableProtoMore, protoMoreTables } from './content/protoMore';
import { enableMoreProtoFx } from './scenes/moreProtoFx';
import { enableRetryProto } from './scenes/retryProtoFx';
import { loadCaughtRun } from './state/caughtRun';
import { awaitFirstStorage } from './boot/stallNotice';

const PARENT_ID = 'game';

async function start(): Promise<void> {
  // T-470: 광고 ID는 콘솔 발급 후 빌드 환경 변수로 넣는다. 비어 있으면 그 종류의 광고 버튼·전면광고가 아예 나오지 않음
  const adId = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const rewarded = adId(import.meta.env.VITE_AD_REWARDED), interstitial = adId(import.meta.env.VITE_AD_INTERSTITIAL);
  const platform = await initPlatform({ ...(rewarded ? { rewarded } : {}), ...(interstitial ? { interstitial } : {}) });
  console.info(`[platform] ${platform.name}`);
  // T-331(D-228): Storage 첫 응답 확인(읽기만). 약 8초 안에 안 오면 '연결 중' 안내 + [다시 시도], 오면 그대로 부팅 계속
  await awaitFirstStorage(platform.storage.getItem('mt.progress.v1'));
  // T-216(D-182): 서버 기능(기본 꺼짐). 받아 둔 원격 설정·미룬 복원만 기기 Storage에서 적용(네트워크 기다림 없음)
  await cloudStartupLocal().catch(() => null);
  // T-271: 받아 둔 오늘의 변형 id(원격 킬 스위치 적용 뒤에 읽음). 꺼져 있으면 아무것도 안 함
  await liveStartupLocal().catch(() => null);
  // T-423(D-273) A안 '빈자리 들키기' 시험판: 개발·미리보기 빌드의 ?proto=seat에서만(프로덕션 빌드는 debugParam이 항상 null)
  // 점 표기 env는 빌드 때 상수로 바뀌어 출시 빌드에서 이 분기와 시험판 모듈이 통째로 빠진다(DEBUG_QUERY는 대괄호 표기라 접히지 않음)
  // eslint-disable-next-line dot-notation
  if ((import.meta.env.DEV || import.meta.env.VITE_DEBUG_QUERY === '1') && debugParam('proto') === 'seat') { replaceTables(protoSeatTables({ ...getDataTables(), hide: undefined })); enableProtoSeat(); enableSeatProtoFx(); }
  // T-441(D-277) 재도전 시험판: seat 시험판(11·25일차) + 바로 다시·다른 팀장·3연속 보조·손맛 1단계(모든 일차)
  // eslint-disable-next-line dot-notation
  if ((import.meta.env.DEV || import.meta.env.VITE_DEBUG_QUERY === '1') && debugParam('proto') === 'retry') { replaceTables(protoRetryTables({ ...getDataTables(), hide: undefined })); enableProtoSeat(); enableSeatProtoFx(); enableRetryProto(); await loadCaughtRun(platform.storage).catch(() => null); }

  // T-443(D-277) '한 건만 더' 시험판: seat + retry 시험판 위에 얹음(11·25일차)
  // eslint-disable-next-line dot-notation
  if ((import.meta.env.DEV || import.meta.env.VITE_DEBUG_QUERY === '1') && debugParam('proto') === 'more') { replaceTables(protoMoreTables({ ...getDataTables(), hide: undefined })); enableProtoSeat(); enableSeatProtoFx(); enableRetryProto(); enableProtoMore(); enableMoreProtoFx(); await loadCaughtRun(platform.storage).catch(() => null); }

  const parent = document.getElementById(PARENT_ID) ?? document.body;
  // T-428 버튼 위치 설정(저장값) + 세이프 에어리어: 캔버스 아래 레터박스가 홈 표시줄보다 좁으면 그 차이만큼 하단 줄을 올림
  await loadControlHand(platform.storage).catch(() => null);
  // T-312 연출 설정(전체/짧게/끄기). 로컬 mock QA: ?scenario=1|0, ?cine=1|0 강제(데이터 enabled false여도)
  await loadCineSetting(platform.storage).catch(() => null);
  // T-339 진동·화면 효과 줄이기 설정 + 긴장 순간 피로 카운터
  await loadFxSettings(platform.storage).catch(() => null);
  // T-464 첫날 조작 연습을 이미 했는지
  await loadLesson(platform.storage);
  await loadBooms(platform.storage); // T-466 폭발 연출 본 목록
  // T-376 주섬주섬 도전 횟수(일차별, 기기 로컬). 판 생성이 동기라 부팅 때 미리 읽음
  await loadCraftAttempts(platform.storage).catch(() => null);
  if (platform.name === 'mock') {
    const sc = debugParam('scenario'), ci = debugParam('cine'), mo = debugParam('moments'); // T-329: 개발·미리보기 빌드만
    if (sc === '1' || sc === '0') forceScenario(sc === '1');
    if (ci === '1' || ci === '0') forceCinematics(ci === '1');
    if (mo === '1' || mo === '0') forceMoments(mo === '1');
    const pc = debugParam('pacing'); // T-353: 판 길이 곡선 강제(프로덕션 빌드는 debugParam이 항상 null)
    if (pc === '1' || pc === '0') forcePacing(pc === '1');
    const cf = debugParam('craft'); // T-376: 주섬주섬 강제(개발·미리보기 빌드만)
    if (cf === '1' || cf === '0') forceCraft(cf === '1');
  }
  // T-175: 받은 동료 링크(?inv=숫자 코드) 저장 + 회사 이름 읽기(기능이 꺼져 있으면 아무것도 안 함). 결제 미지급 주문 재지급은 뒤에서
  await intakeInviteLink().catch(() => null);
  await refreshCompanyName().catch(() => null);
  void startupIap().catch((e) => console.warn('[iap] 시작 처리 실패', e));
  new AdFlow(platform).warmUp();
  cloudStartBackground(); // 설정 받기·진행 동기화·초대 짝(백그라운드, 실패해도 로컬로 계속)
  {
    const pw = parent.clientWidth || window.innerWidth, ph = parent.clientHeight || window.innerHeight;
    const z = integerZoomFor(pw, ph);
    const letterbox = Math.max(0, (ph - LOGICAL_HEIGHT * z) / 2);
    const insets = platform.safeAreaInsets();
    const lift = Math.ceil(Math.max(0, insets.bottom - letterbox) / z);
    const dl = debugParam('deckLift'); // T-329: 개발·미리보기 빌드만
    setDeckLiftPx(dl !== null ? Number(dl) || 0 : lift);
    // T-351 상단 안전선: 위쪽 인셋이 캔버스 위 레터박스보다 깊으면 그만큼(논리 px) 상단 코멘트를 내린다
    setTopLiftPx(Math.ceil(Math.max(0, insets.top - letterbox) / z));
  }
  void loadUiFont();
  patchTouchCancel(); // BUG-030: 취소 불가 touchcancel에 preventDefault 하지 않게
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    backgroundColor: '#1b1b22',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    disableContextMenu: true,
    // T-300: 프리·포스트 FX 미사용(빌드에서 FX 모듈 제외, vite.config.ts PHASER_STUBS). 쓰려면 둘 다 되돌릴 것
    disablePreFX: true,
    disablePostFX: true,
    // T-428 이동 톡 1 + 버튼·칩 1(+여유 1). 포인터 이벤트 기반(click 300ms 지연 없음)
    input: { activePointers: 3 },
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      zoom: integerZoomFor(parent.clientWidth || window.innerWidth, parent.clientHeight || window.innerHeight),
    },
    scene: [BootScene, AudioScene, TitleScene, CharSelectScene, PrepScene, GameScene, StageSelectScene, CompanyScene, SettingsScene, InviteScene, ShopScene, GhostScene, CrackdownScene],
  });
  // T-461: 캔버스 해상도를 기기 px에 맞춤(글자 선명)
  const hi = (): void => applyHiRes(game, game.scale.zoom);
  if (game.isBooted) hi(); else game.events.once(Phaser.Core.Events.READY, hi);
  // 소리 설정(꺼도 시각 신호는 그대로, rules.visualCues.alwaysOn)
  void loadProgress(platform.storage).then((p) => audio.setMuted(!p.soundOn || debugParam('sound') === 'off'));

  // 정수 배율 유지: 리사이즈(회전·주소창 변화) 시 배율 재계산
  const applyZoom = () => {
    const zoom = integerZoomFor(parent.clientWidth || window.innerWidth, parent.clientHeight || window.innerHeight);
    if (game.scale.zoom !== zoom) { game.scale.setZoom(zoom); applyHiRes(game, zoom); }
  };
  // 개발 빌드 전용: 자동화(스크린샷) 훅. 프로덕션 번들에서는 제거됨
  if (import.meta.env.DEV) (window as unknown as { __mtGame?: Phaser.Game }).__mtGame = game;
  window.addEventListener('resize', applyZoom);
}

void start();

// 진행 저장·전면광고(결과 → 다음 날)는 GameScene.finishDay → ads/adFlow.ts(AdFlow.afterGame)에서 처리한다(T-133).
