#!/usr/bin/env python3
"""T-381 원본 생성(결정적). REQ-049 '주섬주섬' 아이콘·반짝·가방 틀 (design/item-craft-spec.md §5-3).

  python3 art/tools/t381_src.py

art/src/sprites/ 에 새 파일만 쓴다(모두 lean). 빨강 없음, 글자·로고·상표·반투명 없음.
  t381-craft.json  craft/<재료 id> 8, craft/i/<만든 물건 id> 6   12x12 (0.5, 0.5)
                   (mirror·clip 은 재료·물건 id 가 같아 물건은 i/ 로 구분)
  t381-glint.json  fx_mat_glint_0~2 + anim fx_mat_glint          5x5
  t381-slot.json   craft/ui/slot_* 4                             14x14 (0, 0)
  t381-bag.json / -dot / -plus / -bar / -fill   가방 틀·분류 점·+ 표시·남은 시간 막대
"""
import json
import os

SPR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "sprites")
NOTE = "T-381(REQ-049, D-245). 원본 생성: art/tools/t381_src.py. 빨강·글자·로고·반투명 없음."


def write(name, size, frames, origin=(0.5, 0.5), **extra):
    w, h = size
    for n, rows in frames.items():
        assert len(rows) == h and all(len(r) == w for r in rows), (name, n, [len(r) for r in rows])
        assert not any("R" in r for r in rows), (name, n)
    d = dict(name=name, group="ui", lean=True, size=list(size), origin=list(origin), note=NOTE,
             frames=[{"name": n, "rows": r} for n, r in frames.items()], **extra)
    with open(os.path.join(SPR, name + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


def g(s):
    return s.split()


ICONS = {
    # 재료 8. 포스트잇은 하늘색(노랑 예약), 인주는 보라 잉크(빨강 예약)
    "postit": g("""
        ............ .OOOOOOOOO.. .OCCCCCCCO.. .OCccccCCO.. .OCCCCCCCO.. .OCcccCCCO..
        .OCCCCCCCOO. .OCCCCCOOOcO .OCCCCCOWCO. .OCCCCCOCO.. .OOOOOOOO... ..cccccc...."""),
    "pen": g("""
        .........OO. ........OPPO .......OMPPO ......OPPMO. .....OPPPO.. ....OPPPO...
        ...OWPPO.... ...OLWO..... ..OLLO...... .OMOO....... .OO......... ............"""),
    "mug": g("""
        ............ ............ .OOOOOOO.... OWWWWWWWO... OMMMMMMMO... ODDDDDDDOOO.
        OWWWWWWWOWWO OPPPPPPPO.WO OPPPPPPPOWWO OWWWWWWWOOO. .OLLLLLO.... ..OOOOO....."""),
    "mix": g("""
        ........OOO. .......OWLWO ......OWWWWO .....OTTWWO. ....OTTTTO.. ...OTWTTO...
        ..OTTWTO.... .OtTTTO..... OWWTTO...... OWWWO....... OLWO........ .OO........."""),
    "stamp": g("""
        ....OOOO.... ...OTTTTO... ...OTWTtO... ...OTTTtO... ....OTtO.... ....OTtO....
        ...OTTTtO... .OOOOOOOOOO. .OTTTTTTttO. .OOOOOOOOOO. ..ODDDDDDO.. ...OOOOOO..."""),
    "ink": g("""
        ............ ..OOOOOOOO.. .ODDDDDDDDO. .OMMMMMMMMO. OOOOOOOOOOOO OLBBBBBBBBLO
        OLBWBBBBBbLO OLBBBBBbbbLO OOOOOOOOOOOO OMMMMMMMMMMO ODDDDDDDDDDO .OOOOOOOOOO."""),
    "mirror": g("""
        ...OOOOOO... ..OBBBBBBO.. .OBCCCCCCBO. .OBCWWCCcBO. .OBCWCCCcBO. .OBCCCCWcBO.
        ..OBccccBO.. ...OBBBBO... ....OOOO.... ....OBbO.... ....OBbO.... .....OO....."""),
    "clip": g("""
        ....OOOO.... .OOOOLLOOOO. .OTOMMMMOTO. .OTWWWWWWTO. .OTWMMMMWTO. .OTWWWWWWTO.
        .OTWMMMWWTO. .OTWWWWWWTO. .OTWMMMMWTO. .OTWWWWWWTO. .OttttttttO. .OOOOOOOOOO."""),
    # 만든 물건 6
    "i/stamp_set": g("""
        ..OOO....... .OTTtO...... .OTWtO.....O ..OTO.....OG ..OTO....OGO .OTTtOO.OGO.
        OOOOOOOOGOO. OTTTttOOOOOO ODDDDOOBBBBO .OOOOOOBWbbO .......OMMMO .......OOOOO"""),
    "i/plan": g("""
        ..OO....OO.. .OOLOOOOLOO. .OGGGGGGGGO. .OggggggggO. .OWWWWWWWWO. .OWGWMMMMWO.
        .OWWWWWWWWO. .OWGWMMMWWO. .OWWWWWWWWO. .OWOWMMMMWO. .OWWWWWWWWO. .OOOOOOOOOO."""),
    "i/coffee": g("""
        ..M..M...... .M..M....... ..M..M...... .OOOOOOO.... OttttttTO... OTTTttttO...
        OWWWWWWWOOO. OWWWWWWWOWWO OCCCCCCCO.WO OWWWWWWWOWWO .OLLLLLOOOO. ..OOOOO....."""),
    "i/mirror": g("""
        .....OO..... .....OO..... .OOOOOOOOOO. OMCCCCCCCCMO OMCWWCCCCcMO OMCWCCOOOOOO
        OMCCCCOGGGGO .OOOOOOGgggO ......OGGGGO ......OGggGO ......OGGGGO ......OOOOOO"""),
    "i/clip": g("""
        .M..OOOO...M M..OOLLOO.M. .OOOMMMMOOO. .OTWWWWWWTOO .OTWMMMWWTWO OOTWWWWWWTWO
        OWTWMMMMWTWO OWTWWWOOWTWO OWTWMMOPOTOO .OTWWWOPPOO. .OttttttOPO. .OOOOOOOOOO."""),
    "i/report": g("""
        .OOOOOOOOO.. .ObBBBBBBBO. .ObBWWWWWBO. .ObBWMMMWBO. .ObBBBBBBBO. .ObBBBOOBBO.
        .ObBBBOGOBO. .ObOOOOGGOO. .ObOGGGGGGGO .ObOOOOGGOO. .ObBBBOGOBO. .OOOOOOOOOO."""),
}
write("t381-craft", (12, 12), ICONS, prefix="craft")

GLINT = {
    "fx_mat_glint_0": g("..... ..c.. .cWc. ..c.. ....."),
    "fx_mat_glint_1": g("..c.. ..C.. cCWCc ..C.. ..c.."),
    "fx_mat_glint_2": g("c...c .C.C. ..W.. .C.C. c...c"),
}
write("t381-glint", (5, 5), GLINT, flat=True,
      anims=[{"key": "fx_mat_glint", "frames": list(GLINT), "frameRate": 8, "repeat": 0}])


def box(w, h, edge, fill, inner=None):
    """모서리 1px 를 깎은 칸."""
    rows = []
    for y in range(h):
        r = ""
        for x in range(w):
            ex, ey = x in (0, w - 1), y in (0, h - 1)
            if ex and ey:
                r += "."
            elif ex or ey:
                r += edge
            elif inner and (x in (1, w - 2) or y in (1, h - 2)):
                r += inner
            else:
                r += fill
        rows.append(r)
    return rows


# 빈 칸 = 옅은 테두리, 재료 = 회색, 만든 물건 = 진한 2px, 선택·깜빡 = 위에 겹치는 하늘색 2px
write("t381-slot", (14, 14), {
    "slot_empty": box(14, 14, "q", "Q"),
    "slot_mat": box(14, 14, "M", "W"),
    "slot_item": box(14, 14, "O", "W", "D"),
    "slot_sel": box(14, 14, "c", ".", "C"),
}, origin=(0, 0), prefix="craft/ui")

bag = [list(r) for r in box(66, 18, "O", "L", "W")]
for i in range(4):  # 칸 자리: x = 2 + 16*i, y = 2
    for y, r in enumerate(box(14, 14, "q", "Q")):
        for x, ch in enumerate(r):
            if ch != ".":
                bag[2 + y][2 + 16 * i + x] = ch
write("t381-bag", (66, 18), {"bag": ["".join(r) for r in bag]}, origin=(0, 0), prefix="craft/ui")

# 분류 점: 색 + 모양(미션 = 파랑 네모, 눈치 = 초록 마름모, 점수 = 노랑 세모)
write("t381-dot", (5, 5), {
    "dot_mission": g("OOOOO OPPPO OPPPO OPPPO OOOOO"),
    "dot_safe": g("..O.. .OGO. OGGGO .OGO. ..O.."),
    "dot_score": g("..O.. .OYO. .OYO. OYYYO OOOOO"),
}, prefix="craft/ui")
write("t381-plus", (7, 7), {
    "plus": g("..OOO.. ..OWO.. OOOWOOO OWWWWWO OOOWOOO ..OWO.. ..OOO.."),
}, prefix="craft/ui")
write("t381-bar", (12, 3), {"bar_bg": g("OOOOOOOOOOOO OLLLLLLLLLLO OOOOOOOOOOOO")}, origin=(0, 0), prefix="craft/ui")
write("t381-fill", (10, 1), {"bar_fill": ["cccccccccc"]}, origin=(0, 0), prefix="craft/ui")
