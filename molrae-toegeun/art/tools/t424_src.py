#!/usr/bin/env python3
"""T-424 원본 생성(결정적). REQ-052 빈자리 들키기 아트 (design/core-loop-rework.md §6 안 A).

  python3 art/tools/t424_src.py

art/src/sprites/ 에 새 파일만 쓴다(모두 lean, zz- 이름이라 시트 맨 뒤에 패킹). 빨강·글자·로고·상표·반투명 없음.
  zz-t424-jacket.json   ui/jacket_on_chair_0·1 16x16 (0.5, 1) + anim ui/jacket_on_chair_low
  zz-t424-bar.json      ui/seat_bar_frame 20x4 (0, 0)
  zz-t424-icon.json     ui/jacket_icon 8x8 (0.5, 0.5)
  zz-t424-monitor.json  ui/monitor_sheet 8x4 (0, 0)
"""
import json
import os

SPR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "sprites")
NOTE = "T-424(REQ-052). 원본 생성: art/tools/t424_src.py. 빨강·글자·로고·반투명 없음."


def write(name, size, origin, frames, anims=None):
    w, h = size
    out = []
    for frame, art in frames:
        rows = art.split()
        assert len(rows) == h and all(len(r) == w for r in rows), (frame, [len(r) for r in rows])
        out.append({"name": frame, "rows": rows})
    d = dict(name=name, group="ui", prefix="ui", lean=True, size=list(size), origin=list(origin), note=NOTE, frames=out)
    if anims:
        d["anims"] = anims
    with open(os.path.join(SPR, name + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


# furn/chair 와 같은 자리에 바꿔 끼우는 16x16(의자 다리 포함). 플레이어 파랑 재킷 + 하늘색 사원증 줄.
# 0 = 반듯하게 걸림(자리에 있는 척), 1 = 한쪽 어깨가 벗겨져 오른쪽 아래로 흘러내림(의자 등받이 왼쪽 위가 드러남)
write("zz-t424-jacket", (16, 16), (0.5, 1), [
    ("jacket_on_chair_0", """
    ................
    ................
    ....OOOOOOOO....
    ...OPPppppPPO...
    ..OPPPPppPPPPO..
    .OPPPPPPpPPPCPO.
    .OPOPPPPpPPPOCO.
    .OPOPPPPpPPPOCO.
    .OPOPPPPpPPOWWO.
    .OpOPPPPpPPOWWO.
    .OOOppppOpppOOO.
    ...OOOOOOOOOO...
    ....OOOOOOOO....
    ....OMO..OMO....
    ....OOO..OOO....
    ................
    """),
    ("jacket_on_chair_1", """
    ................
    ................
    ................
    ...OOOOOOO......
    ...OMMMMMMOOOO..
    ...ODDDOOPPPPPO.
    ...ODOOPPPppPCPO
    ...OOPPPPPpPOCPO
    ..OPPOPPPpPPOCPO
    ..OPOPPPPpPPOCPO
    ..OPOPPPpPPPOWWO
    ..OpOOPPpPPOOWWO
    ..OOOOOpppOOOpPO
    ....OMO.OOOO.OpO
    ....OOO..OOO.OOO
    ................
    """),
], anims=[{"key": "jacket_on_chair_low", "frames": ["jacket_on_chair_0", "jacket_on_chair_1"],
           "frameRate": 3, "repeat": -1}])

# 막대 틀: 안쪽 18x2 (x+1, y+1). 채움은 코드가 그림
write("zz-t424-bar", (20, 4), (0, 0), [("seat_bar_frame", """
    OOOOOOOOOOOOOOOOOOOO
    ODDDDDDDDDDDDDDDDDDO
    ODDDDDDDDDDDDDDDDDDO
    OOOOOOOOOOOOOOOOOOOO
""")])

write("zz-t424-icon", (8, 8), (0.5, 0.5), [("jacket_icon", """
    .OOOOOO. OPWppWPO OPPWWPPO OPOPOOPO OPOPPOPO OpOPPOpO .OOppOO. ..OOOO..
""")])

# 모니터 화면만 덮는 겹침(furn/desk_monitor·furn2/desk_row_* 화면 = 칸 왼쪽 위에서 x+4, y+2)
write("zz-t424-monitor", (8, 4), (0, 0), [("monitor_sheet", """
    GGGGGGGG WLWWLWWL LLLLLLLL WLWWLWWL
""")])
