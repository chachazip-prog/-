# v5 추가 문구 검수 (T-222)

작성 2026-12-08. 대상: `game/data/strings.ko.json`, `game/data/gifts.json`. 법률 자문 아님.
기준: 공감 코미디 톤, 비하·성별·나이 고정관념·음주·실존 상표 없음, 선물·부탁이 확률형·유료 아이템으로 오인되지 않을 것(D-141), 서버 삭제 문구의 사실 정확성(`server-privacy-review.md`).
판정: 통과 / 수정안(권장) / 수정 필수.

## 1. 층 안내도 (floorguide.*)
| 키 | 문구 | 판정 |
|---|---|---|
| floorguide.title | 오늘의 층 안내 | 통과 |
| floorguide.seat | 내 자리 | 통과 |
| floorguide.exit | 퇴근 출구 | 통과 |
| floorguide.missions | 오늘 할 일 | 통과 |
| floorguide.skip | 톡 해서 건너뛰기 | 수정안(문체): "화면을 톡 누르면 건너뛰어요" |

## 2. 튜토리얼
| 키 | 판정 | 비고 |
|---|---|---|
| tutorial.tut_walker | 통과 | 걷는 동료 일반화, 고정관념 없음 |
| tutorial.tut_lead_monitor | 통과 | 직책 묘사만, 비하 없음 |
| tutorial.tut_gift | 수정안 | "선물"이라는 단어가 보상·유료 아이템처럼 읽힐 수 있음. 제안: "동료가 손을 흔들면 뭔가 건네려는 거예요. 초록 테두리는 선물, 주황 테두리는 부탁! 이번 판에서만 쓰여요". 색 구분만으론 색약 사용자가 구분하기 어려우므로 아이콘·글자 병행 확인 권장(참고) |

## 3. 동료 선물·부탁 (gifts.json이 가리키는 키)
구조 점검 [확인]: 시드 고정(day-{day}-gift)이라 모든 사용자가 같음, 받기 전 내용 공개, 판 안에서만 효과, 저장·이월·결제 연결 없음. 확률형·유료로 오인될 구조 아님(D-141 충족). 효과가 유료 아이템(이어폰 등)과 곱해지지 않음(`_comment`).
| 키 | 문구 | 판정 |
|---|---|---|
| gift.gift_coffee.name / line / done | 믹스커피 / "한 잔 타는 김에…" / 믹스커피 기운으로 슥삭! | 통과. "믹스커피"는 일반명사(특정 상표 아님). 음주 아님 |
| gift.gift_memo.name / line / done | 포스트잇 / "팀장님 오늘 예민 주의…" / 메모 덕분에 미리 알았다 | 수정안(상표): "포스트잇"은 3M 등록상표라 일반명 "메모지"로. 제안: name "메모지". "예민"은 팀장 성격 농담 수준, 통과 |
| gift.gift_folder.name / line / done | 빈 서류철 / "이거 들고 다니면 바빠 보여요" / 바쁜 척 완료 | 통과 |
| gift.ask_parcel.name / line / done / fail | 택배 상자 / "가는 길에 저기 좀 놔 줄 수 있어요?" / 택배 배달 완료! 착한 일 했다 / 택배는 결국 들고 퇴근했다 | 통과. 결과에 따른 보상 표현 없음("착한 일 했다"는 감정 문구) |
| gift.ask_sign.name / line / done / fail | 결재 서류 / "이것 좀 팀장님께…급하대요" / 결재 서류 전달 완료 / 결재 서류를 못 전했다… 찜찜하다 | 통과 |

참고: failKey는 `gifts.json` `_failKeyNote`상 신규 제안이므로 코드 연결 여부는 개발 확인(정책 문제 아님).

## 4. 서버 기록 삭제 (settings.server_delete*)
확인한 사실 [확인]: 삭제 시 saves·invite_pairs·invites 삭제, orders는 user_id만 NULL(기록은 남음)(`server-privacy-review.md` §0). 삭제 후 기기에서 `optOut`을 켬(`src/cloud/sync.ts` 207행)이라 "이 휴대폰은 이제 서버에 저장하지 않아요"는 사실.
| 키 | 판정 | 비고 |
|---|---|---|
| settings.server_delete | 통과 | |
| settings.server_delete_confirm | **수정 필수(정확성)** | "아이템 기록을 지울까요"는 주문 기록이 남는 사실과 어긋남. 또한 지우면 다른 기기 복원과 구매 아이템 복원이 안 된다는 결과가 빠져 있음. 제안: "서버에 저장된 진행·아이템 가방·동료 초대 기록을 지울까요? 지우면 기기를 바꿀 때 이어하기가 안 돼요. 이 휴대폰의 게임 기록은 그대로 남아요. (결제 주문 기록은 법에 따라 이용자와의 연결만 끊고 보관돼요.)" 문구가 길면 '자세히' 링크로 처리방침 연결 |
| settings.server_delete_yes | 통과 | |
| settings.server_delete_no | 통과 | |
| settings.server_delete_done | 통과 | optOut 동작과 일치. 다시 쓰려면 설정에서 켠다는 안내가 있으면 더 좋음(참고) |
| settings.server_delete_failed | 통과 | |

추가 발견(수정 권장): `src/ui/v4ui.ts` 149~154행에 같은 키의 예비 문구가 있고 JSON과 표현이 다름("초대 기록", "이 기기"). 위 수정안을 JSON에 적용할 때 예비 문구도 같이 맞추도록 개발에 전달 필요. 처리방침의 보유 기간(주문 5년)도 `launch-checklist` SV-01·SV-05 확정 후 문구와 일치시켜야 함.

## 5. 초대 문구 2키
| 키 | 판정 | 비고 |
|---|---|---|
| invite.default_identity_note | 통과 | 링크에 모습·별명 번호만 담기는 `invite.note`·D-143과 일치. 자동 선택 사실을 알림 |
| invite.accepted_back | 통과 | 수락 사실 표시일 뿐 보상 없음(공유 리워드 종료 D-021 위배 아님). 서버가 초대 쌍을 30일 저장하는 점은 처리방침 반영 필요(SV-09). 도우미에 능력치·재화가 붙으면 재검토 |

## 요약
- 수정 필수 1: settings.server_delete_confirm(주문 기록 잔존·복원 불가 결과 미고지).
- 수정 권장 3: gift_memo.name "포스트잇" 상표, tut_gift 이번 판 한정 명시, floorguide.skip 문체. 별도로 v4ui.ts 예비 문구 동기화.
- 그 외 키는 통과. 음주·성별·나이 고정관념·비하 표현은 발견하지 못함.
