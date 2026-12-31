#!/usr/bin/env python3
"""T-417 원본 생성(결정적). REQ-051 재미 확장 아트 (design/fun-expansion-spec.md A1·A2).

  python3 art/tools/t417_src.py

art/src/sprites/ 에 새 파일만 쓴다(모두 lean). 빨강·글자·로고·상표·반투명 없음.
  t417-journal.json  ui/journal_mark  8x8 (0.5, 0.5)
  t417-bag.json      prop/tote_bag    6x6 (0.5, 0.5)
"""
import json
import os

SPR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "sprites")
NOTE = "T-417(REQ-051). 원본 생성: art/tools/t417_src.py. 빨강·글자·로고·반투명 없음."


def write(name, group, prefix, size, frame, art):
    w, h = size
    rows = art.split()
    assert len(rows) == h and all(len(r) == w for r in rows), (frame, [len(r) for r in rows])
    d = dict(name=name, group=group, prefix=prefix, lean=True, size=list(size), origin=[0.5, 0.5],
             note=NOTE, frames=[{"name": frame, "rows": rows}])
    with open(os.path.join(SPR, name + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


# 일지 마커: 하늘색 생각 말풍선 + 흰 '…' + 왼쪽 아래 꼬리 방울(반짝임 없음)
write("t417-journal", "ui", "ui", (8, 8), "journal_mark", """
    .OOOOO.. OCCCCCO. OCCCCCO. OWCWCWO. OCCCCCO. .OOOOO.. .OCO.... ..O.....""")
# 퇴근 가방: 손잡이 달린 서류 가방, 좌우 대칭(코드가 반전해도 같음)
write("t417-bag", "prop", "prop", (6, 6), "tote_bag", """
    ..DD.. .D..D. DDDDDD DMMMMD DMDDMD DDDDDD""")
