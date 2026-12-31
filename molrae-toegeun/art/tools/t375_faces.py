#!/usr/bin/env python3
"""T-375 (REQ-048, D-244): 상사류 '발견(가리키기)' 전신 프레임 + 정면 얼굴 오버레이 원본 생성.

1) 상사·감시 역할(senior, teamlead, exec, ceo, guard, hr, snitch)에 found_down 프레임(idle_down 복사 +
   소품 없는 쪽 팔을 옆으로 뻗어 가리킴)과 found 애니메이션을 넣는다(원본 char-*.json 수정, 다시 돌려도 같음).
   여성 머리 키트의 frames 목록에 idle_down 이 있으면 found_down 도 넣는다.
2) 모든 캐릭터 키(변형 포함)의 정면 idle_down 얼굴 영역(x 2~17, y 7~13, 16x7)을 읽어 표정별로 눈·입을 다시 그린
   오버레이 원본 art/src/sprites/t375-face.json 을 만든다(키 face/<캐릭터키>_<표정>).
   머리 모양을 바꾸면 이 스크립트를 다시 돌린다.

사용: python3 art/tools/t375_faces.py   (표준 라이브러리만)
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pixelgen as pg  # noqa: E402

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SD = os.path.join(ART, "src", "sprites")
FX, FY, FW, FH = 2, 7, 16, 7  # 얼굴 오버레이 영역(20x26 프레임 기준)
# 가리키는 쪽(소품이 없는 손)
POINT_SIDE = {"teamlead": "L", "exec": "L", "ceo": "L", "guard": "L", "senior": "R", "snitch": "R", "hr": "R"}
EXPR = {
    "player": ["normal", "tense", "relief", "caught"],
    "watch": ["look", "suspect", "found"],
    "mate": ["happy", "surprised", "worried"],
}
FAMILY_KIND = {"player": "player", "senior": "watch", "teamlead": "watch", "exec": "watch", "ceo": "watch",
               "guard": "watch", "hr": "watch", "snitch": "watch", "accomplice": "mate", "helper": "mate",
               "bg_a": "mate", "bg_b": "mate", "bg_c": "mate", "bg_buddy": "mate"}
EYE_L, EYE_R, EYE_Y, MOUTH_Y = 6, 12, 10, 12


def load(fn):
    return json.load(open(os.path.join(SD, fn), encoding="utf-8"))


def save(fn, d):
    with open(os.path.join(SD, fn), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


def compose():
    legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
    if errs:
        raise SystemExit("\n".join(errs[:10]))
    return {f["key"]: f for f in frames}


def point_stamp(rows, side):
    """idle_down 합성 결과를 보고 가리키는 팔 스탬프(20x7, y=14)를 만든다."""
    g = [list(r) for r in rows]
    if side == "R":
        g = [r[::-1] for r in g]
    tx = next(i for i, c in enumerate("".join(g[17])) if c != ".")
    L = tx + 3
    out = []
    for y in range(14, 21):
        line = ["."] * 20
        if y == 14:
            for x in range(1, L):
                line[x] = "O"
        elif y == 15:
            line[0] = "O"
            line[1] = line[2] = "S"
            for x in range(3, L + 1):
                line[x] = "P"
        elif y == 16:
            line[1] = "O"
            line[2] = "S"
            for x in range(3, L):
                line[x] = "O"
            line[L] = "p"
        else:
            for x in range(0, L - 1):
                line[x] = "_"
            line[L - 1] = "O"
        out.append("".join(line))
    if side == "R":
        out = [r[::-1] for r in out]
    return {"frames": ["found_down"], "x": 0, "y": 14, "slot": "found_arm", "rows": out}


def add_found(by):
    for fam, side in sorted(POINT_SIDE.items()):
        fn = "char-%s.json" % fam.replace("_", "-")
        d = load(fn)
        d["frames"] = [f for f in d.get("frames", []) if f["name"] != "found_down"]
        d["frames"].append({"name": "found_down", "from": "idle_down"})
        d["stamps"] = [s for s in d.get("stamps", []) if s.get("slot") != "found_arm"]
        d["stamps"].append(point_stamp(by["%s/idle_down" % fam]["rows"], side))
        d["anims"] = [a for a in d.get("anims", []) if a["key"] != "found"]
        d["anims"].append({"key": "found", "frames": ["found_down"], "frameRate": 1, "repeat": -1})
        save(fn, d)
    for fn in sorted(os.listdir(SD)):
        if not fn.startswith("kit-head-"):
            continue
        k = load(fn)
        ch = False
        for st in k.get("stamps", []):
            fr = st.get("frames")
            if fr and "idle_down" in fr and "found_down" not in fr:
                fr.append("found_down")
                ch = True
        if ch:
            save(fn, k)


# ---------------------------------------------------------------- 표정
def eyes(g, kind, glasses, brows):
    def put(x, y, c):
        if FY <= y < FY + FH and FX <= x < FX + FW:
            g[y - FY][x - FX] = c

    def get(x, y):
        return g[y - FY][x - FX]
    if glasses:
        lens = {"normal": "WCC", "look": "OCC", "suspect": "OOC", "found": "WOW", "tense": "OCC",
                "relief": "OOO", "caught": "WOW", "happy": "OOO", "surprised": "WOW", "worried": "CCO"}[kind]
        for i in range(3):
            put(5 + i, 11, lens[i])
            put(12 + i, 11, lens[i])
        return
    # 눈 자리 지우기(피부로)
    for y in range(9, 12):
        for x in list(range(5, 9)) + list(range(11, 15)):
            if get(x, y) in "OWCcDMLY":
                put(x, y, "S")
    for ex, sgn in ((EYE_L, -1), (EYE_R, 1)):
        y = EYE_Y
        if kind == "normal":
            for dx in (0, 1):
                put(ex + dx, y, "O")
                put(ex + dx, y + 1, "O")
        elif kind in ("look", "tense"):
            for dx in (-1, 0):
                put(ex + dx, y, "O")
                put(ex + dx, y + 1, "O")
            put(ex + 1, y, "W")
        elif kind == "suspect":
            put(ex - 1 if sgn < 0 else ex + 2, y, "O")
            for dx in (0, 1):
                put(ex + dx, y, "O")
            put(ex + (1 if sgn < 0 else 0), y + 1, "O")
        elif kind in ("found", "caught", "surprised"):
            for dx in (0, 1):
                for dy in (-1, 0, 1):
                    put(ex + dx, y + dy, "W")
            put(ex + (1 if sgn < 0 else 0), y, "O")
            for dx in (0, 1):
                put(ex + dx, y - 2, "O") if get(ex + dx, y - 2) in "S" else None
        elif kind == "relief":
            put(ex - 1, y, "O")
            put(ex, y + 1, "O")
            put(ex + 1, y + 1, "O")
            put(ex + 2, y, "O")
        elif kind == "happy":
            put(ex, y, "O")
            put(ex + 1, y, "O")
            put(ex - 1, y + 1, "O")
            put(ex + 2, y + 1, "O")
        elif kind == "worried":
            for dx in (0, 1):
                put(ex + dx, y + 1, "O")
            put(ex + (1 if sgn < 0 else 0), y, "O")
            put(ex + (0 if sgn < 0 else 1), y - 1, "O") if get(ex + (0 if sgn < 0 else 1), y - 1) == "S" else None
    if brows:
        if kind == "suspect":
            put(7, 9, "H")
            put(12, 9, "H")
            put(5, 8, "S")
            put(14, 8, "S")
        elif kind == "found":
            for x in (5, 6, 7, 12, 13, 14):
                put(x, 8, "S")
                put(x, 7, "H")


def mouth(g, kind):
    def put(x, y, c):
        if FY <= y < FY + FH and FX <= x < FX + FW:
            g[y - FY][x - FX] = c

    def get(x, y):
        return g[y - FY][x - FX]
    for x in range(8, 12):
        if get(x, MOUTH_Y) in "sOWR":
            put(x, MOUTH_Y, "S")
    y = MOUTH_Y
    if kind in ("normal", "look"):
        put(9, y, "s")
        put(10, y, "s")
    elif kind == "suspect":
        put(9, y, "O")
        put(10, y, "O")
        put(11, y - 1, "O")
    elif kind == "tense" or kind == "worried":
        put(8, y, "O")
        put(9, y - 1, "O")
        put(10, y, "O")
        put(11, y - 1, "O")
    elif kind == "relief":
        put(9, y, "O")
        put(10, y, "s")
    elif kind in ("found", "caught", "surprised"):
        put(9, y, "O")
        put(10, y, "O")
        if kind != "surprised":
            put(9, y + 1, "O")
            put(10, y + 1, "O")
    elif kind == "happy":
        put(8, y - 1, "O")
        put(9, y, "O")
        put(10, y, "O")
        put(11, y - 1, "O")


def sweat(g, kind):
    if kind not in ("tense", "worried", "caught"):
        return
    pts = {(16, 8): "W", (16, 9): "C", (17, 9): "C", (16, 10): "c"}
    for (x, y), c in pts.items():
        g[y - FY][x - FX] = c


def build_faces(by):
    fams = sorted({k.split("/")[0] for k in by if k.endswith("/idle_down")})
    frames = []
    for fam in fams:
        base = fam
        for suf in ("_outfit_a", "_outfit_b", "_outfit_c", "_m", "_f"):
            if base.endswith(suf):
                base = base[: -len(suf)]
        kind = FAMILY_KIND.get(base)
        if not kind or by["%s/idle_down" % fam]["w"] != 20:
            continue
        rows = by["%s/idle_down" % fam]["rows"]
        crop = [list(r[FX:FX + FW]) for r in rows[FY:FY + FH]]
        glasses = base == "snitch"
        brows = rows[8][5:8] == "HHH" and rows[9][5:8] == "SSS"
        for ex in EXPR[kind]:
            g = [list(r) for r in crop]
            eyes(g, ex, glasses, brows)
            mouth(g, ex)
            sweat(g, ex)
            # 바뀐 픽셀 + 눈·입 자리만 남기고 나머지는 투명(머리카락은 몸 그림을 그대로 씀)
            out = []
            for yy in range(FH):
                line = ""
                for xx in range(FW):
                    x, y = xx + FX, yy + FY
                    keep = g[yy][xx] != crop[yy][xx] or (9 <= y <= 13 and 5 <= x <= 14 and crop[yy][xx] in "SsOWC")
                    line += g[yy][xx] if keep else "."
                out.append(line)
            frames.append({"name": "%s_%s" % (fam, ex), "rows": out})
    face = {
        "name": "t375-face", "prefix": "face", "group": "fx", "lean": True, "size": [FW, FH],
        "origin": [0.5, round((26 - FY) / FH, 6)],
        "note": "T-375 정면 얼굴 오버레이(art/tools/t375_faces.py 가 생성, 손으로 고치지 말고 스크립트를 고침). "
                "16x7, 20x26 몸 프레임의 (x 2, y 7)에 겹친다. origin 은 몸과 같은 좌표에 놓으면 맞도록 (0.5, 19/7). "
                "정면(idle_down·walk_down_*)에서만 쓰며 walk_down_1·_3 은 bob 1 만큼 아래로.",
        "frames": frames,
    }
    save("t375-face.json", face)
    # 발견 전신 프레임에 '발견' 얼굴을 굽는다(원본 역할 얼굴 기준, 변형도 상속)
    fr = {f["name"]: f["rows"] for f in frames}
    for fam in sorted(POINT_SIDE):
        fn = "char-%s.json" % fam.replace("_", "-")
        d = load(fn)
        d["stamps"] = [s for s in d["stamps"] if s.get("slot") != "found_face"]
        d["stamps"].append({"frames": ["found_down"], "x": FX, "y": FY, "slot": "found_face",
                            "rows": fr["%s_found" % fam]})
        save(fn, d)
    return len(frames)


def main():
    by = compose()
    add_found(by)
    by = compose()
    n = build_faces(by)
    print("found 7종, 얼굴 오버레이 %d장" % n)


if __name__ == "__main__":
    main()
