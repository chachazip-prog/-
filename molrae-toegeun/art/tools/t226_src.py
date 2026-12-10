#!/usr/bin/env python3
"""T-226 원본 생성(결정적). v5 3단계 캐릭터 변화(design/v5-spec.md §3, D-179).

  python3 art/tools/t226_src.py

쓰는 파일(art/src/sprites/):
  t226-gear.json  fx/rank_gear/<pen|scarf|epaulet|tablet|case|tumbler>_<down|right>   16x20, 원점 (0.5, 1)  직급 소품 겹침(남녀 공통)
  t226-desk.json  fx/desk_deco/<mug|pencup|frame|tray|calendar|nameplate>             16x16, 원점 (0.5, 1)  책상 장식(누적)
빨강 없음. 글자·로고 없음. 반투명 없음. 표준 라이브러리만.
"""
import json
import os

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ART, "src", "sprites")
NOTE = "T-226(D-179, design/v5-spec.md §3). 원본 생성: art/tools/t226_src.py. 빨강·글자·로고·반투명 없음. "


def canvas(w, h, items):
    g = [["."] * w for _ in range(h)]
    for x, y, rows in items:
        for j, r in enumerate(rows):
            for i, ch in enumerate(r):
                if ch != ".":
                    g[y + j][x + i] = ch
    return ["".join(r) for r in g]


def dots(pts):  # [(x, y, ch)] -> items
    return [(x, y, [ch]) for x, y, ch in pts]


TABLET = ["OOOO", "OCCO", "OLLO", "OLLO", "OLLO", "OOOO"]
TUMBLER = [".OO.", "ODDO", "OCCO", "OCcO", "OCcO", ".OO."]
TABLET_S = ["OOO", "OCO", "OLO", "OLO", "OLO", "OOO"]

GEAR = {
    # 사원: 가슴 주머니 펜(노랑 클립 + 흰 몸통)
    "pen_down": [(10, 12, ["Y", "W", "W"])],
    "pen_right": [(9, 13, ["Y", "W"])],
    # 대리: 하늘색 스카프(목 + 늘어진 끝)
    "scarf_down": [(4, 10, ["OCCCCCCO"]), (10, 11, ["C", "C", "c"])],
    "scarf_right": [(5, 10, ["OCcCCCO"]), (4, 11, ["C", "C", "c"])],
    # 과장: 어깨선 노랑 파이핑
    "epaulet_down": [(3, 12, ["YY"]), (11, 12, ["YY"]), (3, 13, ["t"]), (12, 13, ["t"])],
    "epaulet_right": [(6, 11, ["YY"]), (5, 12, ["Y", "t"])],
    # 차장: 태블릿(오른손 쪽, 화면은 글자 없이 하늘색 막대)
    "tablet_down": [(12, 11, TABLET)],
    "tablet_right": [(11, 11, TABLET_S)],
    # 부장: 사원증 가죽 케이스(줄은 그대로 보임)
    "case_down": [(6, 13, ["OTTO", "OTYO", "OOOO"])],
    "case_right": [(10, 13, ["T", "T", "t"])],
    # 임원: 텀블러(왼손 쪽)
    "tumbler_down": [(0, 11, TUMBLER)],
    "tumbler_right": [(11, 11, TUMBLER)],
}
GEAR_ORDER = ["pen", "scarf", "epaulet", "tablet", "case", "tumbler"]

DESK = {
    "mug": (0, 8, [".OOOO.", "OWCCOO", "OCCcO.", "OCCcOO", ".OOOO."]),
    "pencup": (0, 1, ["..Y.", "G.Y.", "OOOO", "OTTO", "OttO", "OOOO"]),
    "frame": (5, 0, ["OOOOOO", "OCCYCO", "OCGGGO", "OGGgGO", "OOOOOO", ".OTTO."]),
    "tray": (11, 0, [".WWW.", "OOOOO", "OLLLO", "OCCCO", "OOOOO"]),
    "calendar": (11, 6, ["OOOOO", "OCCCO", "OMWMO", "OWMYO", "OMWMO", "OOOOO"]),
    "nameplate": (6, 12, ["OOOOOOOOO", "OWWWWWWWO", "OWMMMMMWO", "OTTTTTTTO"]),
}
DESK_ORDER = ["mug", "pencup", "frame", "tray", "calendar", "nameplate"]


def write(fn, d):
    for f in d["frames"]:
        w, h = d["size"]
        assert len(f["rows"]) == h and all(len(r) == w for r in f["rows"]), (fn, f["name"])
    with open(os.path.join(SPR, fn), "w", encoding="utf-8", newline="\n") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("write", fn)


def main():
    write("t226-gear.json", {
        "name": "t226-gear", "prefix": "fx/rank_gear", "group": "ui", "lean": True, "size": [16, 20], "origin": [0.5, 1],
        "note": NOTE + "직급 소품 겹침(남녀 공통, 소품 1개/직급). 플레이어(16x20, 원점 (0.5, 1))와 같은 x·y에 겹쳐 그림. _down = 정면, _right = 오른쪽(왼쪽은 flipX), 뒷모습(up)은 그리지 않음(숨김). 깊이 = 플레이어 + 0.1. 사원증 줄 색 슬롯은 가리지 않음(case 는 카드만 덮음)",
        "frames": [{"name": n, "rows": canvas(16, 20, GEAR[n])} for g in GEAR_ORDER for n in (g + "_down", g + "_right")]})
    write("t226-desk.json", {
        "name": "t226-desk", "prefix": "fx/desk_deco", "group": "ui", "lean": True, "size": [16, 16], "origin": [0.5, 1],
        "note": NOTE + "책상 장식(누적, 서로 안 겹치는 자리 6곳이라 같은 16x16 칸 위에 순서대로 모두 겹쳐 그림). 투명 바탕, 각자 남색 외곽선",
        "frames": [{"name": n, "rows": canvas(16, 16, [DESK[n]])} for n in DESK_ORDER]})


if __name__ == "__main__":
    main()
