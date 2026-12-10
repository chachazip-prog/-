#!/usr/bin/env python3
"""T-243 원본 생성(결정적). REQ-039 소셜 UI 아이콘(design/server-social-spec.md, game/data/social.json, D-197/198).

  python3 art/tools/t243_src.py

art/src/sprites/t243-icons.json (flat 키, 12x12, 원점 중앙, ui_icon_megaphone 과 같은 규칙)
  ui_icon_react_respect  메달(퇴근 고수 인정)      ui_icon_react_again   되감기 화살표(한 판만 더)
  ui_icon_react_close    빼꼼 열린 문(아슬아슬)    ui_icon_react_how     말풍선 물음표(그 길 어떻게)
  ui_icon_react_won      체크 깃발(제가 먼저)      ui_icon_react_see_you 책상 위 아침 해(내일 봐요)
  ui_icon_note_paper     핀 꽂힌 노란 쪽지(표시 8px = 12px 최근접 축소)
빨강 없음, 글자·로고·반투명 없음. 이모지 모양 아님. 표준 라이브러리만.
"""
import json
import os

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FN = os.path.join(ART, "src", "sprites", "t243-icons.json")

ICONS = {
    "ui_icon_react_respect": [
        "...OO..OO...", "..OCCOOCCO..", "..OCcOOcCO..", "...OCOOCO...", "....OOOO....", "...OYYYYO...",
        "..OYWYYYYO..", "..OYWYYYYO..", "..OYYYYYtO..", "...OYYYtO...", "....OOOO....", "............"],
    "ui_icon_react_again": [
        "...O........", "..OCO.......", ".OCCCOOOOOO.", "OCCCCCCCCCCO", ".OCCCOOOOCCO", "..OCO...OCCO",
        "...O....OCCO", "........OCCO", "...OOOOOOCCO", "..OCCCCCCCcO", "...OcccccO..", "....OOOOO..."],
    "ui_icon_react_close": [
        "..OOOOOOOO..", ".OLLLLLLLLO.", ".OLYYOTTTTO.", ".OLYYOTtTTO.", ".OLYYOTTTTO.", ".OLYYOTTTYO.",
        ".OLYYOTTTTO.", ".OLYYOTTTTO.", ".OLYYOTtTTO.", ".OLYYOTTTTO.", ".OOOOOOOOOO.", "............"],
    "ui_icon_react_how": [
        "..OOOOOOOO..", ".OWWWOOWWWO.", ".OWWOWWOWWO.", ".OWWWWWOWWO.", ".OWWWWOWWWO.", ".OWWWOWWWWO.",
        ".OWWWWWWWWO.", ".OWWWOWWWWO.", ".OOOOOOOOOO.", "..OWO.......", "..OO........", "............"],
    "ui_icon_react_won": [
        "............", "..OOOOOOOO..", "..OYWYWYWO..", "..OWYWYWYO..", "..OYWYWYWO..", "..OOOOOOOO..",
        "..O.........", "..O.........", "..O.........", ".OOOOOOO....", ".OgGGGgO....", ".OOOOOOO...."],
    "ui_icon_react_see_you": [
        ".Y...Y...Y..", "............", "....OOOO....", "...OYYYYO...", "..OYYYYYYO..", "OOOOOOOOOOOO",
        "OTTTTTTTTTTO", "OttttttttttO", ".OT......TO.", ".OT......TO.", ".OO......OO.", "............"],
    "ui_icon_note_paper": [
        ".OOOOOOOOOO.", ".OYYYGGYYYO.", ".OYYYggYYYO.", ".OYYYYYYYYO.", ".OYttttttYO.", ".OYYYYYYYYO.",
        ".OYttttYYYO.", ".OYYYYYYYYO.", ".OYttYYYYYO.", ".OYYYYYYYYO.", ".OOOOOOOOOO.", "............"],
}


def main():
    for k, r in ICONS.items():
        assert len(r) == 12 and all(len(x) == 12 for x in r), k
    d = {"name": "t243-icons", "flat": True, "group": "ui", "lean": True, "size": [12, 12], "origin": [0.5, 0.5],
         "note": "T-243(REQ-039, D-197/198). 원본 생성: art/tools/t243_src.py. 빨강·글자·로고·반투명 없음. 12x12 중앙, flat 키 = social.json icon 값",
         "frames": [{"name": k, "rows": v} for k, v in ICONS.items()]}
    with open(FN, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("write", FN)


if __name__ == "__main__":
    main()
