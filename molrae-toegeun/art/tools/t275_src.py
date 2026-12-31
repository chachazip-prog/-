#!/usr/bin/env python3
"""T-275 원본 생성(결정적). REQ-040 서버 긴장 UI 아이콘 4종(design/server-tension-spec.md §9, game/data/live.json).

  python3 art/tools/t275_src.py

art/src/sprites/t275-icons.json (flat 키, 12x12, 원점 중앙, t243 과 같은 규칙)
  ui_icon_live_audit     돋보기(점검 주간)        ui_icon_live_campaign  벽시계(칼퇴 캠페인)
  ui_icon_league_top     3단 시상대(상위 칭호)    ui_icon_league_steady  초록 체크 달력(꾸준한 출근)
빨강 없음, 글자·로고·반투명 없음. 선물·상자·리본·별·왕관·동전 등 혜택 연상 모양과 노랑 없음(T-272 T9). 표준 라이브러리만.
"""
import json
import os

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FN = os.path.join(ART, "src", "sprites", "t275-icons.json")

ICONS = {
    "ui_icon_live_audit": [
        "............", "...OOOOO....", "..OWWWWWO...", ".OWWCCWWWO..", ".OWCWWWWWO..", ".OWWWWWWWO..",
        ".OWWWWWWWO..", "..OWWWWWO...", "...OOOOOTO..", ".......OTTO.", "........OTTO", ".........OOO"],
    "ui_icon_live_campaign": [
        "....OOOO....", "..OOWWWWOO..", ".OWWWWDWWWO.", ".OWWWWDWWWO.", "OWWWWWDWWWWO", "OWWWWWDWWWWO",
        "OWWWWWDDDWWO", "OWWWWWWWWWWO", ".OWWWWWWWWO.", ".OWWWWWWWWO.", "..OOWWWWOO..", "....OOOO...."],
    "ui_icon_league_top": [
        "............", "....OOOO....", "...OCCCCO...", "...OCWWCO...", "...OCCWCO...", "OOOOCCWCOOOO",
        "OMMOCCWCOMMO", "OMMOCCWCOMMO", "OMMOCCWCOMMO", "OMMOCCCCOMMO", "OOOOOOOOOOOO", "............"],
    "ui_icon_league_steady": [
        "..O......O..", "OOOOOOOOOOOO", "OCCCCCCCCCCO", "OWWWWWWWWWWO", "OWGGWGGWGGWO", "OWGGWGGWGGWO",
        "OWWWWWWWWWWO", "OWGGWGGWGGWO", "OWGGWGGWWWWO", "OWWWWWWWWWWO", "OOOOOOOOOOOO", "............"],
}


def main():
    for k, r in ICONS.items():
        assert len(r) == 12 and all(len(x) == 12 for x in r), k
        assert not any(c in "RY" for x in r for c in x), k + " 빨강·노랑 금지"
    d = {"name": "t275-icons", "flat": True, "group": "ui", "lean": True, "size": [12, 12], "origin": [0.5, 0.5],
         "note": "T-275(REQ-040). 원본 생성: art/tools/t275_src.py. 빨강·노랑·글자·로고·반투명·혜택 연상 없음. 12x12 중앙, flat 키 = live.json icon 값",
         "frames": [{"name": k, "rows": v} for k, v in ICONS.items()]}
    with open(FN, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("write", FN)


if __name__ == "__main__":
    main()
