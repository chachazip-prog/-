# 몰래퇴근 데이터 스키마 v2 (schemaVersion: 2)

- 작성: mt-game-designer / T-121 / 2026-11-22
- 대상 파일: `game/data/*.json` (클라이언트는 `src/data/loader.ts`로 읽기만 함. 파일명 = 테이블 이름, `strings.ko.json` → `strings.ko`)
- 규칙(GDD)은 `design/gdd.md` v2. 이 문서는 **필드·타입·단위와 개발 타입 대응**만 정의합니다.
- 검사: `python3 -I design/tools/validate_data.py` (§10)
- 상태: **구현 착수 가능**. 개발 T-123 인터페이스(`core/floorSim.ts` LevelDef·FloorRules, `core/patrol.ts` NpcDef, `core/suspicion.ts` SuspicionRules)에 맞췄습니다. 같은 이름 = 같은 의미입니다. 새 필드는 🔧로 표시했고 §9에 모았습니다.

## 0. 공통 규칙

| 항목 | 규칙 |
|---|---|
| 버전 | 모든 파일 최상위 `schemaVersion: 2`. 필드 의미가 바뀌면 +1, §11 변경 이력에 기록 |
| 시간 | 초(sec) 실수. 접미사 `Sec` |
| 게이지·확률 | 0~1 실수. 확률은 v2부터 `chance`(개발 `lookChance`와 통일) 또는 `Prob`(기존 필드) |
| 거리 | 타일(16px). `range`, `radius`, `*Tiles`. 속도 `speedTilesPerSec` |
| 좌표 | 타일 정수 `{x, y}` 또는 `[x, y]`, 원점 왼쪽 위, y는 아래로 증가. 연속 좌표에서 타일 중심 = (x+0.5, y+0.5) (`grid.ts`) |
| 방향 | `Dir = 'up' \| 'down' \| 'left' \| 'right'` (`vision.ts` `DIR_ANGLE`) |
| 범위 | `[min, max]` (`*Range`). 균등 추첨. 개발 코어가 단일값만 받으면 로더가 시드 RNG로 추첨하거나, 같은 이름의 단일값 필드(예: `tellSec`)를 씀 |
| 시각 | `"HH:MM"` (게임 시계) |
| ID | snake_case. 방해 이벤트만 `INT-01` 형식(기획 문서 참조용) + `key` |
| 문자열 | 화면 문구는 `*Key`로 `strings.ko.json` 참조. 스프라이트 이름은 `iconSprite`, `visual`, `sfx`, `props`(아트·사운드 ID) |
| 메모 | `_comment`, `_designNote`, `_toneNote`, `_note`는 사람용. 런타임은 무시 |
| 난수 | 모든 추첨은 `core/rng.ts` 시드 RNG. 시드 규칙은 §7 `generator` |

```ts
type Sec = number; type Ratio01 = number; type Prob = number; type Tiles = number;
type Range<T = number> = [T, T];
type Dir = 'up' | 'down' | 'left' | 'right';
type StringKey = string;
type RankId = 'intern' | 'staff' | 'assistant_manager' | 'manager' | 'deputy_general_manager' | 'general_manager' | 'executive';
type BossId = 'senior' | 'team_lead' | 'director' | 'ceo';
type NpcId = 'security_guard' | 'snitch' | 'accomplice' | 'hr_inspector';
type ActorId = BossId | NpcId;
type EventId = 'coffee' | 'restroom' | 'nap' | 'shopping' | 'snack' | 'leave';
type InterruptId = `INT-${string}`;
```

### 0-1. 개발 타입으로 조립하는 법 (로더 책임)

```ts
// LevelDef (core/floorSim.ts)
level = {
  id: map.id, rows: map.rows,
  legend: map.legend,                    // {kind, walkable, blocksSight, zone?} 그대로(확장 필드는 무시 가능)
  playerStart: map.playerStart, exitZone: map.exitZone,
  npcs: day.castPatrols.map(toNpcDef),   // + 방해 이벤트가 등장시키는 순찰은 런타임에 추가
};
// NpcDef (core/patrol.ts)
toNpcDef(patrolId) = {
  ...interpolate(actor.sim, rank, t),    // bosses/npcs.json 의 sim 블록, §0-2 보간 후
  ...patrol.overrides,                   // speedOverride 등
  id: patrol.id, name: strings[actor.nameKey], role: actor.role ?? actor.renderRole,
  waypoints: patrol.waypoints,           // {x, y, waitSec, lookChance?, lookDirs?} + 🔧 확장
  talk: actor.sim.talk && isEnabled(actor.sim.talk.enabledBy, day) ? actor.sim.talk : undefined,
};
// FloorRules
rules = { fixedStepSec, maxAdvanceSec, playerSpeedTilesPerSec, tapSnapRadius, suspicion, threat } // rules.json 최상위 그대로
```

### 0-2. 직급 스케일링 (v1과 같음)
| 방식 | 테이블 | 형식 | 해석 |
|---|---|---|---|
| 덮어쓰기 | `events` | `rankScaling[rankId] = { 필드: 값 }` | 해당 직급에서 `params`의 같은 필드를 교체. 누적 아님. 점 경로(`"pack.sec"`)는 `params.phases`에서 `id == "pack"`인 원소의 `sec` |
| 보간 | `bosses`, `npcs`, `interrupts` | `rankScaling[rankId] = { start: {...}, end: {...} }` | 직급 내 진행도 `t`로 선형 보간. 숫자·Range는 원소별, 정수 필드(`perDayRange`, `maxPerDay`)는 반올림, 그 외는 `t < 0.5`면 start |

키는 액터 기준 점 경로입니다. 예: `"sim.tellSecRange"`, `"sim.fake.chance"`, `"patrols.perDayRange"`, `"opportunities.phone_call.probPerCycle"`(배열은 `type`으로 찾음), `"gate.windowRatio"`, `"spawn.dayChance"`.

**불변식**(검사기가 확인)
- 모든 전조(`tellSec`, `tellSecRange[0]`, `secondTellSec`, `stopLookTellSec`, `tell.sec`, 보간 후 값) ≥ `rules.tell.minSec`(0.4). 말걸기 전조는 ≥ `rules.talk.tellSecMin`(0.5, D-043)
- `fake.chance ≤ fake.capChance ≤ rules.fake.absoluteCapProb(0.35)`, `doubleLook.chance ≤ doubleLook.capChance`
- 상사 `props`에 `lanyard_red`, NPC는 경비 `lanyard_black` / 정의로운 `lanyard_blue` / 공범 `lanyard_green` / 인사팀 `lanyard_purple`, NPC 소품에 red·orange 금지(D-037)
- 층 동시 인원 ≤ `rules.characters.maxOnFloor`(12, 배경 동료 포함), 화면(세로 20타일 창) 안 ≤ `maxOnScreen`(8) (D-049, T-132)
- 플레이어 줄 `rules.characters.playerProps = ['lanyard_sky']`(D-052), 배경 동료 `lanyard_gray`. 역할 줄 색끼리 겹치지 않음

---

## 1. rules.json — 전역 규칙

```ts
interface RulesTable {
  schemaVersion: 2;
  // ── 개발 FloorRules와 같은 이름 ──
  fixedStepSec: Sec;              // 1/60
  maxAdvanceSec: Sec;             // 0.1
  playerSpeedTilesPerSec: number; // 3.0
  tapSnapRadius: Tiles;           // 2
  suspicion: SuspicionRulesV2;
  threat: ThreatRules;
  // ── 확장 ──
  input: { tapMaxPressSec: Sec; inputGraceSec: Sec; hudTapDoesNotStop: boolean;
           tapWhileMoving: 'stop_and_disguise'; tapWhileStopped: 'move_to_tile';
           tapOnSelfWhileStopped: 'resume_previous_destination';            // 🔧
           resultInputGuardSec: Sec };                                      // 🔧 T-132 결과 화면 뜬 뒤 탭 무시(0.6, BUG-006)
  movement: { pathfinding: 'astar_4dir'; tapNonWalkable: string; tapInteractable: 'go_to_use_spot';
              blockedWaitSec: Sec; rerouteMaxExtraTiles: Tiles; rerouteRecheckSec: Sec;
              npcPassThroughPlayerAfterSec: Sec; resumeAfterTalk: boolean;     // D-039
              postTalkHoldSec: Sec; showPathPreviewSec: Sec };                 // 🔧
  leavePhase: { suspicionOverrides: Partial<SuspicionRulesV2> };              // v2 현재 비어 있음(D-043)
  talk: { tellSecMin: Sec; tellVisual: string; approachMotion: boolean;
          skipIfPlayerDisguised: boolean; suspicionDuringTalk: 0; suspicionAfterTalk: 0;   // 🔧 D-043
          warnSecDefault: 0.5; catchRadiusRule: string; releaseSecRule: string };          // 🔧 T-132 (사람용 규칙, 검사기가 강제)
  disguise: { closeCallWindowSec: Range<Sec>; closeCallBonusPoints: number; closeCallMaxPerDay: number;
              poseByZone: Record<string, string> };
  sight: { losModel: 'grid_raycast_dda'; renderEqualsJudgement: true; seatedConeOnlyWhileLooking: boolean;
           cornerTurnTellSec: Sec; cornerTurnTellSfx: string;              // T-132 sfx_look_swish cornerTellCondition: 'new_facing_real_cone_could_cover_player';  // D-038/D-044
           returnSec: Sec };
  tell: { minSec: Sec; mustHaveVisual: boolean; mustHaveAudio: boolean; defaultWalkTellSfx: string };  // T-132
  visualCues: VisualCues;                                                       // 🔧 T-132 무음 대응 시각 신호
  fake: { absoluteCapProb: Prob; noConsecutiveFakes: boolean };
  offscreenWarning: { sources: string[]; showWhenThreat: ('approaching'|'turning')[]; minLeadSecBeforeGaze: Sec;
                      offscreenSourceNoGain: boolean; arrowColorBy: 'lanyard'; pulseOnTell: boolean; missionMarkerArrows: boolean };
  characters: { maxOnFloor: 12; maxOnScreen: 8; screenRowsTiles: 20; backgroundCountsTowardLimits: true;
                playerProps: string[];                                        // T-132: D-049·D-052
                playerSpriteKey: 'player' };                                  // T-134: 아트 anims.json 캐릭터 키
  work: { fillPerSec: number; fillOnlyWhen: 'seated_working'; max: Ratio01 };
  day: { clockStart; dayPhaseClockEnd; leaveClockStart; leaveGameMinutesPerSec; earlyLeaveBefore; overtimeAt;
         introSec; targetDurationSec: Range; tutorialDayDurationSec: Range; clockPausedDuring: string[] };
  stars: { caught: 0; overtimeEnding: 1; missionsShortLeave: 1; leaveSuccess: 2; leaveSuccessAndPeakSuspicionBelow: 3 };
  salary: { starMultiplier: [number, number, number, number]; slackPointsPerWon: number };
  slack: { restroomInsidePointsPerSec; ceoTalkWindowMultiplier; ceoEyeContactPoints; earlyLeavePoints; ... };
  snackStock: { startPerDay; max; gainOnSnackSuccess };
  continueAd: { maxPerDay; restorePlayerTo: 'last_checkpoint'; checkpoints: string[];
                resumeSuspicion: Ratio01;                                      // 🔧 T-136: 0.6(D-064). suspicion.continueResetTo 대체
                submitScoreToLeaderboard: false };                             // T-132: D-056
  caughtCutin: { durationSec: Sec; isPlayState: true };                        // 🔧 T-136: 적발 컷인 2.0초(1.5~3.0, 광고 금지 구간)
  assist: { consecutiveCaughtThreshold; suspicionGainMultiplier; showHint; showRouteHint };
}

interface SuspicionRulesV2 {           // 개발 SuspicionRules + 확장
  max: 1; movingPerSec: 0.45; idlePerSec: 0; disguisedPerSec: 0;
  talkedPerSec: 0;                     // ⛔ T-132 폐지(D-043). 런타임 무시·0 고정, 타입 호환용으로만 남김. v3에서 삭제
  _deprecated?: Record<string, string>;
  disguiseSettleSec: 0.15; graceSec: 0.12; decayPerSec: 0.02;
  seatedWorkingPerSec: 0; activityPerSec: 0.55; activityPausedPerSec: 0;           // 🔧 미션 상태
  disguiseStaleAfterSec: 3.0; disguiseStalePerSec: 0.03; disguiseStaleExemptNearCover: true;  // 🔧
  anyStopIsDisguised: true;                                                          // 🔧 멈춤 = 위장
  gazeStacking: 'max'; star3PeakBelow: 0.3;
  continueResetTo: 0.6;                // ⛔ T-136: continueAd.resumeSuspicion으로 대체(같은 값, 검사기 일치 확인). 런타임 무시, v3에서 삭제
}

interface ThreatRules {                // 개발 FloorRules.threat + 확장
  approachExtraRange: 9; approachExtraAngleDeg: 25;
  approachRequiresLineOfSight: true;   // 🔧 넓은 콘에도 가림 반영(T-124: 벽 뒤 경고 76%)
  approachPathTilesWithin: 6; approachPathMustBeDecreasing: true;  // 🔧 문 너머 접근
  stages: { id: 'seeing'|'turning'|'approaching'; rule: string; onScreen: string; offScreen: string }[];
}
```

📐 의심 최종 상승률 = `suspicion[상태별]` × 보는 사람 `gazeMultiplier`(동시 시선은 최댓값). 상태 대응: 개발 `PlayerMode` `moving`→`movingPerSec`, `disguised`→`disguisedPerSec`(settle 동안은 moving), `idle`→`idlePerSec`(v2는 0, 멈춤 = 위장), `talked`→**항상 0**(코드 고정, `talkedPerSec` 폐지). 🔧 추가 모드 `seated`(자리 업무), `activity`, `activity_paused`.

```ts
interface VisualCues {                 // T-132: 효과음·BGM과 짝을 이루는 화면 신호. 소리 설정과 무관하게 항상 표시. 시각 ID = 아트 T-130
  alwaysOn: true;
  gateFail:        { pairsWith: 'sfx_gate_beep'; visual: 'gate_fail_flash'; overlayIcon: 'ui/gate_fail'; flashes: 3; durationSec: 0.6; showAttemptsLeftKey; showAttemptsLeftSec: 1.0 };
  gateOk:          { pairsWith: 'sfx_gate_ok'; visual: 'gate_pass_flash'; overlayIcon: 'hud/gate_pass'; durationSec: 0.3; iconRiseSec: 0.6; textKey };
  tapDestination:  { pairsWith: 'sfx_tap'; visual: 'fx/dest'; unreachableTextKey };
  missionChipDone: { pairsWith: 'sfx_mission_complete'; visual: string; overlayIcon: 'icon_done'; textKey };
  suspicionHigh:   { pairsWith: 'sfx_suspicion_loop'; threshold: 0.7; visual: 'gauge_danger'; pulseHz: 2.0 };
  dangerBorder:    { pairsWith: 'bgm_office.stages'; followsBgmHysteresis: true;
                     alertSuspicionMin: 0.4;   // 🔧 T-136: alert 진입 의심(BGM·테두리 공용). danger = suspicionHigh.threshold
                     byStage: Record<'calm'|'alert'|'finale'|'danger'|'freeze'|'stopped', { show: boolean; visual?: string; color?: string; borderPx?: number; pulseHz?: number }> };
}
```
- 단계 이름과 전환 조건은 `game/assets/audio/audio-manifest.json` `bgm.bgm_office.stages`·`stagePriority`·`hysteresis`를 그대로 따릅니다(사운드 소유). 모든 `pulseHz` ≤ 3(광과민, 검사기).

---

## 2. maps.json — 층 맵 (신규)

```ts
interface MapsTable { schemaVersion: 2; maps: MapDef[] }
interface MapDef {
  id: string; nameKey: StringKey; mvp: boolean;
  tileSizePx: 16; widthTiles: number; heightTiles: number; pixelSize: [number, number];
  playerStart: { x: number; y: number };      // = LevelDef.playerStart
  exitZone: string;                            // = LevelDef.exitZone ('exit')
  camera: { viewportTiles: [number, number]; visibleAboveTiles: number; visibleBelowTiles: number;
            followAxis: 'y'; deadZoneTiles: Tiles; lerpPerFrame: number; clampToMap: boolean;
            clampIncludesHudInset: true;        // T-134: clamp 때 HUD 높이만큼 여유(맵 끝 행이 HUD에 안 가림)
            hudCoveredRowsAreOffscreen: true }; // T-134: HUD가 가리는 행의 인물 = 화면 밖(offscreenSourceNoGain·화살표)
  legend: Record<string, LegendEntryV2>;
  rows: string[];                              // = LevelDef.rows. 길이 heightTiles, 각 행 widthTiles
  zones: { id: string; nameKey: StringKey; rect: [x: number, y: number, w: number, h: number];
           parent?: string; outsideOffice?: boolean }[];   // 구역 이름·판정용. legend.zone이 있는 칸은 그쪽 우선
  spots: Record<string, { tile: [number, number]; type: 'seat'|'stand'|'use'|'door'|'spawn';
                          facing?: Dir; target?: string }>;
  coverSpots: { tile: [number, number]; by: 'partition'|'plant'|'copier'; hidesFrom: string }[];  // 바닥 반짝임 표시용
  routeNodes: Record<string, [number, number]>;            // 순찰 작성용 이름표
  playerRoutes: { id; labelKey; from: string; to: string; via: [number, number][]; lengthTiles; risk: string }[];  // 튜토리얼 점선·힌트
  chokepoints: { id: string; tiles: [number, number][]; bypass: string | null }[];
  measuredPathsTiles: Record<string, number>;               // 설계 실측(QA 재현용)
}
interface LegendEntryV2 {                     // = grid.ts LegendEntry + 확장
  kind: string; walkable: boolean; blocksSight: boolean; zone?: string;
  cover?: boolean; disguiseSpot?: boolean;     // 엄폐물(아트), 옆에서 멈추면 전용 위장 포즈
  gateOnly?: boolean;                          // 🔧 플레이어는 게이트 태그 성공 시에만 통과
  safeZone?: boolean;                          // 화장실 칸(blocksSight=true라 자동으로 안 보임)
}
```

- MVP 맵 `office_floor_1`: **11×47 타일(176×752px)**. 세로 스크롤 약 2.35화면.
- legend 문자: `# . @ h = D P T C g G e E B K M X S r` (의미는 파일 안 `kind`·`_note`).
- `h`(다른 사람 의자)는 통행 가능 칸이지만, 주인이 앉아 있으면 점유로 처리(🔧 점유 = 경로 탐색 시 임시 통행 불가).

---

## 3. bosses.json / npcs.json — 액터

```ts
interface BossesTable { schemaVersion: 2; bosses: BossDef[] }
interface NpcsTable { schemaVersion: 2; npcs: NpcDefData[] }

interface ActorSim {                 // = 개발 NpcDef에서 id·name·role·waypoints를 뺀 부분 + 확장
  cone: { range: Tiles; halfAngleDeg: number };
  speedTilesPerSec: number;
  gazeMultiplier: number;            // 의심 배율(0 = 의심 없음, 발견 트리거 전용)
  tellSec: Sec; lookSec: Sec; lookChance: Prob; glanceBackChancePerTile: Prob;
  tellSecRange?: Range<Sec>; lookSecRange?: Range<Sec>;   // 🔧 범위 추첨
  idleSecRange?: Range<Sec>;                              // 🔧 앉은 순찰의 대기(waypoint.useActorIdle)
  coneActiveIn: ('walk'|'wait'|'tell'|'look')[];          // 🔧 앉은 상사 = ['look']
  stopLookTellSec?: Sec;                                  // 정지 후 둘러보기 전조
  fake?: { chance: Prob; capChance: Prob; type?: 'recheck'; afterFakeSec?: Sec; tellSec?: Sec; visual?: string; sfx?: string };  // 🔧
  doubleLook?: { chance: Prob; capChance: Prob; gapSec?: Sec; secondTellSec?: Sec; secondLookSecRange?: Range<Sec> };          // 🔧
  talk?: TalkDefV2;
  spot?: { dwellSec: Sec; triggerStates: string[]; startsInterrupt: InterruptId };  // 정의로운 동료 발견
}
interface TalkDefV2 {                // = 개발 TalkDef {radius, durationSec, cooldownSec} + 확장(D-043)
  radius: Tiles; durationSec: Sec; cooldownSec: Sec;
  noticeRadius: Tiles; tellSec: Sec;           // 🔧 이 반경에서 말풍선 전조 시작(≥ 0.5초)
  approachMotion: boolean;                     // 🔧 전조 동안 플레이어 쪽으로 한 걸음
  skipIfPlayerDisguised: boolean;              // 🔧 위장 중이면 말 걸지 않음
  nodShortenSec: Sec; minDurationSec: Sec;     // 🔧 맞장구 탭
  onlyWhilePlayerAway?: boolean; onlyWhen?: string;  // 🔧 조건
  enabledBy: InterruptId;                      // 이 방해가 그날 켜져 있을 때만 talk 활성
  // ── T-132 (D-043·D-054, 개발 core/patrol.ts TalkDef와 같은 이름) ──
  warnSec: Sec;          // 말풍선 전조 길이. 실제 = max(warnSec, sim.tellSec). ≥ rules.talk.tellSecMin(0.5)
  catchRadius: Tiles;    // 전조 끝에 이 거리 안이면 성립, 밖이면 취소(그쪽을 돌아봄 = look). radius < c ≤ 2×radius
  releaseSec: Sec;       // 말걸기 끝난 뒤 이 NPC 시선을 의심에 반영하지 않는 시간. ≥ 최대 실제 전조 + postTalkHoldSec
  warnLineKey: StringKey;    // 말풍선 문구(없으면 talk.warn_default '저기요?')
  dodgedLineKey: StringKey;  // 조용한 취소(위장 또는 radius 미진입) 때만 혼잣말
}
// T-134 전조 끝 판정(rules.talk.catchRequiresEnterRadiusDuringTell · silentCancelSaysDodgedLine · dodgeAfterEnterLooksAtPlayer = true)
//   성립 = 전조 중 radius 안에 한 번이라도 들어옴 && 지금 catchRadius 안 && 위장 아님
//   위장 또는 radius 미진입 → 조용히 취소 + dodgedLineKey (돌아보지 않음)
//   radius 진입 후 catchRadius 밖 → 취소 + 플레이어 쪽 돌아보기(전조 rules.sight.cornerTurnTellSec → lookSec, releaseSec 미적용, 혼잣말 없음)
```

| 액터 | radius | warnSec(실제) | catchRadius | releaseSec | 반응 없이 지나침 → 성립 | 0.3초 안에 피함 → 취소 |
|---|---|---|---|---|---|---|
| 경비 | 1.1 | 0.5 | 1.25 | 1.0 | 82% | 41% |
| 인사팀 | 1.1 | 0.6 | 1.5 | 1.1 | 83% | 46% |
| 팀장 | 1.5 | 0.6 (sim 0.4~0.8) | 1.8 | 1.3 | 91%(0.6초)~75%(0.8초) | 45%~100% |
| 선배 | 1.5 | 1.0 | 2.5 | 1.5 | 83% | 100%(0.4초 반응 54%) |

📐 기획 의도: 말걸기는 '멍하니 지나가면 붙잡히고, 말풍선을 보고 바로 피하면 빠져나갈 수 있는' 공정한 방해입니다(D-054). 개발 임시값 2.0(= radius×2 근사)은 경비·인사팀에서 반응해도 회피율 0~9%라 피할 여지가 사실상 없었습니다. 수치는 플레이어 3.0타일/초, 반경 진입점에서 직선 통과(오프셋 균등) vs 반응 후 NPC 반대로 직진하는 2만 회 기하 시뮬레이션 결과입니다. 🧪 QA: 실제 FloorSim에서 같은 두 봇(무반응·0.3초 반응)으로 재측정. 피한 뒤 NPC가 돌아보는 콘은 정상 판정이므로 피하고 나서 멈춰 위장하는 것이 정답 플레이입니다.

```ts

interface BossDef {
  id: BossId; spriteKey: string;               // T-134: anims.json 캐릭터 키(senior·teamlead·exec·ceo). `{spriteKey}/idle_down` 등
  nameKey; codexKey; tier: 1|2|3|4; unlockRank: RankId; firstDay: number;
  role: 'boss'; props: string[];               // 첫 원소 lanyard_red (D-037)
  tell: { visual: string; sfx: string; bgm?: 'stop' };
  sim: ActorSim;
  opportunities: { type: 'phone_call'|'meeting'|'coffee_spill'; probPerCycle?; probPerPatrol?; atStop?: string;
                   durationSecRange?: Range; gazeOff: boolean; talkOff?: boolean; seatEmpty?: boolean;
                   byInterrupt?: InterruptId; visual?: string; endTellSec?: Sec }[];
  patrols?: { variants: string[]; perDayRange: Range<number>; minGapSec: Sec };     // 본부장
  visit?: { patrolId; spawnRequires: 'player_seated';
            freeze: { global: true; untilStop: string; maxSec: Sec; moveStartInstantSuspicion: Ratio01;
                      gainWhile: string[]; safeStates: string[] };
            talkWindow: { atStop: string; durationSec: Sec; gazeOffFor: BossId[]; slackMultiplier: number };
            exitResumeDelaySec: Sec };                                            // 대표님
  greetingQte?: { preCueSecRange: Range; windowSec; maxPressSec; earlyPenalty; missPenalty; longPressPenalty };
  occurrence?: { scheduledWeekday: 0|1|2|3|4; randomChancePerDay: Prob; maxPerDay: number;
                 announcedOnPrepScreen: boolean; skippableByAd: boolean };
  survival?: { maxSuspicionGain; requireQteSuccess; rewardSlackPoints; codexKey };
  hierarchy: { suppressedBy: BossId[]; suppressedState?: 'greeting'|'frozen'; suppresses?: BossId[];
               freezesNpcs?: NpcId[]; resumeDelaySec: Sec; greetSpot?: string; greetTriggerZone?: string;
               receivesSnitchReport?: boolean;
               snitchForcedLook?: { tellSec; lookSec; coneRange: Tiles; aimAtPlayer: boolean } };
  reactionKeys: StringKey[];
  rankScaling: Partial<Record<RankId, { start: Record<string, unknown>; end: Record<string, unknown> }>>;
}

interface NpcDefData {
  id: NpcId; spriteKey: string;                // T-134: guard·snitch·accomplice·hr. 배경 동료는 background[].sprite(bg_a/b/c)
  nameKey; codexKey; role: 'gate'|'obstruct'|'assist'|'inspect'; renderRole: string;
  mvp: boolean; unlockRank: RankId; firstDay: number; ambientFromDay?: number;   // 배경 동료로 먼저 앉아 있음
  props: string[]; defaultPatrol: string | null;
  sim: ActorSim;
  gate?: { useSpot; markerCycleSec; windowRatio; maxAttempts; beepSuspicion; beepAttractsGuardLook; firstTryWindowMultiplierOnDay1 };
  offer?: { eventIds: EventId[]; offerProb: Prob; offerSec: Sec; maxPerDay; acceptInput: 'tap_bubble'; startsInterrupt };
  effects?: { rewardMultiplier; suspicionGainMultiplier; hitboxIncludesAccomplice; lookoutCoughLeadSec; lookoutRadiusTiles };
  inspection?: { patrolId; countdownSec: 'eta_to_stop_inspect'; countdownMinSec; inspectSec; mustBeSeated; absentSuspicion; activitySeenUsesCone };
  spawn?: { dayChance: Prob; maxPerDay; notDuringCeo; minDayTimeSec };
  frozenByCeo: boolean; reactionKeys: StringKey[]; rankScaling: ...;
}
// T-132 추가 필드
//   sim.walkTellSfx?: { lookAround; glanceBack; cornerTurn; stopLook: AudioKey; onScreenOnly: true }  // 본부장·팀장·경비·인사팀
//   gate.failSfx 'sfx_gate_beep' · okSfx 'sfx_gate_ok' · failVisual · failVisualSec · failShowsAttemptsLeftKey · okVisual · okTextKey
// T-134 추가 필드
//   gate.windowCenter 0.5 · markerMotion 'ping_pong' · waitingCountsAsDisguised true   // 창 가운데 고정, 게이트 앞 = 위장(정체 규칙은 적용)
//   offer.authoredDaysScriptedOnly: true · offerRollStream: 'npc'   // 1~15일차 공범 제안은 days.scripted로만(시드 고정)

interface NpcsTable { ...; background: BackgroundCoworker[] }   // T-132, D-049
interface BackgroundCoworker {
  id: string; kind: 'ambient_coworker'; renderRole: 'background'; sprite: 'bg_a'|'bg_b'|'bg_c';   // 아트 T-130
  props: string[];                         // lanyard_gray 필수, red·orange 금지
  fromDay: number; untilRank: RankId | null;   // 마지막으로 나오는 직급(null = 끝까지)
  behavior: 'sit' | 'stand' | 'walk';
  seat?: { x; y; facing: Dir };            // sit: 다른 사람 의자 'h'
  spot?: { x; y; facing: Dir };            // stand
  speedTilesPerSec?: number; loop?: true; waypoints?: { x; y; waitSec }[];   // walk
  idleAnims?: string[]; idleAnimEverySecRange?: Range<Sec>; _artRequest?: string;   // 아트 프레임 이름
  mechanics: { cone: false; talk: false; suspicion: false; blocksPlayer: false; offscreenArrow: false };  // 전부 false
  frozenByCeo: boolean;
}
```
- 배경 동료는 `NpcDef`로 만들지 않아도 됩니다(시선·말걸기·충돌 없음). 렌더 + 단순 경유점 이동만. `NpcId` 타입에도 넣지 않습니다.
- 현재 3명: `bg_next_team_a`(옆 팀 (2,15) 앉기, 인턴~과장), `bg_pantry_phone`(탕비실 (9,44) 서기), `bg_pantry_walker`(탕비실 순환 걷기, 2일차~). 인원은 1일차 2 / 2일차~과장 3 / 차장~ 2명.
- 📐 `bg_next_team_a`가 차장부터 빠지는 이유: 차장부터 옆 팀에 팀장 2(5,13)·본부장 동선이 겹쳐 y 6~25 창에서 9명이 됩니다(검사기 계산).

---

## 4. patrols.json — 순찰 경로 (신규)

```ts
interface PatrolsTable { schemaVersion: 2; patrols: PatrolDef[] }
interface PatrolDef {
  id: string; actorId: ActorId; mapId: string;
  kind: 'seated' | 'loop' | 'route' | 'follow';
  loop: boolean;                     // 🔧 false면 마지막 웨이포인트에서 멈춤(개발 코어는 현재 항상 순환)
  waypoints: WaypointDefV2[];
  despawnAtEnd?: boolean;            // 🔧 route 끝에서 퇴장(엘리베이터 등)
  thenPatrol?: string;               // 🔧 끝나면 이 순찰로 전환(예: 회의 → 자리)
  spawnTellSec?: Sec;                // 등장 전 전조(문 열림·발소리·띵). 이 동안 정지
  speedOverride?: number;            // actor.sim.speedTilesPerSec 대신
  coneOff?: boolean;                 // 이 순찰 전체 시선 없음
  followGapTiles?: Tiles;            // kind: 'follow' (공범 합류)
  instance?: number;                 // 같은 액터의 두 번째 인스턴스(옆 팀 팀장 = 2)
}
interface WaypointDefV2 {            // = 개발 WaypointDef {x, y, waitSec, lookChance?, lookDirs?} + 확장
  x: number; y: number; waitSec: Sec; lookChance?: Prob; lookDirs?: Dir[];
  facing?: Dir;                      // 🔧 대기 중 바라보는 방향(앉은 상사: look 후 이 방향으로 복귀)
  useActorIdle?: boolean;            // 🔧 waitSec 대신 actor.sim.idleSecRange 추첨
  stopId?: string;                   // 방해·연출이 참조하는 정지 이름(예: stop_ceo_greet)
  coneOff?: boolean; holdForQte?: boolean; holdForReport?: boolean; lookIsRecheck?: boolean;  // 🔧
}
```

| id | 액터 | 종류 | 요약 |
|---|---|---|---|
| p_senior_seat / p_tl_seat | 선배 / 팀장 | seated | (5,30) 북쪽 대기, 남쪽 돌아보기 |
| p_tl2_seat | 팀장 #2 | seated | (5,13), 차장~ |
| p_snitch_seat | 정의로운 동료 | seated | (6,33), 왼쪽 힐끔 |
| p_accomplice_seat | 공범 | seated | (7,36) |
| p_guard_gatehall | 경비 | loop | 게이트 홀 3점 왕복 |
| p_director_walkdown / walkup | 본부장 | route | 본부장실 ↔ 화물 엘리베이터, 정지 3곳 |
| p_hr_attendance / p_hr_corridor | 인사팀 | route | 근태 점검 / 복도 사원증 |
| p_tl_meeting | 팀장 | route | 자리 → 회의실 10초 → 자리 |
| p_ceo_visit / p_ceo_elevator | 대표님 | route | 순시 / 퇴근 엘리베이터 |
| p_gossip_snitch / p_gossip_accomplice | 동료 2 | route | 병목 (5,23)(5,24) 길막 |
| p_snitch_report | 정의로운 동료 | route | 자리 → 팀장 옆 (6,30) |
| p_accomplice_follow | 공범 | follow | 플레이어 1타일 뒤 |

---

## 5. interrupts.json — 방해·개입 이벤트 (신규)

```ts
interface InterruptsTable { schemaVersion: 2; interrupts: InterruptDef[] }
interface InterruptDef {
  id: InterruptId; key: string; nameKey: StringKey;
  category: 'talk_stop'|'block'|'report_run'|'countdown'|'walker'|'walker_talk'|'walker_opportunity'|'freeze'|'qte'|'assist';
  actors: ActorId[]; mvp: boolean; unlockDay: number; lastDay?: number;
  phases: ('day'|'leave')[];                      // leave 포함 = '퇴근 방해'
  trigger:
    | { type: 'proximity_talk'; talkDefOf: ActorId; requiresPlayerAway?: boolean; condition?: string }
    | { type: 'spotted_by'; actor: ActorId; dwellSec: Sec; states: string[] }
    | { type: 'scheduled'; dayAtSec: 'from_day_plan'; leaveTrigger?: 'on_leave_start'|'player_enters_zone'; leaveZone?: string;
        leaveUnlockDay?: number; notDuring?: string[] }
    | { type: 'scheduled_when'; dayAtSec: 'from_day_plan'; condition: 'player_seated' }
    | { type: 'chance_on_exit_wait'; chance: Prob; notOnCeoVisitDays: boolean }
    | { type: 'mission_offer'; offerRef: string };
  tell: { sec: Sec; visual: string; sfx: string; bgm?: 'stop'; textKey?: StringKey };   // sec ≥ 0.4 (말걸기 ≥ 0.5)
  effect: Record<string, unknown>;                // category별(아래)
  counters: { id: string; input: string; result: string; [k: string]: unknown }[];
  cooldownSec: Sec; maxPerDay: number;
  rankScaling?: ...;                              // 보간 방식
  reactionKeys: StringKey[];
}
```

| category | 주요 effect 필드 |
|---|---|
| talk_stop | `forcedStop`, `talkLineKey`, `leaveLineKey?`, `leaveExtraSuspicion`(v2 = 0, D-043), `earlyLeavePoints?` |
| report_run | `patrolId`, `showPath`, `arrivalSuspicion`, `forcedLookBy`, `forcedLook{tellSec, lookSec, coneRange, aimAtPlayer}`, `waitIfReceiverSuppressedMaxSec` |
| block | `patrolIds[]`, `blockTiles`, `blockSec`, `leavePrePositioned`, `leaveBlockSec`, `leaveStartsAt`(T-134: 퇴근 땐 이 stopId 웨이포인트에 서서 시작, 대기 = leaveBlockSec), `talkIfAdjacent{radius, durationSec, lineKey}` |
| countdown | `patrolId`, `countdownSec: 'eta_to_stop_inspect'`, `countdownMinSec`, `inspectSec`, `absentSuspicion` |
| walker / walker_talk / walker_opportunity | `patrolId` 또는 `patrolVariants[]`, `leaveVariant`, `teamLeadGreeting{whenDirectorInZone, moveTo, gazeOff, talkOff}`, `meetingSec`, `letoutTellSec`, `blocksMissions[]`, `leaveStartsAt`(stopId), `leaveStopWaitSec`(T-134: 퇴근 땐 그 웨이포인트에서 시작해 이만큼 대기 = letoutTellSec 1.0) |
| freeze | `seeBoss: 'ceo.visit'`, `clockPaused` |
| qte | `patrolId`, `qteRef`, `successPoints`, `failSuspicion` |
| assist | `patrolId`, `effectsRef` |

---

## 6. events.json — 미션 (개정)

```ts
interface EventsTable { schemaVersion: 2; events: EventDef[] }
interface EventDef {
  id: EventId; nameKey; descKey; iconSprite: string; mvp: boolean;
  mechanic: 'pour_tap_stop'|'trip_safe_zone'|'nap_tap_toggle'|'screen_swap_tap'|'rhythm_tap'|'leave_sequence';
  location: { spot: string; zone: string };         // maps.spots / zones 참조
  startsAt: 'arrive_spot'|'chip_tap_at_seat'|'clock_leave_start';
  completeAt: 'return_to_seat'|'on_success'|'exit_elevator';
  awayFromDesk: boolean; isFinale: boolean; unlockRank: RankId;
  timeLimitSec: Sec;                  // 미션 시작(자리를 뜬 순간)부터
  expectedDurationSec: Sec;           // 시간 예산·시뮬 기준(판정에 안 씀)
  accompliceAllowed: boolean;
  reward: { slackPoints: number; snackStock?: number; earlyLeaveBonusPoints?: number };
  failPenalty: { suspicion: Ratio01; result?: 'overtime_ending' };
  timeoutPenalty: { suspicion: Ratio01; result?: 'overtime_ending' };
  params: Record<string, unknown>;    // mechanic별(아래)
  accompliceEffect?: { cupsRequired?: number; bitesRequiredMultiplier?: number };
  rankScaling: Partial<Record<RankId, Record<string, unknown>>>;   // 덮어쓰기
  failReactionKeys: StringKey[]; tutorialId: string;
}
```
| mechanic | params |
|---|---|
| pour_tap_stop (coffee) | `pourRatePerSec`, `targetBand`, `overflowAt`, `cupsRequired`, `tapBelowBand: 'pause'`, `tapInBand: 'success'`, `tapAboveBand: 'fail'`(T-134, failPenalty 적용), `carryCupWhileReturning` |
| trip_safe_zone (restroom) | `insideRestSec`, `insideBonusMaxSec`, `insidePointsPerSec`, `tapInsideAfterRest: 'leave_stall'`, `stallIsSafeZone` |
| nap_tap_toggle (nap) | `fatigueStart`, `fatigueRecoverPerSec`, `headDropPerSec`, `headRaisePerSec`, `headThudAt`, `headDownVisibleThreshold`, `headDownVisibleStateMultiplier`, `tapToggles`, `lockedDuringInterrupt` |
| screen_swap_tap (shopping) | `cartFillPerSec`, `itemsRequired`(T-134: 결제 전 상품 수, 결제는 안 셈. 값 2), `checkoutHoldSec`, `tapDuringCheckout`, `pausedShowsSpreadsheet` |
| rhythm_tap (snack) | `bitesRequired`, `minIntervalSec`, `perfectWindowSec`, `maxPressSec`, `noiseSuspicion`, `noiseAlertsRadiusTiles`, `noiseShortensBossIdleTo`, `biteUnderGazeSuspicion`, `activityStateAfterBiteSec`, `perfectBonusPoints` |
| leave_sequence | `clockStart`, `gameMinutesPerSec`, `phases[]`: `pack{sec, tapPauses, ifAwayWalkToSeatFirst}` → `walk{to, carryingBag}` → `gate{npc, ref}` → `elevator{waitSecRange, safeAfterGate, interruptHook}` |

---

## 7. ranks.json / days.json (개정)

```ts
interface RanksTable { schemaVersion: 2; budgetModel: {...}; ranks: RankDef[] }
// budgetModel: { introSec; leaveBaseSec; perLeaveInterruptSec; detourSec; ceoVisitPausedSec;
//   missionExpectedSec: Record<EventId(퇴근 제외), Sec>;
//   dayInterruptReserveSec?: Partial<Record<InterruptId, Sec>> }   // 🔧 T-139: 생성기 budgetCheck 전용(근무 방해 예약분)
interface RankDef {
  id: RankId; order; nameKey; dayRange: [number, number | null]; contentTier: 'authored'|'generated'|'endless'; mvp;
  starsToPromote: number | null; maxStars: number | null;
  dayPhaseSec: Sec;                    // 09:00→17:48 실시간 길이 (v1 workSegmentSec 대체)
  ceoDayPhaseReductionSec: Sec;
  missionsPerDay: Range<number>; missionsRequired: Range<number>;   // [t<0.5, t≥0.5]
  workQuota: Ratio01; salaryBase: number;
  cast: { bosses: Partial<Record<BossId, number>>; npcs: NpcId[] };
  eventPool: { eventId: EventId; weight: number }[];
  dayInterrupts: { countRange: Range<number>; pool: { id: InterruptId; weight: number }[] };
  leaveInterrupts: { countRange: Range<number>; pool: { id: InterruptId; weight: number }[] };
  promotionTitleKey: StringKey | null;
}

interface DaysTable { schemaVersion: 2; authoredDays: AuthoredDay[]; generator: DayGenerator }
interface AuthoredDay {
  day; rankId; weekday: 0|1|2|3|4; seed: `day-${number}`; mapId; titleKey; tutorialIds: string[];
  dayPhaseSec: Sec; workQuotaOverride?: Ratio01;
  missions: { eventId: EventId; unlockAtSec: Sec }[];   // 근무 구간 시작 기준
  missionsRequired: number;
  castPatrols: string[];                                 // 하루 종일 있는 순찰
  ambientOnly?: NpcId[];                                 // 앉아만 있는 NPC(상호작용 없음). D-049 배경 동료는 npcs.background(fromDay·untilRank)로 자동
  dayInterrupts: { id: InterruptId; atSec: Sec; trigger?: string }[];   // atSec 0 = 하루 종일 활성(근접형), -1 = trigger로만
  leaveInterrupts: { id: InterruptId }[];
  scripted: ScriptedBeat[];                              // type별 자유 필드(튜토리얼 연출)
  ceo: 'none'|'scheduled'|'random';
  expectedDurationSec: Sec;
}
```
- T-132: 1~15일차 공범 제안은 `scripted`의 `{type:'accomplice_offer', eventId, forced}`가 있는 날만(7·10·12·14일차). `offerProb`를 굴리지 않습니다. 16일차부터는 `day-{n}-npc` 스트림으로 판정. `generator.background` = 배경 동료 배치 규칙.
- `generator`는 16일차 이후 규칙(자연어 + 수식). 개발은 `generateDay(day): AuthoredDay`로 같은 모양을 돌려주면 됩니다. RNG 스트림 `day-{n}-{plan|boss|npc|event|leave}`.
- `t = (day − dayRange[0]) / (dayRange[1] − dayRange[0])`, 엔드리스 t = 0.

---

## 8. ads.json (신규) / strings.ko.json

```ts
interface AdsTable {
  schemaVersion: 2;
  global: { neverDuringPlay: true; playStates: string[]; bannerEnabled: false; shareReward: false };
  interstitial: { enabled; placement: 'result_to_next_day'; noticeKey; noticeSec; installDayMaxShows: 0;
                  everyNGames: 3; maxPerDay: 5; minIntervalSec: 180;      // T-132: exemptFirstGamesLifetime 삭제(D-048)
                  skipIfRewardedWatchedThisGame: true; removedByIap: 'remove_ads'; dayBoundary: 'local_midnight' };
  rewarded: { enabled; maxPerDay: 12;
              dailyCapReachedKey: 'ad.today_done';                    // 🔧 T-136: 하루 상한 도달 토스트(D-031)
              placements: { id: 'ceo_pass'|'continue'|'salary_double'; screen: 'prep'|'caught_offer'|'result';
                            labelKey; descKey?; condition: string; maxPerDay: number; effect: string;
                            // continue 전용(T-132, D-050 ①~⑧·D-056)
                            declineLabelKey?; notCompletedKey?; unavailableKey?;   // T-136: ceo_pass도 notCompletedKey·unavailableKey 사용
                            onNotEarned?: 'go_to_result_no_retry' | 'keep_visit_button_reenabled';   // T-136: ceo_pass는 후자 declineButtonSameSize?: true; autoCountdown?: false;
                            onNotEarned?: 'go_to_result_no_retry'; onAdUnavailable?: 'skip_offer_screen'; submitScoreToLeaderboard?: false;
                            // salary_double 전용
                            buttonOnlyNoPopup?: true }[] };
  iap: { remove_ads: { priceKrw: 2900; removes: ['interstitial']; keepsRewarded: true; featureFlag: string; enabledUntilBusinessApproved: false } };
  counters: { persist: string[]; storage: 'apps_in_toss_storage' };
}
```
- 전면광고 판정 순서(개발): `iap 구매` → `global.neverDuringPlay` → `설치 당일` → `오늘 횟수 ≥ 5` → `마지막 광고 후 < 180초` → `이번 판 보상형 봄` → `판수 % 3`. 하나라도 걸리면 건너뜀.
- strings: `{ schemaVersion, locale, strings: Record<key, string | string[]>, uiIcons?: Record<key, spriteId> }`. 새 접두사 `prep.` `map.` `zone.` `route.` `int.`. `uiIcons`는 해당 문구 앞에 그릴 UI 스프라이트(이모지 대체, D-042). 이모지 금지, 특수문자 `… · — ★`만.
- T-132 문자열: 게임 속 화폐 단위는 `닢`(`ui.currency_unit`, `result.salary`). 실제 화폐 단위 `{n}원`과 내부 ID(`snitch` 등)가 문구에 들어가면 검사기 오류.

---

## 9. 🔧 개발 확장 요청 목록 (T-123 코어 대비)

| # | 확장 | 위치 | 근거 |
|---|---|---|---|
| X1 | 앉은 모드: `coneActiveIn`, waypoint `facing`(look 후 복귀 0.3초), `useActorIdle` + `idleSecRange` | patrol.ts | 앉은 상사는 돌아볼 때만 시선 |
| X2 | 범위 추첨 `tellSecRange`/`lookSecRange`, 페이크(전조 후 시선 없음, 연속 금지)·연속 두 번 보기 | patrol.ts | v1 팀장 패턴 계승 |
| X3 | **D-043** 말걸기 전조: `noticeRadius`에서 말풍선 `tellSec`(≥ 0.5) + 다가오는 동작 → 끝났을 때 `radius` 안이면 시작. `skipIfPlayerDisguised`. 말걸기 중 의심 0 | floorSim.ts | QA: 전조 없는 말걸기 판당 0.36회 |
| X4 | **D-044** 조건부 모퉁이·재출발 전조: 새 방향 실제 콘이 플레이어를 덮을 수 있으면 `cornerTurnTellSec` 0.5 | patrol.ts `walk()`·wait→walk | QA: 모퉁이·재출발 판당 0.12~0.20회 |
| X5 | `anyStopIsDisguised`(멈춤 = 위장), `disguiseStaleAfterSec`, `postTalkHoldSec`, D-039 자동 재개 | player.ts·suspicion.ts | T-124: 위장이 손해였음 |
| X6 | `threat.approaching`에 가림·경로 거리 조건(`stages`) | floorSim.ts `threatOf` | T-124: 벽 뒤 경고 76% |
| X7 | `loop: false`, `despawnAtEnd`, `thenPatrol`, `spawnTellSec`, 순찰 런타임 추가·제거 | patrol.ts·floorSim.ts | 방해 이벤트 등장·퇴장 |
| X8 | 의자 점유(`h`), `gateOnly`, NPC가 1초 뒤 플레이어 통과 | grid/pathfinding | 길막·게이트 |
| X9 | 미션 상태 `seated`/`activity`/`activity_paused`, 업무 게이지, 시계 | 신규 | 하루 루프 |
| X10 | `offscreenSourceNoGain`(화면 밖 콘 주인 판정 제외) | floorSim.ts | 억울한 실패 0 |

---

## 10. 검사기 `design/tools/validate_data.py`
`python3 -I molrae-toegeun/design/tools/validate_data.py` → `OK` 또는 오류 목록(종료 코드 1). 검사 항목: schemaVersion, `*Key`·`reactionKeys` 문자열 존재, 전조 최소·페이크 상한(보간 값 포함), 맵 크기·legend·스폿/웨이포인트 통행·도달, 테이블 간 ID 참조, 방해 phase·unlockDay, 하루 예상 길이 범위, D-037 사원증 색. **T-132 추가**: 층 인원 ≤ 12·화면 안 ≤ 8(수작업 날은 그날 구성, 생성 날은 직급별 방해 countRange 최대 개수의 모든 조합 중 최악, 대표님 날 H7 반영. 각 캐릭터가 있을 수 있는 y 범위로 보수적 계산), 배경 동료(2~3명·메카닉 전부 false·회색 줄·자리/경로 유효), 말걸기 `warnSec`·`catchRadius`·`releaseSec`·문구 키, `talkedPerSec = 0`, `resultInputGuardSec ≥ 0.4`, 유리벽 walkable=false·blocksSight=false(D-053), 플레이어 줄 하늘색(D-052), `exemptFirstGamesLifetime` 없음(D-048), 이어하기 조건(D-050·D-056), 문자열 이모지·내부 ID·`{n}원`, 수작업 날 공범 제안 미션 존재, sfx 키 ⊂ `game/assets/audio/audio-manifest.json`(읽기 전용), 걷는 NPC `walkTellSfx`, 게이트 sfx, `visualCues` 6종·깜빡임 ≤ 3Hz. **T-134 추가**: `spriteKey`·`playerSpriteKey`·배경 `sprite` ⊂ `game/assets/sprites/anims.json`(idle·walk 4방향). **T-136 추가**: 이어하기 재개 의심(구 필드와 일치)·컷인 길이·alert 임계(매니페스트 숫자 일치)·H7 간격·대표님 재확인 플래그와 전조·얼음 안전장치·공범 제안 종료 규칙·간식 판정 시점·광고 문구 키. **T-139 추가**: 예산 모델 키(`missionExpectedSec`·`dayInterruptReserveSec`·`perLeaveInterruptSec`), `budgetCheck` 형식, 인사 QTE 창 ≥ 0.4(보간 포함), 생존 상승 범위, 대표님 `coneActiveIn`, 탈출 보너스 시각 범위, `star3PeakBelow` 0.1~0.3, INT-05 `cancelOnLeaveStart`. 실행 끝에 직급별 화면 안 최악 인원을 출력합니다. 데이터를 고칠 때마다 실행하세요. CI 편입은 개발·QA 판단입니다.


- **T-177 추가**: v4 기능 검사(§13 각 절 끝 '검사기' 항목). 실행 끝에 `v4(T-177):` 줄로 스테이지 수·운동화 화살표 선행 거리·아이템 배율·보상형 자리 상한·동료 요약을 출력합니다.
- T-165 추가: ① 팀 모듈 짧은 순회 목적지(`leadRoaming.destinations[].teamShort`) — 팀 모듈마다 스팟 존재·다른 정지 스팟과 같은 칸 금지·tl_seat 편도 6~22(V09, 벗어나면 오류), 임원 추정 자리 비움이 [8, awayMaxSec] 밖이면 경고(WARN). 결과는 '팀 모듈 짧은 순회 목적지(T-165)' 줄로 출력 ② `facilityStop.scheduleGuard.marginSec` 허용 범위 0~5 → 0~15
---

## 11. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| 1 | 2026-11-22 | 최초 작성(T-101, 측면 홀드/떼기 기준) |
| 2 | 2026-11-22 | **탑다운 전면 개정(T-121)**. 아래 상세 |
| 2 (T-132) | 2026-11-22 | 개발 T-127·아트 T-125·사운드 T-113·컴플라이언스 리뷰 반영. **필드 추가·값 수정만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**. 아래 상세 |
| 2 (T-134) | 2026-11-23 | 개발 T-129 해석 6건 확정(`design/gdd.md` §19-3) + spriteKey 데이터 요청. **필드 추가·값 수정 1건만, 구조 변경 없음 → schemaVersion 2 유지**. 아래 상세 |
| 2 (T-136) | 2026-11-23 | 개발 T-133 코드 상수 → 데이터(숫자 4, 문구 키 2), T-133 해석 6건 확정(`design/gdd.md` §19-4). **필드 추가만, 값·키 이름·계층 변경 없음 → schemaVersion 2 유지**. 아래 상세 |
| 2 (T-139) | 2026-11-23 | QA T-131 밸런스 제안 10건 + D-070 반영(`design/gdd.md` §19-5). **필드 추가·값 수정만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**. 아래 상세 |
| 3-draft (T-142) | 2026-11-23 | 새 테이블 `layout.json`·`missions.json`(schemaVersion 3) 추가. 상세 스키마는 `design/data-schema-v3-draft.md`. **v2 테이블은 변경 없음**(키·값 그대로). 검사기는 테이블별 버전 확인(layout·missions = 3, 나머지 = 2)과 v3 기본 검사를 추가 |
| 2 (T-148) | 2026-11-24 | 성별 다양화(REQ-016, D-087·D-088). **필드 추가만, 키 이름·계층·기존 값 변경 없음 → schemaVersion 2 유지**(v3 테이블도 3 유지). 아래 상세 |
| 2 (T-152) | 2026-11-24 | 컴플라이언스 성별 검토(T-150) 반영, D-090·D-095. **필드 추가·값 수정만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**(v3 테이블도 3 유지). 아래 상세 |
| 2 (T-161) | 2026-11-25 | 개발 T-155 코드 기본값 → 데이터, 설정 화면 문구. **필드 추가만, 키 이름·계층·기존 값 변경 없음 → schemaVersion 2 유지**(layout 3 유지, 변경은 `data-schema-v3-draft.md` §8 T-161). 아래 상세 |
| 2 (T-157) | 2026-11-25 | 개발 T-151 결과의 기획 사항 4건(회전 해시·문 취소 정지·본부장 들름·성별 시설 폴백). **필드 추가·값 수정만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**(layout 3 유지). 아래 상세 |
| 2 (T-163) | 2026-11-25 | 설정 화면 확인 버튼 문구 키 1개 추가. **필드 추가만 → schemaVersion 2 유지**. 아래 상세 |
| 2 (T-165) | 2026-11-25 | QA T-141 반영(D-122·D-125, BUG-021). **값 수정·주석 키 추가만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**(layout·missions 3 유지, 상세 `data-schema-v3-draft.md` §8 T-165). patrols `p_ceo_visit`: 입장 중간 웨이포인트 (5,41) 삭제(수작업 맵은 같은 직선이라 경로 동일, 생성 맵 재매핑에서 n_pantry로 튀던 문제 제거), `stop_ceo_talk.waitSec` 4.0→3.0. bosses `ceo.visit.talkWindow.durationSec` 4.0→3.0. interrupts `INT-10.effect.facilityStop.scheduleGuard.marginSec` 2.0→12.0. npcs `security_guard.rankScaling` 과장~임원 `gate.windowRatio` 각 +0.015. 주석 키 `_t165Note`·`_t165GateNote`. 검사기: scheduleGuard marginSec 상한 5→15, 팀 짧은 순회 목적지 검사(아래 §10) |
| 2 (T-171) | 2026-11-26 | D-131(조작 사양 Q1~Q9 승인) §12 반영 + 개발 T-164 데이터 요청 + D-130 회의 검토. **필드 추가·값 수정만, 키 이름·계층 변경 없음, 폐지 필드·키는 남김(Q9 A) → schemaVersion 2 유지**(layout·missions 3 유지, 상세 `data-schema-v3-draft.md` §8 T-171). 아래 상세 |
| 초안 (T-173) | 2026-12-01 | **미반영 초안**(QA T-168이 현재 데이터로 측정 중이라 JSON은 바꾸지 않음). 새 테이블 `items.json`(schemaVersion 2로 시작) + `days.stages`·`rules.leaderboard`·`rules.companyName`·`rules.helper`·`ads` 자리 2개·`iap` 변경·미션 `itemBoost`. 기존 키 이름·계층 변경은 `ads.iap.remove_ads.removes` 값과 `keepsRewarded` → `keepsRewardedPlacements` 교체 1건뿐(아래 §13-5, 개발 합의 필요). 규칙은 `design/features-v4.md` |
| 2 (T-177) | 2026-12-01 | T-173 초안 반영 + D-140·D-141·D-143~D-146. **필드·테이블 추가와 값 추가만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**(layout·missions 3 유지). 새 테이블 `items.json`(2). `days.stages`·`rules.leaderboard`·`rules.companyName`·`rules.helper`·미션 `itemBoost`·`ads` 자리 2개·continue 무광고 필드·`keepsRewardedPlacements`(새 키, `keepsRewarded`는 유지). 값 변경 2건: `ads.iap.remove_ads.removes`에 `continue_ad` 추가, `strings.result.star3` 30% → 15%. 초안 대비 바뀐 점: `excludeContinued` true → false(D-140), `dailyUseCap` 4 → null(D-144), `adGrantPerDay` 3 → `adGrantPerTypePerDay` 3(D-141), 꾸러미 S/L → 종류별 3개 상품(D-145), `suggestKey` → `suggestKeys`, `storageKey` → `storagePath`, 동료 링크 블록(D-143). 모든 새 기능 `enabled: false`. 상세 §13 |
| 2 (T-180) | 2026-12-01 | D-148: 컴플라이언스 문구 수정안 반영(strings 수정 9·추가 8, 효과 수치 자리표시자 5곳 + `copyRules.dataPlaceholders`·`shareText`), `items.iap.noticeKeys`, `ads` remove_ads 고지 키·item_grant `labelVars`. **필드 추가·문구 수정만 → schemaVersion 2 유지**. 상세 §13-6 |
| 2 (T-181) | 2026-12-01 | 개발 임시 문구 키 4개 추가(`settings.title`·`settings.back`·`stage.back`·`invite.link_failed`). 검사기: 애니 키 목록을 `ANIM_NEED`로 분리(layout 필수 스폿 루프가 `need`를 덮어써 동료 스프라이트 경고가 오탐되던 문제), 동료 옷 색 시트(`{spriteKey}_{outfit}`) 검사 추가. **문구 추가만 → schemaVersion 2 유지** |
| 2 (T-183) | 2026-12-01 | QA T-168 반영(D-151~D-155). **필드 추가·값 수정만, 키 이름·계층 변경 없음 → schemaVersion 2 유지**(layout·missions 3 유지). 상세 §14 |
| 2 (T-188) | 2026-12-02 | QA T-184 반영(D-158~D-160). 필드 추가·값 수정만 → schemaVersion 2 유지. 상세 §15 |
| 2 (T-191) | 2026-12-02 | QA T-189 반영(D-163). 필드 추가·값 수정만 → schemaVersion 2 유지. 상세 §16 |
| 2 (T-198) | 2026-12-03 | 재미 1차(D-168). **새 테이블 `fun.json`(schemaVersion 2)**, 키 이름은 개발 T-199 제안 스키마(`src/content/funRules.ts`) 그대로. `bosses.team_lead.rankScaling.staff`에 `sim.gazeMultiplier` 1.15 추가(F4). 문구 101키 추가. 기존 키 이름·계층·값 변경 없음 → schemaVersion 2 유지. 상세 §17 |
| 2 (T-203) | 2026-12-08 | 사원 7·10·13·15일 미션 순서·해금 시각, 13일 INT-05 시각 조정(값만), 각 날 `_t203Note`. 문구 수정 10키(D-171 컴플라이언스). 검사기: 금칙어 추가(취했·숙취·2차·노래방, '술' 단어 경계), 칭호 설명 숫자 = 조건 값, 별 조건 칭호 설명에 '칼퇴'/'별 3개' 명시. 키·계층 변경 없음 → schemaVersion 2 유지. 근거 `fun-1st.md` §9 |
| 2 (T-264) | 2026-12-10 | 새 필드 `ads.loadRetry {baseSec, maxSec, timeoutSec}`(광고 불러오기 재시도·제한 시간, 검사: 5<=baseSec<=maxSec<=600, 3<=timeoutSec<=15). 새 문구 키 `rating.grade.{all,12,15,adult}`·`rating.number {n}`·`rating.content {list}`·`rating.content.{sexual,violence,fear,language,drug,crime,gambling}`·`share.result.leave/overtime {n}{stars}{title}`(shareText 금지어 검사 등록). 필드·키 추가만 → schemaVersion 2 유지. 개발: 재시도 간격 = baseSec부터 2배씩 maxSec까지, 플레이 중 재시도 금지 |
| 2 (T-211) | 2026-12-08 | v5 1단계(D-180). 값 수정: 팀장 idle 약 2배, 순회 대리~ +1. 새 키(off, 동작 불변): `bosses.team_lead.sim.longLook`·`clockRush`, `npcs.walkerV5`. 문구 7키 추가. 키 이름·계층 변경 없음 → schemaVersion 2 유지. 상세 §19 |

### v1 → v2 상세
- **신규 테이블**: `maps`, `patrols`, `interrupts`, `ads`.
- **rules**: `input.inputGraceSec`(유지) 외 v1 `input`·`work.fillOnlyInWorkSegment`·`slack.pointsPerSecInWorkSegment` 삭제. 최상위에 개발 `FloorRules` 필드 추가. `suspicion`을 개발 `SuspicionRules` 이름으로 교체(`decayRequires` 삭제). `movement`·`talk`·`disguise`·`sight`·`threat`·`offscreenWarning`·`characters`·`leavePhase` 추가. `day.finaleClockStart` → `leaveClockStart`(17:52 → 17:48), `overtimeAt` 추가. `stars.missionsShortLeave` 추가.
- **bosses**: `behavior`·`gaze`·`timing` 삭제 → `sim`(개발 NpcDef 모양) + `patrols`(본부장) + `visit`(대표님). `fake.prob`/`doubleLook.prob` → `sim.fake.chance`/`sim.doubleLook.chance`. `opportunity`(단일) → `opportunities[]`. 사원증 줄 전원 `lanyard_red`(D-037). rankScaling 키 `tell.durationSec`→`sim.tellSecRange`, `timing.idleSec`→`sim.idleSecRange`, `timing.lookSec`→`sim.lookSecRange`, `timing.stopProb`→`sim.lookChance`, `timing.patrolsPerDay`→`patrols.perDayRange`, `timing.freezeSec` 삭제(얼음 = 입장 걷기 시간).
- **npcs**: `spawn.while_holding`·`counters`·`tell`·`gaze`·`params` 삭제 → `sim`, `gate`, `offer`, `effects`, `inspection`, `spawn`. 방해 행동은 `interrupts`로 이동. 공범 줄 주황 → 초록(D-037). `ambientFromDay` 추가.
- **events**: `input`·`observable`·`suspicionGainMultiplier`·`hrInspectionAllowed` 삭제, `location`을 문자열 → `{spot, zone}`, `startsAt`·`completeAt`·`iconSprite` 추가. mechanic 이름과 params 전부 교체(§6).
- **ranks**: `regularEventsPerDay`·`workSegmentSec`·`bosses`·`npcs` → `missionsPerDay`·`missionsRequired`·`dayPhaseSec`·`cast`·`dayInterrupts`·`leaveInterrupts`. `budgetModel` 추가. 할당량 하향(0.45~0.65 → 0.40~0.50).
- **days**: `slots`·`bosses`·`npc`·`scripted(boss_look 등 슬롯 기준)` → `missions`·`castPatrols`·`dayInterrupts`·`leaveInterrupts`·`scripted(자유)`. `generator` 재작성(스트림 `leave` 추가).
- **strings**: 홀드/떼기 문구 전부 탭 기준으로 교체, `prep.` `map.` `zone.` `route.` `int.` 추가.
- **T-124 반영(같은 날, 버전 유지)**: 위장 0/초 + 3초 초과 시 0.03, `anyStopIsDisguised`, 말걸기 전조·위장 시 생략·의심 0(D-043), 조건부 모퉁이 전조(D-044), `threat.stages`(가림·경로 거리).

### T-132 상세 (v2 유지)
- **추가**
  - npcs `gate` 시각 ID는 아트와 같은 `gate_fail_flash`·`gate_pass_flash`.
  - bosses·npcs `sim.talk`: `warnSec`·`catchRadius`·`releaseSec`·`warnLineKey`·`dodgedLineKey`(§3 표).
  - bosses(director·team_lead)·npcs(security_guard·hr_inspector): `sim.walkTellSfx`.
  - npcs `gate`: `failSfx`·`okSfx`·`failVisual`·`failVisualSec`·`failShowsAttemptsLeftKey`·`okVisual`·`okTextKey`.
  - npcs `accomplice.offer`: `authoredDaysScriptedOnly`·`offerRollStream`·`_offerNote`.
  - npcs 최상위 `background[]`(배경 동료 3명, D-049).
  - rules: `input.resultInputGuardSec` 0.6, `talk.warnSecDefault`·`catchRadiusRule`·`releaseSecRule`, `sight.cornerTurnTellSfx`, `tell.defaultWalkTellSfx`, `visualCues`, `characters.maxOnScreen`·`screenRowsTiles`·`backgroundCountsTowardLimits`·`playerProps`, `continueAd.submitScoreToLeaderboard` false, `suspicion._deprecated`.
  - ads `rewarded.placements[continue]`: `declineLabelKey`·`notCompletedKey`·`unavailableKey`·`declineButtonSameSize`·`autoCountdown`·`onNotEarned`·`onAdUnavailable`·`submitScoreToLeaderboard`. `salary_double.buttonOnlyNoPopup`.
  - days: 10·12·14일차 `scripted`에 `accomplice_offer`, `generator.background`.
  - strings: §「개발 전달 키」(design/gdd.md §19) 참고.
- **값 수정**
  - `rules.characters.maxOnFloor` 8 → 12(D-049).
  - `result.salary` '원' → '닢'. `ad.salary_double`에 '(게임 속 월급)'. `ad.continue_desc`에 '광고를 끝까지 보면'.
  - `react.director.caught`: 보복 뉘앙스 제거. `react.hr_inspector.badge`: 외모 언급 제거.
- **삭제·폐지**
  - `ads.interstitial.exemptFirstGamesLifetime` 삭제(D-048).
  - `rules.suspicion.talkedPerSec` 폐지 표시. 값 0으로 남기고 런타임은 무시하며, v3에서 삭제합니다.
- **확인만** (변경 없음)
  - `maps.legend.g`(유리벽): walkable=false, blocksSight=false(D-053). 검사기가 고정합니다.
  - 문자열 이모지: 없음. `★`(U+2605)만 허용 특수문자로 남겼습니다.
  - 화면 문구에 내부 ID가 노출된 곳: 없음.

### T-134 상세 (v2 유지)
- **추가**
  - bosses `spriteKey`: senior→`senior`, team_lead→`teamlead`, director→`exec`, ceo→`ceo`.
  - npcs `spriteKey`: security_guard→`guard`, snitch→`snitch`, accomplice→`accomplice`, hr_inspector→`hr`.
  - rules `characters.playerSpriteKey` `player`. 배경 동료는 기존 `background[].sprite`(bg_a/b/c)를 그대로 씀(필드 이름 변경 없음).
  - events `coffee.params.tapAboveBand` `fail`, `shopping.params._itemsRequiredNote`.
  - npcs `security_guard.gate`: `windowCenter` 0.5, `markerMotion` `ping_pong`, `waitingCountsAsDisguised` true, `_t134Note`.
  - rules `talk`: `catchRequiresEnterRadiusDuringTell`·`silentCancelSaysDodgedLine`·`dodgeAfterEnterLooksAtPlayer`(모두 true), `_resolveRule`.
  - maps `office_floor_1.camera`: `clampIncludesHudInset`·`hudCoveredRowsAreOffscreen`(true), `_t134Note`.
  - interrupts `INT-04.effect.leaveStartsAt` `stop_gossip`(개발 하드코딩 대체용), `INT-08.effect.leaveStopWaitSec` 1.0, 둘 다 `_leaveNote`.
- **값 수정**
  - `events.shopping.params.itemsRequired` 3 → **2**. 뜻은 '결제 전 상품 수'(개발 해석과 같음). GDD 본문·`_designNote`·예상 9초가 2개 기준이었고, 데이터 3은 오기였습니다.
- **검사기**: `spriteKey`·`playerSpriteKey`는 문자열 키 검사에서 제외합니다. 대신 이 키와 배경 `sprite`마다 `game/assets/sprites/anims.json`(아트 출력, 읽기 전용)에 `idle_*`·`walk_*` 4방향 애니가 있는지 검사합니다. 파일이 없으면 경고만 냅니다.
- 개발 영향: 새 플래그(`tapAboveBand`, `windowCenter`, `talk.*`, `camera.*`)는 모두 개발 현재 구현을 명시한 값이라 동작 변화가 없습니다. 동작이 바뀌는 것은 `itemsRequired` 2 하나입니다. `spriteKey`는 `render/sprites.ts` `ACTOR_SPRITE`와 값이 같습니다.

### T-136 상세 (v2 유지)
- **추가(숫자, 개발 상수 대체)**
  - rules `continueAd.resumeSuspicion` 0.6 (`DEFAULTS.continueResumeSuspicion` 대체). 기존 `suspicion.continueResetTo`는 같은 값으로 남기고 `_deprecated`에 표시. 검사기가 두 값 일치 확인. v3에서 `continueResetTo` 삭제.
  - rules `caughtCutin.durationSec` 2.0, `isPlayState` true (`GameScene.CUTIN_SEC` 대체). 검사기 1.5~3.0, `ads.global.playStates`에 `caught_cutin` 포함 확인.
  - rules `visualCues.dangerBorder.alertSuspicionMin` 0.4 (`GameScene.ALERT_SUSPICION`·`dangerStage.ts` 대체). 검사기: `star3PeakBelow` ≤ 값 < `suspicionHigh.threshold`, 오디오 매니페스트 `alert.when` 문장 숫자와 일치.
  - days `generator.dayInterrupts.h7`: `ceoDirectorMinGapSec` 25 (`buildDay.H7_GAP_SEC` 대체), `onPlanConflict` `drop_director_patrol`, `ceoStartWaitsWhileDirectorOnFloor` true, `directorStartWaitsWhileCeoOnFloor` true, `hrInterruptsOnCeoDay` `none`. `constraints` 문장은 사람용으로 유지. 검사기 ≥ 20.
- **추가(문구 키)**
  - strings `ad.today_done`, `ad.ceo_pass_not_completed`.
  - ads `rewarded.dailyCapReachedKey` `ad.today_done`. `placements[ceo_pass]`: `notCompletedKey` `ad.ceo_pass_not_completed`, `unavailableKey` `ad.continue_unavailable`(범용 문구 재사용), `onNotEarned` `keep_visit_button_reenabled`.
- **추가(해석 확정용 플래그)**
  - npcs `accomplice.offer`: `forcedHoldsUntil` `mission_commit`, `endsAtMissionCommit` true, `missionCommit` `{awayFromDesk: 'activity_start', atDesk: 'first_input'}`.
  - bosses `ceo.sim.fake.asRealLookAtRecheckWaypoint` true(재확인 = 진짜 시선, 확률은 보간된 `fake.chance`, 전조는 `fake.tellSec` 0.5).
  - bosses `ceo.visit.freeze.safetyExtraSec` 3.0(개발 `freezeMaxSec + 3` 대체).
  - events `snack.params.judgeOn` `release`.
- **검사기**: 위 항목 전부(§10 T-136). 음성 테스트(값을 일부러 틀리게 한 복사본)로 오류 검출 확인.
- 개발 영향: 동작이 바뀌는 것은 ① 공범 제안이 자리 미션(간식)에서 첫 입 때 끝남 ② 대표님 재확인 확률이 직급 보간(과장 초반 0.30)·전조 0.5초 ③ 대표님이 층에 있는 동안 본부장 등장 연기 ④ 하루 보상형 상한일 때 보상형 버튼 숨김. 나머지는 현재 구현과 같은 값을 데이터로 옮긴 것입니다.

### T-139 상세 (v2 유지)
- **추가(🔧 개발 구현 필요)**
  - days `generator.missions.budgetCheck`: `{enabled: true, minRequired: 2, minSlackSec: 0, onOver: "drop_required", expectedSecFrom, reserveSecFrom, rule, order}`.
    - 규칙: need = (이 날 미션의 `missionExpectedSec` 큰 순서로 required개 합) + rank.workQuota ÷ rules.work.fillPerSec + Σ `dayInterruptReserveSec`[H7 필터 뒤 dayInterrupts의 id].
    - need > dayPhaseSec − minSlackSec이고 required > minRequired이면 required −1 후 다시 계산합니다(반복).
    - 미션 목록·해금 시각은 바꾸지 않습니다. 모든 추첨 뒤에 적용하므로 RNG 소비는 바뀌지 않습니다. 대표님 날 −1을 먼저 적용한 값에서 시작합니다.
  - ranks `budgetModel.dayInterruptReserveSec`: INT-04 2.0, INT-05 3.0, INT-06 1.5, INT-08 2.0, INT-10 3.0.
  - bosses `ceo.visit.missionTimersPausedWhileFrozen` true: 미션 제한 시간을 얼음 표시 내내 멈춥니다(전조~퇴장 뒤 복귀 전, `frozenAll`). 근무 시계는 지금처럼 ①~⑤만 멈춥니다.
  - interrupts `INT-05.effect.cancelOnLeaveStart` true(D-070): 퇴근 단계가 시작되면 카운트다운·점검을 취소합니다.
- **추가(메모만, 런타임 무시)**: `_t139*Note`(days 2·4, ranks budgetModel, events shopping params, npcs security_guard, bosses team_lead talk·ceo sim/greetingQte/survival/visit, rules suspicion/day), INT-05 `_cancelNote`.
- **값 수정**

  | 위치 | 이전 | 이후 |
  |---|---|---|
  | `days[2].dayPhaseSec` / `expectedDurationSec` | 40 / 63.3 | 44 / 67.3 |
  | `days[4].missionsRequired` | 2 | 1 |
  | `ranks.budgetModel.perLeaveInterruptSec` | 2.0 | 1.7 |
  | `ranks.budgetModel.missionExpectedSec` | 13/16/15/9/7 | 12.5/17.5/14/10/7.5 (커피/화장실/낮잠/쇼핑/간식) |
  | `ranks[manager·deputy].ceoDayPhaseReductionSec` | 6 | 12 |
  | `ranks[general_manager·executive].ceoDayPhaseReductionSec` | 7 | 13 |
  | `events.shopping.timeLimitSec` | 13 | 15 |
  | `npcs.security_guard.sim.talk.catchRadius` | 1.25 | 1.6 |
  | `npcs.security_guard.rankScaling gate.windowRatio` | 과장 0.18→0.16, 차장 0.16→0.15, 부장 0.15→0.14, 임원 0.14 | 0.20→0.19, 0.19→0.18, 0.18→0.17, 0.17 (기본 0.22 유지) |
  | `bosses.team_lead.sim.talk.catchRadius` | 1.8 | 2.5 |
  | `bosses.ceo.greetingQte.windowSec`(기본·과장) | 0.6 | 0.42 |
  | `bosses.ceo.rankScaling greetingQte.windowSec` | 차장 0.55→0.5, 부장·임원 0.5 | 차장 0.42→0.40, 부장·임원 0.40 |
  | `bosses.ceo.survival.maxSuspicionGain` | 0.15 | 0.10 |
  | `bosses.ceo.sim.coneActiveIn` | [walk, look] | [look] |
  | `rules.suspicion.star3PeakBelow` | 0.30 | 0.15 |
  | `rules.day.earlyLeaveBefore` | "18:00" | "18:05" |
  | strings `event.leave.early_bonus` | "18시 전 탈출 보너스!" | "칼같은 퇴근 보너스!" |
  | strings `react.security_guard.early` | "아직 18시 전인데… 외근이세요?" | "벌써요? 아직 해가 쨍쨍한데… 외근이세요?" |

- **검사기(§10 T-139)**: 다음 항목을 확인합니다.
  - `missionExpectedSec` 키 = 미션 이벤트 전부.
  - `dayInterruptReserveSec` id 존재, 0~10.
  - `perLeaveInterruptSec` 1~3.
  - `budgetCheck` 형식.
  - 인사 QTE 창 최솟값 ≥ 0.4(보간 값 포함).
  - 생존 상승 0~0.2, 대표님 `coneActiveIn` 비어 있지 않음.
  - `leaveClockStart` < `earlyLeaveBefore` < `overtimeAt`.
  - `star3PeakBelow` 0.1~0.3.
  - INT-05 `cancelOnLeaveStart` true.
- **개발 영향**
  - 데이터만으로 동작이 바뀌는 것: 위 값 수정 전부. 특히 대표님 날 근무 44초, 18:05 기준(보너스와 INT-07 조건이 함께 바뀜), 대표님 퇴장 중 시선 없음.
  - 코드 구현이 필요한 것: `budgetCheck`, `missionTimersPausedWhileFrozen`, `cancelOnLeaveStart` 3건. 구현 전에는 무시돼도 크래시가 없는 추가 필드입니다.
- **QA 테스트 기대값 영향**: `t131-rules` '쇼핑 방치 → 시간초과(13초)'를 15초로 바꿔야 합니다. '18:00 전 탈출 보너스' 항목명은 18:05로 바꿔야 합니다.

### T-161 상세 (v2 유지)
- **필드 추가**
  - days.json `generator.dayInterrupts.minGapSec` 10: 시각을 정하는 방해끼리 최소 간격(초). 기존 `placement` 문장의 '10초 이상'을 데이터로 옮김. 지금 코드는 INT-10 `scheduleGuard.otherGapSec`에서만 읽고(없으면 10), `buildDay` 배치 루프는 상수 10. 🔧 배치 루프도 이 필드를 읽게(값이 같아 동작 변화 없음). 주석 키 `_minGapNote`.
  - strings.ko.json `settings.character_title` "내 캐릭터 바꾸기", `settings.character_hint` "바꾼 모습은 다음 판부터 적용돼요. 난이도와 보상은 똑같아요.", `settings.character_option.m` "남성", `settings.character_option.f` "여성". 첫 출근 화면(`charsel.option.*` "남자 사원/여자 사원")과 달리 설정 화면은 짧은 라벨. 바꾼 뒤 안내는 기존 `settings.character_changed`.
- **개발 영향**: 새 키는 무시해도 크래시 없음. 설정 화면이 이 키를 쓰면 됨.
- **검사기(§10 T-161)**: `minGapSec` ≥ 6, 직급별 dayInterrupts 상한 개수가 이 간격으로 [8, dayPhaseSec − 10]에 들어가는지(경고).

### T-163 상세 (v2 유지)
- **필드 추가**: strings.ko.json `settings.character_confirm` "바꾸기". 설정에서 연 캐릭터 화면의 확인 버튼 문구. 제목 `settings.character_title` "내 캐릭터 바꾸기"와 동사를 맞췄고, 첫 출근 화면의 `charsel.confirm` "출근하기"와 같은 '-기' 꼴입니다. '저장하기'는 이 게임에 다른 저장 동작이 없어 뜻이 흐려져서 쓰지 않았습니다.
- **개발 영향**: 키가 없거나 무시해도 크래시 없음. 🔧 `CharSelectScene` 설정 모드에서 확인 버튼이 `pick('settings.character_confirm', key('confirmKey', 'charsel.confirm'))`처럼 이 키를 먼저 쓰면 됩니다(제목·안내와 같은 방식).
- 순회 데이터(layout.json `leadRoaming`)는 바꾸지 않았습니다(D-118, QA T-141 측정 기준선 유지). 순회 목적지 추가안은 `design/tour-destinations-proposal.md`.

### T-157 상세 (v2 유지)
- **필드 추가**
  - rules.json `characters.casting.rotation.hash`(`id` fnv1a32, `offsetBasis` "0x811c9dc5", `prime` "0x01000193", `input` seed_ascii_bytes, `step`, `firstDaySameIf` "hash % 2 == 0", `otherDaysInBlock` alternate, `slotIdCharset` "[a-z0-9_]", `testVectors` 3개). 개발 `gender.ts` `fnv1a32`와 같은 알고리즘을 기획 기준으로 확정.
  - interrupts.json INT-10 `effect.facilityStop.trigger`(`mode` enter_node_tile, `nodes`, `requireMode` walk), `scheduleGuard`(`enabled`, `appliesWhen` facility_pair_day, `latestAtSec` 식, `marginSec` 2.0, `minAtSec` 8, `onConflict` keep_original), `insideFacing` toward_door.
  - layout.json `repair.protectFacilityTiles` true, `genderFacilities.access.talkCancelNpcHold`(`mode` remaining_tell, `minSec` 0.6).
- **값 수정**
  - rules.json `rotation.rule` 문구(해시 이름 명시, 슬롯 목록에 buddy·locker_side 추가). 동작 변화 없음.
  - interrupts.json `facilityStop.at` 문구(칸 기준).
  - layout.json `mid_rest_meet_g.spots.restroom_a_sink.facing` up → right, `restroom_b_sink.facing` down → right. `mid_rest_meet_g.ports.doorOpenChance` [1.0, 0.6] → [1.0, 1.0]. `validators.maxAttempts` 24 → 32.
- **개발 영향**: 세면대 facing은 지금 코드가 그대로 읽음. 구현 필요 = ① 수리 보호 ② trigger 칸 기준 ③ scheduleGuard ④ 문 취소 정지 최소 0.6초(`design/gender-design.md` §8-10). 모듈·검증 수치가 생성 버전 태그 해시(D-085)에 들어가 **성별 시설 off 맵도 바뀜**(3~200일 폴백 0, 평균 시도 3.6 → 2.9) → QA 맵 스냅샷 재생성.
- **검사기(§10 T-157)**: 회전 해시 상수·testVectors를 직접 계산해 대조, 회전 슬롯 id 문자 집합, 슬롯별 1~200일 7일 창 same/other 차 ≤ 1, `repair.protectFacilityTiles`, facilityStop `trigger`·`scheduleGuard`, 세면대 facing이 문 쪽이고 칸 S 쪽이 아님, `talkCancelNpcHold.minSec` ≥ rules.tell.minSec.

### T-148 상세 (v2 유지)
- **bosses.json** 각 상사: `variants`(`[{id: "m"|"f", gender: "male"|"female", spriteKey}]`, spriteKey = `<기존 spriteKey>_m|_f`), `casting`(`{mode: "fixed", variant}` | `{mode: "fixed", byInstance: {"1": .., "2": ..}}` | `{mode: "rotate", rule: "relation_block2"}`). 최상위 `_t148Note`. 기존 `spriteKey`는 변형 그림이 없을 때 대체로 유지.
- **npcs.json** 각 NPC·배경 동료: `variants`·`casting`(위와 같음). 최상위 `buddy`(옆 팀 동기: `sprite` `bg_buddy`, variants·casting, `seatSpot` `buddy_seat`, `fromDay` 19 — 배경 동료 인원 셈 D-049에는 넣지 않음), `_t148Note`.
- **rules.json** `characters`: `playerVariants`(남/여 2종, `labelKey`), `playerSelection`(`defaultVariant` null, `preselected` false, `requiredBeforeFirstDay` true, `screen` first_clock_in, `displayOrder`, `sameSizeSameEmphasis`, `changeableIn` settings, `appliesFrom` next_run, `storageSlot` player.variant, `fallbackSprite` player, 문구 키 5), `casting`(`rotation` relation_block2 = 플레이어 기준 2일 블록 균형, `gameplayMayDependOn` [relation], `balance` 비율 범위). 기존 `playerSpriteKey`·`playerProps` 그대로.
- **interrupts.json** INT-10 `effect.facilityStop`(C2·C3, `enabledWith` layout.genderFacilities.enabled, `tellSec` 1.0, `insideSec` 3.0, `insideCone`, `seenInsideEffect` 의심 +0.05 한 번·1.2초, `whileInside`, `skipIf`).
- **strings.ko.json** 새 키 26개(`charsel.*`, `settings.character*`, `zone.locker_room`·`zone.fitness`, `hint.restroom.*`, `tutorial.tut_gender_restroom`·`tut_director_restroom`, `int.talk.cancel_at_door`, `int.director_restroom.*`, `react.director.restroom_seen`, `mod.facility_cleaning*`, `facility.cleaning.sign`, `react.restroom.cleaning`, `mod.relocate.locker`, `event.restroom.locker_inside`, `react.locker.exposed`). 기존 문구 변경 없음(이미 성별 무관 문장).
- **v3 테이블**: `design/data-schema-v3-draft.md` §8 T-148 줄.
- **개발 영향**: 모든 새 필드는 무시해도 크래시가 없는 추가 필드입니다. `genderFacilities.enabled` false인 동안 생성 맵은 기존과 같습니다(새 모듈은 기존 그룹 목록에 없는 새 그룹). 구현 목록은 `design/gender-design.md` §8.
- **검사기(§10 T-148)**: 변형 2종·spriteKey 중복 없음(anims.json 미반영은 WARN), casting 형식, 플레이어 선택 기본값 없음, 직급별·전체 출연 여성 비율, 고정 인물 집합 양성 포함, 성별 시설 모듈 대칭, 절대 성별 값 금지, facilityStop 회전 인물·벌 상한, 성별 호칭·고정관념 단어.

### T-152 상세 (v2 유지)
- **값 수정**
  - npcs.json `buddy.casting`: `{mode: "fixed", variant: "f"}` → `{mode: "rotate", rule: "relation_block2"}`(D-090). `variant` 키는 회전이라 빠짐(casting 형식은 T-148에서 정의한 두 형식 중 하나 그대로).
  - rules.json `characters.casting.balance.requireBothGendersIn`: `["fixed_bosses", "fixed_npcs"]` → `["fixed_bosses"]`(D-095 A안, 아래 `coworkerSet`이 대체).
  - strings.ko.json 값 6건: `event.restroom.name` "화장실 피신", `event.restroom.locker_inside` "탈의실 구석 칸, 잠깐의 평화", `react.director.restroom_seen` "(세면대 앞에서 딱 마주쳤다) …손만 씻으러 왔습니다.", `int.director_restroom.meet[0]` "어, {name} 씨. 여기서 다 보네요~", `charsel.note`(실제 성별과 상관없이…), `charsel.confirm` "출근하기".
- **필드 추가**
  - rules.json `characters.casting.balance.coworkerSet`(`members`, `femaleShareRange` [0.30, 0.70]), `characters.playerSelection.analytics`(`sendVariant` false, `logVariant` false).
  - interrupts.json INT-10 `facilityStop.insideCone.renderCone` false·`judgeOnly` true, `facilityStop.insideCue`(`overHead` icon_door_alert, `minSec` 0.4).
  - layout.json `legendAdd.W`: `occupiedDisplay` closed_door_in_use, `inUseLabelKey` facility.in_use, `steamIcon` false, `drawOccupantInside` false, `occupiedArt` tile2/shower_stall_hiding(아트 T-149). `genderFacilities.access.talkCancelNpcBehavior` stop_in_place·`talkCancelNpcApproachDoor` false. `genderFacilities.artRules`.
  - missions.json `modifiers[avoid.* 5종, bonus.cover].facilityLabelKey` + `stringsKo` 6키(`*.facility`), 최상위 `_facilityLabelNote`.
  - events.json `events[restroom].shareCard`(`trigger` false, `eventVarAllowed` false). 다른 이벤트는 필드 없음 = 기본 true.
  - strings.ko.json 새 키 `facility.in_use` "사용 중", 최상위 `copyRules`(`facilityCombo`, `shareCard`).
- **개발 영향**: 전부 무시해도 크래시가 없습니다. 구현이 필요한 것은 ① 시설 안 콘 그리지 않기(판정만) + 머리 위 '!' ② 시설 미션 칩에서 `facilityLabelKey` 우선 ③ 말걸기 문 취소 시 NPC 제자리 정지 ④ 샤워 칸 '사용 중' 표시 ⑤ 공유 카드 생성 시 `shareCard`·`copyRules.shareCard` 준수 ⑥ player.variant 분석·로그 전송 안 함. 상세 `design/gender-design.md` §8.
- **검사기(§10 T-152)**: 동료 집합 여성 비율 범위, 동기 회전, `fixed_npcs` 사용 금지, variant 전송 금지, 시설 안 `renderCone` false·`insideCue` ≥ 0.4초, 샤워 칸 표시, `artRules`, 말걸기 취소 NPC 문 접근 금지, '몰래'류 + 시설 단어 금지 조합(문자열 전체 + 시설 미션 칩 = 미션 이름 × 붙을 수 있는 변형 라벨), 공유 카드 성별 변수·화장실 트리거 금지.
- **PM 결정 반영(D-098~D-100, 같은 T-152)**
  - 값 수정: `relocate.bank_stall.spot` restroom_stall → `storage_corner_use`, `rewardMul` 1.0 → 1.1, `params.stallIsSafeZone` false, `targetFacility` 키 삭제(시설 미션이 아님). `modifierTemplates[relocate].appliesTo.bank` 같은 값. `genderModifiers[facility.cleaning].missions` ["restroom", "bank"] → ["restroom"].
  - 문구 4건: `int.director_restroom.meet[0]` "어… 여기서 다 보네요~"(D-099), `int.director_restroom.away` "본부장님이 잠깐 자리를 비우셨어요. 복도가 비었어요!"(T-17), `mod.facility_cleaning.desc` "…다른 길로 갈지 골라요."(T-20), `day.2.title` "화장실은 소중하니까"(T-27).
  - 필드 추가: layout `mid_printer`·`bottom_storage`의 `spots.storage_corner_use`(타일 (1,3), use, target storage_corner). rules `casting.balance.fixedRoster`(`approved` 6자리, `newFixedMustBe` female). strings.ko `copyRules.facilityLines`(`keyPrefixes`, `forbidPlaceholders` ["{name}"]).
  - 검사기: 고정 명부(D-098), 시설 문구 `{name}` 금지(D-099), 시설 밖 미션 변형의 시설 목적지 금지(D-100).
  - 개발 영향: 코드 변경 없음(`spotOk`가 창고 모듈이 없는 날 이 변형을 거름). 단 변형 후보가 바뀌어 생성 날의 변형 추첨 결과가 달라질 수 있음 → QA 기대값 재생성 필요.

### T-171 상세 (v2 유지)

D-131(조작 사양 Q1~Q9 승인), 개발 T-164 데이터 요청, D-130 회의 검토. 원칙: **추가만**, 탭 이동 필드·문구는 `inputScheme: 'dpad'`일 때 무시하고 v3 정리(D-060) 때 삭제합니다.

- **rules.json**: `input.inputScheme` 'dpad'(새), `input.dpad`(14필드)·`input.action`(5)·`input.chips`(5)·`input.layout`(3) §12-1 값 그대로, 주석 `input._t171Note`(무시하는 기존 필드 목록). `movement.manualPlayer` true(새). `visualCues.tapDestination.visual` fx/dest → fx/guide_step(값 수정, 코드가 이 값을 읽지 않아 지금 동작 변화 없음).
- **maps.json `camera`**: `lookAheadTiles` 1.5·`lookAheadAfterSec` 0.3·`lookAheadLerpPerFrame` 0.06(새), `visibleAboveTiles` 11 → 9.5(값 수정). ⚠ 이 값은 지금 코드(buildDay → camera)가 바로 읽으므로 조작대가 아직 없는 빌드에서도 초점이 위로 1.5칸 덜 보입니다. 개발 T-170 조작대와 같은 커밋에 들어가는 값이라 함께 둡니다.
- **events.json**: 미션 5종 `startBy`(새, restroom만 'auto_on_stop'), `restroom.params.padExits` true(새). `leave`는 startBy 없음(시각으로 시작, 가방·게이트는 `rules.input.action.autoStartOnStop`) — §12-3 초안의 '미션마다'를 퇴근 제외로 해석. **missions.json**: v3 미션 6종 `startBy` 'action'.
- **npcs.json**: `accomplice.offer.trigger` { coffee 'leave_seat', snack 'start_activity', forced 'unlock' }(새). `acceptInput` 'tap_bubble'은 그대로(버튼 수락은 우선순위 6 규칙).
- **ranks.json `budgetModel`**: `manualPathEfficiency` **1.0**·`actionStartSec` **0.0**(새, 현재 동작 유지 값). 예정값 0.85·0.3과 함께 바꿀 값 목록은 `_t171Note`. `missionExpectedSec`·`leaveBaseSec`·`days[1·2].dayPhaseSec`·`parcel.timeLimitSec`은 그대로(Q7 B, QA T-168 실측 뒤).
- **days.json**: 1일차 `tutorialIds` [tut_pad_move, tut_pad_release, tut_tell, tut_work, tut_sit, tut_coffee, tut_use, tut_leave, tut_gate, tut_hand_setting], `boss_look_when.hintKey` → `tutorial.tut_pad_release`. 2일차 `tut_guide` 추가.
- **strings.ko.json**: `control-dpad.md` §10 새 키 31개, 문구 수정 10개. 폐지 5개(`tutorial.tut_tap_move`·`hud.tap_move_hint`·`hud.tap_stop_hint`·`hud.resume_hint`·`hud.unreachable`)는 문자열을 남기고 `copyRules.deprecatedKeys`(새)에 목록만. `copyRules.actionLabels`(새, `action.` 3자 이하).
- **bosses.json**: `team_lead.hierarchy.greetHoldMaxSec` 3.0(새, D-124, 코드 기본값과 같음).
- **layout.json**(v3): `leadRoaming.returnTell` { sec 1.0, lineKey `tour.tl.return` }(새, sec는 지금 코드 기본값 = standTell.sec와 같음), `validators.list[V09_lead_watch].tourOneWayTiles` [6, 22](새, 코드 고정값과 같음), `team_front.spots.tour_desk_memo.memoDesk` [4,8] → [4,7](의자 → 책상), `destinations[desk_memo].pose` 'teamlead/wait_side'(새, 스팟 facing으로 _left·_right를 찾음, down은 idle), `destinations[printer].poseByFacing`(새, 🔧 개발 반영 필요). **missions.json** `stringsKo.tour.tl.return` '자, 그럼… 슬슬 들어가 볼까'.
- **회의(D-130)**: `meeting.waitSecRange` 6~8초는 **유지**(중간 저장 커밋 96dea5f에 들어간 4~5초는 되돌림). 근거는 아래 측정, 결정은 PM 질문.
  - 측정(기획 T-171, 6~200일, 앉아만 있는 봇, 작업 트리 코드): 대기 6~8 → 근무 INT-08 흡수 27회 / 4~5 → 27회 / 3~4 → 30회. 사원·대리 회의 날 5일 중 흡수 0~2회. 계획 대비 목적지 도착 95.6~96.6%(전부 ≥ 90%).
  - 원인: 회의 회차 자리 비움의 대부분이 회의실까지 걷기(편도 약 20~29칸)라 대기를 줄여도 회차당 약 2~4초만 줄어듭니다. 사원 날(근무 50초) 회의 회차는 시간 맞춤을 끄면 36.9~42.6초라, 회의 1회 + 일반 1회가 들어갈 수 없고 일반 2회 안(안 B)이 이깁니다.
  - 규칙 변형 측정(스크래치 사본 코드, 회의 회차를 2회차 몫으로 침 + 대기 3~4): 흡수 27 → 37회, 사원·대리 1·2회. 대신 그날 팀장 자리 비움이 33~37초로 길어져 직급 `awayMaxSec`(사원 22 / 과장 15초) 취지와 충돌합니다.
- **검사기**: §12-6 항목 + `startBy` 값·auto_on_stop은 안전 구역 미션만·`heldResumeAfterTalkSec` = `postTalkHoldSec`·`returnTell.sec` ≥ 전조 최소·`tourOneWayTiles` 형식·`greetHoldMaxSec` 0~5초·폐지 키 hintKey/tutorialIds 참조 금지.

## 12. T-167 방향 패드 조작 필드 (T-171 반영, schemaVersion 2 유지)

- 상태: **반영됨(T-171, 2026-11-26, D-131 Q1 A)**. 규칙과 근거는 `design/control-dpad.md`. 밸런스 값(§12-4)은 필드만 넣고 현재 동작 값으로 두었습니다(Q7 B). 실제 반영 내용과 §12 초안과 다른 점은 §11 'T-171 상세'.
- 원칙: **필드 추가만** 합니다. 탭 이동 필드는 지우지 않고 `inputScheme: "dpad"`일 때 무시하며, v3 정리(D-060) 때 일괄 삭제합니다.

### 12-1. rules.json

```ts
input: {
  inputScheme: 'tap_to_move' | 'dpad';            // 새 값 'dpad'. 기본은 반영 때 'dpad'
  dpad: {
    directions: 4;                                // 4 고정(8·아날로그 미지원)
    deadZonePx: 6;                                // 논리 px, 패드 중심 반경
    axisHysteresisDeg: 10;                        // 45° 경계 ±10°
    pointerCapture: true;                         // 패드에서 시작한 터치는 뗄 때까지 패드 입력
    firstTileCommit: true;                        // M2: 첫 칸은 끝까지
    releaseSnap: 'nearest_center';                // M3
    releaseSnapMaxSec: 0.15;                      // = disguise settle. 붙는 속도 = max(speed, 거리 ÷ 이 값)
    turnAssistAheadTiles: 1;                      // M5 (b)
    bumpCountsAsStill: true;                      // M6
    playerPassesThreatNpc: false;                 // M7
    stopOnPointerCancel: true;                    // M10 (pointercancel·visibilitychange·blur)
    heldResumeAfterTalkSec: 0.5;                  // §3-1, postTalkHoldSec와 같은 값
    freezeStartHoldSec: 0.3;                      // §3-4 얼음 중 출발에 필요한 누름 시간
    lockedDuringActivity: true;                   // §4-4 (화장실은 events.restroom.params.padExits)
  };
  action: {
    playfieldTapCountsIn: ('qte' | 'talk' | 'activity' | 'gate' | 'pack')[];  // §4-1 ③
    useSpotAssistTiles: 1;                        // §4-3 사용 칸 보정(맨해튼)
    autoStartOnStop: ('seat' | 'restroom_stall' | 'gate')[];  // §4-3
    mapTapHintDays: [1, 3]; mapTapHintMaxPerDay: 2;
  };
  chips: {
    tapAction: 'guide';                           // §4-5
    startIfAtStartSpot: true;
    guideTrailTiles: 5; guideSec: 8;
    leaveGuideAutoUntilDay: 5;
  };
  layout: {
    deckHeightPx: 72;                             // config/display.ts HUD_BOTTOM_PX 대체(표시값이라 코드 상수여도 됨)
    defaultHand: 'right'; handSetting: true;      // Storage 저장
  };
}
```

`movement` 추가: `manualPlayer: true`(true면 `tapNonWalkable`·`tapInteractable`·`rerouteMaxExtraTiles`·`rerouteRecheckSec`·`resumeAfterTalk`·`showPathPreviewSec`를 플레이어에게 쓰지 않음. NPC용 `blockedWaitSec`·`npcPassThroughPlayerAfterSec`는 그대로)

`dpad` 모드에서 무시하는 기존 필드: `tapSnapRadius`, `input.tapWhileMoving`·`tapWhileStopped`·`tapOnSelfWhileStopped`·`hudTapDoesNotStop`. `tapMaxPressSec`·`inputGraceSec`·`resultInputGuardSec`는 그대로 씁니다.

`visualCues`: `sfx_tap` 짝을 `fx/dest`에서 `fx/guide_step`로 바꿉니다(값 수정).

### 12-2. maps.json `camera`

| 필드 | 값 | 비고 |
|---|---|---|
| `visibleAboveTiles` | 11 → **9.5** | 값 수정. 조작대 4.5칸 가림 기준 위 8 / 아래 6칸 |
| `lookAheadTiles` | **1.5** (새) | 세로 진행 방향 선행 |
| `lookAheadAfterSec` | **0.3** (새) | 세로로 이만큼 걸은 뒤부터 |
| `lookAheadLerpPerFrame` | **0.06** (새) | 1/60초 기준 |

### 12-3. events.json / missions.json

- 미션마다 `startBy: 'action' | 'auto_on_stop'`(새). 기본 `'action'`. `restroom`만 `'auto_on_stop'`. 자리 미션(`startsAt: chip_tap_at_seat`)은 앉은 상태에서 `'action'` 또는 칩.
- `events.restroom.params.padExits: true`(새): 행동 중 패드 아무 방향 = 나가기 + 걷기.
- `npcs.accomplice.offer.trigger`(새): `{ coffee: 'leave_seat', snack: 'start_activity', forced: 'unlock' }`.

### 12-4. ranks.json `budgetModel` (밸런스, QA 측정 후 값 확정)

| 필드 | 값 | 비고 |
|---|---|---|
| `manualPathEfficiency` | **0.85** (새) | 패드 봇·실기기 η로 교체 |
| `actionStartSec` | **0.3** (새) | 버튼으로 시작하는 미션만 |
| `missionExpectedSec` | 커피 14.5 / 화장실 19.5 / 낮잠 15.5 / 쇼핑 10 / 간식 7.5 | 값 수정 예정 |
| `leaveBaseSec` | 16.3 → 18.2 | 값 수정 예정 |

함께 바꿀 값(예정): `days[1].dayPhaseSec` 34→37, `days[2].dayPhaseSec` 44→48(`expectedDurationSec` 재계산), `missions.parcel.timeLimitSec` 36→40, `layout.validators.V03_distance.restroomTimeByDistance` 식의 분모에 η.

### 12-5. days.json / strings.ko.json

- `days[1].tutorialIds`: `tut_tap_move` → `tut_pad_move`, `tut_stop_disguise` → `tut_pad_release`, `tut_use`·`tut_sit`·`tut_hand_setting` 추가. 1일차 `boss_look_when.hintKey` → `tutorial.tut_pad_release`. `days[2].tutorialIds`에 `tut_guide`.
- strings: 새 키 31개, 문구 수정 10개, 폐지 5개(`control-dpad.md` §10). `action.*` 라벨은 3자 이하로 검사합니다.

### 12-6. 검사기 추가 예정 (`validate_data.py`)

`releaseSnapMaxSec` ≤ `disguiseSettleSec`, `firstTileCommit`일 때 1칸 이동 시간(1 ÷ 속도) < 전조 최소 0.4초, `freezeStartHoldSec` ≥ 0.2, `action.*` 문구 길이 ≤ 3자, `guideTrailTiles` ≥ 1, 폐지 키가 어떤 `hintKey`·`tutorialIds`에서도 참조되지 않음.

---

## 13. v4 신규 기능 필드 (T-173 초안 → **T-177 반영**, schemaVersion 2 유지)

> 상태: **반영 완료, 기능 플래그는 모두 꺼짐.** QA T-168 측정을 흔들지 않도록 새 기능은 `enabled: false`이고, 꺼져 있거나 아이템을 장착하지 않으면 판 동작은 이전과 같습니다. 기존 키 이름·계층·값 변경은 `ads.iap.remove_ads.removes`(값 추가)와 `strings.result.star3`(문구 수정) 두 건뿐입니다. 규칙 정본은 `design/features-v4.md`. 결정: D-140·D-141·D-143~D-146.

| 플래그 | 위치 | 꺼져 있을 때 |
|---|---|---|
| 아이템 | `items.enabled` | 출근 준비 아이템 칸·광고 자리 `item_grant`·`night_snack`·상점 없음. 미션 `itemBoost`는 장착 시에만 적용되므로 무효 |
| 스테이지 | `days.stages.enabled` | 출근부·HUD 일차 표시 없음(타이틀 '{n}일차 출근' 그대로) |
| 랭킹 | `rules.leaderboard.enabled` | 지금 경로(판마다 점수 제출, 이어간 판 제외 `rules.continueAd.submitScoreToLeaderboard: false`) 그대로 |
| 회사 이름 | `rules.companyName.enabled` | 입사 축하 화면·`{company}` 문구 없음 |
| 동료 | `rules.helper.enabled` | 링크 읽기·동료 칸·판 중 등장 없음 |
| 결제 | `items.iap.featureFlag`·`ads.iap.remove_ads.featureFlag` | 사업자 확정 전까지 꺼 둠(D-028) |

### 13-1. days.json `stages`

```ts
stages: {
  enabled: false;
  careerTotalDays: 64;            // 검사기: = max(ranks[*].dayRange[1]) (D-146 Q1)
  endlessFromDay: 65;             // 검사기: = dayRange[1] == null 인 직급의 시작일, 직급 구간 연속
  successMinStars: 2;             // 검사기: = rules.stars.leaveSuccess
  selectUnlockAfterDay: 2;
  promotionRecheckOnReplay: true;
  endlessPageSize: 15;
  hudFormat: 'n_over_total';
  endlessIcon: 'ui_endless';
  regressionMaxDay: 400;          // D-146, 검사기 ≥ 400
}
```

### 13-2. items.json (새 테이블, schemaVersion 2)

```ts
interface ItemsTable {
  schemaVersion: 2;
  enabled: false; featureFlag: 'items';
  limits: {
    unlockDay: 6;                  // 검사기: = 사원 첫날
    dailyUseCap: null;             // D-144 하루 사용 한도 없음(검사기: null)
    perGamePerType: 1;             // D-144 판당 종류별 1개(검사기: 1)
    inventoryMaxPerType: 30;       // 1~99
    adGrantPerTypePerDay: 3;       // D-141, = ads item_grant.perTypePerDay
    starterGiftOnce: { day: 6; each: 1; messageKey: 'item.starter_gift' };   // D-146 Q12
    rememberLastLoadout: true; consumeAt: 'intro_start'; dayBoundary: 'local_midnight';
  };
  items: {
    id: 'mission_boost' | 'move_boost' | 'cloak';
    nameKey; descKey; iconSprite; iconSpriteLarge; buttonHintKey?;
    use: 'equip_prep_consume_on_start' | 'equip_prep_activate_in_play';     // D-146 Q4
    effect:
      | { type: 'mission_progress_mul'; mul: 1.5 }                          // 검사기 1.3~1.75
      | { type: 'player_speed_mul'; mul: 1.25; animSpeedMul: 1.25; dustFx } // 검사기 1.1~1.3, 1칸 < 0.4초
      | { type: 'suppress_talk'; durationSec: 15;                           // 검사기 8~20
          consumeTriggerCount; suppressCategories; suppressActorTalk; cancelPendingTell;
          dodgeLineKey; onToastKey; endToastKey; unusedReturnKey;
          gazeMultiplier: 1.0;                                              // D-146 Q3, 검사기 = 1.0
          blockedDuring; endWarnSec: 2.0; endBlinkHz: 2; returnIfUnused: true; sfxOn; sfxEnd };
  }[];
  iap: { featureFlag: 'iap_items'; enabledUntilBusinessApproved: false;
         products: { sku: 'item_mission_boost_3'|'item_move_boost_3'|'item_cloak_3'; type: 'consumable';
                     grants: { [itemId]: 3 }; priceKrw: 1100; nameKey }[];    // D-145 종류별 낱개(검사기: 종류 1개)
         noticeKeys: string[]; grantedOrderIdsKeep: 50 };
}
```
- 확률·무작위 필드(`chance`·`prob`·`random`·`weight`) 금지(검사기).

### 13-3. events.json / missions.json `itemBoost` (미션별, 없으면 효과 없음)

```ts
itemBoost?: { param: string; op: 'mul' | 'div' | 'ceilDiv'; belowBandOnly?: true }[];
```
- 반영: coffee·window(`pourRatePerSec` mul, 띠 아래만), restroom(`insideRestSec` div), nap(`fatigueRecoverPerSec` mul), shopping·bank(`cartFillPerSec` mul), snack·chat(`bitesRequired` ceilDiv), parcel(`pickupSec` div), print(`secPerPage` div), cafe(`orderSec` div). leave 없음.
- 배율은 `items.mission_boost.effect.mul` 하나만 씁니다. 직급 덮어쓰기(rankScaling) 뒤 값에 적용합니다.
- 검사기: `param`은 그 미션 `params`의 숫자 필드, 판정 창 필드(`targetBand`·`perfectWindowSec`·`pickupWindowSec`·`pickupTellSec`·`checkoutHoldSec`·`minIntervalSec`·`maxPressSec`·`overflowAt`·`insideBonusMaxSec`) 금지, 퇴근 금지, 없는 미션은 WARN.

### 13-4. rules.json 새 블록

```ts
leaderboard: {
  enabled: false;
  metric: 'career_best_slack_sum';     // D-146 Q2
  excludeContinued: false;             // D-140 (초안 true에서 변경)
  includeItemGames: true; includeHelperGames: true;
  submitOnlyWhenIncreased: true; retryUnsubmittedOnNextResult: true;
  supersedes: ['continueAd.submitScoreToLeaderboard'];   // 켜지면 옛 필드 대체
  noticeKey: 'lb.include_note'; ruleNoteKey; careerUpKey; careerSameKey; continueNoteKey: 'continue.ranked_note';
};
companyName: {
  enabled: false; minLen: 1; maxLen: 8; charset: 'ksx1001_hangul+ascii_alnum+space';
  collapseSpaces: true; trim: true; defaultKey: 'company.default';
  suggestKeys: ['company.suggest_1','company.suggest_2','company.suggest_3'];   // 초안 suggestKey(배열 문자열) → 키 3개
  askAt: 'after_day1_result';          // D-146 Q10
  storagePath: 'mt.profile.v1.companyName';   // *Key 접미사는 문자열 키 검사 대상이라 storagePath
  neverExport: ['share','leaderboard','eventLog','invite_link'];
  forbidInFacilityLines: true; allowedParticlesAfter: ['에','의','도','에서','까지','만','부터'];
};
helper: {                                // D-143·D-146 Q11 확정
  enabled: false; unlockDay: 6; perGameMax: 1; perRealDayMax: 2; dayBoundary: 'local_midnight'; consumable: false;
  appearAtRatio: [0.35, 0.6]; rngStream: 'helper'; rngSeedFormat: 'day-{day}-helper';   // generator.rngStreams는 그대로
  arriveTellSec: 1.5; arriveKey;         // 검사기 ≥ 0.4
  effects: { do_mission: { pick; slackPointsMul: 0.5; doneKey; labelKey };
             distract_lead: { durationSec: 8; treatAs: 'team_lead_phone_opportunity'; lineKey; endKey; labelKey } };
  blockedDays: ['ceo_visit']; blockedDuring: ['leave_phase'];
  lanyard: 'lanyard_yellow';            // 아트 확정 시 값만 변경
  countsTowardScreenCap: true; rankingIncluded: true;
  invite: { queryParam: 'inv'; payloadFormat: '{version}.{look}.{nick}'; version: 1; deepLinkPath;
            parse: { unknownVersion|nonInteger|outOfRange|extraFields: 'ignore_link' };
            receivedMax: 5; dedupeBy: ['look','nick']; whenFull: 'drop_oldest';
            ignoreOwnLink: true; ownCodesKeep: 10; senderMustPickLook: true; defaultNick: 1;
            entryPoints: ['title_menu','result_button','settings']; autoPrompt: false;
            shareTextKey: 'invite.share_text'; storagePath: 'mt.helpers.v1' };
  looks: { id: 1..6; variant: 'f'|'m'; spriteKey: 'helper_f'|'helper_m'; outfit: 'outfit_a'|'outfit_b'|'outfit_c' }[];
  nicknameKeys: ['helper.nick.01', … 'helper.nick.20'];
};
```
- 검사기: 확률 필드·보상 필드 금지, 모습 id 1부터 연속·남녀 같은 수와 옷 구성, spriteKey가 anims.json에 없으면 꺼져 있을 땐 WARN·켜져 있으면 오류, 별명 8자·글꼴 글자·금지 단어·성+직함·중복, 공유 문구 보상 약속 금지, 링크 화이트리스트(parse 전부 ignore_link).

### 13-5. ads.json 변경 (schemaVersion 2 유지, 키 교체 없음)

| 위치 | 변경 | 종류 |
|---|---|---|
| `rewarded.placements` | `item_grant`(screen `prep`, **maxPerDay 9 = perTypePerDay 3 × 3종**(D-141), effect `grant_chosen_item_1`, `buttonOnlyNoPopup`, onNotEarned `keep_button_reenabled`, onAdUnavailable `hide_button`, `featureFlag: 'items'`) | 추가 |
| `rewarded.placements` | `night_snack`(screen `result_overtime`, maxPerDay 1, `pickTitleKey`, `hidesPlacements: ['salary_double']`, 위와 같은 처리) | 추가 |
| `rewarded.placements[continue]` | `freeWhenEntitled: 'remove_ads'`, `freeLabelKey`, `freeDescKey`, `freeLeaderboardNoteKey: 'continue.ranked_note'`. `submitScoreToLeaderboard: false`는 지금 경로용으로 유지(§13-4 leaderboard가 대체) | 추가 |
| `rewarded.placements[salary_double]` | `hiddenOnScreens: ['result_overtime_when_night_snack']` | 추가 |
| `iap.remove_ads.removes` | `['interstitial']` → `['interstitial', 'continue_ad']` (D-138). 기존 값 포함이라 `includes('interstitial')` 판정은 그대로 | **값 추가** |
| `iap.remove_ads.keepsRewarded` | **`true` 그대로 유지**, 새 키 `keepsRewardedPlacements: ['ceo_pass','salary_double','item_grant','night_snack']` 추가(초안의 '키 교체'는 철회, 개발 충돌 최소) | 추가 |
| `iap.remove_ads.priceKrw` | 2900 유지(D-145). `nameKey`·`descKey` 추가 | 추가 |

- 검사기(광고 상한): 보상형 전체 ≤ 12·전면 ≤ 5(D-031), 자리별 상한 ≤ 전체, `item_grant` = 종류별 × 종류 수, 야식 1·월급 2배 숨김, **아이템 받기 + 야식 + 이어하기 ≤ 전체 − 1**(지금 11 ≤ 11, CEO 패스 자리 보장), 광고 제거 범위·가격, 남는 보상형 목록 = continue를 뺀 모든 자리.

### 13-6. strings.ko.json
- 151키 추가: `stage.` `hud.day_counter` `result.`(4) `company.` `prep.header_company` `promo.title_company` `item.` `ad.`(5) `night.` `continue.` `shop.` `lb.` `helper.`(별명 20 포함) `invite.`.
- `result.star3` "의심 30% 미만 유지" → **"의심 15% 미만 유지"**(규칙 `star3PeakBelow` 0.15).
- `copyRules` 새 블록
  - `supersededKeys`: `ad.continue_leaderboard_note` → `continue.ranked_note`, `result.leaderboard_skipped_continue` → 표시 안 함. `activeWhen: rules.leaderboard.enabled`(그 전에는 옛 문구가 지금 코드 동작과 맞음). 옛 키 삭제는 v3 정리 때.
  - `variableParticles`: `{company}`·`{helper}`·`{item}` 뒤 받침 무관 조사만(검사기 오류).
  - `helperNicknames`: 별명 8자·금지 단어.
- 검사기: '랭킹에 안 올라감' 류 문구 금지(supersededKeys 제외, D-140), 시설 문구에 `{company}` 금지, `shop.*`에 원화 숫자 금지·`{price}` 사용, `item.cloak.button_hint` ≤ 3자.
- **T-180(D-148, `compliance/copy-review-v4.md` §6 반영)**
  - 문구 수정: `shop.withdrawal_note`(본안)·`shop.device_only_note`·`shop.consume_note`·`shop.purchase_failed`·`shop.remove_ads_desc`(하루 1번)·`shop.restore`·`shop.restore_done`·`invite.share_text`·`lb.include_note`(동료 포함).
  - 문구 추가 8개: `shop.refund_contact`·`shop.remove_ads_withdrawal_note`(7일 취소·취소 시 광고 복귀, 결제 켜기 전 오너 확정)·`shop.trial_note`·`shop.minor_note`·`shop.purchase_canceled`·`shop.restore_none`·`shop.restore_failed`·`shop.restore_scope_note`.
  - 효과 수치 자리표시자: `item.mission_boost.desc` `{mult}`, `item.cloak.desc` `{sec}`, `helper.effect_distract` `{sec}`, `shop.inventory_full` `{max}`, `ad.item_grant` `{max}`. 대응 데이터 경로는 `copyRules.dataPlaceholders`(숫자는 끝의 0을 지운 10진수). 검사기: 자리표시자 존재·데이터 값 숫자·같은 값 직접 쓰기 금지, 아이템·동료 효과 수치('1.5배'·'15초'·'8초') 하드코딩 금지.
  - `ad.item_grant` "광고 보고 {item} 받기 (오늘 남은 횟수 {left}/{max})": `{left}` = 그 종류 오늘 남은 횟수(본 횟수 아님), `ads` item_grant `labelVars`.
  - `copyRules.shareText`: 공유 문구 금지어(지급·보상·선물·공짜·무료·포인트·아이템·혜택·경품·받아).
  - 옛 문구 `ad.continue_leaderboard_note`·`result.leaderboard_skipped_continue`가 `supersededKeys`에 있는지 검사(정반대 문구 동시 표시 방지).
  - 상점 고지 키: `items.iap.noticeKeys` 6개(결제 전 같은 화면), `ads.iap.remove_ads.withdrawalNoteKey`·`refundContactKey`·`restoreKeys`.

### 13-7. Storage (개발 소유, 참고)
`mt.progress.v2`·`mt.profile.v1`·`mt.inventory.v1`(하루 사용 수 없음, 광고 받기 종류별 카운터)·`mt.helpers.v1`·`mt.entitlements.v1` 구조는 features-v4 §11에 있습니다.

## 14. T-183 QA T-168 반영 (schemaVersion 2 유지, 2026-12-01)

모든 수치는 '맵 중립'입니다. 생성기 버전 태그 해시 입력(`layout.modules·legendAdd·wildcards·seam·assembly·repair·complexityByRank·validators·missionRefOneWayTiles·grid`)과 `budgetModel.missionExpectedSec`·`leaveBaseSec`·미션 `expectedDurationSec`은 건드리지 않았습니다. 데이터만 바꿨을 때 맵 해시는 `qa/t168-map-hashes.json`과 같습니다(3~200일 0일 변경, T-168 스냅샷 코드). 다만 ②의 판정식 교체를 현재 코드(T-182)에 적용하면 135·171일 두 날의 `on` 해시가 바뀝니다(보고서 참조).

### 14-1. 값 변경
| 위치 | 이전 → 이후 | 근거 |
|---|---|---|
| `days.authoredDays[2].dayPhaseSec` / `expectedDurationSec` | 44 → 50 / 67.3 → 73.3 | D-153, 2일 ★2+ 2.5 → 80%(QA C안) |
| `missions.missionPool.new` 택배·수다·카페·창가 `timeLimitSec` | 36→40, 22→26, 26→30, 24→26 | D-153 |
| `missions.missionPool.new` 공과금 `timeLimitSec` | 20 → 24 | 공과금 별도 조정(§14-3) |
| `missions.modifiers` `avoid.team_lead`·`avoid.snitch` | `appliesToTags: ["away"]` 추가 | 자리 미션에서 피할 수 없는 판정 제거(§14-3) |
| `npcs.security_guard.sim.talk` | radius 1.1→1.5, noticeRadius 2.0→1.7, catchRadius 1.6→2.0 | 무반응 성립 ≥ 75% |
| `rules.day.overtimeAt` / `events.leave.timeLimitSec` | "18:18" → "18:20" / 30 → 32 | T-186(D-156), 차장 퇴근 초과 차 7.5 → 2.0%p |
| `npcs.snitch.casting` | fixed m → rotate(relation_block2) | D-152(공범은 G8 상한 때문에 보류, 주석 `_t183Note`) |
| `rules.characters.casting.rotation.hash.firstDaySameIf` | `hash % 2 == 0` → `fmix32(hash) % 2 == 0`, `fmix32` 식 필드 추가, testVectors `firstSame` 갱신(director false·restroom_side true·buddy false) | D-155(T-182) |

### 14-2. 새 필드
| 위치 | 타입 | 의미 |
|---|---|---|
| `rules.offscreenWarning.belowApproachExtraTiles` | number(칸) = 2 | D-151: 화면 아래에서 다가오는 인물의 'approaching' 화살표를 콘 사거리 + 이 칸 수부터 표시 |
| `rules.offscreenWarning.belowApproachLanyards` | string[] = ["boss"] | 위 규칙을 적용할 사원증 줄 색(역할). boss = 팀장·선배·본부장·대표님 |
| `layout.genderFacilities.restroomTimeParity` | `{enabled, secPerExtraTile, rule}` | 화장실 a/b 거리 보정 기준 = min(17, 내 쪽 편도, 다른 쪽 편도). `V03_distance.restroomTimeByDistance`를 대체. validators 밖이라 버전 태그 불변. 🔧 개발 연동 필요 |
| `strings` `event.restroom.left_early` | 문구 | D-155: 휴식 전 화장실 이탈(취소) 토스트 |

### 14-3. 공과금 원인 분석 요약
- QA 16~60일 위장 봇 437회: avoid 날(121회) 성공 6.6%, 변형 없는 날(295회) 77.6%. 노이즈 없는 봇도 avoid 날 15% → η와 무관한 **판정 문제**.
- avoid를 빼면 시간 초과가 15 → 28%로 드러남 → **시간 문제**도 있음(순수 진행 9.6초 + 자리 옆 시선 때문에 멈추는 시간).
- 조치 뒤(같은 시드 16~60일 × 10): 위장 봇 62.2 → 81.6%, 노이즈 없는 봇 61.4 → 86.5%.

### 14-4. 검사기(`validate_data.py`)
- `cast_relation`과 testVectors 검사가 `fmix32(fnv1a32(seed)) % 2 == 0`을 씀(개발 `gender.ts` `fmix32`와 같은 식).

## 15. T-188 QA T-184 반영 (schemaVersion 2 유지, 2026-12-02)

모두 맵 중립입니다. 최종 데이터로 3~200일 맵 해시를 `qa/t184-map-hashes.json`과 대조했고 변경 0일입니다(T-184 스냅샷 코드와 현재 코드 340d501 모두).

### 15-1. 새 키
| 위치 | 값 | 읽는 쪽 | 의미 |
|---|---|---|---|
| `interrupts[INT-11].trigger.skipIfGatePassedAtOrAfter` | "18:18" | 개발 T-187(준비됨) | 게이트를 이 시각 이후에 통과한 판에는 엘리베이터 대표님 생략(합격선 1). 확률 판정은 그대로 하고 결과만 무시 권장 |
| `rules.offscreenWarning.aboveApproachExtraTiles` / `aboveApproachLanyards` | 2 / ["boss"] | 개발 T-187 | D-158 위쪽 접근 화살표(없으면 below 값). 대칭 의도 명시 |
| `missions.missionPool.new[parcel].oneWayCapTiles` | 33 | 🔧 개발 연동 필요 | 택배 교체 상한. `V03_distance.parcelOneWayCapTiles`(38)보다 우선. validators 밖이라 버전 태그 불변 |

### 15-2. 값 변경
| 위치 | 이전 → 이후 | 근거 |
|---|---|---|
| `rules.suspicion.star3PeakBelow` · `strings.result.star3` | 0.15 → 0.20 · "의심 20% 미만 유지" | 사원 ★3 17.1 → 22.5%(T-184 원자료 재판정) |
| `interrupts[INT-04].effect.leaveBlockSec` | 7.0 → 6.8 | 합격선 9(지연형 1건당 ≤ 2.5초) |
| `missions.missionPool.new[bank].timeLimitSec` | 24 → 25 | 공과금 80~90% |
| `missions.missionPool.new[parcel].timeLimitSec` | 40 → 44 | 시간 초과 감소(16~60일 63.9 → 67.2%) |
| `missions.modifiers[avoid.team_lead·avoid.snitch].missions` | 새 목록(커피·화장실 피신·낮잠·택배·출력·창가) | 수다·카페 제외(판정 실패 50~73% → 0) |
| `items[cloak].effect.durationSec` | 15 → 20 | 망토 효과(검사기 상한 20) |

### 15-3. 바꾸지 않은 것
- 경비 말걸기 반경: 14~60일 무반응 실패의 76%가 'disguised'(봇이 서 있는 상태)라 반경을 키워도 같음(catch 2.4, radius 1.7/catch 2.4/notice 1.9 실험 모두 66~69%).
- INT-06 `leaveTalkDurationSec` 2.0 → 1.8: 실험에서 지연 변화 0.
- 이어폰·운동화 배율: ★2+ 순효과가 잡음 안(features-v4 §4-8 T-188 항목).

## 16. T-191 QA T-189 반영 (schemaVersion 2 유지, 2026-12-02)

맵 해시: 3~200일 `qa/t184-map-hashes.json` 대비 변경 0일(현재 코드 e5d8268·T-184 스냅샷 코드).

| 위치 | 변경 | 근거 |
|---|---|---|
| `rules.offscreenWarning.belowApproachExtraTiles` | 2 → 3(위쪽 `aboveApproachExtraTiles` 2 유지) | D-163 ①, 아래 접근 선행 미달 21건 |
| `interrupts[INT-04].effect.leaveSkipIfNoBypass` | 새 키 `true` | 🔧 개발: 층 생성 뒤 콘텐츠 조립에서 stop_gossip 2칸을 막고 자리→게이트 경로를 재서 없으면 그날 퇴근 INT-04 생략. 일 계획에서 빼면 맵이 바뀌므로 금지 |
| `interrupts[INT-04].effect.leaveBypassMaxExtraTiles` | 새 키 `6` | 우회가 최단 + 6칸보다 길면 '우회 없음'으로 봄. 현재 우회 날 최대 +6이라 기존 날은 안 빠짐 |
| `missions.missionPool.new[parcel].timeLimitSec` | 44 → 40 | D-163 ④, 교체 상한 33 뒤 96.9% |
| 문서: `gender-design.md` G2 | same 70% 절대 기준 폐지, 차이 ≤ 8%p만 | D-163 ⑤ |
| 문서: `features-v4.md` I-1 | 시간 이득 기준(이어폰 −15%, 운동화 −7%, 망토 −75%) | D-161·D-163 ⑥ |

## 17. T-198 재미 1차 (schemaVersion 2 유지, 2026-12-03)

규칙·근거: `design/fun-1st.md`. 로더: `src/content/funRules.ts`(`fun.json`을 먼저, 없으면 `rules.fun`; 검사기는 둘이 함께 있으면 오류). 블록이 없거나 `enabled: false`면 그 기능은 꺼지고 지금까지와 같은 판입니다. 모든 블록에 `enabled`(기본 true)·`fromDay`(기본 1)가 있습니다. 판 RNG를 쓰지 않습니다.

### 17-1. `fun.shrug` (F1 갸웃, 연출만)

| 키 | 타입 | 값 | 설명 |
|---|---|---|---|
| `maxPerActorPerDay` | int | 4 | **필수**. 상사별 하루 상한 (검사 1~6) |
| `maxPerDay` | int | 6 | 하루 전체 상한 (검사 ≤ 8) |
| `minSeenSec` | Sec | 0.3 | 버팀으로 칠 최소 시선 구간 (검사 0.2~1.0) |
| `cooldownSec` | Sec | 3.0 | 리액션 사이 간격 |
| `actors` | ActorId[] | 6종 | 대상. 없으면 시선 있는 모든 액터 |
| `bubbleSec` / `markSec` | Sec | 1.6 / 1.2 | 말풍선 / '?'·땀 표시 |
| `lineKeys` | {액터\|default: StringKey[]} | 액터별 4~5, default 2 | 시드 순환(같은 대사 연속 없음). 키마다 문자열 하나 |
| `sfx` | {액터\|default: 오디오 키} | `sfx_puzzled_*` | 없으면 별칭 규칙(fun.ts `shrugSfxCandidates`) |
| `iconFrame` / `sweatFrame` | 아트 키 | `fx/huh` / `fx/sweat/drop` | |

### 17-2. `fun.safe` (F2 세이프, 연출만)

| 키 | 값 | 설명 |
|---|---|---|
| `slowMoScale` / `slowMoSec` | 0.4 / 0.25 | **필수**. 표시 시간 배율·길이(실제 초). 판정 고정 스텝 불변 |
| `stampSec` / `stampFrame` | 0.9 / `ui/safe_stamp` | |
| `textKey` / `countTextKey` | `hud.safe` / `hud.safe_count`({n}) | |
| `sfx` / `vibrate` | `sfx_safe` / true | 진동은 설정을 따름 |

판정은 `rules.disguise.closeCallWindowSec`·`closeCallMaxPerDay`(점수 상한) 그대로. 검사기가 두 값 변경을 막음.

### 17-3. `fun.sneakLeave` (F3 슬쩍 퇴근, 규칙)

| 키 | 타입 | 값 | 설명 |
|---|---|---|---|
| `fromDay` | int | 3 | 검사 ≥ 3 |
| `minClock` | "HH:MM" | "16:30" | **필수**. 이 시각 이후 ~ `rules.day.leaveClockStart` 전 |
| `workQuotaRatio` | 0~ | 1.0 | 업무 ≥ 할당량 × 값 |
| `requireRequiredMissions` / `requireAtSeat` | bool | true / true | |
| `suspicionMulBeforeLeaveClock` | 배율 | 1.5 | 시계가 17:48 전인 퇴근 단계에서 이동·행동 상승률 배율(검사 1 초과 2 이하) |
| `clockMinPerSecBeforeLeaveClock` | 분/초 \| null | null | null = 퇴근 시계 속도 |
| `bonusPerMin` / `bonusBeforeClock` / `bonusMax` | 점 / "HH:MM" / 점 | 1 / "18:05" / 90 | **필수**(분당·상한). 엘리베이터 시각 기준. 기준 시각은 `rules.day.earlyLeaveBefore`와 같아야 함 |
| `labelKey` / `icon` | 키 | `action.sneak_leave` / `sneak_out` | 라벨 3자 이하 |
| `startToastKey` / `bonusToastKey` | 키 | `toast.sneak_start` / `toast.sneak_bonus` | |
| `caughtReactionKey` / `caughtTitleKey` | 키 | `react.sneak.caught` / `result.title_sneak_caught` | |
| `successSfx` | 오디오 키 | `sfx_clockout_slip` | 매니페스트 별칭 |

### 17-4. `fun.highlights` / `fun.titles` (F5)

```ts
type StatCond = { stat: string; gte?: number; lte?: number; eq?: number | string | boolean; in?: (number | string)[] };
highlights: { rules: { id: string; textKey: StringKey; priority: number; when: StatCond[]; nStat?: string }[]; fallbackKey: StringKey | null };
titles: { list: { id: string; nameKey: StringKey; descKey?: StringKey; priority: number; when: StatCond[] }[]; maxShown: number; badgeFrame: string };
```

- `stat` 이름은 `src/core/day/fun.ts` `statValue`와 같음: `spotted`·`endured`·`shrugs`·`closeCalls`·`talkDodged`·`talked`·`gateFails`·`missionsDone`·`missionsFailed`·`sneak`·`sneakBonus`·`enduredMax`·`spottedBy.<액터>`·`enduredBy.<액터>`·`missionDoneBy.<미션>`·`outcome`(leave·leave_short·overtime·caught)·`stars`·`peakSuspicionPct`·`clockMin`·`slackPoints`·`timeSec`·`eyeContact`·`day`.
- 검사기: 지원 stat만, 성공 규칙은 `stars ≥ 2`·실패 규칙은 `outcome` 조건 필수, 화장실 미션·아이템·광고·이어하기 조건 금지, 칭호 20종·이름 6자 이하, 하이라이트 26자 이하, 금칙어(비하·나이·성별·음주·'실력'·'랭킹'·포인트).

### 17-5. F4 (`bosses.json`)

| 위치 | 변경 | 근거 |
|---|---|---|
| `team_lead.rankScaling.staff.start/end."sim.gazeMultiplier"` | 새 키 1.15(기본 1.0) | 사원만 팀장 시선 배율 상승. 위장 0/초는 그대로 0. 맵 생성 입력 아님(1~30일 해시 불변). 검사기: staff만 허용, 1.0~1.25 |
| `team_lead.rankScaling._t198TensionNote` | 주석 | 런타임 무시(보간은 start/end만 읽음) |

### 17-6. 문구 (`strings.ko.json`, 101키 추가)

`shrug.<액터>.n`(28) · `hud.safe`·`hud.safe_count` · `action.sneak_leave`·`toast.sneak_start`·`toast.sneak_bonus`·`hint.sneak_ready`·`react.sneak.caught`·`result.title_sneak_caught`·`result.sneak_bonus` · `hl.*`(22) · `result.new_title`·`codex.titles` · `title.<id>.name/desc`(40)


## 18. T-206 재미 2차 (schemaVersion 2 유지, 2026-12-08)

D-175·D-176. 키는 개발 T-205(`src/content/funRules.ts`·`src/core/day/fun.ts`)가 정한 것을 그대로 씁니다(기획 변경 없음, **추가만**). 블록이 없으면 off.

| 블록 | 주요 값 | 근거 |
|---|---|---|
| `fun.combo` | fromDay 1, multipliers [1.0, 1.15, 1.3, 1.5], breakGain 0, breakWhen moving, breakOnMissionFail·breakOnTalked true, showFromStreak 2, sfx `sfx_stamp`(별칭), breakSfx null | 상한 ×1.5. 실측 점수 +2~5%, 결과·★ 불변 |
| `fun.backPass` | fromDay 3, radius 2.0칸, confirm 1.2초, behind 90°, requireMoving, 액터별 2·하루 3, 점수 선배 15·팀장 20·인사 25·본부장·대표 30·경비 15, sfx `sfx_pop` | 기획 예시(1.5칸·100°)는 하루 0.51회라 완화 → 1.05회(봇은 노리지 않음). `sfx_look_swish`(상사 돌아보기 전조)는 의미 혼동이라 쓰지 않음 |
| `fun.excuse` | fromDay 3, 하루 1, triggerRatio 1.0, phases day·leave, 4.5초, 보기 3, 정답 −0.3, 오답 caught, 상황 10·변명 13(정답용 10 + 농담 오답 3), sfx ask `sfx_hey`·ok `sfx_safe`·wrong `sfx_gasp` | D-176. 정답 −0.3(→0.7)은 이어하기 재개 0.6보다 덜 내림 |
| `fun.highlights` | `excuse_caught`(99)·`excuse_ok`(79)·`combo`(72)·`back_pass`(62) 추가 → 25종 | |
| `fun.titles` | `combo_master`(comboMax ≥ 3)·`back_pass`(backPasses ≥ 3) 추가 → 22종 | |

- 상황 매칭은 위에서부터 첫 일치: `leaving`(퇴근 단계) → 미션별 7종(drink = coffee·cafe, parcel, print, nap, shopping, snack, chat) → `at_seat`/`away`(근무 중 공통). 공과금(bank)은 `at_seat`(업무 메신저), 화장실·창가는 `away`(바람 쐬기)로 떨어집니다. 화장실 미션·시설 구역은 상황 조건에 쓰지 않습니다(시설 단어 금지).
- 문구 51키: `toast.combo`·`toast.combo_break`·`toast.back_pass`, `excuse.*`(41: title·ask 8·ok 8·wrong 7·timeout·opt 13), `react.excuse.caught`·`result.title_excuse_caught`, `hl.*` 4, `title.<id>.name/desc` 4. 변명 13자 이하(버튼 136px).
- 검사기: 새 stat 7종(`comboMax`·`comboBonus`·`backPasses`·`backPassPoints`·`excuse`·`excuseOk`·`excuseWrong`, `backPassesBy.<액터>`), 칭호 22종, 콤보 배율(첫 1.0·오름차순·≤1.5), 등 뒤(반경 1~2·확인 1~3초·각도 90~180·이동 필수·액터 ≤2·하루 ≤3·점수 ≤ 아슬아슬 30), 추궁(D-176 고정값·4~5초·보기 3·정답 감소 < 이어하기 재개 차·상황 6~10·변명 10~15·정답 중복 금지·미션/구역/소품 참조·화장실·시설 구역 금지·공통 상황 필수), 소리 키 ⊂ 매니페스트(추궁 sfx 딕셔너리 포함).

## 19. T-211 v5 1단계 (schemaVersion 2 유지, 2026-12-08)

D-180, 근거 `v5-spec.md` §1. **값 수정 + 새 키 추가만.** 새 키는 `enabled: false`라 지금 코드에서는 동작이 바뀌지 않습니다.

| 경로 | 종류 | 내용 | 코드 연동 |
|---|---|---|---|
| `bosses.team_lead.sim.idleSecRange`, `rankScaling.*.{start,end}.sim.idleSecRange` | 값 수정 | 약 2배(사원 5.0~8.0 → 4.6~7.6 … 임원 3.3~6.3). 노트는 `rankScaling.staff._t211IdleNote` | 기존 코드가 읽음 |
| `layout.leadRoaming.byRank.<직급>.countRange` | 값 수정 | 대리 [2,2]→[3,3], 과장~임원 [2,3]→[3,3]. 사원 [2,2] 유지 | 기존 코드가 읽음(생성기는 회차 수 미사용, 맵 해시 불변) |
| `bosses.team_lead.sim.longLook` | 신규 | `enabled`, `perDayByRank`, `tellSec` 1.0, `lookSecRange` [2.2,2.6], `halfAngleDegAdd` 5, `tellVisual`, `tellSfx`, `seed`, `windowFrac`, `notWithinSecOfTour`, `countsAsFake` | 🔧 필요 |
| `bosses.team_lead.sim.clockRush` | 신규 | `enabled`, `startBeforeLeaveSec` 20, `idleMul` 0.7, `tellVisual`, `tellSfx` | 🔧 필요 |
| `npcs.walkerV5` | 신규 | `enabled`, `fromDay`, `countByRank`, `converts`, `route`, `cone`, `glance`, `peekBehindSeat`, `crossCorridor`, `offscreenArrow`, `tutorialKey` | 🔧 필요 |
| `strings` | 추가 | `floorguide.title`·`seat`·`exit`·`missions`·`skip`, `tutorial.tut_walker`·`tut_lead_monitor`. 구역 이름은 기존 `zone.*`(layout 15종 모두 있음, lounge·printer_room·storage는 missions.json) | 🔧 안내도·토스트 UI |

- 검사기: 변경 없음(OK). 새 키 검사(전조 ≥ 0.4, 배율 ≤ 1, 화면 밖 선행 ≥ 0.4)는 개발 키 확정 후 추가합니다.

**T-213 추가(2026-12-08)**
- 켬: `longLook`(lookSecRange 1.8~2.2로 조정), `clockRush`(idleMul 0.8로 조정), `walkerV5`(배율 0.5).
- 확정 키(개발 T-212 제안)
  - `npcs.walkerV5.route.fallbackDestinations`: 기본 `["coffee_use","meeting_door_w"]`.
  - `rules.wayfinding`: `enabled`, `floorGuideSec` 1.5, `floorGuideRepeatSec` 0.8, `guidePxPerTile` 2, `minimap`, `pathPreviewSec` 1.5, `zoneToastSec` 0.8.
- 📐 측정(6~15일 × 24시드)
  - 대충 봇 적발 25.8%.
  - 위장 봇 칼퇴 71.3%, 적발 4.2%.
  - 1~10일 위장 봇 칼퇴 77.1%.
  - 판 최대 84.6초.

## 20. T-217 v5 2단계 + 서버 설정 (schemaVersion 2 유지, 2026-12-08)

D-183·D-184. 개발 T-214·T-216 키를 그대로 사용하고, 새로 추가만 했습니다.

| 경로 | 내용 |
|---|---|
| `layout.shapes` | 켬. fromDay 8, 비기본 비율 ≤ 0.5. L(사원 0.2, 대리 이상 0.15), U_atrium(대리 이상 0.1), wide(과장 이상 0.05). `stair`는 끔(계단 모듈 정의는 `stair._t217Note`에 보관). 실측은 `_t217Survey` |
| 새 테이블 `gifts.json` → `npcGifts` | 켬. fromDay 9. 선물 3종(커피·포스트잇·서류철), 부탁 2종(택배·결재). 🔧 `items.<id>.failKey`는 새 제안 키(지금 코드는 고정 문구) |
| 새 테이블 `server.json` | 전부 끔. README §6 스키마 + `invites.defaultIdentity`(익명 키 해시 → 모습 1~6·별명 1~20, 문서용). remoteConfig 허용 목록은 광고 줄이기와 킬 스위치만 |
| strings | 구역 1, 선물 19(튜토리얼 1 포함), 서버 삭제 6, 초대 2 |

**T-220 추가(2026-12-08, D-187)**: 값만 바꿨습니다.
- `days.authoredDays[12].missions`: 순서를 간식→커피→낮잠으로 변경(맵 해시 불변).
- `npcs.walkerV5.cone.range`: 3 → 2.
- 📐 측정
  - 6~15일 × 24시드: 위장 봇 칼퇴 70.8%, 적발 4.2%. 대충 봇 적발 25.8%. 1~10일 칼퇴 74.4%. 판 최대 84.7초.
  - 16~30일 × 6시드: 위장 봇 적발 7.8%, 선행 미달 0.

**T-224 추가(2026-12-08)**: 값만 바꿨습니다.
- `bosses.team_lead.sim.clockRush.enabled`: false.
- `npcs.walkerV5.fromDay`: 6 → 11.
- 📐 측정(QA 하니스, 걷는 동료 화살표 반응 포함)
  - v5bal 6시드: 6~15일 위장 봇 칼퇴 73.3%, 적발 5.0%. 대충 봇 적발 28.3%. 1~10일 칼퇴 78.3%. 16~30일 위장 봇 적발 4.4%. 판 최대 91.3초.
  - 기획 하니스 24시드: 6~15일 위장 봇 칼퇴 75.4%, 적발 3.3%. 대충 봇 적발 22.9%.

## 21. T-227 긴장 요소 4종 (schemaVersion 2 유지, 2026-12-08)

D-190, `tension-spec.md`. `fun.json`에 새 블록 4개를 넣었습니다. 모두 `enabled: false`이고 🔧 개발 구현이 필요합니다.

| 블록 | 내용 |
|---|---|
| `tattle` | INT-03 강화. 간식 없이도 붙잡아 무마, 남은 거리 바, 6칸 미만이면 생략, 도착하면 찍힘 |
| `marked` | 의심 0.6 이상이면 찍힘. 팀장 대기 ×0.8, 길게 보기 +1. 의심 0.3 미만으로 15초 지나면 풀림 |
| `elevatorRush` | 출발 시각과 카운트다운. 타면 대기 0.8초, 놓치면 3.5초 + 팀장이 로비로 옴(의심 +0) |
| `tensionAudio` | 심장 bpm 3단계, 화면 밖 발소리 거리 볼륨. 새 소리 `sfx_heartbeat`는 요청(`_sfxRequest`) |

- 문구 7키를 추가했습니다(`tattle.*`·`marked.*`·`elevator.*`).

## 22. T-230 캐릭터 변화 (schemaVersion 2 유지, 2026-12-09)

D-180 ③. 개발 T-225 키(`src/content/growthRules.ts`)에 맞춰 `ranks.ranks[].look`·`perk`를 채웠습니다.

- 외형
  - 남녀 같은 팔레트(셔츠 `shirt`·`shirt_sh`)를 씁니다. 빨강·초록·보라는 역할 색과 겹치지 않게 피했습니다.
  - 소품: 펜 → 목도리 → 견장 → 태블릿 → 서류 가방 → 텀블러.
  - 책상 장식은 직급마다 하나씩 누적됩니다.
- 능력(누적)
  - 사원: 미니맵 할 일 아이콘.
  - 대리: 가방 −0.2초.
  - 과장: 아슬아슬 창 +0.05초(점수만).
  - 차장: 추궁 시간 +0.5초.
  - 부장: 첫 미션 진행 ×1.1.
  - 임원: 없음.
  - 판정 시간(위장 안착·게이트)은 줄이지 않습니다.
- 📐 측정(위장 봇, 22일 × 12시드, 켬과 끔 비교): 직급별 칼퇴 변화 −2.1~+2.1%p, 적발 변화 0~−2.0%p, 판 최대 94.3초(기존과 같음).
- 문구 20키: `perk.new`, `perk.<id>.name/desc` 6쌍, `promo.look.*` 6.

**T-231 추가(2026-12-09)**: `fun.json`의 긴장 4종을 켰습니다.
- 조정값
  - `tattle.minRunTiles`: 6 → 3.
  - `marked.effects`: 대기 ×0.8 → ×0.9, 길게 보기 +1 → +0.
  - `marked.recover`: 0.3·15초 → 0.45·10초.
  - `elevatorRush`: 기본값 유지.
- 📐 측정(QA v5bal 6시드)
  - 6~15일 위장 봇 칼퇴 71.7%·적발 5.0%, 대충 봇 적발 28.3%.
  - 1~10일 위장 봇 칼퇴 76.7%.
  - 16~30일 위장 봇 적발 3.3%, 대충 봇 적발 26.7%.
  - 판 최대 92.9초.
  - 위장 봇 엘리베이터 탑승 69.5%.

**T-234 추가(2026-12-09, BUG-044·045)**
- 값 수정
  - 길게 보기 `lookSecRange`: 1.4~1.8.
  - 사원 `sim.gazeMultiplier`: 1.25.
  - 찍힘 `triggerSuspicion` 0.5, `leadIdleMul` 0.85.
  - 15일 미션 순서: 쇼핑·화장실·커피(26).
- 🔧 신규 제안 키: `fun.elevatorRush.departByRank.<직급>.{pathMul, extraSec}`. 코드가 읽기 전에는 기존 식을 씁니다.
- 📐 측정(qa168 40시드)
  - 6~15일: 위장 봇 칼퇴 69.3%, 적발 5.0%. 대충 봇 적발 19.0%.
  - 1~10일 위장 봇 칼퇴 72.5%.
  - 16~30일(12시드): 위장 봇 적발 3.3%, 판 최대 92.7초.

## 23. T-236 판 단축 (schemaVersion 2 유지, 2026-12-09, D-194)

값만 바꿨습니다(키 변경 없음).

| 대상 | 변경 |
|---|---|
| `ranks.dayPhaseSec` | 인턴 40→28, 사원 50→32, 대리 54→34, 과장 이상 56~57→36 |
| `ranks.workQuota` | ×0.5 |
| `ranks.missionsRequired` | 인턴·사원 [1,1], 대리 [1,2], 과장 이상 [2,2] |
| `ranks.leaveInterrupts.countRange` | 인턴·사원 [0,1], 대리 [1,1], 과장 이상 [1,2] |
| 저작일 3~15 | 근무 시간을 직급값으로 바꾸고, 미션 해금·방해·스크립트 시각을 같은 비율로 당김. 필수 미션 1개 |
| 7일 | 미션 순서 간식·커피·화장실 |
| 2일 | 근무 44초 |
| `events`·`missions` 진행 수치(itemBoost 대상) | ×1.4 빠르게. 커피 붓기는 판정 띠라 그대로 |
| `pack.sec` | 1.5 → 1.0 |
| `fun.elevatorRush.departByRank.extraSec` | 인턴 4.5, 사원 5.0, 대리 7.5, 과장 이상 13.5 |

- 맵 변화는 HEAD 대비 9일(20·64·95·119·124·165·169·192·195)입니다. 근무 시간과 필수 미션 수가 생성기 시간 예산(V12)과 계획 입력이라 바뀌었습니다.
- 📐 측정(QA t232 하니스, qa168 40시드, 엘리베이터 값 최종 조정 전)
  - 평균: 1~5일 52.4초, 6~15일 53.2초, 16~30일 58.0초. 최대 72.7초.
  - 6~15일: 위장 봇 칼퇴 74.2%, 적발 1.2%. 대충 봇 적발 11.0%(목표 미달).
  - 1~10일 위장 봇 칼퇴 74.2%. 16~30일 위장 봇 적발 3.8%.

## 24. T-239 밸런스 보정 (schemaVersion 2 유지, 2026-12-09, D-194·D-195 후속, REQ-038)

값만 바꿨습니다. 새로 쓰는 키는 `bosses.team_lead.rankScaling.staff.{start,end}["sim.cone.range"]` 하나이고, 기존 점 경로 보간 규칙(§0-2)을 따릅니다.

| 대상 | 변경 | 의도 |
|---|---|---|
| `bosses.team_lead.rankScaling.staff` `sim.doubleLook.chance` | 0.0~0.1 → 0.25(상한 `capChance` 0.25 이하) | 시선 배율은 이미 상한이라 압박 횟수로 보완 |
| 같은 곳 `sim.cone.range` (신규 경로) | 5 → 6(사원만) | 전조를 놓친 플레이어만 더 오래 콘에 남음 |
| `ranks.assistant_manager.dayPhaseSec` | 34 → 32 | 16~30일 평균 판 ≤ 55초 |
| `ranks.manager.dayPhaseSec` | 36 → 35 | 같은 이유(28~30일) |
| `fun.elevatorRush.departByRank.extraSec` | 사원 5.0→6.0, 대리 7.5→10.0, 과장 13.5→12.0 | 일차대 탑승률 편차 완화, 놓침 대기(3.5초)가 줄어 판도 짧아짐 |

- 공정성 장치(전조 ≥ 0.4초, 입력 유예, 화면 밖 무판정, 멈춤=위장, 페이크 상한)와 시선 배율은 바꾸지 않았습니다.
- 생성 층은 HEAD 대비 1~40일 모두 같습니다(층 해시 비교).
- 📐 측정(QA t232 하니스, qa168 40시드, 3,600판, 오류 0)

| 지표 | 목표 | 이전(T-238) | 이번 |
|---|---|---|---|
| 6~15일 대충 봇 적발 | 20~30% | 17.5% | 21.0% |
| 6~15일 위장 봇 칼퇴 / 적발 | 70~80% / ≤ 5% | 73.5% / 3.0% | 73.2% / 2.8% |
| 1~10일 위장 봇 칼퇴 | 70~80% | 74.2% | 74.2% |
| 16~30일 평균 판(전 봇) | ≤ 55초 | 56.3초 | 54.0초 |
| 16~30일 위장 봇 적발 | ≤ 8% | 7.3% | 5.7% |
| 판 최대 | ≤ 75초 | 72.7초 | 72.0초 |
| 엘리베이터 위장 11~15일 / 21~25일 | 약 70% | 51.5% / 44.7% | 71.0% / 65.8% |

- 남은 편차: 엘리베이터 16~20일 87.2%, 26~30일 88.2%. 직급값 하나에 날별 거리·퇴근 방해가 섞여 있어 직급값만으로는 더 맞추기 어렵습니다.
- 🧪 QA: 위 표 재현, 6~15일 선행 미달 0·짧은 전조 0 유지.

## 25. T-240 서버 소셜 1차 (schemaVersion 2 유지, 2026-12-09, REQ-039·D-197)

| 대상 | 변경 | 비고 |
|---|---|---|
| 새 테이블 `social.json` | `floorKey`·`ghost`·`notes`·`counter`·`server` 블록. 전부 `enabled: false` | 사양·키 설명: `design/server-social-spec.md` |
| `server.json` `remoteConfig.allow` | `social.{ghost,notes,counter}.enabled` 끄기 전용 3개 추가 | 켜기는 배포로만 |
| `strings.ko.json` | `ghost.*` 36키·`note.*` 30키·`counter.*` 3키(69키) 추가 → D-198로 `ghost.practice_label`·`ghost.practice_note`·`note.pick_spot`·`note.no_spot` 4키 추가, `ghost.locked`·`note.button` 문구 변경(73키). `copyRules.shareText.keys`에 `ghost.share_text`, `copyRules.dataPlaceholders`에 `ghost.note`·`note.note`의 `{max}`(보관 일수) 추가 | `{sec}`=초(0.1 단위), `{helper}`=보낸·답한 사람 별명 |

- 아이콘은 `icon` 필드(`ui_icon_*`, 아트 스프라이트 키)입니다. `*Key`로 끝나면 문자열 키로 검사되므로 이름을 피했습니다.
- 장소 문구 `place`는 `any` 또는 `{nearZone|nearTileKind, withinTiles}`(걷는 칸 수 BFS)·`{adjacentTileKind|adjacentTileFlag}`(4방향 이웃 칸)입니다. 붙이는 쪽과 보는 쪽 클라이언트가 모두 검사합니다.
- 검사기: T-240 블록을 추가했습니다(플래그 꺼짐, 보상·확률·자유 입력 필드 금지, 고스트 판정 무관, 경로 크기·4비트 범위, 문구 수·13자·금칙어, 쪽지 한도, 카운터 간격).
- D-198 후속: `ghost.receiverDayRule` `unlockedOnly` → `practiceIfLocked`, 새 블록 `ghost.practice`(기록·아이템·광고 플래그 전부 false). `notes.place.where` `pause_menu_current_tile` → `result_screen_visited_tiles`, 새 키 `visitedSource`·`candidateMax`(8)·`fromPractice`(false). `notes.limits.retentionDays` 30 → 14. 검사기에 세 규칙을 추가했습니다.

## 26. T-259 출시 플래그·등급 표시 (schemaVersion 2 유지, 2026-12-10)

| 대상 | 변경 | 비고 |
|---|---|---|
| `layout.json` | `enabled`·`genderFacilities.enabled` false → true | 출시 플래그 |
| `missions.json`·`items.json` | `enabled` false → true | 아이템은 광고(`ads.rewarded.placements.item_grant`)로만 획득. `items.iap.enabledUntilBusinessApproved`·`ads.iap.remove_ads.enabledUntilBusinessApproved`는 false 유지 |
| `days.json` | `stages.enabled` false → true | |
| `rules.json` | `leaderboard`·`companyName`·`helper`의 `enabled` false → true | |
| `rules.json` 새 블록 `rating` | `enabled`(bool, 기본 false)·`grade`(''·all·12·15·adult)·`number`(등급분류번호 원문 문자열)·`contentInfo`(sexual·violence·fear·language·drug·crime·gambling 배열)·`showSec`(3~5, 기본 3) | 접속 화면(브릿지 뷰) 등급 표시, R-02·R-03. showSec 3은 [추정]이라 컴플라이언스 확인 필요 |
| 유지 | `server.json`(enabled·features 전부 false)·`social.json` 전부 false·결제 경로 false | D-200 |

- 검사기 T-259 블록을 추가했습니다. ① 서버 `enabled`·`features`는 전부 false. ② 소셜을 켜려면 서버가 켜져 있어야 함. ③ 광고 제거 결제는 false. ④ 아이템을 켜면 광고 획득 경로가 있고 결제는 false. ⑤ 성별 시설을 켜려면 생성 맵이 켜져 있어야 함. ⑥ `rating`의 형식을 봅니다. 켬 상태인데 `grade`·`number`가 비면 오류, 끔 상태면 WARN으로 출시 전 켜기를 알림. 실행하면 켬·끔 요약 한 줄을 출력합니다.
- 🔧 개발: `rules.rating`으로 접속 화면을 구현합니다. 부팅 로딩과 겹쳐 띄우고, 로딩이 먼저 끝나도 `showSec`까지 유지하며 건너뛰기는 없습니다. `contentInfo`가 빈 배열이면 내용정보 줄은 그리지 않습니다.

## 27. T-269 서버 긴장 요소 4종 (schemaVersion 2 유지, 2026-12-11, REQ-040·D-206)

| 대상 | 변경 | 비고 |
|---|---|---|
| 새 테이블 `live.json` | `dailyVariants`(`knobs`·`fairness`·`audit`·`bossMood`·`display`·`qaTargets`)·`ghostRace`·`league`·`friendSnitch` 블록. 전부 `enabled: false` | 사양·키 설명: `design/server-tension-spec.md` |
| `server.json` `remoteConfig.allow` | `live.{dailyVariants,ghostRace,league,friendSnitch}.enabled` 끄기 전용 4개 + `_t269Note` | 오늘의 변형 id는 remoteConfig가 아니라 `/v1/config` 응답의 `daily` 블록 |
| `strings.ko.json` | `live.*` 48키 추가(소식 2, 감사 4, 상사 성격 14, 레이스 9, 리그 14, 고자질 동료 5) | `{sec}`·`{n}`·`{helper}`만 사용 |

- 변형 `ops`의 키는 `knobs`의 키(`idleMul`·`lookSecAdd`·`tellSecAdd`·`fakeChanceAdd`·`doubleLookChanceAdd`·`longLookExtra`·`roamingExtra`)만 쓸 수 있습니다. 값은 손잡이 `min`~`max` 안이어야 합니다. 감사와 성격을 합친 값은 런타임이 `combinedMin/Max`·`clampTo`로 자릅니다.
- `clampTo`: `rankEnvelope`(팀장 rankScaling 전체 최소~최대), `capChance`(그 직급 capChance와 `rules.fake.absoluteCapProb` 중 작은 값).
- 아이콘은 `icon`(`ui_icon_*`) 필드입니다. `*Key` 검사를 피하려고 이름을 이렇게 정했습니다(T-240과 같음).
- 필드 이름에 `point`가 들어가면 보상 필드 검사에 걸리므로 `noChokeTile`·`chokeMarginTiles`로 썼습니다.
- 검사기 T-269 블록을 추가했습니다. 검사 항목은 다음과 같습니다.
  - 플래그 꺼짐, 킬 스위치 4개, 보상·자유 입력 필드 금지
  - 손잡이 범위: 전조는 늘리기만, idle 합산 0.85~1.2, 길게 보기 ±1, 순회는 사원 제외
  - 감사 ×성격 조합의 팀장 전조 최소 ≥ 0.4초, 잘리는 조합 수 집계
  - 성격 비중(보통·쉬움 ≥ 0.6, 어려움 ≤ 0.3)
  - `live.*` 문구 금칙어(톤·시설·개인 탓·비하)와 글꼴
  - 레이스: 판정 무관, 체험 판 규칙, 상위 ≤ 3·친구 ≤ 5, 받는 쪽 검증 3종
  - 리그: 별 점수 상한 일치, 참가 동의, 0점 순위 없음, 지연 마감
  - 고자질 동료: INT-03 해금·전조, 금지 구역, 자리 3칸, 출구 단절점, 자기 속도 ≤ 플레이어 60%, 퇴근 4초 전 복귀

### 27-1. T-272 컴플라이언스 반영 (2026-12-11, `compliance/tension-server-review.md`)

| 대상 | 변경 |
|---|---|
| `live.league` | `titles`의 `bottom`(하위 3명)을 삭제하고 `steady`(`range: active_days_ge_5`, `scoreBased: false`)를 추가. `standings.minMembersForBottom` → `minMembersForSteady`. 새 키 `activeDays`(`days_mask` 7비트), `joinPrivacyKey`, `itemsNoteKey`, `screenRules` |
| `live.ghostRace` | 새 블록 `consent`(첫 진입 고지 키 4개, `uploadDefault`, `offMeans: view_only`), `screenRules` |
| `live.dailyVariants.bossMood` | `showWeights: false` |
| `live.friendSnitch` | `lendNoteKey`, `lendRevokeKey` |
| `strings.ko.json` | 수정: `live.race.note`, `live.snitch.mode_note`, `live.snitch.fallback`, `live.snitch.tag`. 삭제: `live.league.title.bottom`. 추가 9: `live.league.title.steady`, `live.league.join_privacy`, `live.league.items_note`, `live.race.notice_title`, `live.race.notice_body`, `live.race.notice_settings`, `live.race.upload_toggle`, `live.snitch.lend_note`, `live.snitch.lend_revoke`(합계 56키) |

- 검사기에 다음을 추가했습니다.
  - 하위 순위 칭호 금지, 참여 칭호의 점수 무관
  - 화면 규칙 3개(광고·결제·재도전 재촉 금지)
  - 레이스 첫 진입 고지와 끄면 보기만
  - 고지 문구에 '2일'·'2주' 명시
  - 비중 비표시
  - 빌려주기 설명 키

### 27-2. T-276 변형 밸런스 (2026-12-11, QA T-273 후속)
- `live.dailyVariants.knobs.longLookExtra`에 `excludeRanks: ["staff"]`와 `_t276Note`를 추가했습니다. 개발의 `src/live/daily.ts`가 이미 손잡이별 `excludeRanks`를 읽으므로 코드 변경은 없습니다.
- 40시드 재측정 결과는 `design/server-tension-spec.md` §1-6에 있습니다. 6~15일 위장 칼퇴 변화는 −1.0p~+1.2p로, 이전 −10~−13.5p에서 목표 안으로 들어왔습니다.
- 검사기: 길게 보기 손잡이의 사원 제외 검사를 추가했습니다.

## 28. T-286 로컬 긴장 요소 4종 (schemaVersion 2, 2026-12-15, REQ-041·D-211)

- **새 테이블** `game/data/tension.json`(schemaVersion 2). 기존 테이블의 필드는 바꾸지 않았습니다. fun.json·bosses·days·npcs 스키마는 불변입니다.
- `strings.ko.json`에 `tension.*` 27키를 추가했습니다(T-291 `tension.wait.call_again` 포함).
- 사양: `design/local-tension-spec.md`.
- 플래그: `enabled`와 블록별 `enabled`가 모두 true일 때만 동작합니다. 기본값은 모두 false입니다.
- 키 이름 끝이 `Key`이면 strings 키입니다(공통 검사). `lineKeys`는 strings 키 배열입니다.

```ts
interface TensionTable {
  schemaVersion: 2;
  enabled: boolean;
  fairness: { minTellSec: number; minNoticeSec: number; offscreenNoJudgement: true; stopIsDisguise: true; fakeCap: number;
    noJumpScare: { maxSfxVolume: number; minSfxFadeInSec: number; maxZoom: number; noFlash: true; noShake: true } };
  overtimeReturn: {                       // ① 조여오는 퇴근 시간
    enabled: boolean; fromDay: number; startClock: 'HH:MM'; lateSecBasis: 'leave_clock_minutes_after_start';
    byRank: Record<RankId, { start: OR; end: OR }>;   // OR = { max: 0..3; firstAtLateSec: number; intervalSec: number }
    announceSec: number;
    spawn: { entries: SpotId[]; seed: string; offscreenOnly: true; offscreenMarginTiles: number; forbidZones: string[]; retrySec: number; maxDelaySec: number };
    destinations: SpotId[];
    walker: { speedTilesPerSec: number; cone: { range: number; halfAngleDeg: number; gazeMultiplier: number; activeIn: ('walk'|'glance')[] };
      turnTellSec: number; arriveGlance: { tellSec: number; lookSec: number; fake: false }; afterArrive: 'seated_no_cone' };
    caps: { countsTowardFloorCap: true; countsTowardScreenCap: true; onCapFull: 'skip_slot' };
    stopAfterGate: true; offscreenArrow: { lanyard: string; minLeadSec: number };
    footsteps: { sfx: SfxKey; volume: number; panByDirection: boolean };
    hud: { toastKey: string; toastOnlyFirst: boolean; clockTintAfterStart: string };
    lineKeys: string[]; tutorialKey: string;
  };
  waitCall: {                             // ② 막판 '잠깐만!'
    enabled: boolean; fromDay: number; maxPerDay: 1;
    schedule: { hash: 'fnv1a32_fmix32'; seedFormat: 'waitcall-{day}'; onIfModTen: Record<RankId, number>; noConsecutiveDays: boolean;
      skipOnCeoDay: boolean };   // T-291: skipIfLeaveInterrupts 폐지
    int01Guard: { deferWhileInt01Active: true; int01BlockedDuringAndAfterSec: number; recentInt01Sec: number; recentInt01CallKey: string; afterInt01MinGapSec: number };  // T-291
    trigger: { phase: 'leave_before_gate'; pathTilesToGate: [number, number]; requirePlayerMoving: true;
      requireNoActiveTalkOrInterrupt: boolean; requireNoTurningThreat: boolean };
    callers: BossId[]; tellSec: number; tellSfx: SfxKey; tellVisual: string; decideSec: number;
    decideRule: { disguiseIf: 'stopped_for_sec'; stoppedForSec: number; dashIf: 'moving_at_window_end_or_reached_gate'; inputDuringTellCounts: boolean };
    disguise: { talkSec: number; suspicionPerSec: 0; lineKeys: string[] };
    dash: { speedMul: number; speedSec: number; gateWindowMul: number; gateWindowAttempts: 1; suspicionAdd: 0; lineKey: string; callerLineKey: string };
    hud: { hintKey: string; callKey: string };
  };
  graze: {                                // ③ 아슬아슬 연출(판정 불변)
    enabled: boolean; fromDay: number;
    condition: { playerState: 'disguised'; notHidden: true; ownerOnScreen: true; ownerConeActive: true; playerInsideCone: false; edgeDistTiles: number; edgeTriggered: true };
    sources: string[]; slowMoScale: number; slowMoSec: number;
    zoom: { scale: number; inSec: number; outSec: number; center: 'player'; respectReduceMotion: boolean };
    breath: { sfx: SfxKey; volume: number; fadeInSec: number; captionKey: string };
    cooldownSec: number; maxPerDay: number; skipIfFunSafeWithinSec: number; skipDuring: string[];
    judgementUnchanged: true; scoreUnchanged: true;
  };
  hide: {                                 // ④ 숨는 곳 + 확인하러 오는 상사
    enabled: boolean; fromDay: number; spotsByRank: Record<Exclude<RankId,'intern'>, 1|2|3>;
    kinds: { id: string; anchorSpot: SpotId; coverKind: string; nameKey: string }[];
    placement: { seed: string; tileFromAnchorTiles: [number, number]; notMissionUseTile: true; notCutVertex: true;
      minPathFromSeats: Record<SpotId, number>; excludeZones: string[]; minDistFromFacilityDoorTiles: number; genderNeutralOnly: true };
    enterSec: number; exitSec: number;
    whileHidden: { coneImmune: true; talkCannotStart: true; snitchCannotSpot: true; suspicionDecayPerSec: number; workProgress: false; missionActivity: 'locked' };
    limits: { maxHideSec: number; stuffyWarnSec: number; dailyHideSecCap: number; dailyEntries: number; dailyExtraDecayCap: number; noEnterWhileActivity: true };
    check: { checkers: BossId[]; triggers: { seenEntering: boolean; seenEnteringStages: string[]; hiddenOverSec: number; sameSpotWithinSec: number };
      maxPathTiles: number; tellSec: number; tellVisual: string; tellSfx: SfxKey; walkSpeedMul: number; coneWhileChecking: false;
      peekTellSec: number; peekTellVisual: string; peekTellSfx: SfxKey; peekSec: number; minEscapeSec: number; peekOffscreenNoJudgement: true;
      fake: { chance: number; capChance: number; noConsecutive: true; visual: string; seed: string };
      maxPerDay: number; cooldownSec: number;
      onEmpty: { lineKey: string; then: 'return_with_normal_tells' };
      onFound: { suspicionAdd: number; suspicionClampMax: number; forceExit: true; marks: boolean; lineKey: string; replyKey: string } };
    ui: { enterBtnKey: string; exitBtnKey: string; stuffyKey: string; autoExitKey: string; checkTellKey: string; limitKey: string; timerRing: boolean; spotMarker: string };
    tutorialKey: string;
  };
  targets: { band: [number, number]; disguiseBotLeaveDropMaxPp: number; disguiseBotCaughtMaxPct: number; sloppyBotCaughtMinPct: number; maxRunSec: number };
}
```

- 검사기(T-286)
  - 플래그 기본 false. 보상·점수·확률 필드는 금지(페이크 `chance`·`capChance`만 허용)
  - 공정성 값이 rules와 같은지 대조. 전조 ≥ 0.4, 예고 ≥ 0.6, 페이크 ≤ 0.35
  - 점프스케어 가드(볼륨·페이드·줌)
  - ① 직급 7종, 인원 0~3, 18:20 안, 인턴 제외, 화면 밖 생성·게이트 홀 금지, 콘 ≤ 걷는 동료, 속도 < 플레이어, 스팟이 layout·maps에 있는지
  - ② 하루 1회, 해시 식 고정, 6~64일 발생표 계산(정기 대표님 날 제외, 합계 15~20일, 직급별 15~50%, 연속 금지), skipIfLeaveInterrupts 금지·int01Guard 필수, 돌파 의심 0
  - ③ 판정·점수 불변, 화면 안·콘 밖·1칸, 하루 추가 실제 시간 ≤ 1.5초
  - ④ 시설 구역 전부 제외(D-087), 기준 스팟 존재, 1회·하루 상한, 확인 전조·최소 여유, 화면 밖 무판정, 들킴 상한 < 1.0, 대표님 제외
  - `tension.*` 문구의 금칙어(fun 공용)와 글꼴, fun.json과 같은 블록 이름 금지

### 28-1. T-291 '잠깐만!' 생략 규칙 재설계 (2026-12-15)

| 대상 | 변경 |
|---|---|
| `tension.waitCall.schedule` | `skipIfLeaveInterrupts` 삭제. `onIfModTen.manager` 4 → 5. `on(d)`에서 정기 대표님 날(데뷔 28일 이후 수요일)을 정적으로 뺌 |
| `tension.waitCall.int01Guard` | 새 블록. INT-01 진행 중·종료 1초 안이면 미룸, 8초 안에 같은 사람이 말했으면 재호출 문구, 잠깐만! 중·해소 3초 안 INT-01 시작 금지 |
| `strings.ko.json` | `tension.wait.call_again` 추가 |

- 이유: T-288 구현에서 16일 이후 INT-01이 상시라 실제 발생이 3일이었음. 새 정적 표는 19일입니다(목표 15~20).
- 검사기: 합계 15~20일, `skipIfLeaveInterrupts`가 있으면 오류, `int01Guard` 필수 필드를 검사합니다.

### 28-2. T-294 ① 복귀자 재설계·숨소리 교체 (2026-12-15, QA T-292 BUG-059)

| 대상 | 변경 |
|---|---|
| `overtimeReturn.startClock` | "18:00" → "17:50" |
| `overtimeReturn.spawn.entries` | 출구 쪽 우선 `exec_door`·`tour_exec_report`·`meeting_door_w`·`elevator_service_spawn` |
| `overtimeReturn.spawn.forbidZones` | `exec_wing` 제외(게이트 홀·로비 유지) |
| `overtimeReturn.destinations` | `tour_water`·`tour_whiteboard`·`tour_desk_memo`(팀 구역) |
| `overtimeReturn.walker.cone` | range 2→3, gazeMultiplier 0.5→1.0 |
| `overtimeReturn.byRank` | 사원 {2,0,3}→{3,0,2.5}, 대리 이상 max 0(보류) |
| `graze.breath.sfx` | `sfx_heartbeat` → `sfx_breath_hold`(T-289). `_sfxRequest` 메모 삭제 |

- 필드 구조는 그대로이고 값만 바꿨습니다. 개발 코드 변경은 필요 없습니다.
- 대리 이상을 켜려면 직급별 콘 배율(`walker.cone.gazeMultiplierByRank`, 개발 필요)이 있어야 합니다.
- 검사기
  - 복귀자 콘: 거리 ≤ 3, 반각 ≤ 25°, 배율 ≤ 팀장
  - startClock 17:48~18:05, 간격 ≥ 2초
  - 모든 직급이 0명이면 오류. 켜진 직급끼리만 오를수록 인원 감소 금지

### 28-3. T-296 ④ 숨는 곳 앵커 교체 + ① 직급별 콘 배율 (2026-12-15)

| 대상 | 변경 |
|---|---|
| `hide.kinds` | 5종: `copier_back`(`copier_use`), `meeting_table`(`meeting_inside`), `whiteboard_back`(`tour_whiteboard`, 새), `pantry_fridge`(`coffee_use`, 새), `cabinet_gap`(`storage_corner_use`). 이전 `copier_back.anchorSpot` `printer_use`는 일부 모듈에만 있었음 |
| `strings.ko.json` | `tension.hide.kind.whiteboard_back`, `tension.hide.kind.pantry_fridge` 추가 |
| `overtimeReturn.walker.cone.gazeMultiplierByRank` | 새 선택 필드 `Record<RankId, number>`(개발 T-295 지원). 있으면 그 직급 값, 없으면 `gazeMultiplier` |

- 검사기: `gazeMultiplierByRank`의 각 값이 팀장 배율 이하인지, 직급 id가 올바른지 확인합니다.

### 28-4. T-297 ① 대리 이상 복귀자 켬 (2026-12-15, D-212)
- `overtimeReturn.byRank`: 대리~임원 `{max 1, firstAtLateSec 0, intervalSec 4}`. `walker.cone.gazeMultiplierByRank`: 사원 1.0, 대리 0.5, 과장 이상 0.6.
- `targets.band16to30` 새 필드: `{ band: [16,30]; disguiseBotCaughtMaxIncreasePp: 1; disguiseBotLeaveDropMaxPp: 5 }`.
- 검사기
  - 인원 단조 검사를 없앴습니다.
  - 대리 이상에 복귀자가 있으면 배율 0~0.75를 명시해야 하고, 인원은 최대 2명입니다.
  - 16~30일 증분 기준을 확인합니다.

## 29. T-299 로컬 긴장 2차 4종 (schemaVersion 2, 2026-12-15, REQ-042·D-213)

- `tension.json`에 블록 4개를 추가했습니다(모두 `enabled: false`). `fairness.noHorror`(`maxDimAlpha`·`bossesAlwaysVisible`·`conesAlwaysVisible`·`noFlicker`)와 `targets._note2`도 추가했습니다.
- `strings.ko.json`에 8키를 추가했습니다: `tension.noise.hmm`, `tension.elev.{stairs,pass,awkward}`, `tension.cowalk.{invite,chat_1,chat_2}`, `tension.power.toast`.

```ts
noiseGauge: { enabled; fromDay; gainPerTile; fastMoveMul; fastMoveIf: 'speed_above_base'; decayStoppedPerSec; decayAfterStoppedSec;
  warnAt; warnVisual; warnFootstepVolumeMul;
  trigger: { at; listeners: BossId[]; listenPathTiles; pick: 'nearest_path'; requireListenerState: string[]; notWithinSecOfOwnLook;
    tellSec; tellVisual; tellSfx; lookSecRange: [number, number]; fake: false; afterTriggerGauge; cooldownSec; maxPerDay; lineKey };
  hud: { gauge: string; position: string } };
elevatorBoss: { enabled; fromDay;
  schedule: { hash: 'fnv1a32_fmix32'; seedFormat: 'elevboss-{day}'; onIfModTen: Record<RankId, number>; noConsecutiveDays; skipOnCeoDay; skipIfElevatorMissed; skipIfWaitCallDay };
  actorByDay: { fromDay: number; actor: BossId }[]; tellSec; tellVisual; tellSfx;
  choice: { disguiseIf: 'stopped_at_door_open'; stairsButtonKey; stairsButtonShownFrom: 'tell_start' };
  outcomes: { disguise: { waitSec; lineKey; suspicionAdd: 0 }; stairs: { exitSec; suspicionAdd: 0 }; walkIn: { talkSec; lineKey; suspicionAdd: 0 } } };
coWalk: { enabled; fromDay; companion: NpcId; schedule: { hash; seedFormat: 'cowalk-{day}'; onIfModTen: number; skipOnCeoDay };
  startAfterLeaveSec; speedTilesPerSec; inviteRadiusTiles; inviteLineKey;
  cover: { followMaxTiles; blocksRaysThroughCompanionTile: true; countsAsNearCover; renderEqualsJudgement: true };
  chat: { everyTiles; warnSec; warnVisual; stopSec; lineKeys: string[] }; gate: { companionFirst; companionGateSec } };
powerSave: { enabled; fromDay; startClock: 'HH:MM'; fadeSec; dimAlpha; zonesByRank: Record<RankId, number>; zonePool: string[]; excludeZones: string[]; seed;
  coneRangeReduceTiles; minConeRange; sensor: { onAfterMovingSec; stayOnSec; sfx }; toastKey };
```

- 검사기(T-299)
  - 플래그 기본 false. 어둡게 ≤ 0.35, 상사·콘 항상 보임, 깜빡임 금지
  - fromDay ≥ 6, 예고 ≥ 0.4초, 공포 톤 단어 금지, '계단' 버튼 6자 이내
  - ① 가득 ≥ 15칸, 하루 ≤ 3회, 쿨다운 ≥ 8초, 평소 보기와 ≥ 1.5초 간격, 대표님 제외, 페이크 없음
  - ② 예고 ≥ 0.6초, 결과 의심 0, 최장 시간 ≤ 엘리베이터 놓침 대기, 배우 데뷔일 이후, 잠깐만 날과 겹침 0, 6~64일 8~20일
  - ③ 동료 id·등장일, 보이는 것 = 판정, 따라가기 ≤ 1.5칸, 속도 1.5~플레이어 미만, 6~64일 12~30일
  - ④ 제외 구역(게이트 홀·로비·팀·성별 시설), 콘 −1칸 이하·최소 2, 센서 ≥ 0.4초

### 29-1. T-299 추가: 출시 플래그·④ 보정 (D-214, QA T-298)

| 대상 | 변경 |
|---|---|
| `tension.enabled`, `overtimeReturn`·`waitCall`·`graze`.`enabled` | true(출시 설정). `hide`와 2차 4종은 false. `_launchNote` 추가 |
| `hide.whileHidden.missionTimers` | 새 필드 `'paused'`(BUG-060, 🔧 개발 필요) |
| `hide.check.fake` | 새 필드 `mode: 'pattern'`, `pattern: { mod: 5; dayMul: 3; offset: 0 }`. i번째 확인이 페이크 ⇔ `(dayMul × day + i + offset) % mod == 0`. `mode`가 없거나 다르면 기존 `seed` 방식(BUG-062, 🔧 개발 필요) |
| `hide.check.onFound` | `suspicionClampMax` 0.9 → 0.75, 새 필드 `clampRule`(`min(current + add, max(current, clampMax))`), `talkSec` 1.5, `checkerConeOffUntilSeat` true(🔧 개발 필요) |

- 검사기
  - 1차 플래그는 켬을 허용합니다. 출시 줄에 켜진 요소를 표시합니다.
  - ④를 켜려면 `pattern`과 `missionTimers: paused`가 있어야 합니다.
  - 들킴 상한 ≤ 0.8, 핑계 대화 ≥ 1초, 복귀까지 콘 꺼짐을 확인합니다.
  - pattern 비율 ≤ capChance, 첫 확인 페이크가 연속 날에 나오지 않는지 확인합니다.

### 29-2. T-305 출시 ⑤⑥·⑦ 조정·탑승률 (2026-12-16, D-215)

| 대상 | 변경 |
|---|---|
| `tension.noiseGauge.enabled`, `elevatorBoss.enabled` | true(출시) |
| `tension.coWalk` | `speedTilesPerSec` 2.2→2.8, `chat.everyTiles` 8→14, `chat.stopSec` 1.2→0.8 (enabled false 유지) |
| `fun.elevatorRush.departByRank.staff.extraSec` | 6.0→7.5 |
| `tension.noiseGauge` | 값 불변, `_t305Note`(조정 불가 근거·개발 제안) |

- 필드 구조는 그대로입니다.
- 검사기: 2차 4종 중 ⑤⑥은 켬을 허용하고 ⑦⑧은 끔이어야 합니다. 출시 줄에 ⑤~⑧ 표시를 추가했습니다.

### 29-3. T-308 대리 엘리베이터 여유 (2026-12-16, D-217 후속)
- `fun.elevatorRush.departByRank.assistant_manager.extraSec` 10.0→10.5. 출시 설정에서 21~25일 탑승률이 56.5%에서 65.2%로, 16~20일은 87.2%가 됐습니다(scratch 20시드). 적발과 칼퇴는 바뀌지 않았습니다.

## 30. 연출·직책자 시나리오 테이블 (T-311, REQ-043·044, D-218~D-220)

- `cinematics.json`(schemaVersion 2, `enabled` false): 필드는 `design/stage-cinematics-spec.md` §6 초안과 같습니다. 추가 필드: `fatigue._rule`·`pick._rule`·`_stats`(설명, 빌드에서 제거). when의 `debutBoss` 값은 `bossId`이고, 두 번째 팀장(instance 2)은 `team_lead_2`. actors.sprite의 `{debutBoss}`·`{caughtBy}`는 그 인물 스프라이트로 바꿔 넣습니다.
- `scenario.json`(schemaVersion 2, `enabled` false): 필드는 `design/manager-scenario-spec.md` §7 초안과 같고, D-220으로 바뀐 필드는 같은 문서 §7-1 표에 있습니다(`acts.id leave→away`, `stars`·`points` 재구성, `window`·`assignIgnore`·`titles`·`ui` 추가, 각 블록 `*Key` 문구 키).
- `fatigue.storageKey`는 앱 Storage 키라 문자열 키 검사에서 뺍니다(검사기 NON_STRING_KEYS).
- 검사기(T-311 블록): 인트로 group 연속(우선순위), 1~64일 고르기 재현(결정론)·전날 같은 변형 0, fullSec 3.0~4.5·컷 연속·마지막 card·zoom ≤ 1.1·volume ≤ 0.6, 마감 챙기는 날 13일 표 일치·순시/데뷔 날 제외, 전조 ≥ 0.4·페이크 ≤ 상한 ≤ 0.35·화면 밖 무판정·정지 = 위장, 붙잡은·막은 건수 점수 금지, 17:48 < 18:00, `cine.*`·`crack.*`·`lead.*` 금칙어(공통 + '단속'·'지켰'·'하나만 더'·성별·나이 연상)·글꼴.

## 31. 긴장 순간 연출 테이블 (T-337, REQ-045, schemaVersion 2, 2026-12-17)

- 새 테이블 `moments.json`(schemaVersion 2, `enabled` false). 사양: `design/tension-moments-spec.md`. 기존 테이블(cinematics·tension·fun·rules) 스키마는 바꾸지 않았습니다(변경 내역 없음, 새 테이블 추가만).
- 최상위: `fairness`(검사기 대조 상한), `settings.haptic`·`settings.reduceFx`(설정 2종, Storage 키·문구 키), `fatigue.storageKey`(`mt.moments.v1`), `priority`, 순간 블록 `start`·`win`·`caught`·`spotted`·`brink`·`relief`·`talk`, `newSfx`, `targets`.
- 소리 필드: `sfx` = 지금 매니페스트에 있는 대체음(검사기가 키 존재 검사), `sfxNew` = 사운드가 만들 새 키(layout.json `sfxNew`와 같은 관례, 개발은 `sfxNew` → `sfx` 순으로 있는 것을 재생). `sfx: null`이면 새 소리 전까지 캡션만.
- 진동 필드(`haptic`)는 platform/types.ts의 7종(tap·tickWeak·tickMedium·softMedium·basicWeak·basicMedium·success)만 씁니다. null = 진동 없음.
- 시간 필드는 모두 그 순간 시작 기준 초(`atSec`·`fromSec`)입니다. ①은 introSec 끝에서 거꾸로 센 값(`beatFromEndSec`)입니다.
- `condensed` = 짧은 판에서 덮어쓸 값. `fullFirstN`·`fullAgainOn`으로 전체 판 여부를 정합니다.
- 검사기(T-337 블록): 판정 불변·입력 무차단·슬로/정지는 ②③만, 카메라·번쩍임 필드 금지, 볼륨 ≤ 0.5·페이드 인(판 중 0.1·결과 0.05), 맥동 ≤ 2.5Hz, 덮개 ≤ 0.35, 인물 배율 ≤ 1.2, 띠 ≤ 16px, 진동 7종, ① introSec 안·배너 읽기 1초, ② 추가 ≤ 1.5초·짧은 판 ≤ 0.6초, ③ 리액션 읽기 1.5초가 컷인 안, ④ 화면 안·쿨다운·하루 상한·벼랑 끝 히스테리시스(suspicionHigh < exitAt < enterAt < 1), ⑤ 말걸기 규칙 수치 덮어쓰기 금지, 피로 횟수 1~10, 설정 기본값, 새 소리 1~3개·≤ 1초·대체음 존재(새 키 미등록은 WARN), `moment.*` 금칙어·EUC-KR·16자, 보상·확률·성별 필드 금지.

## 32. 연출 v3: 오늘의 목표 보드·장면 결과 (T-342, REQ-046, cinematics schemaVersion 2 → 3, 2026-12-18)

- 사양: `design/stage-goal-outro-spec.md`. 개발과 합의한 v2 필드는 지우거나 의미를 바꾸지 않았습니다. 새 필드는 모두 선택이라 v2 재생기는 무시하고 지금처럼 돕니다.
- 변경 내역:
  1. `schemaVersion` 2 → 3(검사기 V3_TABLES에 cinematics 추가).
  2. 최상위 `goalBoard` 추가: `enabled`·`maxGoals`(≤ 3)·`sets[{id, when, goals}]`(마지막 when [] = 기본)·`goals{id: {icon, iconFallback?, labelKey, args, omitIfZero?, check}}`·`specials[{id, when, sprite, labelKey, passIfNotCaughtBy?}]`·`timing{popStepSec, stampStepSec}`·`shortSec{intro, outro}`·`offSec`·`resultRow`·`bannerRow`·`noReward`(true 고정). `check` 키는 결과 값 읽기 5종(`outcomeIn`·`workGteQuota`·`missionsGteRequired`·`crackWorkGte`·`allTogether`)만.
  3. 변형 `still`(int): 짧은 판에 쓰는 card가 아닌 컷 순번. 짧은 판 = still 컷 + 보드(`goalBoard.shortSec[slot]`초). 끄기 = 보드만 `offSec`.
  4. 컷 `tone`(day|sunset|night, card 제외)·`propFx`(drop|bob|slide, prop 필요)·`marks[{f, on, at, hz?}]`(배우 머리 위 기존 프레임·애니, hz ≤ 2).
  5. 마지막 card = 보드. 종류는 슬롯으로 정해짐(intro = 오늘의 목표, outro = 목표 결과). card `sfx`는 sfx_pop 고정이라 데이터에서 생략.
  6. 인트로 card 0.6·1.0초 → 1.2초. 늘어난 만큼 앞 컷에서 빼서 `fullSec`는 그대로.
  7. outro 14 → 16변형으로 다시 짬. `out_caught` → `out_caught_boss_a`·`out_caught_peer_a`·`out_caught_other_a`(원인별). 나머지는 2~3비트로 늘림, fullSec ≤ 기존 + 0.5.
  8. `fatigue.storageKey` `cine.seen` → `cine.seen.v3`(outro 순서가 바뀌어 비트가 어긋나므로).
  9. 기본값 중복 삭제: `volume` 0.5, `from` [0,0], 빈 `actors`(파서 기본값과 같아 동작 변화 없음).
  10. `_stats`에 새 사실 `ceoToday`·`crackWork`·`allTogether`(개발 G4가 제공).
- 문구: `goal.*` 15키, `cine.out.caught_peer`·`cine.out.caught_other`.
- 검사기(T-342 블록): 사양 §6 목록.
- 검사기 소품 인식(T-348): street·transit 장면의 prop은 `cine/bg_{prop}` 프레임(예: home → cine/bg_home, T-344·T-347)도 인정. cinePlayer.ts의 배경 로드(`cine/bg_${cut.prop}`)와 동일 규칙. 데이터 변경 없음.

## 33. 스테이지 진행 막대·판 길이 곡선 (T-352, REQ-047, days schemaVersion 2 유지, 2026-12-20)
- 사양: `design/stage-progress-pacing-spec.md`. 새 블록은 모두 선택 필드이고 기본 꺼짐(꺼짐 = 지금과 완전히 같음).
- 변경 내역(개발 합의 대상, 기존 필드 의미 변경 없음):
  1. `days.pacing`(새 최상위): `enabled`(bool, 기본 false)·`dayPhaseSec{type: "piecewiseLinear", knots: [[일차, 초], ...], roundTo: 0.5|1, endlessSec}`·`earlyAssist`(설명만)·`authoredOverrides{"일차": {덮어쓸 필드}}`·`targets`(QA 수용 기준, 코드 무시).
     - 켬: 생성 날 `ranks[].dayPhaseSec` 대신 곡선 값(knots 선형 보간 → roundTo 반올림, 마지막 knot 뒤 endlessSec). `ceoDayPhaseReductionSec`는 곡선 값에서 뺌.
     - 켬: 수작업 날 `authoredDays[d]`에 `authoredOverrides[d]`를 얕게 덮어씀(배열 통째 교체). `_` 시작 키·`contentFromDay`(설명용) 무시. `day`·`rankId`·`weekday`·`seed` 덮어쓰기 금지.
     - `missionsRequired` 0은 1일차만 허용(★2 = 칼퇴 + 할당량, 목표 보드 slack 줄은 기존 `omitIfZero`로 생략).
  2. `days.stages.progressUi`(새): `enabled`(bool, 기본 false)·`segments: "ranks"`·`hud{style: "mini", widthPx, heightPx ≤ 4, showNumber}`·`title{style: "full", showNextRank, showMilestoneIcons}`·`introCard{show}`·`result{advanceAnim, advanceSec ≤ 1.0, stampSfx, onlyIfUnlockNext}`·`milestones{type: "rankPromotionOnly"}`.
- 문구: `pace.day.3.title`, `pace.tut.coffee_optional`, `stage.bar_label`, `stage.next_rank`, `stage.next_rank_today`, `stage.advance`, `stage.advance_hold`, `stage.milestone_preview`, `stage.endless_lap`.
- 검사기(T-352 블록): knots 일차 증가·근무 비감소·첫 값 ≥ 12·마지막·endlessSec ≤ ranks 최대, 생성 날 근무 ≥ 22·대표님 날 ≥ 19, 덮어쓰기 dayPhaseSec = 곡선 값, 1~15일 모두 존재, 필수 0은 1일차만, 가장 싼 필수 조합 + 할당량 ÷ fillPerSec ≤ 근무, 해금 ≤ 근무 − 6, 방해 atSec ≤ 근무 − 3, 스크립트 시각 ≤ 근무 − 2, 전조 ≥ 0.4, 게이트 보정 1~5일·scale 1~2.0·attempts ≤ maxAttempts, 1~5일 튜토리얼 집합 보존, titleKey 존재, expectedDurationSec 30~75, pacing·progressUi 보상·확률 필드 금지, progressUi HUD 높이·연출 길이·stampSfx 매니페스트·문구 글꼴.
- T-356(D-238 예정) 변경 내역: ① `pacing.dayPhaseSec.knots` → `[[1,16],[2,19.5],[3,22],[4,25],[5,27.5],[6,30.5],[9,31],[40,31],[41,36],[64,36]]`(16일 이후 = 끔 값, 대리만 −1초). authoredOverrides 4·5일 gate_window_scale 1.75·1.5, 8·14·15일 dayPhaseSec 31(해금·방해 시각 비례 갱신). ② 새 필드 `days.generator.dayOverrides{"일차": {dayInterrupts?, leaveInterrupts?, missionsPerDay?, missionsRequired?, workQuota?, ceoDayPhaseReductionSec?}}`: 생성 날 그 일차 rank에 얕게 병합(켬/끔 공통). 🔧 개발 연결 필요(전엔 무시됨). 검사기가 난도 상향·판정 수치 키를 막음.
- T-358(D-238) 변경 내역: ① `pacing.authoredOverrides` 삭제 → `pacing.ao{"일차": {f?, q?, rq?, t?, m?: [[eventId, unlockAtSec]], g?: [scale, attempts]}}`(규칙 `_aoRule`, 참조 구현 validate_data.py `pace_authored_`). 6~15일은 항목 없음(곡선 ÷ 원본 근무 비율로 시각 자동 환산). ② `pacing.ceoRank`(bool): 대표님 날(마감 날 제외) 근무 = 직급 근무 − 감소(k = 1). ③ knots 6→64일 선형 복원. 🔧 개발 연결 필요(①②, dayOverrides 645행 병합, 출시 빌드 제거 목록에 ao·ceoRank).

- **T-364 (2026-12-21, D-239)**: `days.generator.dayOverrides[일].xm`을 추가했습니다.
  - 값: 그날 후보에서 뺄 미션 id 배열. id는 `missions.json missionPool`에 있어야 하고, 중복과 빈 배열은 허용하지 않습니다.
  - 동작: 후보가 다 빠지면 코드가 원래 목록을 씁니다. 데뷔 고정 미션은 대상이 아닙니다.
  - 구현과 검사: 개발 T-363(bb1db07)에서 구현했고, 검사기 allow_에 추가했습니다.
  - 지금 쓰는 날: 63일 `["coffee","restroom"]`.

## 34. craft.json 사무실 줍기·조합 '주섬주섬' (T-372, REQ-049·D-243, schemaVersion 2, 2026-12-22)

> 새 테이블, **enabled: false**. 기존 테이블 키·값 변경 없음(strings에 `craft.*` 37키 추가만). 규칙 정본 `design/item-craft-spec.md`. 컴플라이언스 T-373 조건 반영.

```ts
interface CraftTable {
  schemaVersion: 2; enabled: false; featureFlag: 'craft';
  fromDay: 7; offDays: [6, 40]; offModes: ['crackdown'];    // 검사기: crackdown 필수. T-397: 40일 추가
  bag: 4;                                                     // 검사기: 모든 키트 MIS < bag
  seed: 'day-{day}-craft#a{k}'; cycle: 12;                   // k = 그 일차 도전 횟수 mod cycle, 검사기 {day}·{k}, 1~20
  tut: { day: 5; kit: [matId, matId]; pathIdx: [2, 8] };      // 자리→첫 미션 최단 경로 칸 번호(1부터). T-384: 콘 금지 제외, noTiles만. T-387: 모든 최단 경로 공통 칸
  pick: { auto: true; radius: 0; fullToastGapSec: 4 };
  place: { cls: { A: [0,1]; B: [2,4] };                       // 우회 칸수 범위, 검사기 0~6
           minFromSeat: 3; minGap: 3; pairGap: 4; deskGap: 2;
           noCone: ('seated_look'|'stop_look')[]; noTiles: string[]; tries: 64; fallback: 'other_cls' };
  slots: { '4': Cls[]; '5': Cls[] };                          // 키트 재료 순서별 등급
  size: { [rankId]: 0|4|5; ceoDayMinus: 1 };
  kits4: MatId[][6]; kits5: MatId[][6];                       // 그날 키트 = kitsN[(day-1) mod 6]
  mats: MatId[];                                              // 6~8종
  recipes: { id; in: [MatId, MatId];
             fx: { t: 'work_add'; v } | { t: 'unlock_next'; alt } | { t: 'susp_sub'; v }
               | { t: 'tell_add'; v; sec; ex: ['ceo']; stack: 'max' } | { t: 'grace'; v; sec; ex: ['ceo'] }
               | { t: 'score'; perReq; cap; once: true } }[];  // 5~7종
  use: { blocked: string[]; blockedFx: { susp_sub: ['ceo_visit'] }; endWarnSec: 2 };
  pause: false;
  str: { mat: 'craft.m.{id}'; name|desc|line: 'craft.i.{id}.…'; ph: { [recipeId]: { [placeholder]: dataExpr } } };
  fxSprite: 'fx_mat_glint'; sfx: { pick; make; use; full; end };   // 기존 소리 재사용
}
```
- 검사기(T-372 블록): 확률·결제·광고·보상 이름 필드 금지(camelCase 토큰), 유료 3종 효과 종류 금지, 효과 범위(work_add ≤ 0.10, susp_sub ≤ 0.20, tell_add 0.1~0.3·stack max, grace 기본 초과~0.45, 지속 ≤ 20초·대표님 제외), 점수 판당 1회·필수 미션당 ≤ 최소 미션 보상 10%·상한 ≤ 20%, 점수 물건 1종·키트당 ≤ 1, 레시피 쌍 중복 금지, 키트 앞 두 쌍 = 레시피·5번째 = 공유 재료·MIS < 가방, 튜토리얼 키트, 직급 크기, 금지 칸 필수 항목, 사용 차단 상태, 문구 존재·자리표시자·숫자 하드코딩·글꼴·24자·금지 단어, items·ads·gifts·social·live·server에서 craft 참조 금지, 효과음 목록 존재(꺼짐 WARN·켜짐 오류).
- 빌드 포함 크기 추정: craft.json 약 2.2KB + 문구 약 1.8KB.
- T-384: `tut.pathIdx` [3,6] → [5,8](값만 변경). strings에 `result.craft_report`(`{n}`) 1키 추가(검사기).
- T-387(BUG-086): `tut.pathIdx` [5,8] → [2,8](값만 변경, 키·형식·검사기 변경 없음). 5일 머그가 화장실 최단 경로 2개 모두에 놓이게 함. `enabled`는 false 유지.
- T-391(D-251) **변경 내역: 선택 키 `placeByDay` 추가**(코드 T-388 `craftRules.placeOf`, schemaVersion 2 유지, 키가 없으면 지금과 같음).
  ```ts
  placeByDay?: { days: [from: int, to: int];                 // 양끝 포함, 1 ≤ from ≤ to
                 cls?: { A?: [lo, hi]; B?: [lo, hi] };       // A·B 각각 place.cls에 병합, 0~6
                 minFromSeat?: int; minGap?: int; pairGap?: int; deskGap?: int; tries?: int;
                 noCone?: string[]; noTiles?: string[];      // 배열은 통째로 교체
                 fallback?: 'other_cls' }[];                 // place.fallback과 같은 값만
  ```
  - 그날을 포함하는 **첫 항목 1개만** 적용, 나머지 숫자는 덮어씀. `_`로 시작하는 키는 주석.
  - 검사기: 배열·객체, `days` 정수 2개(from ≤ to), 허용 필드 외 금지, 정수 범위(minFromSeat 0~12, minGap·pairGap 2~12, deskGap 0~6, tries 1~256), cls 0~6, 문자열 배열, **구간 겹침 금지**(첫 일치만 쓰므로 뒤 항목이 조용히 무시되는 것 방지), **병합 결과**도 place 필수 조건(noCone seated_look·stop_look, noTiles restroom·seat·mission_use·gate, minGap ≥ 2·pairGap ≥ minGap).
  - 현재 값: `[{ days: [7, 15], deskGap: 3 }]` — 사원 구간 상사 책상 둘레 금지 2 → 3칸. 근거: 30시드 스윕에서 7일 '길 위만' ★3 +25.6 → -1.1, 14일 +18.9 → +10.0, 7~15일 구간 ★3 +7.9 → +2.5(기준 ≤ +6).
- T-397(D-255) **값만 변경**(키·형식·검사기 변경 없음, schemaVersion 2 유지):
  - `placeByDay`에 4항목 추가: `{days:[22,23], cls:{B:[0,1]}}`, `{days:[25,25], cls:{B:[0,1]}}`, `{days:[46,46], cls:{A:[6,6], B:[6,6]}}`, `{days:[52,52], cls:{B:[0,1]}}`. 구간 겹침 없음. 우회는 격자 특성상 짝수라 [0,1] = 0칸.
  - `offDays` [6] → [6, 40].
  - 근거·측정: `design/item-craft-spec.md` §4-3c. 개발 코드 변경 없음(T-388 `placeOf`·`craftDayOf`가 그대로 읽음).
- T-399(D-259) **값만 변경**(키·형식·검사기 변경 없음, schemaVersion 2 유지): `placeByDay` 기존 항목 구간만 넓힘 `{days:[22,23]}` → `[21,23]`, `{days:[25,25]}` → `[25,26]`(둘 다 `cls.B` [0,1]). 구간 겹침 없음. 근거·측정: `design/item-craft-spec.md` §4-3d.

## 35. fun.json `expr` 표정 표시 시간 (T-379, REQ-048·D-244, schemaVersion 2 유지, 2026-12-22)

```
expr: { relief: 1.2, tense: 0.4, near: 4 }
```

| 키 | 뜻 | 값의 의도 |
|---|---|---|
| `relief` | 위기 통과 뒤 안도 표정 유지(초). 동료 happy도 같은 값 | 세이프 도장 0.9초보다 조금 길게 남겨 해소감을 줌. 권장 0.8~2.0 |
| `tense` | 긴장 표정 최소 유지(초). 동료 worried·surprised 최소 유지도 같은 값 | 전조 하한 0.4초와 같음. 더 짧으면 깜빡임으로 보임. 0.4 이상 |
| `near` | 동료가 플레이어 상황에 반응하는 거리(타일, 중심 간) | 화면 안에서 함께 읽히는 거리. 권장 3~6 |

- 표시 전용: 판정·점수·난수에 쓰지 않음. 블록이 없으면 코드 기본값(1.2 / 0.4 / 4).
- 동료 표정의 상태 매핑: `design/expression-map.md`.

## 36. scenario.crackdown 마감 개선 A·B·C (T-402, REQ-050·D-260, schemaVersion 2 유지, 2026-12-22)

> **새 선택 블록 3개, 모두 `enabled: false`**. 기존 필드 키·값·의미 변경 없음(꺼짐 = 지금과 완전히 같음, 주 시드 난수 소비 불변). 규칙 정본 `design/manager-fun-spec.md`, 문구 검수본 `design/manager-fun-copy.md`. 🔧 개발 미구현(BUG-088 작업 뒤 연결).

```ts
crackdown.finale?: {                       // A 17:30 막판 스퍼트
  enabled: boolean; startClock: 'HH:MM';   // 막판 시작 시계(< window.endClock)
  durSec: { fracOfDay: 0.1~0.3; min: 5~8; max: ≤8; roundTo: 0.5|1 };  // F = clamp(round(D×frac), min, max)
  windowFrac: [lo, hi≤0.97];               // 켬일 때 crackdown.windowFrac 대체
  planShare: 0.2~0.35;                      // 계획 뒤쪽 round(N×share)건을 [D−F, hi×D]로 순서 유지 재배치
  acts: ActId[];                            // 막판 허용 행동('away' 금지, 막판 away → coffee)
  maxConcurrent: ≤3; tellStartGapSec: ≥0.8;
  workMul: 1~2; workNormalize: true;        // 분모 D → (D−F)+F×workMul
  ui: { bannerKey; bannerSec; bannerPlace: 'underHud'; clockColor;
        dots: { place: 'hudUnderBar'; sizePx; gapPx; on; off; sameAs: 'stars.s3AllTogether' };
        returning: { icon; iconFallback; blinkHz; edgeArrow; from: 'always' } };
  bgm: { rate: 1~1.1; rampSec };
  endCut: { sec: ≤0.8; skippable: true; allKey; partKey; visual; sfx };
  feedback: { deterred{lineKey,sec,expr}; fakeIgnored{lineKey,sec,who}; disguise{lineKey,sec}; caughtFreezeSec: ≤0.1; brink{memberGaugeAt,visual,oncePerAct} };
};
crackdown.inspection?: {                   // B 본부장 마감 점검
  enabled: boolean; seed: 'day-{day}-crackdown#insp'; count: 1;
  actor: { bossId: 'director'; sprite; casting; cone; speedFrom };   // 값은 다른 테이블 경로(재사용)
  window: ['11:00','14:00']; mustLeaveBy: ≤'17:20'; gapBeforeMoodSec;
  route: { from: 'lobby'; to: 'teamAisleAnchor'; back: 'lobby'; anchorRule };
  looksByRank: { [rankId]: 1|2 }; maxOnFloorSecByLooks: { '1': sec; '2': sec };
  tell: { sec: ≥1.0; sfx; arrow: true; lineKey }; stopLook: { tellSec: ≥0.4; lookSec; sfx; where };
  player: { gainPerSecMovingInCone: ≤1.5; stoppedGain: 0; offscreenNoGain: true; decayPerSec; fullAt; brinkAt;
            talkSec: ≤2.0; nodShortenSec; maxTalksPerInspection: 1; coneOffAfterTalk: true;
            talkLineKeys; afterLineKey; nodBtnKey; hintKey; hintFirstN };
  team: { blockNewTells: true; tellInProgress: 'sitBack'; seatedWorkContinues: true; awayMembers: 'unchanged'; busyLineKey };
  rush: { delaySec; maxActs: 1~2; gapSec: ≥0.8; pullAheadSec; reliefLineKey; sfx };
  sneak?: { count: 0|1; seed: 'day-{day}-crackdown#insp-sneak'; afterEnterSec: [lo, hi]; act: 이동 없는 행동 id('phone'); tellSec: ≥0.4; staySec: 1~8 };  // T-411
  cutoff: { lineKey; coneOff: true }; bgmDuck: { mainVol; inSec; outSec };
};
crackdown.mood?: {                         // C 오늘의 팀 분위기·업무 스타일
  enabled: boolean;
  byDay: { [마감 날 13일]: MoodId }; endlessCycle: MoodId[4];   // 65일~: [((day−65)÷2) mod 4]
  labelKey;
  list: {
    quiet_floor:    { nameKey; descKey; cough: { radiusTiles: 기본~6; cooldownSec: ≥기본 } };
    snack_arrival:  { nameKey; descKey; event: { atClock; tellSec; sfx; sfxDetune; sfxNew; arrowTo; lineKey; prop };
                      pull: { n: 1~2; act; offsetsSec; distinctMembers: true } };
    slow_afternoon: { nameKey; descKey; window: [HH:MM, HH:MM]; forceAct; pull{n, offsetsSec, distinctMembers}; catchGainMul: 0.7~1 };
    buddy:          { nameKey; descKey; event: { atClock; pair: 'nearestSeats'; act; tellSec; leadLineKey; followLineKey; caughtLineKey };
                      sharedGauge; caughtBothReturn; neverFake: true; deferMaxSec };
  };
  traits: { seed: 'day-{day}-crackdown#trait'; assign: 'shuffleDistinct'; assignIgnore: ['gender','generation','rank'];
            labelKey; hintKey; hintFirstN; showSec;
            list: { [id]: { nameKey; icon; reactSecRange?; fakeChance?; speedTilesPerSec? } } };  // 3~4종, 이 세 효과 키만
};
```
- 이벤트 시각 규칙: `event.atClock` = 본 행동 시작, 전조는 `atClock − tellSec`. 시계→초는 막판 켬이면 구간별 선형(사양 §1-1).
- 새 문구 34키: `crack.finale.*` 3·`crack.fb.*` 3·`crack.insp.*` 9·`crack.mood.*` 13·`crack.trait.*` 6.
- 새 소리 후보 `sfxNew: sfx_snack_chime`(없으면 `sfx`로 재생, moments 관례).
- 새 그림 키: `ui/icon_returning`, `ui/trait_quick`·`trait_careful`·`trait_calm`·`trait_steady`, 소품 `prop_snack_box`(없으면 `iconFallback`·소품 생략).
- 검사기(T-402 블록): 세 블록 enabled bool, 점수·보상·확률형·성별 필드 이름 금지, 오디오·문구 키 존재, byDay·byRank의 세 블록 덮어쓰기 금지, A(막판 < 17:48 < 18:00, F 5~8초, planShare 0.2~0.35, 막판 away 금지, 동시 ≤ 3·간격 ≥ 0.8초, workNormalize true, BGM ≤ 1.1, 컷인 ≤ 0.8초·건너뛰기, 정지 프레임 ≤ 0.1초, 자리 점 = ★3 함수), B(1회, 17:20 이전·막판 전, 전조 ≥ 1.0초·화살표, 둘러보기 전조 ≥ 0.4초, 멈춤 0·화면 밖 무판정, 상승 ≤ 1.5/초·묶임 ≤ 2초·점검당 1회·뒤 콘 끔, 자리 업무 계속, 러시 간격 ≥ 0.8초·≤ 2건(T-410: ≥ max(0.8, 막판 간격)·≤ 4건·건수×간격 ≤ 8초), 직급 4종 looks, **13일 + 65·67일 시작 창 ≥ 1.0초**), C(13일 정확히, 연속 중복 금지, 종류당 ≥ 2회, 사건 전조 ≥ 0.4초·10:00~막판 전, pull 간격 ≥ 0.8초, 헛기침 반경·쿨다운 범위, 짝꿍 neverFake·자리 거리 배정, 업무 스타일 3~4종 ≥ 최대 팀 인원·별도 시드·성별 무시·효과 범위·허용 필드), 새 문구 추가 금칙어·글꼴·글자 수.
- 빌드 포함 크기(주석 `_` 제외 압축 전): finale 약 1.0KB, inspection 약 1.5KB, mood 약 2.0KB, 문구 약 1.8KB.

### 36-1. T-410 변경 내역 (schemaVersion 2 유지, 2026-12-22, D-264)
- 값 변경(키 의미 그대로): `inspection.window` [11:00, 14:00] → [11:00, 13:00], `inspection.rush.maxActs` 2 → 4·`gapSec` 0.8 → 1.6, `mood.list.buddy.deferMaxSec` 3 → 5, `mood.list.snack_arrival.pull.offsetsSec` [0, 0.8] → [0, 2.4].
- **새 키** `mood.traits.nameMinSec`(number, 0.5~1.0, 값 0.6): 업무 스타일 이름 말풍선 1명당 최소 표시 초. 코드는 T-409에서 이미 읽음(없으면 0.6) → 개발 작업 없음.
- **새 블록** `crackdown.funStars` { byRank?: {rankId: {stars: {s2NeedWork?, s3NeedWork?}}}, byDay?: {"일차": {stars: {…}}} }: finale·inspection·mood 중 하나라도 enabled일 때만 byRank → byDay 다음에 같은 얕은 병합으로 덮어씀. 셋 다 꺼지면 무시(끔 불변). ✅ T-411 연결(`crackdownRawFor`, byRank → byDay → funStars.byRank → funStars.byDay).
- 검사기: rush 범위 변경, `buddy.deferMaxSec` 3~6초, `traits.nameMinSec` 0.5~1.0초, `funStars` 키 제한(마감 날·직급 id, stars의 s2·s3만)·켬 상태 모든 날 s2 ≥ 1.0·s2 ≤ s3 ≤ 1.2. 실행 시 켬 상태 기준표 한 줄 출력.

### 36-2. T-411 변경 내역 (schemaVersion 2 유지, 2026-12-22, D-266 ①)
- **새 블록** `crackdown.inspection.sneak` { count: 0|1, seed: 'day-{day}-crackdown#insp-sneak', afterEnterSec: [1.0, 3.0], act: 'phone', tellSec: 0.6, staySec: 5 }: 점검 중 본부장이 층 위에 있는 동안(등장 + afterEnterSec 이후, cutoff 아님) 본부장 콘 밖·플레이어 시선 밖 자리 팀원 1명(시드)이 전조 뒤 자리 딴짓 1건. 그 팀원의 다음 대기 행동을 바꿔 씀(없으면 1건 추가). 동시 행동 상한·17:20 − 전조 − 1초 이전만. 블록 없음·count 0 = 기존 그대로. inspection이 꺼지면 읽지 않음(끔 불변).
- 검사기: count 0|1, act = 이동 없는 행동, tellSec ≥ 0.4, staySec 1~8, 0.5 ≤ afterEnterSec lo ≤ hi < 최소 층 위 시간, seed에 {day}·#insp 포함·점검 시드와 다름.

## 37. fun.json 재미 4종 블록 (T-415, REQ-051·D-269, schemaVersion 2 유지, 2026-12-23)
- 사양: `design/fun-expansion-spec.md`, 문구: `design/fun-expansion-copy.md`. 네 블록 모두 **새 선택 블록**이고 `enabled: false`로 들어갑니다. 블록이 없거나 꺼지면 지금 동작과 같습니다(끔 불변). 기존 키 의미·값 변경 없음 → schemaVersion 2 유지.
```ts
fun.journal?: {                         // P1 사무실 관찰 일지(표시·수집 전용, 판정 영향 0)
  enabled: boolean; fromDay: 3; offModes: ['crackdown'];
  seed: 'day-{day}-journal';              // 별도 RNG. 주섬주섬 배치 뒤 실행
  place: { cls: 'B'; detour: [2, 4]; fallback: 'A'; avoidMatsTiles: ≥2; useCraftPlace: true };
  trigger: { radiusTiles: 1; metric: 'chebyshev'; oncePerDay: true; stopsPlayer: false; phases: ['day','leave'] };
  marker: { frame: 'ui/journal_mark'; fallback; liftPx; bobPx; bobHz; seenAlpha; depth };
  bubble: { sec: 0.8~1.5; who: 'player'; waitIfBusyMaxSec; priority: 'lowest'; sfx; sfxVol; sfxDetune };
  hint: { key; firstN; sec; when: 'markerFirstOnScreen' };
  codex: { titleKey; cardKey; lockedKey }; storageKey: 'mt.journal.v1';
  entryCount: 32; lineKeyFormat: 'jr.j{nn}';   // 그날 칸 = (대상 날 순번) mod 32
};
fun.rumor?: {                           // P2 탕비실 소문(일차 고정 연재)
  enabled: boolean; labelKey; lineKeyFormat: 'rumor.{story}.{n}';
  stories: { [s1..s4]: { nameKey; sprite: 'teamlead'|'accomplice'|'senior'|'ceo'; days: number[6] } };
  show: { introBoard: true; prepIfNoCard: true; addSec: 0 };
  codex: { titleKey; cardKey; lockedKey }; storageKey: 'mt.rumor.v1';
};
fun.fridayLead?: {                      // P3 불금: 팀장님도 몰래 퇴근
  enabled: boolean; dayRange: [6, 27]; weekday: 4; modes: ['normal'];
  actor: { bossId: 'team_lead'; instance: 1 };
  startAfterSec: 2~8; deferMaxSec: ≤8;
  tell: { sec: ≥0.4; pose; sfx; lineKey; lineOnScreenOnly };
  walk: { speedMul; to: 'elevator'; ignoreGate: true; peekEverySec; peek: 'headTurn'; cone: 'none'; blocksPlayer: false };
  suspicionGain: 0; suppress: { talk: true; snitchReceiver: 'busy'; forcedLook: true };
  meet: { rangeTiles; needLineOfSight; bothOnScreen; oncePerDay: true; leadStopSec; leadLineKeys; playerLineKeys; playerDelaySec; lineSec: ≤0.8; playerExpr; sfx; stopsPlayer: false };
  elevator: { waitSec; sfx; meetRangeTiles; leadLineKey; playerLineKey };
  bag: { frame: 'prop/tote_bag'; fallback }; hint: { key; firstN; sec; when: 'tellStart' };
  statName: 'friMeet';                    // DayStats.friMeet 0/1(QA 집계용, 칭호·도전에 안 씀)
};
fun.challenge?: {                       // P4 출근부 도전 도장(표시만)
  enabled: boolean; fromDay: 1; toDay: 64; visibleAfterSelectUnlock: true;
  pick: 'rotate';                         // 모드 목록 L, i0 = (day−1) mod |L|, requires 만족 첫 템플릿
  noRecordIf: ('practice'|'trial'|'race'|'continued')[];
  stamp: { frame: 'ui/coupon_stamp'; cellPx: 10; resultScale: 2; sfx; sfxVol };
  storageKey: 'mt.stamps.v1';
  templates: { id; mode: 'sneak'|'crackdown'; requires?: { mission?: EventId; block?: 'backPass'|'combo'|...; minMissions?: n };
               when: StatCond[];            // fun.titles와 같은 형식·같은 condMet
               textKey }[];
};
```
- 새 저장 키(로컬 Storage, 서버 동기화 없음): `mt.journal.v1` {v:1, ids:string[]} · `mt.rumor.v1` {v:1, seen:string[] ('s1.3')} · `mt.stamps.v1` {v:1, days:number[]} · 첫 안내 카운터 `mt.jr.hint`·`mt.fri.hint`(기존 `mt.crack.*Hint`와 같은 firstN 방식).
- 새 문구 87키: `jr.*` 34, `codex.journal`·`codex.rumor`, `rumor.*` 30, `fri.*` 6(배열 2개 포함), `chal.*` 15.
- 새 그림 키: `ui/journal_mark`(8×8), `prop/tote_bag`(6×6). 없으면 fallback 도형. 도장은 기존 `ui/coupon_stamp` 재사용.
- 새 소리 없음(`sfx_pop`·`sfx_chair_creak`·`sfx_look_swish`·`sfx_elevator_ding` 재사용).
- 검사기(T-415 블록): 네 블록 존재·enabled bool, 보상·점수·확률·성별 필드 이름 금지, 문구 키 존재·EUC-KR·글자 수(일지 20·소문 20·편 이름 9·불금 16·도전 12), 금칙어(기존 세 목록 + 성별·나이·외모 지칭·고자질·감시 미화). P1: 32칸·문구 중복 0·시드 분리·cls B [2,4]·재료 2칸·정지 없음·재료 그림 금지·1~64일 대상 날로 32칸 전부. P2: 4편×6화·하루 1화·1~64·고자질 이야기 금지·대표님 이야기 데뷔 뒤·45~52일 ≥ 3화·addSec 0. P3: 10·15·20·25일 정확히·의심 0·콘 없음·전조 ≥ 0.4·startAfterSec 2~8·말풍선 ≤ 0.8초·길막·정지 없음. P4: 허용 통계만(시간·속도·의심·점수 통계 금지, 화장실 금지)·requires 허용 키·모드마다 requires 없는 템플릿·rotate·continued·trial 기록 금지, 1~15일 고른 도전 출력. 실행 시 `T-415 …` 한 줄 출력.
- 빌드 포함 크기(주석 `_` 제외 압축 전): journal 0.79KB, rumor 0.58KB, fridayLead 1.04KB, challenge 1.98KB, 문구 4.2KB(P1 1.6·P2 1.7·P3 0.3·P4 0.6).

## 38. REQ-053 진화·조합 안내·탭 이동 (T-425, schemaVersion 2 유지, 2026-12-25)
- 사양: `design/req053-spec.md`. 세 블록 모두 **새 선택 블록**이고 `enabled: false`입니다. 기존 키의 의미·값은 바꾸지 않았습니다(추가만) → schemaVersion 2 유지. 꺼진 동안 출력 불변(smoke·smoke:craft 통과 확인).
```ts
ranks.ranks[].look.evo?: {              // ① 진화 외형(남녀 공통). evolution.enabled일 때 look.palette·prop 대신
  outfit: 'basic_shirt'|'shirt'|'vest'|'jacket'|'suit';   // 설명용 이름(코드는 palette만 씀)
  palette: { shirt?: '#rrggbb'; shirt_sh?: '#rrggbb' };    // P(가운데)·p(옆선·아랫단). 밝은 P + 진한 p = 조끼·재킷
  hair: 0 | 1 | 2;                        // 머리 겹침 단계(직급 순서대로 줄지 않음)
  neck: string | null; hand: string | null;  // fx/rank_gear/<id>_<down|right>
  promoKey: string | null;                // evo.promo.<직급>
};
rules.characters.evolution?: {
  enabled: boolean; basis: 'max_reached_rank'; perkBasis: 'played_day_rank';
  hairStages: 3; hairFrame: 'fx/hair/{v}_h{stage}_{dir}'; hairDirs; hairStage0Overlay: false;
  hairDyFrom: 'art_head_dy'; hairHideIn: string[];   // 머리 모양이 다른 포즈는 겹침 숨김
  propSlots: ['neck','hand']; propFrame; seenStorage: 'mt.look.seen';
  catchUpCard: boolean; catchUpKey; charSelect: { previewRanks: RankId[]; noteKey };
  promo: { resultBeforeAfter: boolean; beforeAfterSec: 1.2; lineKey; introCine: 'in_promo' };
};
craft.guide?: {                         // ② 판 전 조합 안내
  enabled: boolean;
  prep: { mode: 'tab'; autoOpen: 'new_recipe'; maxRecipes: 4; showMats: boolean; footerKey; footerFirstN: 3 };
  inPlay: { button: boolean; anchor: 'bag_left'; stripSec: 3.0; pause: false; tapOutsidePassThrough: true; matTapHint: boolean };
  seenStorage: 'mt.craft.seen'; tutDay: { autoOpen: boolean };
};
rules.input.tapMove?: {                 // ③ 위치 탭 + A* 자동 이동(enabled면 inputScheme = tap_to_move로 봄, dpad·action·layout 무시)
  enabled: boolean; tapWhileMoving: 'stop_and_disguise'; tapWhileStopped: 'move_to_tile';
  tapOnSelfWhileStopped: 'resume_previous_destination'; hudTapDoesNotStop: true;
  snapRadius: 2; snapPrefer: ('hide_spot'|'mission_use')[]; releaseSnapMaxSec: 0.15;
  autoStartOnArrive: 'tapped_mission_only'; autoStartOnStop: ('seat'|'restroom_stall'|'gate')[];
  blocked: { waitSec: 0.5; autoRerouteExtraTiles: 0..12; waitIsStill: 'day_only'; leaveWaitWithDestIsMoving: true; hintKey };
  resumeAfterTalk: true; postTalkHoldInCone: true;
  pathPreview: { sec: 0.6; riskTiles: boolean; riskFrom: 'visible_static_cones' };
  chips: { tapAction: 'move_and_start'; leave: 'move_to_gate'; guideTrail: false };
  focusTapAnywhere: ('qte'|'talk'|'activity'|'gate'|'pack')[]; restroomExit: 'tap_exit_then_move';
  freezeMove: { confirmTaps: 2; withinSec: 0.6; hintKey };
  contextButton: { modes: ('crackdown'|'proto_seat')[]; sizePx: 36; side: 'hand_setting' };
  dash: { enabled: false; trigger: 'double_tap_destination'; withinSec; speedMul; movingPerSecMul ≥ 1; stopSlideSec ≤ 0.25 };
  crackdown: { tapMember: 'walk_to_adjacent_and_face'; tapNearSelfTiles: 1; nearSelf: 'turn_only'; coughButton: true };
  protoSeat: { seatChip: boolean; lureButton: boolean };
  stringSwap: { [oldKey]: newKey };      // 켜면 패드 전제 문구를 새 키로 교체
  bot: { reactSec: [mean, sd]; fingerSec; nextTapSec: [mean, sd] };   // QA 탭 봇
};
```
- 새 저장 키(로컬 전용, 클라우드 병합 제외): `mt.look.seen`(숫자, 마지막으로 전후 카드를 본 직급 순서), `mt.craft.seen`(레시피 id 배열). 기존 `mt.player.variant`·`controlHand` 키는 그대로(이전 작업 없음).
- 새 문구 40키: `evo.*` 9, `craft.guide.*` 9, `tap.*` 21, `settings.button_side` 1.
- 새 그림 키(아트 예정): `fx/hair/<m|f>_h<1|2>_<down|up|right|left>` 16, `fx/rank_gear/<tie|pin>_<down|right>` 4, 위험 점 1, 조합 '?' 버튼 1(선택). 없으면 겹침·점은 생략(fallback = 그리지 않음).
- 필드 이름 주의: 검사기는 `…Key`로 끝나는 값을 문구 키로 검사하므로 저장 키는 `seenStorage`로 둡니다.
- 검사기(T-425 블록): 진화 = enabled bool·perkBasis 고정·`{v}` 포함·직급마다 `look.evo`·머리 단계 0~2 비감소·성별 필드 금지·팔레트 역할 2개와 #rrggbb·빨강·초록·보라 계열 금지·문구 존재. 조합 안내 = inPlay.pause false·maxRecipes ≥ 키트 최대 레시피 수(현재 4)·`craft.guide.*` 24자·글꼴. 탭 이동 = 정지 탭 고정·releaseSnap ≤ disguiseSettleSec·우회 0~12·얼음 두 번 톡 0.3~1.0초·종종걸음 상승 배율 ≥ 1·미끄러짐 ≤ 0.25·stringSwap 키 존재·`tap.*`·`evo.*` 40자·금지 단어(확률·보상·나이·성별 고정관념)·`tap.*`에 패드 전제 표현 금지. 실행 시 `T-425 REQ-053 …` 한 줄 출력.
