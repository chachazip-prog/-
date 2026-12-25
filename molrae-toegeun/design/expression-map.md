# 동료 표정 매핑 (T-379, REQ-048·D-244, 2026-12-22)

표시 전용입니다. 판정·점수·난수에 쓰지 않습니다. 시간·거리는 `fun.json expr`(data-schema §35)를 씁니다.
원칙: 동료는 같은 편입니다. 플레이어가 들켜도 웃거나 놀리지 않고, 놀라거나 걱정합니다.

## 1. 대상
| 호칭 | 시트 키 |
|---|---|
| 공범 | `accomplice(_m/_f)` |
| 옆 팀 동기 | `bg_buddy_<m/f>` |
| 배경 A·B·C | `bg_a`·`bg_b`·`bg_c`(_m/_f). 야근 복귀자도 같은 그림 |
| 동료 링크 도우미 | `helper(_m/_f)(_outfit_a~c)` |

## 2. 상태별 매핑
| 게임 상태(신호) | 대상 | 표정 | 유지 |
|---|---|---|---|
| 수다 미션 성공(`missionDone` id=chat) | 옆 팀 동기 | happy | relief |
| 커피 미션 성공(`missionDone` id=coffee), 공범 동행 중 | 공범 | happy | relief |
| 도우미가 미션 대신 완료(`helper` missionDone) | 도우미 | happy | relief |
| 도우미 주의 끌기 끝(`helper` distractEnd) | 도우미 | happy | relief |
| 아슬아슬 세이프(`safe`), near 안 | 모든 동료 | surprised 뒤 happy | tense 뒤 relief |
| 플레이어 긴장(플레이어 표정 tense), near 안 | 모든 동료 | worried | 긴장 동안, 최소 tense |
| 공범 헛기침 경고(`accomplice` cough) | 공범 | worried | relief |
| 플레이어 들킴(caught), near 안 | 모든 동료 | surprised 뒤 worried | tense 뒤 화면 끝까지 |
| 퇴근 성공 | 화면 안 동료 | happy | 화면 끝까지 |
| 그 밖 | 모두 | 없음(몸 그림 그대로) | - |

## 3. 우선순위와 예외
- 겹치면 들킴 > 세이프 > worried > happy 순서입니다.
- 대표님 정지(`frozenByCeo`) 중인 동료는 worried만 씁니다. 다 같이 긴장하는 장면입니다.
- 서버 고스트(다른 사람 기록)는 표정을 붙이지 않습니다. 반투명이라 읽히지 않습니다.

## 4. 보이는 조건 (개발·아트 확인)
- 현재 오버레이는 정면(`idle_down`·`walk_down_n`)에만 붙습니다.
- 공범 자리(위를 봄), 배경 A(위를 보고 앉음), 배경 B(왼쪽을 봄)는 그 상태에서는 표정이 안 보입니다. 이를 위해 방향을 돌리지는 않습니다.
- 실제로 보이는 주 장면은 아래로 걷는 공범·배경 C, 정면으로 선 도우미, 복귀자입니다.
- 옆 팀 동기는 자리 자세가 정면일 때만 보입니다. 수다 성공 때 0.5~1초 정면 idle로 돌리는 것은 선택 사항입니다(연출만, 판정 무관).
