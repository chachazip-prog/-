# 재미 2차 문구 검수 (T-207)

- 작성: mt-compliance / 2026-12-08
- 대상: `game/data/strings.ko.json` 신규 약 51키. 콤보 `toast.combo`·`toast.combo_break`, 등 뒤 `toast.back_pass`, 추궁 타임 `excuse.*` 38키, 하이라이트 `hl.excuse_caught`·`hl.excuse_ok`·`hl.combo`·`hl.back_pass`, 칭호 `title.combo_master`·`title.back_pass`(이름·설명)
- 참고: 이전 검수 `compliance/fun-copy-review.md`(T-202), D-004, D-017, D-087·D-088, D-140
- 참고: 신규 키는 `combo.*`·`backpass.*` 접두어가 아니라 `toast.combo*`, `toast.back_pass`, `hl.combo`, `hl.back_pass`, `title.combo_master.*`, `title.back_pass.*`로 들어 있음 [확인]
- 판정: 통과 / 통과(참고) / 수정. 심각도: 출시 차단 / 수정 권장 / 참고
- 점검 기준: 공감 코미디 톤, 비하·성별·나이 고정관념·음주·실존 상표 금지, 남 탓·고자질 조장 없음, '실력 랭킹' 금지, 근무 태만 풍자 범위
- 점검 방법: 저장소 문구 직접 열람 [확인]. 법률 자문 아님.

## 0. 요약

| 구분 | 결과 |
|---|---|
| 출시 차단 | 0건 |
| 수정 권장 | 2건: `excuse.wrong.director`(안경 지문, 그림 불일치), `toast.back_pass`(단위 없는 +{n}) |
| 참고 | 3건: 의자·그림자 변명(사물 탓 개그), 변명 미화 우려, 칭호 숫자 일치 |
| 금칙 점검 | 비하·성별·나이·음주·실존 상표·'실력'·'랭킹'·포인트·경품 표현 없음 [확인] |
| 남 탓·고자질 | 변명 13개 모두 자기 행동 설명이거나 사물 개그. 특정 동료를 지목하거나 이르는 문구 없음 [확인] |

## 1. 콤보·등 뒤 토스트

| 키 | 문구 | 판정 | 비고 |
|---|---|---|---|
| `toast.combo` | 연속 무사고 {n}! 점수 {mul} | 통과 | 게임 점수 배율임이 '점수'로 드러남. 금전 오해 없음 |
| `toast.combo_break` | 앗… 연속 {n}에서 끊겼다 | 통과 | 실패를 탓하지 않는 위로 톤 |
| `toast.back_pass` | 스릴! 등 뒤로 슥 +{n} | **수정**(수정 권장) | 단위 없는 '+{n}'은 금전·포인트로 읽힐 수 있음. 수정안: `스릴! 등 뒤로 슥 +{n}점` |

## 2. 추궁 타임 `excuse.*`

### 2-1. 상사 질문·정답 반응

| 키 | 문구 | 판정 | 비고 |
|---|---|---|---|
| `excuse.title` | 추궁 타임! | 통과 | |
| `excuse.ask.senior` | 어? {name} 씨, 지금 뭐 해요? | 통과 | 존댓말, 추궁이 아닌 호기심 |
| `excuse.ask.team_lead.1` | {name} 씨, 잠깐. 지금 뭐 해요? | 통과 | |
| `excuse.ask.team_lead.2` | {name} 씨? 지금… 뭐 하는 중이에요? | 통과 | |
| `excuse.ask.director` | {name} 씨, 지금 무슨 일이죠? | 통과 | |
| `excuse.ask.ceo` | {name} 씨, 지금 무슨 업무 중이에요? | 통과 | |
| `excuse.ask.hr_inspector` | {name} 씨, 지금 뭐 하시는 중이죠? | 통과 | |
| `excuse.ask.security_guard` | 저기요, {name} 씨. 지금 어디 가세요? | 통과 | |
| `excuse.ask.default` | {name} 씨, 지금 뭐 해요? | 통과 | |
| `excuse.ok.senior` | 아, 그렇구나. 수고해요~ | 통과 | |
| `excuse.ok.team_lead.1` | 아, 그래요? 수고~ | 통과 | |
| `excuse.ok.team_lead.2` | 오… 그럼 계속해요. | 통과 | |
| `excuse.ok.director` | 흠. 좋습니다, 계속하세요. | 통과 | |
| `excuse.ok.ceo` | 그래요, 수고 많아요. | 통과 | |
| `excuse.ok.hr_inspector` | (펜을 내려놓는다) 네, 알겠습니다. | 통과(참고) | 인사팀 소품은 결재판·클립보드(1차 §3). 펜은 자연스럽지만 아트에서 그리지 않을 경우 `(클립보드를 내린다)` 가능 |
| `excuse.ok.security_guard` | 아, 네. 들어가세요. | 통과 | |
| `excuse.ok.default` | 아, 그래요? 수고~ | 통과 | |

### 2-2. 오답 반응·시간 초과

| 키 | 문구 | 판정 | 비고 |
|---|---|---|---|
| `excuse.wrong.default.1` | …네? 그게 무슨… | 통과 | |
| `excuse.wrong.default.2` | {name} 씨, 잠깐 얘기 좀 해요. | 통과 | 호출이지 협박·폭언 아님 |
| `excuse.wrong.team_lead` | …{name} 씨, 잠깐 저 좀 봐요. | 통과 | |
| `excuse.wrong.director` | (안경을 고쳐 쓴다) …자세히 들어 봅시다. | **수정**(수정 권장) | 본부장 스프라이트에 안경이 없음(1차 E6, `shrug.director.1`과 같은 문제). 수정안: `(금 배지를 매만진다) …자세히 들어 봅시다.` |
| `excuse.wrong.walk` | 사무실 안에서요? | 통과 | |
| `excuse.wrong.shadow` | 그림자도 {name} 씨잖아요. | 통과 | 말장난 |
| `excuse.wrong.chair` | 의자 탓은 처음 듣네요. | 통과(참고) | 사물 탓 개그라 남 탓 조장 아님 |
| `excuse.timeout` | …{name} 씨? 대답이 없네요? | 통과 | |

### 2-3. 변명 선택지 13개

| 키 | 문구 | 판정 | 비고 |
|---|---|---|---|
| `excuse.opt.dentist` | 치과 예약이 있어서요… | 통과 | |
| `excuse.opt.drink` | 손님 드릴 음료예요! | 통과 | 음료는 커피·차 연상. 주류 연상 없음 |
| `excuse.opt.parcel` | 부서 비품 왔대서요 | 통과 | |
| `excuse.opt.print` | 회의 자료 뽑았어요 | 통과 | |
| `excuse.opt.nap` | 눈 감고 회의 리허설 중 | 통과 | 쪽잠 풍자 |
| `excuse.opt.price` | 경쟁사 가격 조사입니다 | 통과 | 실존 기업 지칭 없음 |
| `excuse.opt.snack` | 당 충전해야 일이 돼요 | 통과 | |
| `excuse.opt.chat` | 옆 팀이랑 업무 협의요 | 통과 | 특정 동료 지목 없음, 고자질 아님 |
| `excuse.opt.seat` | 업무 메신저 보던 중 | 통과 | |
| `excuse.opt.air` | 잠깐 바람 쐬고 왔어요 | 통과 | |
| `excuse.opt.walk` | …산책 중이었습니다 | 통과 | 오답용 |
| `excuse.opt.shadow` | 제 그림자가 한 거예요 | 통과(참고) | 비현실 개그로 남 탓 조장 아님 |
| `excuse.opt.chair` | 의자가 저절로 굴러갔어요 | 통과(참고) | 위와 같음 |

## 3. 하이라이트·칭호

| 키 | 문구 | 판정 | 비고 |
|---|---|---|---|
| `hl.excuse_caught` | 변명 한마디에 모든 걸 걸었다… | 통과 | 비하 없음 |
| `hl.excuse_ok` | 추궁 타임, 변명 한마디로 넘겼다 | 통과(참고) | 거짓말 미화로 읽힐 여지는 낮음(풍자). 외부 카피에서는 쓰지 않음(D-017) |
| `hl.combo` | {n}연속 무사고! 오늘 발걸음이 가벼웠다 | 통과 | |
| `hl.back_pass` | 상사 등 뒤를 {n}번 스쳐 지나갔다 | 통과 | |
| `title.combo_master.name` | 무사고 행진 | 통과 | 6자 이하 중립 |
| `title.combo_master.desc` | 몰래 할 일 3개를 연속 무사고로 하고 칼퇴했어요 | 통과(참고) | 숫자 3이 `fun.json`·`daySim` 조건 값과 같은지 개발·기획 확인 필요 |
| `title.back_pass.name` | 그림자 사원 | 통과 | '투명 사원'과 같은 은신 계열 |
| `title.back_pass.desc` | 하루에 상사 등 뒤를 3번 지나가고 칼퇴했어요 | 통과(참고) | 숫자 3 일치 확인 필요. 칼퇴 조건 포함됨 |

## 4. 정책 관점 메모

- 결과 기반 토스포인트·확률형 보상: 콤보 배율·등 뒤 가산은 게임 점수이고 칭호는 기기 표시라 해당 없음 [추정, 1차 R1·R2와 같은 구조]. 추궁 타임의 정답·오답이 확률로 정해지는지는 이번에 확인하지 않음. 확률 결정 시 보상이 포인트가 아니므로 쟁점은 낮음 [확인 필요: 기획]
- 근무 태만 풍자 범위: 변명으로 넘기는 구조는 공감 코미디로 판단 [추정]. 앱인토스 검수 반려 기준 원문은 여전히 [확인 필요](앱인토스 콘솔 검수 가이드 또는 파트너 고객센터).

## 5. 반영 요청

| 키 | 현재 | 수정안 | 심각도 |
|---|---|---|---|
| `excuse.wrong.director` | (안경을 고쳐 쓴다) …자세히 들어 봅시다. | (금 배지를 매만진다) …자세히 들어 봅시다. | 수정 권장 |
| `toast.back_pass` | 스릴! 등 뒤로 슥 +{n} | 스릴! 등 뒤로 슥 +{n}점 | 수정 권장 |
