# 몰래퇴근 보조 서버 (T-216, D-182 B안)

Cloudflare Workers + D1 + KV, **무료 플랜만** 씁니다. 게임 판정은 하지 않고 판 사이의 보조 기능만 맡습니다. 서버가 없거나 장애가 나도 게임은 휴대폰 단독으로 그대로 돌아갑니다.
현재 상태: 코드와 로컬 테스트만 있습니다. **배포·연동 전**이고, 게임 쪽 기능 플래그도 꺼져 있습니다.

## 1. 기능과 엔드포인트
| 기능 | 엔드포인트 | 규칙 |
|---|---|---|
| 세션 | `POST /v1/session {anonKey}` | 토스 익명 사용자 키(§5 표기 참고)를 토스 API로 검증한 뒤 30일 토큰을 줍니다. 키 원문은 저장하지 않고, 내부 id는 HMAC(pepper, 키)의 앞 32자입니다. 세션 저장이 없어 쓰기가 0입니다 |
| 진행 저장 | `POST /v1/save/get`, `/v1/save/put {score, body}` | 진행 점수가 큰 쪽이 이기고, 같으면 새로 올린 쪽을 씁니다. 본문은 16KB 이하입니다 |
| 소모성 주문 | `POST /v1/orders/claim {orderId, sku}`, `/v1/orders/list` | 주문 id당 한 번만 기록합니다(멱등). 다른 계정이 같은 주문을 가져가려 하면 409입니다. 상태는 토스 파트너 API(mTLS)로 확인하고, 인증서가 없으면 mock으로 확인합니다 |
| 원격 설정 | `GET /v1/config` | KV `config:current`의 정적 JSON을 엣지 캐시 300초로 내려줍니다 |
| 초대 양방향 | `POST /v1/invites/create {code}`, `/accept {token, code?}`, `/mine {since}` | 링크에는 기존 숫자 코드(D-143) + 숫자 10자리 토큰만 넣습니다. 서버는 짝 정보만 저장하고 보상은 없습니다. 생성은 하루 10개, 토큰당 수락 20명, 30일 뒤 삭제합니다 |
| 삭제 요청 | `POST /v1/me/delete` | 저장·초대·짝을 삭제합니다. 주문은 사용자 연결만 끊습니다. 게임 설정 화면 '서버 기록 삭제'에서 호출하고, 성공하면 그 기기는 이후 서버에 올리지 않습니다 |
| 소셜(T-242, REQ-039) | `GET /v1/ghost/{id}`·`GET /v1/notes?floor=`·`GET /v1/social/today`(공개, 엣지 캐시), `POST /v1/ghost/create`·`/v1/ghost/react`·`/v1/notes/put`·`/v1/social/sync` | 응답에 가명 id 없음, 정해진 id 형식만(자유 입력 없음), 보상 없음. 도전장 하루 5·30일, 쪽지 하루 2(교체 포함)·층당 60·14일, 도움 하루 10. 동기화 횟수는 기기에서만 세고 서버는 가명 id·IP 메모리 레이트리밋. 소셜 쓰기는 하루 예산 60%에서 503 `social_paused`(진행 저장은 계속). 삭제 요청 시 소셜 5테이블 내 행 삭제(누른 도움 표시는 helpful에서 차감) |
| 정리(cron) | 매일 03:17 KST | 초대·짝 30일(초대가 지워지면 짝도 함께), 미접속 저장 400일, 주문 5년(`ORDER_RETAIN_DAYS` 1827), 사용량 기록 14일이 지나면 지웁니다 |

## 2. 무료 한도와 과금 차단
| 자원 | 무료 한도 [검색, Cloudflare 문서, 2026-12-08] | 우리 사용(추정) | 초과 시 |
|---|---|---|---|
| Workers 요청 | 하루 10만, 요청당 CPU 10ms | 하루 실행 1회당 약 3~6회 → DAU 약 2만까지 | 요청 실패(1027), **무료 플랜은 요금이 없음** → 게임은 로컬로 계속 |
| D1 쓰기 | 하루 10만 행 | 판 끝 저장 1회 + 예산 계수 1 | 2026-09-01부터 초과 쿼리 실패. 그 전에 `DAILY_WRITE_BUDGET`(4만)에서 503 paused |
| D1 읽기 | 하루 500만 행 | 적음 | 실패 |
| KV 읽기/쓰기 | 하루 10만 / 1천 | 설정 읽기는 엣지 캐시, 쓰기는 배포 때만 | 실패 |
- **과금 차단의 핵심은 계정을 Workers Free 플랜으로 두고 결제 수단을 등록하지 않는 것**입니다. 유료 전환($5/월)은 오너 승인 사항입니다(D-182 지출 0원).
- 서버가 503(paused)이나 429·5xx를 주면 클라이언트는 `pauseHoursOnLimit`(24시간) 동안 서버를 부르지 않습니다.
- 긴급 중지는 `PAUSED = "1"`로 재배포합니다.

## 3. 오너가 할 일(배포 시점, 외부 행위)
1. 사업자 등록 → 앱인토스 콘솔에서 파트너 API용 **mTLS 인증서 발급**을 받습니다(발급 절차는 콘솔·문서 확인).
2. Cloudflare 계정을 만들고 Free 플랜을 유지합니다(결제 수단 미등록).
3. 앱인토스 문서에서 다음을 확인해 PM에게 전달합니다.
   - ① 미니앱 Origin(SDK 3.x 기준) → `ALLOWED_ORIGINS`
   - ② 주문 상태 조회 API 경로·응답 예시 → `TOSS_ORDER_STATUS_PATH`, `src/toss.ts parseOrder`
   - ③ 익명 키 검증 응답 예시 → `parseVerify`
   - ④ 외부 도메인 호출에 콘솔 등록이 필요한지 여부
4. 개인정보 처리방침에 아래 §5 항목을 반영합니다(컴플라이언스 검토 후).

## 4. 배포 절차(개발 담당, 오너 승인 후)
```bash
cd server
npx wrangler@<확인 후 고정> login
npx wrangler d1 create molrae-db            # 출력된 id → wrangler.toml database_id
npx wrangler kv namespace create CONFIG      # 출력된 id → wrangler.toml kv id
npx wrangler d1 execute molrae-db --remote --file=./schema.sql
npx wrangler secret put SESSION_SECRET       # 32자 이상 무작위
npx wrangler secret put USER_PEPPER          # 32자 이상 무작위, 바꾸면 기존 기록과 연결이 끊김
npx wrangler mtls-certificate upload --cert cert.pem --key key.pem --name toss-partner   # → wrangler.toml [[mtls_certificates]] 주석 해제
# wrangler.toml: MODE="toss", ALLOWED_ORIGINS, TOSS_ORDER_STATUS_PATH 채우기
npx wrangler deploy
npx wrangler kv key put --binding=CONFIG config:current '{"v":1,"version":"2026-12-xx","set":{}}' --remote
```
- 게임 쪽 연결은 빌드 환경 변수 `VITE_CLOUD_BASE_URL=https://molrae-toegeun-api.<계정>.workers.dev`와 데이터 `server.json`(§6)의 `enabled: true`, 기능별 플래그로 켭니다.
- wrangler는 설치하지 않았습니다(배포할 때 버전을 고정해 `npx`로 실행). 무료 플랜에서 `mtls_certificates`를 쓸 수 있는지는 [추정]이라 배포 전에 확인해야 합니다.

## 5. 개인정보 처리 항목(컴플라이언스 검토용)
| 항목 | 내용 | 목적 | 보관 | 비고 |
|---|---|---|---|---|
| 가명 사용자 id | 토스 익명 사용자 키(아래 표기 참고)의 HMAC 앞 32자. 원문 키는 저장하지 않음 | 기기 변경 시 진행·아이템 복원, 초대 짝 | 마지막 저장 후 400일 / 삭제 요청 시 즉시 | 토스 키 자체는 세션 발급 때 토스 검증 API로 전달만 함 |
| 진행 기록 | 해금일·별·날짜별 점수·커리어 점수·월급(게임 재화)·본 안내·칭호·아이템 가방 | 클라우드 저장 | 위와 같음 | **회사 이름(D-136)·받은 동료 코드·소리 설정은 올리지 않음** |
| 주문 기록 | 주문 id·상품 SKU·상태·기록 시각 | 소모성 아이템 복원, 중복 지급 방지 | **5년 뒤 cron 삭제**(전자상거래법 시행령 제6조, D-185). 삭제 요청 시 사용자 연결은 즉시 끊음 | 결제 금액·결제 수단 없음 |
| 초대 짝 | 토큰(숫자 10자리), 보낸 사람·받은 사람 가명 id, 각자의 외형·별명 번호 | 받아 준 친구를 보낸 사람 게임에 도우미로 표시 | 초대 생성 후 30일(초대가 지워질 때 짝도 함께 삭제, 테스트로 확인) | 이름·닉네임·연락처 없음, 보상 없음 |
| 접속 기록 | Cloudflare 플랫폼 기본 로그(IP 등, 우리 코드는 남기지 않음) | 운영 | Cloudflare 정책 | 확인 필요 |
| 처리 위탁·국외 이전 | Cloudflare, Inc.(미국) — Workers·D1·KV | 서버 운영 | — | **위탁 + 국외 이전 고지 필요 [추정: 개인정보보호법 일반 원칙]** |
- **키 표기(정정, D-185)**: 게임 코드는 `User.getAnonymousKey()`를 부르고 결과의 `hash`를 씁니다. SDK 3.10.0 타입 정의에서 `getUserKeyForGame`은 "v2 호환용 별칭, `getAnonymousKey` 또는 `User.getAnonymousKey`를 사용" 하라는 deprecated 함수입니다. 즉 3.x에서는 같은 함수의 옛 이름입니다 [확인-타입: `dist/index.d.ts` v2-compat]. 다만 게임 카테고리 앱에서 받은 값에도 파트너 서버의 익명 키 검증 API(`x-anon-key`)를 쓸 수 있는지는 **[확인 필요: 앱인토스 문의 SV-03]**입니다.
- 동의: 익명 키는 토스 로그인이나 별도 동의 없이 받을 수 있는 것으로 보입니다 [검색]. 서버 저장 사실은 처리방침에 고지해야 합니다. 동의 화면 필요 여부는 컴플라이언스 판단입니다.
- 삭제 요청: 설정 화면에 '서버 기록 삭제' 버튼이 있습니다(서버 기능이 하나라도 켜졌을 때만 보임). 같은 크기 버튼 두 개(지우기·취소)로 된 확인 창을 거치고 결과는 토스트로 알립니다. 문구 키는 `settings.server_delete*` 6개이고, 기획이 추가하기 전까지 `ui/v4ui.ts` 임시 문구를 씁니다. 삭제에 성공하면 그 기기는 서버 사용을 멈추며, 다시 켜는 UI는 없습니다.

## 6. 게임 쪽 연동(game/src/cloud/)
- 기본값은 꺼짐입니다. `game/data/server.json`이 없으면 전부 꺼진 상태로 지금과 똑같이 동작합니다(기획에 테이블 추가 요청).
- 제안 스키마:
```json
{ "enabled": false, "baseUrl": "",
  "features": { "save": false, "inventory": false, "remoteConfig": false, "invites": false },
  "timeoutMs": 3000, "uploadMinIntervalSec": 60, "configRefreshHours": 6, "pauseHoursOnLimit": 24, "inviteTokenParam": "ir",
  "remoteConfig": { "allow": [
    { "path": "ads.interstitial.everyNGames", "kind": "number", "min": 3, "max": 6 },
    { "path": "ads.interstitial.maxPerDay", "kind": "number", "min": 0, "max": 5 },
    { "path": "ads.interstitial.enabled", "kind": "boolean", "offOnly": true },
    { "path": "items.enabled", "kind": "boolean", "offOnly": true } ] } }
```
  - 허용 목록은 광고를 '덜' 보여 주는 방향과 기능 끄기(킬 스위치)만 예시로 넣었습니다. 가격·확률·보상 경로는 넣지 않습니다. 밸런스·이벤트 경로는 기획이 정합니다.
- 동작 요약(로컬 우선)
  - 원격 설정: 앱을 시작할 때 '지난번에 받아 둔 설정'만 적용하고, 새 설정은 다음 실행부터 씁니다(판 도중에는 바뀌지 않음).
  - 진행 복원: 이 기기가 새것이면 즉시, 아니면 다음 실행 때 적용합니다.
  - 모든 통신은 3초 제한이고, 실패하면 조용히 로컬로 계속합니다.
  - 로컬 시험: `?cloud=1&cloudUrl=http://127.0.0.1:8787`(mock 플랫폼 전용), `?anonKey=다른값`으로 다른 사용자를 흉내 낼 수 있습니다.

## 7. 검사
```bash
cd server && npm run typecheck && npm test      # 의존성 설치 없이 game/node_modules의 tsc·esbuild 사용
npm run bundle                                   # 배포 번들 크기 확인(.cache/worker.js)
```

## 8. 한계·추정
- 토스 API 경로·응답 모양: 익명 키 검증은 검색으로 확인했지만 주문 상태 조회 경로는 미확인입니다(환경 변수로 주입).
- 두 기기를 번갈아 쓰면 '진행 많은 쪽'의 저장본(가방 포함)을 따릅니다. 진행이 적은 기기에서 쓴 아이템 사용·광고 보상은 사라질 수 있습니다(단순 규칙 선택).
- 초대를 받은 사람이 자기 동료 코드를 한 번도 보낸 적이 없으면, 서버가 가명 id로 정한 기본 모습(1~6)·별명(1~20)으로 보낸 사람 쪽에 표시합니다(D-184, T-469에서 구현).
- mock 결제의 주문 id(`mock-1`…)는 기기마다 겹치므로, 로컬에서 여러 사용자로 시험하면 409가 날 수 있습니다(정상 동작).
