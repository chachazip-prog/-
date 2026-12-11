# T-277 고스트 레이스 축소 QA (커밋 66830c4 기준)

| 항목 | 결과 | 근거 |
|---|---|---|
| 1 위조 4종 | PASS | `bash game/tests/run-t277.sh` 14/14. 14개 층 x 4종. 벽 통과 14/14(wall), 순간이동 14/14(jump), 출구 미도달 14/14(exit), 정상 대조 14/14 통과. 4종 모두 서버 형식 검사는 통과(받는 기기가 유일 방어선) |
| 1 참고 | 약점 | '최단 미만'은 전부 time_range(20초 미만)로 걸러져 too_fast 분기는 이 하니스로 검증 못 함. 20초 이상 층에서의 too_fast는 개발자 smoke:live가 커버(미독립 검증) |
| 2 me/delete | PASS | 내 행 2(오늘+어제) -> 0, 남의 행 유지, 예산 100% 소진 시에도 삭제 200 |
| 3 예산 0.5 | PASS | writes 49에서 put 200, 50에서 503 race_paused(행·예산 증가 없음), top/friends 읽기 200, 도전장 쓰기 200, 60에서 social_paused |
| 4 업로드 게이트 | PASS | 브라우저(`tests/browser/t277-upload.cjs`): 동의 안 봄(기본)·토글 끔·안 봄+켬 = skipped(put 0), 봄+켬 = put 1 |
| 5 판 미반영 | 코드 검토만(실행 미실행) | raceRun이면 showResult가 showRaceResult로 분기해 finishDay·commitResult·mountSocial 미도달. 실제 판 자동 플레이 확인은 못 함 |
| 6 smoke 147 | PASS | `npm run smoke` 147 PASS(앞선 실행) |
| 6 초기 로드 | PASS | 프로덕션 빌드(vite preview, 360x640) 응답 본문 합계 1,684,580B(기준 2,000,000B), 콘솔 에러 0, 진입 약 2.7~2.9초. dist 전체 파일 합계 1,980,664B |

버그 신규 없음. 참고: `npm run build`가 game/dist를 갱신함(생성물).
