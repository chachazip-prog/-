#!/usr/bin/env python3
"""T-426 원본 생성(결정적). REQ-053 캐릭터 진화 아트 (design/req053-spec.md §1·§2-2·§3-9).

  python3 art/tools/t426_src.py

art/src/sprites/ 에 새 파일만 쓴다(모두 lean, zz- 이름이라 시트 맨 뒤에 패킹).
  zz-t426-hair.json  fx/hair/<m|f>_h<1|2>_<down|up|right|left>  20x12, 원점 (0.5, 26/12) = 몸과 같은 x·y
  zz-t426-gear.json  fx/rank_gear/<tie|pin>_<down|right>        20x26, 원점 (0.5, 1)
  zz-t426-help.json  craft/ui/help                              12x12, 원점 (0, 0)
  zz-t426-dot.json   ui/path_dot                                4x4,   원점 (0.5, 0.5), 흰색 → 코드 tint
art/data/t426-overlay-table.json  플레이어 프레임별 머리 위치 차(headDy)·겹침 숨김 표. 몸 그림과 자동 대조해 만든다.
빨강·글자(물음표 제외)·로고·반투명 없음. 표준 라이브러리만.
"""
import json
import os
import re
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ART, "src", "sprites")
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402

NOTE = "T-426(REQ-053). 원본 생성: art/tools/t426_src.py. "


def canvas(w, h, rows):
    """rows: {행: 문자열(왼쪽 정렬, 짧으면 . 채움)}"""
    out = [rows.get(y, "").ljust(w, ".") for y in range(h)]
    assert all(len(r) == w for r in out), [len(r) for r in out]
    return out


def write(name, prefix, size, origin, frames, note=""):
    d = dict(name=name, group="ui", prefix=prefix, lean=True, size=list(size), origin=list(origin),
             note=NOTE + note, frames=[{"name": n, "rows": r} for n, r in frames])
    for n, r in frames:
        assert len(r) == size[1] and all(len(x) == size[0] for x in r), n
    with open(os.path.join(SPR, name + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


# 머리 겹침: 기존 머리 안쪽(3~9행)에만 찍는다. 길이·뒷머리·외곽선·삐침머리는 몸 그림 그대로.
# 남녀는 3~9행이 같은 모양이라 같은 변화를 그대로 쓴다(시트 영역도 공유). 아래쪽 길이 차이는 몸 그림이 갖고 있다.
HAIR = {
    # 1 정돈: 가르마 + 옆으로 넘긴 앞머리(비대칭)
    "h1_down": {4: "......s", 5: "......s...DD", 6: ".....SSS....DD", 7: ".....SSSSS....D",
                8: ".....SSSSSSSSHH", 9: ".....SSSSSSSSSS"},
    "h1_up": {4: ".............s", 5: ".............s", 6: "........DDDD", 7: ".....DDD"},
    "h1_right": {4: "...........s", 5: "............s", 7: "..............SSS",
                 8: "...........HSSSSS", 9: "...........SSSSSS"},
    # 2 힘 준 머리: 앞머리를 모두 올려 이마가 고르게 보임(대칭) + 윗머리 볼륨 결 + 하이라이트
    "h2_down": {4: "......DMMD", 5: ".....D....D..D", 6: ".....D..D..D..D", 7: ".....SSSSSSSSSS",
                8: ".....SSSSSSSSSS", 9: ".....SSSSSSSSSS"},
    "h2_up": {4: "........MM", 5: "......DDDDDDDD", 6: ".....D........D", 8: "......DDDDDDDD", 9: ".....D........D"},
    "h2_right": {4: ".........DMM", 5: "......DDDD", 6: "....DD....DD....S", 7: "............SSSSS",
                 8: "...........SSSSSS", 9: "...........SSSSSS"},
}

# 넥타이·배지: 흰 셔츠 V + 하늘색 사원증 줄(플레이어 식별)을 다시 그려 재킷이 '열린' 모양을 만든다.
GEAR = {
    "tie_down": {14: "......CWWYYWWC", 15: ".......CWYYWC", 16: ".......CWYYWC", 17: "........CYYC", 18: ".........WW"},
    "tie_right": {14: "...........CWY", 15: "...........CWY", 16: "............CY", 17: "............CY"},
    "pin_down": {14: "......CWWWWWWC", 15: ".......CWWWWC", 16: "........CWWC.YY", 17: ".............YY"},
    "pin_right": {14: "...........CWW", 15: "...........CWW", 16: ".........YY.CW", 17: ".........YY"},
}

HELP = """
..OOOOOOOO..
.OWWWWWWWWO.
OWWWcccccWWO
OWWccWWccWWO
OWWWWWWccWWO
OWWWWWccWWWO
OWWWWccWWWWO
OWWWWWWWWWWO
OWWWWccWWWWO
OLWWWccWWWLO
.OLLLLLLLLO.
..OOOOOOOO..
""".split()


def hair_frames():
    out = []
    for v in "mf":
        for st in (1, 2):
            for d in ("down", "up", "right"):
                out.append(("%s_h%d_%s" % (v, st, d), canvas(20, 12, HAIR["h%d_%s" % (st, d)])))
            out.append(("%s_h%d_left" % (v, st), pg.flip_rows(canvas(20, 12, HAIR["h%d_right" % st]))))
    return out


def direction(name):
    m = re.search(r"_(down|up|left|right)(_\d)?$", name)
    return m.group(1) if m else "down"


# 소품은 몸통이 정면·옆으로 그대로 보이는 포즈에서만 그린다(상자·서류·망토 위에 떠 보이지 않게). 세로 이동은 headDy 와 같다.
GEAR_SHOW = {"neck": ["idle", "walk", "pose_breath", "caught", "pose_nap_on_sofa"], "hand": ["idle", "walk", "pose_breath"]}


def head_dy(F, n):
    """머리 겹침이 닿는 자리의 몸 픽셀이 idle_<방향> 과 남녀 모두 똑같은 세로 이동량. 없으면 None(숨김)."""
    d, got = direction(n), []
    for v in "mf":
        body, base = F["player_%s/%s" % (v, n)]["rows"], F["player_%s/idle_%s" % (v, d)]["rows"]
        off = len(body) - 26  # 20x30 연출 포즈: 원점이 바닥이므로 4행 차이를 뺀다
        cells = [(x, y) for st in (1, 2) for y, row in enumerate(F["fx/hair/%s_h%d_%s" % (v, st, d)]["rows"])
                 for x, ch in enumerate(row) if ch != "."]
        assert all(base[y][x] not in "O." for x, y in cells), ("머리 윤곽 밖", v, d)
        got.append(next((dy for dy in sorted(range(-4, 18), key=abs)
                         if all(0 <= y + off + dy < len(body) and body[y + off + dy][x] == base[y][x] for x, y in cells)), None))
    return got[0] if got[0] == got[1] else None


def write_table():
    legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
    assert not errs, errs
    F = {f["key"]: f for f in frames}
    dy = {k.split("/")[1]: head_dy(F, k.split("/")[1]) for k in F if k.startswith("player_m/")}
    os.makedirs(os.path.join(ART, "data"), exist_ok=True)
    pg.write_json(os.path.join(ART, "data", "t426-overlay-table.json"), {
        "_doc": "T-426 자동 생성(art/tools/t426_src.py). 프레임 이름 = player_<m|f>/ 뒤 부분. dy = 몸과 같은 x·y 에 놓은 뒤 더할 "
                "세로 px(+ = 아래). headDy 에 없으면 0. hideHair 의 프레임에서는 머리 겹침을 숨긴다. gearShow = 소품을 그리는 포즈 접두어"
                "(그 밖은 숨김, 뒷모습 항상 숨김), 소품 dy = headDy.",
        "headDy": {n: v for n, v in sorted(dy.items()) if v},
        "hideHair": sorted(n for n, v in dy.items() if v is None),
        "gearShow": GEAR_SHOW})


def main():
    write("zz-t426-hair", "fx/hair", (20, 12), (0.5, 2.166667), hair_frames(),
          "머리 단계 겹침. 몸과 같은 x·y, 깊이 = 몸과 face/* 오버레이 사이(몸 + 0.005). 외곽선 불변, 빨강 없음")
    write("zz-t426-gear", "fx/rank_gear", (20, 26), (0.5, 1), [(n, canvas(20, 26, r)) for n, r in GEAR.items()],
          "흰 셔츠 V + 넥타이/배지 + 하늘색 사원증 줄. 남녀 공통. 왼쪽 = flipX, 뒷모습 숨김")
    write("zz-t426-help", "craft/ui", (12, 12), (0, 0), [("help", HELP)], "조합 안내 버튼")
    write("zz-t426-dot", "ui", (4, 4), (0.5, 0.5), [("path_dot", ["OWWO", "WWWW", "WWWW", "OWWO"])],
          "경로 점. 흰색이라 코드 tint 로 색을 준다(위험 칸 = 주황 #ff8a1f)")
    write_table()


if __name__ == "__main__":
    main()
