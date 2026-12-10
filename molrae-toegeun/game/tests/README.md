QA(mt-qa-tester) 소유: 자동 플레이·밸런스 시뮬레이션 테스트를 두는 곳. src/core/는 Phaser 없이 import 가능.

## T-124 (탑다운 프로토타입) — game/ 에서 실행
- `bash tests/run-core.sh` — 코어 검증(결정성·입력·경로 퍼징·시선·의심·전조·threatOf)
- `bash tests/run-balance.sh [시드수=1000]` — 봇 3종 밸런스 시뮬레이터 → `qa/t124-balance.md`
- `node tests/browser/t124-browser.cjs [devUrl] [prodUrl]` — 개발 서버(`npx vite --port 5179`)와 빌드 미리보기(`npx vite preview --port 5180`)를 먼저 띄울 것. 스크린샷 → `qa/screenshots/`
- 타입 검사: `npx tsc --noEmit -p tests/tsconfig.json`
- `tests/.out/`은 번들·원자료 출력(생성물, 커밋 불필요)

## T-131 (1차 플레이어블: 하루 한 판) — game/ 에서 실행
- 기본은 고정 스냅샷 `tests/.out/t131-snap/`(측정 시점 커밋(T-131 최종: `e51a7f6`)의 game/ 복사본)에서 번들한다. 작업 트리 그대로 돌리려면 `QA_LIVE=1`.
  - 스냅샷 만들기: `git archive e51a7f6 game | tar -x -C tests/.out/t131-snap --strip-components=1` 후 `node_modules` 심볼릭 링크(`qa/t131-report.md` §0 참고)
- `bash tests/run-t131.sh core` — T-124 코어 검증(T-127 변경 반영: advance 분할은 끝나지 않는 층, (2,58) 탭 = 'here', 전조 기준 = 범위 최소값)
- `bash tests/run-t131.sh rules` — 말걸기·배경 동료·미션 5종·퇴근·전면광고 경계값 → `tests/.out/t131-rules.json`
- `bash tests/run-t131.sh balance [저작일 시드=300] [생성일 시드=100] [워커=4]` — 하루 전체 봇 3종 + 공정성 전수 검사 → `tests/.out/t131-balance.json`
- `bash tests/run-t131.sh trace <일차> <straight|disguise|novice> <시드> [시작초] [끝초]` — 한 판 틱별 재현(버그 재현 절차용)
- `node tests/browser/t131-browser.cjs [devUrl] [prodUrl]` — 스냅샷 폴더에서 `npx vite --port 5179`, `npx vite preview --outDir <빌드> --port 5180`을 먼저 띄울 것. 스크린샷 → `qa/screenshots/t131-*.png`
- 참고: `run-balance.sh`·`t124-browser.cjs`는 T-123 프로토(FloorSim 단판·`window.__mtSim`) 기준이라 지금 앱에는 맞지 않음(보존만 함)

## T-141 (최신 커밋, 미리보기 빌드 설정: 생성 맵·미션 v3·성별 시설·순회) — game/ 에서 실행
- 항상 작업 트리 그대로 번들(스냅샷 없음). 조립 옵션은 `lib/t141content.ts`(`?v3=1&gender=1`과 같음). 하니스는 `lib/t141.ts`(T-131 사본 + 새 미션 봇·zone_only 탐색·예산 맞는 미션 선택)
- `bash tests/run-t141.sh balance [1~15일 시드=200] [16~60일=60] [대표님 날=120] [61~200일=12] [워커=8] [성별 짝=20]` → `tests/.out/t141/bal-*.jsonl`, 집계 `python3 -I tests/sim/t141-tables.py`
- `bash tests/run-t141.sh tour [시작=6] [끝=200] [시드=5]` — 앉은 봇 순회(계획 대비 출발·도착, 실측−추정, 인사 hold, 반복, INT-08) → `tests/.out/t141/tour.json`
- `bash tests/run-t141.sh maps [--write]` — 3~200일 맵 해시 스냅샷(`qa/t141-map-hashes.json`)·폴백(G17)·남/여 동일·G4·G10·G15 → `tests/.out/t141/facility.json`
- `bash tests/run-t141.sh gap` — minGapSec 6/10/14/18 배치 간격 추종
- `bash tests/run-t141.sh trace <일차> <straight|disguise|novice|sit> <시드> [시작초] [끝초]` — 한 판 재현
- `bash tests/run-t141.sh phonecut [시드 수]` / `phonecut2` / `chipcaught` — 브라우저 장면 선정용 탐색
- 브라우저(프로덕션, D-114): `npx vite build --outDir tests/.out/t141/dist --emptyOutDir && npx vite preview --outDir tests/.out/t141/dist --port 5180` 후 `node tests/browser/t141-browser.cjs http://localhost:5180/ [all|load|char|phone|ad|inter|layout]`, 타이틀 복귀는 `node tests/browser/t141-title-return.cjs`(실제 rAF)

## T-168 (방향 패드 반영 재측정, D-127~D-134) — game/ 에서 실행
- 측정 대상은 고정 스냅샷 `tests/.out/t168-snap`(측정 커밋 `ce37990`의 game/ 사본, `COMMIT` 파일). `run-t168.sh`가 테스트 파일만 스냅샷에 복사해 번들하므로 작업 트리가 바뀌어도 결과가 흔들리지 않음. 작업 트리 그대로는 `QA_LIVE=1`, 출력 폴더는 `QA_OUT=<절대 경로>`(기본 `tests/.out/t168`, balance는 시작 때 그 폴더의 `bal-*.jsonl`을 지움)
- 봇 입력 층: `lib/padDriver.ts`(PadDriver, control-dpad §7-5 노이즈: 꺾기 지연·넘어가기·일찍 떼기·미끄러짐). 하니스 `lib/t168.ts`(T-141 사본, 입력은 `setPad`·`tapAction`·`tapChip`·`acceptOffer`만). η 보정: 표 값 ×`QA_PAD_SCALE`(기본 1.3) → 캐주얼 η 0.846
- `bash tests/run-t168.sh eta [끝 일] [시드] [노이즈…]` η 보정 탐색 · `balance 100 30 60 5 4 10` 본 측정 → 집계 `python3 -I tests/sim/t168-tables.py tests/.out/t168`
- `tour 6 200 5`(순회 도착률·인사 hold·during_tour·반복) · `maps [--write] [--to=400]`(`qa/t168-map-hashes.json`) · `rules`(패드 규칙 시나리오 + 미션 메타) · `gender [시드] [G9 시드]`(G7·G8·G9·G11·G12·G14·G16) · `g8`·`g11`(분해·보조)
- `whatif <이름>`(QA_DATA_DIR로 보정안 데이터 사본 비교, 사본 `tests/.out/t168/data-eta`) · 재현: `dbgrest`(BUG-027), `lead <일> <시드> <시작초> <끝초> [인물] [봇]`(BUG-028), `dbgbump`·`dbggate`
- 브라우저: 스냅샷 폴더에서 `npx vite build --outDir ../t168/dist --emptyOutDir && npx vite preview --outDir ../t168/dist --port 5180`, 개발 서버 `npx vite --port 5179`. `node tests/browser/t168-browser.cjs <url> <prod|dev> [all|load|hand|tut|touch|ad|inter|layout|bubble|char]`. 개발 모드가 1일차 입력을 `tests/.out/t168/rec-tut.json`에 기록하고 프로덕션 모드가 같은 프레임에 재생. 광고 장면 입력은 `caughtplan`(헤드리스 탐색)

## T-184 (T-182·T-183·T-185·T-186, D-151~D-157 반영 재측정) — game/ 에서 실행
- 측정 대상은 고정 스냅샷 `tests/.out/t184-snap`(커밋 `c531257`, `COMMIT` 파일). `run-t184.sh <이름>`은 `sim/t184-<이름>.ts`가 있으면 그것, 없으면 `sim/t168-<이름>.ts`를 번들(출력 `tests/.out/t184`, `QA_OUT`으로 변경, `QA_LIVE=1`이면 작업 트리)
- 하니스 `lib/t184.ts`(T-168 사본 + 아이템 훅 `RunOpts.items`·`cloakShadowSec`, 선행 길이 분포·위/아래 분류, D-154 `pressedAt`·`tellStartedAt`, 망토 계측)
- `balance 100 30 60 5 4 10`(T-168과 같은 시드) → 집계 `python3 -I tests/sim/t184-tables.py tests/.out/t184`
- `maps [--write] [--to=400]` → `qa/t184-map-hashes.json`(T-168 스냅샷 대비 변경일, 정의로운 동료 7일 창) · `rules`(BUG-027 재검증·화장실 parity 식·미션 메타)
- `guard [끝 일] [시드] [워커]` + `guard sum`(INT-07 무반응 성립·0.3초 반응 취소) · `items [1~10일 시드] [11~60일 시드] [워커]` + `items sum`(I-1~I-9)
- `g4flip [시드] [워커]` + `g4flip sum`(같은 맵에서 내 화장실 쪽만 뒤집은 짝, mineSide.slot 이름 교체) · `g24 40 4`(G2·G3 확대) · `gender 4 6` · `g8 60 2` · `tour 6 200 5` · `tourglance`(뒤돌아보기 확률별)
- 재현: `leadrel`(선행 미달 판 위/아래 분류; T-168 비교는 `QA_OUT=$PWD/tests/.out/t168 bash tests/run-t168.sh leadrel184`), `lead <일> <시드> <시작> <끝> [인물] [봇]`(BUG-032), `commit <일> <시드> <시작> <끝> [봇] [인물]`(D-154 첫 칸 보장)
- 브라우저: 스냅샷 폴더에서 `npx vite build --outDir ../t184/dist --emptyOutDir && npx vite preview --outDir ../t184/dist --port 5180`, 개발 `npx vite --port 5179`. 광고 장면 입력은 `bash tests/run-t184.sh caughtplan 8,6,9 > tests/.out/t184/caughtplan.json`. `node tests/browser/t184-browser.cjs <url> <dev|prod> [all|…|rest]`(dev를 먼저: rec-tut·rec-rest 기록)

## T-189 (T-187·T-188·T-190, D-158~D-162 반영 재측정) — game/ 에서 실행
- 스냅샷 `tests/.out/t189-snap`(커밋 `dbf2e66`). `run-t189.sh <이름>`은 `sim/t189-<이름>` → `t184-` → `t168-` 순으로 찾음(출력 `tests/.out/t189`)
- 하니스 `lib/t189.ts`(T-184 사본 + 말걸기 취소 때 패드 누름/뗌·단계(`talk[a].cancelPad`), 퇴근 말걸기 수(`leaveTalks`), 들름 마주침(`facilitySeen`))
- `balance 100 30 60 5 4 10` → `python3 -I tests/sim/t189-tables.py tests/.out/t189` · `maps`(T-184 스냅샷 대비) · `rules`(BUG-033 기대값: 막힌 방향 = 토스트 0·active, 막혔다 열리면 이탈)
- `g2pair [시드] [워커]` + `g2pair sum`(BuildOptions.relationOverride로 director same/other 같은 맵 짝: G2·G3) · `g4flip` · `guard`(+ `guard sum`: 취소 패드 상태 분리, D-162) · `items`(+ `items sum`: D-161 I-1 시간 이득 정의, 망토 비교 구간 20초)
- 재현: `leadrel`(선행 미달 위/아래), `movelead`(운동화 판 미달, BUG-034)
- 브라우저: `node tests/browser/t189-browser.cjs <url> <dev|prod> [all|rest|…]`(rest 단계에 벽 방향 입력 = 토스트 0 확인)

## T-193 (T-191·T-192·T-194, D-163~D-165 반영 재측정) — game/ 에서 실행
- 스냅샷 `tests/.out/t193-snap`(커밋 `bc2c43e`). `run-t193.sh <이름>`은 `t193-` → `t189-` → `t184-` → `t168-` 순으로 찾음(출력 `tests/.out/t193`)
- 하니스 `lib/t193.ts`(T-189 사본 + 선행 미달 분류 키에 직전 1초 방향 전환 전조 여부 `tt1/tt0`)
- 나머지 사용법은 T-189와 같음. 추가: `turntell`(D-164 확대 실험: 아이템 없는 판 콘텐츠 사본에 includeTurnTell을 켜 선행 미달·분당 화살표 비교, 제품 코드 불변)
