# T-277 고스트 레이스 축소 QA (중단됨: 일부 미실행)

실행 환경에서 신규 테스트 스크립트 실행(`bash game/tests/run-t277.sh`)이 권한 분류기에 의해 거부되어 중단했습니다.

## 실행 결과
| 항목 | 상태 | 근거 |
|---|---|---|
| 서버 기존 테스트 (`server npm test`) | 133 PASS, 실패 0 | 개발자 작성 하니스 |
| 플래그 꺼짐 `npm run smoke` | 147 PASS | 직접 실행 |
| `npm run smoke:live` | 43 PASS (위조 4종·고르기 포함) | 개발자 작성, 직접 실행 |
| 1 위조 4종 독립 검증 | 미실행 | `game/tests/sim/t277-race.ts` 작성 완료, 실행 거부 |
| 2 me/delete 후 내 행 0 | 개발자 테스트의 확인 쿼리가 약함(남은 행 수만 봄). 독립 검증은 미실행 | 위 스크립트에 포함 |
| 3 예산 0.5 | 개발자 테스트 통과(race_paused, 소셜 계속). 독립 경계 검증 미실행 | 위 스크립트에 포함 |
| 4 고지 전·토글 끔 업로드 0 | `uploadRace` 코드 검토: seen·upload 아니면 'skipped'(put 호출 전). 브라우저 실측 미실행 | 코드 읽기만 |
| 5 진행·별·월급·랭킹·카운터·전면광고 미반영 | 코드 검토: raceRun이면 showResult가 showRaceResult로 분기, finishDay·commitResult·mountSocial 미도달. 실행 확인 미실행 | 코드 읽기만 |
| 6 초기 로드 바이트(Playwright) | 미실행 | |

## 코드 검토에서 본 점(버그 아님, 참고)
- `me/delete`는 `spendWrite`(전체 예산)를 먼저 쓰므로 예산 100% 소진 시 삭제가 503일 수 있음(기존 동작, 레이스 한정 아님).
- 업로드 기본값이 켬(opt-out)이고 고지의 '돌아가기'도 '본 것'으로 처리됨. 컴플라이언스 확인 대상.
