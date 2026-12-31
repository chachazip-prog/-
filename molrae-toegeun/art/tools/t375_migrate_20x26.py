#!/usr/bin/env python3
"""T-375 (REQ-048, D-244) 일회성 이전 스크립트: 캐릭터 원본 16x20 → 20x26.

- 문자 격자 원본을 '행·열 복제 표'로 옮겨 새 원본(art/src/sprites)을 만든다. 이후 손보정은 새 원본을 직접 고친다.
- 옮기기 전 원본은 art/archive/char16/src 에 그대로 보관(이미 있으면 덮지 않음).
- 이미 20x26 인 파일은 건너뛴다(두 번 돌려도 같은 결과).
- 걷기 4박자: walk_<dir>_0 = 접지(옛 walk_0, bob 없음), _1 = 눌림(idle + bob), _2 = 반대 접지(옛 walk_1), _3 = 눌림.
- 전높이 칸막이 pfull 16x36 → 16x42(천 부분 6행 복제).

표준 라이브러리만 사용.
"""
import copy
import json
import os
import shutil
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ART, "src", "sprites")
ARCH = os.path.join(ART, "archive", "char16", "src")

OW, OH, NW, NH = 16, 20, 20, 26
# 복제할 옛 열·행(좌우 대칭: 2↔13, 5↔10). 5·10 복제로 눈·다리가 2→3, 1→2px 로 넓어진다.
DUP_COLS = (2, 5, 10, 13)
# 0: 머리 위 여백(삐침머리 자리), 5: 윗머리, 6: 이마·눈썹, 12·13: 몸통(사원증 카드), 17: 다리
DUP_ROWS = (0, 5, 6, 12, 13, 17)
COLMAP = [c for c in range(OW) for _ in range(2 if c in DUP_COLS else 1)]
ROWMAP = [r for r in range(OH) for _ in range(2 if r in DUP_ROWS else 1)]
assert len(COLMAP) == NW and len(ROWMAP) == NH
BOB_SPLIT_OLD = 16
BOB_SPLIT_NEW = ROWMAP.index(BOB_SPLIT_OLD)  # 21

# pfull: 36 → 42
PF_DUP = (6, 8, 11, 18, 21, 24)
PF_ROWMAP = [r for r in range(36) for _ in range(2 if r in PF_DUP else 1)]
assert len(PF_ROWMAP) == 42

CHAR_FILES_PREFIX = ("body-", "char-", "kit-head-", "kit-carry", "kit-pose-v3", "t313-pose-player",
                     "t313-clap-accomplice", "zz-t344-pose-player", "zz-t344-cup-accomplice",
                     "t178-cloak", "t226-gear", "t313-phone", "t313-pocket")
DIRS = ("down", "up", "right", "left")


def first_new(old, m):
    return m.index(old)


def remap_block(rows, x, y, colmap=COLMAP, rowmap=ROWMAP):
    """절대 좌표 (x, y)에 놓인 격자 조각을 새 좌표계로. (새 x, 새 y, 새 rows)."""
    h = len(rows)
    w = max((len(r) for r in rows), default=0)
    if h == 0 or w == 0:
        return x, y, rows
    cols = [j for j, c in enumerate(colmap) if x <= c < x + w]
    rws = [i for i, r in enumerate(rowmap) if y <= r < y + h]
    out = []
    for i in rws:
        line = rows[rowmap[i] - y]
        s = []
        for j in cols:
            k = colmap[j] - x
            s.append(line[k] if k < len(line) else ".")
        out.append("".join(s).rstrip(".") if False else "".join(s))
    return cols[0], rws[0], out


def remap_frame_rows(rows, colmap=COLMAP, rowmap=ROWMAP):
    return remap_block(rows, 0, 0, colmap, rowmap)[2]


def add_walk_names(lst):
    out = list(lst)
    for d in DIRS:
        if "walk_%s_0" % d in out or "walk_%s_1" % d in out:
            for k in (2, 3):
                n = "walk_%s_%d" % (d, k)
                if n not in out:
                    i = max(out.index(x) for x in out if x.startswith("walk_%s_" % d))
                    out.insert(i + 1, n)
    return out


def walk_rebuild(frames):
    """템플릿·망토의 걷기 프레임을 4박자로."""
    by = {f["name"]: f for f in frames}
    out = []
    for f in frames:
        n = f["name"]
        if n.startswith("walk_"):
            continue
        out.append(f)
        if n.startswith("idle_"):
            d = n[5:]
            w0, w1 = by.get("walk_%s_0" % d), by.get("walk_%s_1" % d)
            if not w0:
                continue
            if "flip" in w0:  # 왼쪽 = 오른쪽 반전
                for k in range(4):
                    out.append({"name": "walk_%s_%d" % (d, k), "flip": "walk_right_%d" % k})
                continue
            a = dict(w0)
            a.pop("bob", None)
            c = dict(w1)
            c["name"] = "walk_%s_2" % d
            c.pop("bob", None)
            out.append(a)
            out.append({"name": "walk_%s_1" % d, "from": n, "bob": [1, BOB_SPLIT_NEW]})
            out.append(c)
            out.append({"name": "walk_%s_3" % d, "from": n, "bob": [1, BOB_SPLIT_NEW]})
    return out


def migrate(d, fn):
    d = copy.deepcopy(d)
    if d.get("size") == [NW, NH]:
        return None
    if d.get("size") not in (None, [OW, OH]):
        return None
    if d.get("size"):
        d["size"] = [NW, NH]
    for f in d.get("frames", []):
        if f.get("rows"):
            f["rows"] = remap_frame_rows(f["rows"])
        if f.get("bob"):
            b = list(f["bob"])
            b[1] = first_new(b[1], ROWMAP)
            f["bob"] = b
        if f.get("from"):
            pass
    for st in d.get("stamps", []):
        nx, ny, nr = remap_block(st["rows"], st.get("x", 0), st.get("y", 0))
        st["x"], st["y"], st["rows"] = nx, ny, nr
        if "frames" in st:
            st["frames"] = add_walk_names(st["frames"])
    # 걷기 4박자
    names = [f["name"] for f in d.get("frames", [])]
    if "walk_down_0" in names:
        d["frames"] = walk_rebuild(d["frames"])
    for a in d.get("anims", []):
        if a["key"].startswith("walk_") and a["key"].count("_") == 1:
            dd = a["key"][5:]
            a["frames"] = ["walk_%s_%d" % (dd, k) for k in range(4)]
    # 들고 걷기: 옛 walk_1(반대 접지) 은 이제 walk_2
    for f in d.get("frames", []):
        fr = f.get("from", "")
        if fr.startswith("walk_") and fr.endswith("_1"):
            f["from"] = fr[:-1] + "2"
    note = d.get("note", "")
    d["note"] = (note + " | T-375: 20x26 이전(행 0·5·6·12·13·17, 열 2·5·10·13 복제) 후 손보정").strip(" |")
    return d


ROWMAP24 = [0, 1, 2, 3] + [r + 4 for r in ROWMAP]  # 16x24(팔 올린 연출 포즈, 위 4행 여유) → 20x30


def migrate_tall(d):
    d = copy.deepcopy(d)
    if d.get("size") != [16, 24]:
        return None
    d["size"] = [NW, 30]
    for f in d.get("frames", []):
        if f.get("rows"):
            f["rows"] = remap_frame_rows(f["rows"], COLMAP, ROWMAP24)
    d["post"] = ["thin"]
    d["note"] = d.get("note", "") + " | T-375: 16x24 → 20x30(위 4행 여유 + 20x26 몸)"
    return d


def migrate_pfull(d):
    d = copy.deepcopy(d)
    if d.get("size") != [16, 36]:
        return None
    d["size"] = [16, 42]
    for f in d.get("frames", []):
        if f.get("rows"):
            f["rows"] = [f["rows"][r] for r in PF_ROWMAP]
    d["note"] = d.get("note", "") + " | T-375: 키 26 캐릭터 머리가 넘지 않게 16x42 로(천 6행 추가)"
    return d


def dump(path, d):
    with open(path, "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


THIN_PREFIX = ("char-", "t313-pose-player", "t313-clap-accomplice", "zz-t344-pose-player",
               "zz-t344-cup-accomplice", "t178-cloak.json", "t226-gear", "t313-phone", "t313-pocket")


def hand_fix(fn, d):
    """손보정(시안 피드백): 팀장 눈썹 2행 → 1행(눈과 1px 띄움). 여성 키트는 눈썹이 옆머리·앞머리와 붙지 않게."""
    if fn == "char-teamlead.json":
        st = [s for s in d["stamps"] if s.get("dir") == "down" and s.get("slot") == "head"][0]
        st["rows"][9] = ".OHHSSSSSSSSSSSSHHO."
    if fn == "kit-head-teamlead-f.json":
        r = d["stamps"][0]["rows"]
        r[7] = ".OHHHSSSSSSSSSSHHHO."
        r[8] = ".OHHSHHHSSSSHHHSHHO."
        r[9] = ".OHHSSSSSSSSSSSSHHO."


def main():
    """항상 보관본(16x20)에서 다시 만든다. 이후 t375_hair_detail.py → t375_faces.py 순서로 돌린다."""
    if not os.path.isdir(ARCH):
        shutil.copytree(os.path.join(ART, "src"), ARCH)
        print("보관:", ARCH)
    n = 0
    asd = os.path.join(ARCH, "sprites")
    for fn in sorted(os.listdir(asd)):
        if not fn.endswith(".json"):
            continue
        d = json.load(open(os.path.join(asd, fn), encoding="utf-8"))
        if fn == "t143-pfull.json":
            nd = migrate_pfull(d)
        elif fn.startswith(CHAR_FILES_PREFIX) and d.get("size") == [16, 24]:
            nd = migrate_tall(d)
        elif fn.startswith(CHAR_FILES_PREFIX) and not fn.startswith("t178-cloakbtn"):
            nd = migrate(d, fn)
        else:
            continue
        if nd is None:
            continue
        if fn.startswith(THIN_PREFIX) and not nd.get("variantOf"):
            nd["post"] = ["thin"]
        hand_fix(fn, nd)
        dump(os.path.join(SRC, fn), nd)
        n += 1
    print("이전한 파일", n)


if __name__ == "__main__":
    sys.exit(main())
