#!/usr/bin/env python3
"""T-405 원본 생성(결정적). REQ-050 '마감 챙기는 날' 아트 (design/manager-fun-spec.md §2-4·§4).

  python3 art/tools/t405_src.py

art/src/sprites/ 에 새 파일만 쓴다(모두 lean). 빨강·글자·로고·상표·반투명 없음.
  t405-icons.json  ui/icon_returning, ui/trait_quick|careful|calm|steady   8x8 (0.5, 0.5)
  t405-prop.json   prop_snack_box (flat, scenario.json prop 값 그대로)      16x16 (0.5, 1)
"""
import json
import os

SPR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "sprites")
NOTE = "T-405(REQ-050, D-260). 원본 생성: art/tools/t405_src.py. 빨강·글자·로고·반투명 없음."


def write(name, size, origin, frames, **extra):
    w, h = size
    out = []
    for n, s in frames.items():
        rows = s.split()
        assert len(rows) == h and all(len(r) == w for r in rows), (name, n, [len(r) for r in rows])
        assert not any("R" in r for r in rows), (name, n)
        out.append({"name": n, "rows": rows})
    d = dict(name=name, group="ui", lean=True, size=list(size), origin=list(origin), note=NOTE,
             **extra, frames=out)
    with open(os.path.join(SPR, name + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


ICONS = {
    # 돌아오는 중: 되돌아오는 U자 화살표(하늘색 = 화면 끝 화살표 cool 과 같은 색)
    "icon_returning": """
        ..O.....  .OCOOO..  OCCCCCO.  .OCOOCCO  ..O..OCO  ....OCCO  .OOCCCO.  .OOOOO..""",
    # 칼답형: 번개
    "trait_quick": """
        ...OOOO.  ..OYYYO.  .OYYYO..  OYYYYOOO  OOOYYYYO  ..OYYO..  .OYOO...  .OO.....""",
    # 신중형: 돋보기
    "trait_careful": """
        .OOOO...  OCCCCO..  OCWCCO..  OCCCCO..  OCCCCO..  .OOOOTO.  .....OTO  ......OO""",
    # 차분형: 잎사귀
    "trait_calm": """
        ....OOOO  ..OOGGGO  .OGGGgGO  OGGGgGGO  OGGgGGO.  OGgGGOO.  .gOOOO..  OO......""",
    # 꾸준형: 차곡차곡 쌓은 블록
    "trait_steady": """
        ..OOOO..  ..OBBO..  ..ObbO..  OOOOOOOO  OBBOOBBO  ObbOObbO  OOOOOOOO  ........""",
}

# 탕비실 간식 상자: 뚜껑 젖힌 종이 상자 + 쿠키·포장 사탕·봉지 과자(무늬만, 상표 없음)
BOX = """
    ................
    ................
    ................
    .........OOOOO..
    ...OOO...OGGGO..
    ..OTTTO..OgggO..
    .OTTtTTO.OGWGO..
    .OTtTTTOOOWWWOO.
    OOOTTTOCCOGGGOOO
    OTOOOOOOOOOOOOTO
    OOOOOOOOOOOOOOOO
    .OTTTTTTTTTTttO.
    .OTTTTWWWWTTttO.
    .OTTTTTTTTTTttO.
    .OttttttttttttO.
    .OOOOOOOOOOOOOO."""

write("t405-icons", (8, 8), (0.5, 0.5), ICONS, prefix="ui")
write("t405-prop", (16, 16), (0.5, 1), {"prop_snack_box": BOX}, flat=True)
