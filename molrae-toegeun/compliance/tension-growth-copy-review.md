# 긴장·성장 문구 검수 (T-233)

검수일 2026-12-09 / 대상 `game/data/strings.ko.json` 759~784행 (T-227 성장, T-230 긴장) / 기준: CLAUDE.md §5 톤 규칙. 법률 판단 아님. 전 항목 [확인](문구 직접 검토).

## 1. 긴장 7키 (T-230)
| 키 | 판정 | 비고·수정안 |
|---|---|---|
| tattle.intercept_bare | 통과 | 가로채기 대사, 코미디 톤 |
| marked.badge `찍힘` | 수정 권장(경미) | '찍히다'는 부당한 표적·보복 뉘앙스로 읽힐 수 있음. 수정안 `주시 중` |
| marked.enter | 수정 권장(경미) | 수정안 `팀장님 레이더에 잡혔다… 당분간 조심!` (원인이 내 땡땡이임이 드러나 괴롭힘이 아님) |
| marked.leave | 통과 | 수정안 적용 시 `팀장님 관심이 식었다. 휴` 그대로 사용 |
| elevator.countdown | 통과 | |
| elevator.caught | 통과 | |
| elevator.missed_lead | 통과 | 어색함 코미디, 비하 없음 |

'찍힘' 종합: 계기가 플레이어 본인의 땡땡이 적발이고 효과도 경계 강화뿐이라 괴롭힘 묘사는 아님. 단 상태 설명에 "팀장이 특정인을 미워함" 식 문구는 금지. 현 문구는 해당 없음.

## 2. 성장 (T-227)
| 키 | 판정 | 비고·수정안 |
|---|---|---|
| perk.new | 통과 | |
| perk.map_icons.name `사무실 지도 머리` | 수정 | 뜻이 모호. 수정안 `사무실 훤히 보기` |
| perk.map_icons.desc | 통과 | |
| perk.quick_pack.name/desc | 통과 | |
| perk.safe_eye.name/desc | 통과 | `(점수만)` 명시가 좋음 |
| perk.calm_excuse.name/desc | 통과 | |
| perk.routine.name/desc | 통과 | |
| perk.seat_done.name/desc | 통과 | 능력 없음 명시 |

유료 혼동: 모두 승진·진행으로 얻는 수치형 효과이고 '구매·충전·부스트·뽑기·확률' 표현이 없어 통과. 단, UI 라벨은 `승진 능력`으로 쓰고 상점·광고 보상 화면과 같은 영역에 두지 않기를 권장. 효과가 점수 한정이거나 0.2~0.5초 수준이라 포인트 지급·랭킹 유불리 이슈도 없음.

## 3. 승진 look 6키
| 키 | 판정 | 비고 |
|---|---|---|
| promo.look.staff / assistant_manager / manager / deputy_general_manager / general_manager / executive | 전부 통과 | 외모·성별·나이·음주·상표 없음. `태블릿`, `머그컵`은 일반명사 |

참고: `rank.X.promotion`은 X에서 나가는 승진, `promo.look.X`는 X로 들어가는 승진이라 직급명이 서로 달라 보이나 일관됨. 직급 변경 시 두 군데를 함께 수정해야 함.

## 4. 결론
출시 차단 없음. 수정 권장 3건(marked.badge, marked.enter, perk.map_icons.name). 반영은 game-designer 담당.
