#!/usr/bin/env python3
"""T-436 원본 생성(결정적). REQ-055 지도 프롤로그 아이콘 5종(12x12, 원점 중앙, flat 키).
사양: design/req055-spec.md §2, §5-2.

  python3 art/tools/t436_src.py

art/src/sprites/zz-t436-*.json 만 쓴다(시트 맨 뒤 패킹). 팀장은 빨강 사원증 줄 때문에 boss 그룹(D-025, D-037).
"""
import json
import os

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTE = "T-436(REQ-055). 원본 생성: art/tools/t436_src.py(손으로 고치지 말 것). 글자·로고·상표·반투명 없음. "

# 나: 새싹 머리 + 둥근 머리통 + 파란 셔츠 + 하늘색 줄
ME_M = """
.....OO.....
....OHO.....
..OOHHHOOO..
.OHHDDHHHHO.
.OHHHHHHHHO.
.OHSSSSSSHO.
.OSOSSSSOSO.
.OSOSSSSOSO.
..OSSSSSSO..
...OOOOOO...
..OPWCCWPO..
.OPPPCCPPPO.
"""
ME_F = """
.....OO.....
....OHO.....
..OOHHHOOO..
.OHHDDHHHHO.
OHHHHHHHHHHO
OHHSSSSSSHHO
OHSOSSSSOSHO
OHSOSSSSOSHO
OHHSSSSSSHHO
OHHOOOOOOHHO
OHHOWCCWOHHO
OOOPPCCPPOOO
"""
# 팀장: 각진 머리 + 굵은 눈썹 + 보라 정장 + 빨간 줄
LEAD_M = """
OOOOOOOOOOOO
OHHHHHHHHHHO
OHHDDDHHHHHO
OHSSSSSSSSHO
OSOOOSSOOOSO
OSSOSSSSOSSO
OSSOSSSSOSSO
.OSSSSSSSSO.
..OOOOOOOO..
.OBBWRRWBBO.
OBBBWRRWBBBO
OBBBBRRBBBBO
"""
LEAD_F = """
.OOOOOOOOOO.
OHHHHHHHHHHO
OHHDDDHHHHHO
OHHSSSSSSHHO
OHOOOSSOOOHO
OHSOSSSSOSHO
OHSOSSSSOSHO
OHHSSSSSSHHO
OHHOOOOOOHHO
OOOBWRRWBOOO
OBBBWRRWBBBO
OBBBBRRBBBBO
"""
# 숨긴 장소·관찰 일지: 노란 원판 + 남색 물음표
UNKNOWN = """
...OOOOOO...
..OYYYYYYO..
.OYYOOOOYYO.
OYYOOYYOOYYO
OYYYYYYOOYYO
OYYYYYOOYYYO
OYYYYOOYYYYO
OYYYYOOYYYYO
OYYYYYYYYYYO
.OYYYOOYYYO.
..OYYOOYYO..
...OOOOOO...
"""


def emit(name, group, items, note):
    frames = []
    for key, art in items:
        rows = art.split()
        assert len(rows) == 12 and all(len(r) == 12 for r in rows), (key, [len(r) for r in rows])
        frames.append({"name": key, "rows": rows})
    d = {"name": "zz-t436-" + name, "flat": True, "lean": True, "group": group, "size": [12, 12],
         "origin": [0.5, 0.5], "note": NOTE + note, "frames": frames}
    with open(os.path.join(ART, "src", "sprites", d["name"] + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


emit("icon", "ui", [("icon_face_player_m", ME_M), ("icon_face_player_f", ME_F), ("icon_unknown", UNKNOWN)],
     "지도 프롤로그: 내 얼굴(남·여), 물음표.")
emit("lead", "boss", [("icon_face_teamlead_m", LEAD_M), ("icon_face_teamlead_f", LEAD_F)],
     "지도 프롤로그: 팀장 얼굴(남·여). 빨강은 사원증 줄만.")
