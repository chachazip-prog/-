#!/usr/bin/env python3
"""몰래퇴근 픽셀 생성기 (pixelgen) v2.9 (T-436: 시트 폭 1024, 2048 초과 시 오류. T-375: 캐릭터 20x26, post:["thin"] 이중 외곽선 정리, 스탬프 over 덮기 제한, 시트 폭 512. T-290: bob 3번째 값 = 기울이기 dx. T-154: 색 256개 이하 PNG 는 무손실 팔레트 PNG. T-149: variantOf 변형 상속 + headKit 머리 키트 교체, 같은 그림 프레임은 시트 영역 공유).
(v2.4 T-146: prefix 키 접두어, kits 공용 키트, 스탬프 match 패턴)
(v2.3 T-143: 장면 labels 이름표)
(v2.2 T-130: from 프레임 복사, flat 키, 배경 동료 그룹)
(v2.1 T-125: 걷기 들썩임 bob, clear 스탬프, 상사 줄 색 검사)

원본(문자 격자 JSON)과 팔레트(art/palette.json)를 읽어 다음을 만든다.
  - 스프라이트 시트 sheet.png + 아틀라스 sheet.json (Phaser JSON Hash 호환)
  - 애니메이션 anims.json (Phaser `this.anims.fromJSON()` 호환)
  - 장면 PNG(여러 장면 파일), 4배 확대 미리보기

의존성: Python 3.8+ 표준 라이브러리만(zlib, struct, json, hashlib, math).
PNG 인코더를 직접 구현했으므로 같은 입력이면 항상 같은 바이트가 나온다.

사용법
  python3 art/tools/pixelgen.py                     # 시안 빌드(art/build/topdown) + 미리보기
  python3 art/tools/pixelgen.py --check             # 원본·팔레트·위험색 규칙 검사만
  python3 art/tools/pixelgen.py --out game/assets/sprites
        # 게임 출력: sheet.png, sheet.json, anims.json 3개만 쓴다(개별 PNG·장면 없음)
  # 보관된 측면 시점 시안 재생성
  python3 art/tools/pixelgen.py --src art/archive/sideview/src \\
        --palette art/archive/sideview/palette-b.json \\
        --build art/archive/sideview/build/v2 --preview-dir art/archive/sideview/preview/v2

원본 형식 요약(자세한 규칙은 art/style-guide.md)
  sprites/*.json
    name, group, size[w,h], origin[ox,oy](선택), frames[{name, rows | flip}]
    template: true      → 베이스 바디. 출력하지 않고 base 로만 쓴다
    base: "<template>"  → 템플릿 프레임을 복사. swap(역할 치환), stamps(소품 덧그림),
                          frames(추가 프레임), anims 를 덧붙인다
    anims[{key, frames[...], frameRate, repeat}] → "<name>/<key>" 애니메이션
    {"name": "...", "from": "<frame>"} → 다른 프레임의 원본 격자(스탬프 전)를 복사(v2.2)
    flat: true          → 아틀라스 키를 "<name>/<frame>" 대신 "<frame>" 으로(데이터가 참조하는 아이콘 키, v2.2)
    prefix: "<p>"       → 아틀라스 키 접두어를 name 대신 p 로(크기·그룹이 다른 파일이 같은 접두어를 나눠 씀, v2.4)
    kit: true           → 공용 키트(머리 모양·소품 포즈). 출력하지 않고 kits 로만 쓴다(v2.4)
    kits: ["<kit>", …]  → 키트의 frames·stamps·anims 를 덧붙인다. 스탬프 순서 = 자기 stamps → 키트(나열 순서)
    stamp match: "glob" | [..] → 프레임 이름 패턴(fnmatch)으로 대상 지정. dir 과 함께 쓰면 합집합(v2.4)
    variantOf: "<sprite>" → 다른 캐릭터의 원본(base·swap·stamps·frames·kits·anims·group)을 그대로 물려받는다(v2.5)
      headKit: "<kit>"    → 원본에서 "slot": "head" 인 스탬프를 빼고 그 자리(첫 머리 스탬프 위치, 없으면 맨 앞)에
                            키트 스탬프를 넣는다. 소품·포즈 스탬프는 그 뒤에 그대로 찍힌다
      kitsReplace: {a: b} → 물려받은 kits 목록에서 a 를 b 로 바꾼다(예: 머리 키트 교체)
      stamps/frames/swap  → 물려받은 것 뒤에 덧붙임 / 같은 이름 프레임은 교체 / 덮어씀
    lean: true          → 이 파일의 아틀라스·애니메이션 항목을 Phaser 기본값 필드 없이 짧게 씀(초기 로드 절감, v2.5).
                          아틀라스 {"frame", "anchor"} / 애니메이션 {"key", "defaultTextureKey", "frames":[{"frame"}], "frameRate", "repeat"}
  scenes/*.json
    size, tile, offset, bg, tiles, map, cones, objects(depth_sort), ui, labels[{x,y,text}](v2.3)
"""
import argparse
import copy
import fnmatch
import hashlib
import json
import math
import os
import re
import struct
import sys
import zlib

import bighead
import finish as finish_mod
import polish
from finish import check_finish, finish

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREVIEW_SCALE = 4
# T-436: 시트 폭. 512 폭에서는 높이가 2,048(저사양 WebGL 텍스처 한계)을 넘었다
SHEET_W = 1024
SHEET_MAX = 2048
POINT_ROLE = "point"
# point(빨강) 을 쓸 수 있는 스프라이트 그룹. D-025, D-037
POINT_GROUPS = ("boss", "warning-ui")
# T-178(D-037·D-147): 사원증 줄 색 = 역할. 역할 계열(스프라이트 이름의 _m/_f/_outfit_* 앞부분)마다 한 색, 서로 겹치지 않음.
# 상사 4종은 모두 point(직급은 소품). 노랑(point2)은 보상·의심 예약색이라 줄에 쓰지 않음. 흰색은 동료(helper) 전용.
LANYARD_SHARED = {"point": ("senior", "teamlead", "exec", "ceo"), "mid": ("bg_a", "bg_b", "bg_c")}
LANYARD_RESERVED = {"white": "helper"}
LANYARD_BANNED = ("point2",)
# point 와 색상(hue) 차이가 이 값보다 작은 '선명한' 색은 팔레트에 두지 않는다
POINT_HUE_MIN_DIST = 25.0

# ---------------------------------------------------------------- PNG I/O


def write_png(path, w, h, px):
    """px: 길이 w*h 인 (r,g,b,a) 튜플 리스트. 필터 0, zlib 9.
    v2.6(T-154, D-102 용량): 색이 256개 이하이면 무손실 팔레트 PNG(색상 타입 3 + tRNS, 1/2/4/8bit),
    넘으면 RGBA 8bit. 팔레트 순서는 스캔 순서의 첫 등장 순(결정적). 완전 투명 픽셀은 (0,0,0,0) 하나로 모음."""
    px = [(0, 0, 0, 0) if p[3] == 0 else tuple(p) for p in px]
    idx = {}
    for p in px:
        if p not in idx:
            idx[p] = len(idx)
            if len(idx) > 256:
                break
    raw = bytearray()
    if len(idx) <= 256:
        n = len(idx)
        bits = 1 if n <= 2 else 2 if n <= 4 else 4 if n <= 16 else 8
        per = 8 // bits
        for y in range(h):
            raw.append(0)
            row = [idx[p] for p in px[y * w:(y + 1) * w]]
            for i in range(0, w, per):
                v = 0
                grp = row[i:i + per]
                for k in range(per):
                    v = (v << bits) | (grp[k] if k < len(grp) else 0)
                raw.append(v)
        pal = sorted(idx, key=idx.get)
        hdr = struct.pack(">IIBBBBB", w, h, bits, 3, 0, 0, 0)
        extra = [(b"PLTE", bytes(c for p in pal for c in p[:3]))]
        alpha = [p[3] for p in pal]
        while alpha and alpha[-1] == 255:
            alpha.pop()
        if alpha:
            extra.append((b"tRNS", bytes(alpha)))
    else:
        for y in range(h):
            raw.append(0)
            for r, g, b, a in px[y * w:(y + 1) * w]:
                raw += bytes((r, g, b, a))
        hdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
        extra = []

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    data = b"\x89PNG\r\n\x1a\n"
    data += chunk(b"IHDR", hdr)
    for tag, body in extra:
        data += chunk(tag, body)
    data += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    data += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return hashlib.sha256(data).hexdigest()


def write_json(path, obj):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fp:
        json.dump(obj, fp, ensure_ascii=False, indent=1, sort_keys=True)
        fp.write("\n")


class Canvas:
    def __init__(self, w, h, fill=(0, 0, 0, 0)):
        self.w, self.h = w, h
        self.px = [fill] * (w * h)

    def put(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h and c[3]:
            self.px[y * self.w + x] = c

    def blend(self, x, y, c):
        """반투명 색 합성(장면 미리보기의 오버레이·그림자 전용)."""
        if not (0 <= x < self.w and 0 <= y < self.h):
            return
        i = y * self.w + x
        r, g, b, a = self.px[i]
        k = c[3] / 255.0
        self.px[i] = (int(round(r + (c[0] - r) * k)), int(round(g + (c[1] - g) * k)),
                      int(round(b + (c[2] - b) * k)), max(a, c[3]))

    def blit(self, img, ox, oy, flip=False):
        for y in range(img.h):
            for x in range(img.w):
                c = img.px[y * img.w + (img.w - 1 - x if flip else x)]
                if c[3]:
                    self.put(ox + x, oy + y, c)

    def rect(self, x0, y0, w, h, c):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                self.put(x, y, c)

    def scaled(self, k):
        out = Canvas(self.w * k, self.h * k)
        for y in range(out.h):
            sy = (y // k) * self.w
            row = out.w * y
            for x in range(out.w):
                out.px[row + x] = self.px[sy + x // k]
        return out

    def save(self, path):
        return write_png(path, self.w, self.h, self.px)


# ---------------------------------------------------------------- 로딩


def hex_rgba(s):
    s = s.lstrip("#")
    a = int(s[6:8], 16) if len(s) == 8 else 255
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def flip_rows(rows):
    return [r[::-1] for r in rows]


def apply_stamp(rows, st):
    """소품 덧그림. '.'은 건너뛰고 '_'는 투명으로 지운다.
    clear: true 이면 '.'도 투명으로 덮어쓴다(머리 전체 교체 등 영역 통째 바꾸기)."""
    out = [list(r) for r in rows]
    clear = st.get("clear", False)
    over = st.get("over")
    for dy, line in enumerate(st["rows"]):
        for dx, ch in enumerate(line):
            x, y = st.get("x", 0) + dx, st.get("y", 0) + dy
            if not (0 <= y < len(out) and 0 <= x < len(out[y])):
                continue
            if ch == "." and not clear:
                continue
            if over is not None and out[y][x] not in over:  # v2.8(T-375) over: 이 문자 위에만 찍음
                continue
            out[y][x] = "." if ch in "._" else ch
    return ["".join(r) for r in out]


def apply_bob(rows, bob):
    """걷기 들썩임. bob = [dy, split]: split 행 위(머리+몸통)를 dy 만큼 내리고,
    다리 첫 dy 행을 없애 발밑(맨 아래 행)은 그대로 둔다. 스탬프를 찍은 뒤 적용."""
    dy, split = bob[0], bob[1]
    w = len(rows[0])
    out = ["." * w] * dy + rows[:split] + rows[split + dy:]
    if len(bob) > 2 and bob[2]:  # v2.7(T-290) 기울이기: 위쪽 행일수록 오른쪽(+)/왼쪽(-)으로 밀기. 발밑 고정, 반올림은 0.5 올림(결정적)
        dxt, sgn = abs(bob[2]), (1 if bob[2] > 0 else -1)
        for y in range(split):
            dx = (dxt * (split - y) * 2 + split) // (2 * split) * sgn
            r = out[y]
            if dx > 0:  # 오른쪽 끝이 넘치면 머리 뒤쪽 안쪽 픽셀을 빼서 납작하게(기울면 좁아 보임)
                ext = len(r.rstrip(".")) + dx - w
                if ext > 0:
                    i = len(r) - len(r.lstrip(".")) + 2
                    r = r[:i] + r[i + ext:] + "." * ext
                out[y] = ("." * dx + r)[:w]
            elif dx < 0:
                out[y] = r[-dx:] + "." * -dx
    return out


def thin_outline(rows):
    """v2.8(T-375): 행·열 복제로 생긴 2px 외곽선을 1px 로. 바깥(투명) 쪽 외곽선 바로 안쪽의 외곽선 픽셀을
    안쪽 색으로 바꾸되, 바꾼 픽셀이 투명과 맞닿으면(계단 모서리) 그대로 둔다. 같은 입력이면 같은 결과."""
    g = [list(r) for r in rows]
    h, w = len(g), len(g[0])

    def at(x, y):
        return g[y][x] if 0 <= x < w and 0 <= y < h else "."
    for _ in range(2):
        changes = []
        for y in range(h):
            for x in range(w):
                if g[y][x] != "O":
                    continue
                if "." in (at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)):
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a1, a2, b1 = at(x - dx, y - dy), at(x - 2 * dx, y - 2 * dy), at(x + dx, y + dy)
                    if a1 == "O" and a2 == "." and b1 not in ("O", "."):
                        changes.append((x, y, b1))
                        break
        for x, y, c in changes:
            g[y][x] = c
        if not changes:
            break
    return ["".join(r) for r in g]


def stamp_targets(st, names):
    if "frames" in st:
        return [n for n in st["frames"] if n in names]
    d = st.get("dir")
    out = [n for n in names if d and (n.endswith("_" + d) or ("_%s_" % d) in n)]
    pats = st.get("match", [])
    for pat in ([pats] if isinstance(pats, str) else pats):  # v2.4 이름 패턴
        out += [n for n in names if fnmatch.fnmatchcase(n, pat) and n not in out]
    return out


def load_sprites(src, legend):
    """sprites/*.json → (출력 프레임 리스트, 애니메이션 리스트, 오류 리스트)."""
    errors, files = [], {}
    sdir = os.path.join(src, "sprites")
    for fn in sorted(os.listdir(sdir)):
        if fn.endswith(".json"):
            d = load_json(os.path.join(sdir, fn))
            d["_file"] = fn
            files[d["name"]] = d
    for name in sorted(files):  # v2.5 변형 상속 해석(원본은 변형이 아닌 파일이어야 함)
        d = files[name]
        if not d.get("variantOf"):
            continue
        src_d = files.get(d["variantOf"])
        if not src_d or src_d.get("variantOf") or src_d.get("template") or src_d.get("kit"):
            errors.append("%s: variantOf '%s' 없음(또는 변형·템플릿·키트)" % (d["_file"], d["variantOf"]))
            continue
        m = copy.deepcopy(src_d)
        stamps = m.get("stamps", [])
        if d.get("headKit"):
            hk = files.get(d["headKit"])
            if not hk or not hk.get("kit"):
                errors.append("%s: headKit '%s' 없음" % (d["_file"], d["headKit"]))
                hk = {"stamps": []}
            heads = [i for i, st in enumerate(stamps) if st.get("slot") == "head"]
            at = heads[0] if heads else 0
            rest = [st for st in stamps if st.get("slot") != "head"]
            stamps = rest[:at] + copy.deepcopy(hk.get("stamps", [])) + rest[at:]
        m["stamps"] = stamps + d.get("stamps", [])
        rep = d.get("kitsReplace", {})
        m["kits"] = [rep.get(k, k) for k in m.get("kits", [])]
        fr = m.get("frames", [])
        for f in d.get("frames", []):
            fr = [x for x in fr if x["name"] != f["name"]] + [f]
        m["frames"] = fr
        m["swap"] = dict(m.get("swap", {}), **d.get("swap", {}))
        for k in ("name", "_file", "note", "group", "lean"):
            if k in d:
                m[k] = d[k]
        m.pop("prefix", None)
        files[name] = m

    def raw_frames(d):
        """(이름, rows | None, flip 원본) 순서 리스트."""
        out = []
        if d.get("base"):
            base = files.get(d["base"])
            if not base:
                errors.append("%s: base '%s' 없음" % (d["_file"], d["base"]))
                return out
            out += raw_frames(base)
        for fr in d.get("frames", []) + [fr for k in kits_of(d) for fr in k.get("frames", [])]:
            out = [o for o in out if o[0] != fr["name"]]
            out.append((fr["name"], fr.get("rows"), fr.get("flip"), fr.get("bob"), fr.get("from")))
        return out

    def kits_of(d):
        ks = []
        for kn in d.get("kits", []):
            k = files.get(kn)
            if not k or not k.get("kit"):
                errors.append("%s: kit '%s' 없음" % (d["_file"], kn))
                continue
            ks.append(k)
        return ks

    frames, anims = [], []
    for name in sorted(files):
        d = files[name]
        if d.get("template") or d.get("kit"):
            continue
        base = files.get(d.get("base")) if d.get("base") else None
        size = d.get("size") or (base or {}).get("size")
        w, h = size
        origin = d.get("origin") or (base or {}).get("origin")
        raws = raw_frames(d)
        names = [r[0] for r in raws]
        grid = {n: rows for n, rows, _, _, _ in raws if rows is not None}
        for n, rows, fl, bob, src_name in raws:
            if src_name is not None:
                if src_name not in grid:
                    errors.append("%s/%s: from 원본 '%s' 없음" % (name, n, src_name))
                    continue
                grid[n] = list(grid[src_name])
        stamps = list(d.get("stamps", [])) + [st for k in kits_of(d) for st in k.get("stamps", [])]
        for st in stamps:
            tg = stamp_targets(st, [n for n in names if n in grid])
            if not tg:
                errors.append("%s: stamp 대상 프레임 없음 (%s)" % (d["_file"], st.get("dir") or st.get("frames") or st.get("match")))
            for n in tg:
                grid[n] = apply_stamp(grid[n], st)
        for st in stamps:
            for i, line in enumerate(st["rows"]):
                if st.get("x", 0) + len(line) > w or st.get("y", 0) + i >= h:
                    errors.append("%s: stamp 가 프레임 밖으로 나감 (x=%s y=%s %d행)"
                                  % (d["_file"], st.get("x", 0), st.get("y", 0), i))
                    break
        for n, rows, fl, bob, _ in raws:
            if bob and n in grid:
                grid[n] = apply_bob(grid[n], bob)
        if "thin" in d.get("post", []):  # v2.8(T-375) 이중 외곽선 정리(반전 전에 적용, 좌우 대칭 유지)
            for n in list(grid):
                grid[n] = thin_outline(grid[n])
        for n, rows, fl, bob, src_name in raws:
            if rows is None and src_name is None:
                if fl not in grid:
                    errors.append("%s/%s: flip 원본 '%s' 없음" % (name, n, fl))
                    continue
                grid[n] = flip_rows(grid[fl])
        swap = dict((base or {}).get("swap", {}))
        swap.update(d.get("swap", {}))
        for n in names:
            if n not in grid:
                continue
            key = n if d.get("flat") else "%s/%s" % (d.get("prefix", name), n)
            rows = grid[n]
            if len(rows) != h:
                errors.append("%s: 행 수 %d != %d" % (key, len(rows), h))
            for i, r in enumerate(rows):
                if len(r) != w:
                    errors.append("%s: %d행 길이 %d != %d" % (key, i, len(r), w))
                for ch in r:
                    if ch not in legend:
                        errors.append("%s: %d행 미정의 문자 '%s'" % (key, i, ch))
            frames.append({"key": key, "w": w, "h": h, "rows": rows, "sprite": name, "lean": bool(d.get("lean")),
                           "frame": n, "group": d.get("group", "misc"), "swap": swap,
                           "origin": origin, "file": d["_file"]})
        adefs = (list((base or {}).get("anims", [])) + list(d.get("anims", []))
                 + [a for k in kits_of(d) for a in k.get("anims", [])])
        seen = {}
        for a in adefs:
            seen[a["key"]] = a
        for k in [a["key"] for a in adefs if seen.get(a["key"]) is a]:
            a = seen[k]
            pre = "" if d.get("flat") else d.get("prefix", name) + "/"
            anims.append({"key": pre + k, "sprite": name, "lean": bool(d.get("lean")),
                          "frames": [pre + f for f in a["frames"]],
                          "frameRate": a.get("frameRate", 8), "repeat": a.get("repeat", -1)})
    seen_k, seen_a = {}, set()
    for f in frames:
        if f["key"] in seen_k:
            errors.append("아틀라스 키 중복: %s (%s, %s)" % (f["key"], seen_k[f["key"]], f["file"]))
        seen_k[f["key"]] = f["file"]
    for a in anims:
        if a["key"] in seen_a:
            errors.append("애니메이션 키 중복: %s" % a["key"])
        seen_a.add(a["key"])
    return frames, anims, errors


def resolve_role(ch, legend, swap):
    role = legend[ch]
    if role is None:
        return None
    return swap.get(role, role)


def render(frame, legend, colors, swap=None):
    sw = dict(frame.get("swap") or {})
    sw.update(swap or {})
    img = Canvas(frame["w"], frame["h"])
    for y, row in enumerate(frame["rows"]):
        for x, ch in enumerate(row):
            role = resolve_role(ch, legend, sw)
            if role is not None:
                img.px[y * img.w + x] = colors[role]
    return img


# ---------------------------------------------------------------- 검사


def rgb_hsv(c):
    r, g, b = [v / 255.0 for v in c[:3]]
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    if d == 0:
        h = 0.0
    elif mx == r:
        h = 60 * (((g - b) / d) % 6)
    elif mx == g:
        h = 60 * ((b - r) / d + 2)
    else:
        h = 60 * ((r - g) / d + 4)
    return h, (d / mx if mx else 0), mx


def check_palette(pal, colors):
    errs = []
    n = len(pal["colors"])
    if not 16 <= n <= 24:
        errs.append("팔레트 색 수 %d (16~24색 규칙 위반)" % n)
    vals = [v.lower() for v in pal["colors"].values()]
    if len(set(vals)) != len(vals):
        errs.append("팔레트에 중복 색이 있음")
    if "#000000" in vals:
        errs.append("순수 검정(#000000) 금지")
    if POINT_ROLE in colors:
        ph = rgb_hsv(colors[POINT_ROLE])[0]
        for role, c in sorted(colors.items()):
            if role == POINT_ROLE:
                continue
            h, s, v = rgb_hsv(c)
            dist = min(abs(h - ph), 360 - abs(h - ph))
            if s >= 0.45 and v >= 0.45 and dist < POINT_HUE_MIN_DIST:
                errs.append("'%s'(%s) 색상이 point 와 %.0f° 차이 — 빨강과 헷갈림(최소 %.0f°)"
                            % (role, pal["colors"][role], dist, POINT_HUE_MIN_DIST))
    for k, v in sorted(pal.get("overlay", {}).items()):
        if k.startswith("_"):
            continue
        if v.get("base") not in colors:
            errs.append("overlay '%s': base 역할 '%s' 없음" % (k, v.get("base")))
        if POINT_ROLE == v.get("base") and not v.get("warning"):
            errs.append("overlay '%s': point 기반 오버레이는 warning:true(상사·경고) 여야 함" % k)
    return errs


def check_frames(frames, anims, legend, colors):
    errs = []
    keys = set(f["key"] for f in frames)
    for f in frames:
        roles, pts = set(), 0
        for row in f["rows"]:
            for ch in row:
                if ch not in legend:
                    continue
                r = resolve_role(ch, legend, f["swap"])
                if r is None:
                    continue
                roles.add(r)
                pts += r == POINT_ROLE
        for r in sorted(roles):
            if r.startswith("$"):
                errs.append("%s: 슬롯 역할 '%s' 미지정(swap 필요)" % (f["key"], r))
            elif r not in colors:
                errs.append("%s: 팔레트에 없는 역할 '%s'" % (f["key"], r))
        lan = f["swap"].get("$lanyard")
        if f["group"] == "boss" and lan is not None and lan != POINT_ROLE:
            errs.append("%s: 상사(boss)의 사원증 줄은 point(빨강)여야 함 (D-037, 현재 %s)" % (f["key"], lan))
        if pts and f["group"] not in POINT_GROUPS:
            errs.append("%s: point 색은 상사·경고 UI 스프라이트에서만 사용 (group=%s, %dpx, %s)"
                        % (f["key"], f["group"], pts, f["file"]))
    fam_col = {}
    for f in frames:
        lan = f["swap"].get("$lanyard")
        if lan is None or f["group"] not in ("character", "boss", "npc", "background"):
            continue  # 화면 밖 화살표(edge_*)는 대상 역할의 줄 색을 일부러 따라감
        fam = re.sub(r"(_[mf])?(_outfit_[a-z])?$", "", f["sprite"])
        if lan in LANYARD_BANNED:
            errs.append("%s: 사원증 줄에 %s 금지(보상·의심 예약색, D-147)" % (f["key"], lan))
        if lan in LANYARD_RESERVED and fam != LANYARD_RESERVED[lan]:
            errs.append("%s: 줄 색 %s 는 %s 전용" % (f["key"], lan, LANYARD_RESERVED[lan]))
        fam_col.setdefault(fam, set()).add(lan)
    col_fams = {}
    for fam, cs in sorted(fam_col.items()):
        if len(cs) > 1:
            errs.append("역할 %s 의 줄 색이 여러 개: %s" % (fam, sorted(cs)))
        for c in cs:
            col_fams.setdefault(c, set()).add(fam)
    for c, fams in sorted(col_fams.items()):
        if len(fams) > 1 and not fams <= set(LANYARD_SHARED.get(c, ())):
            errs.append("줄 색 %s 를 여러 역할이 씀: %s" % (c, sorted(fams)))
    for a in anims:
        for fk in a["frames"]:
            if fk not in keys:
                errs.append("anim %s: 프레임 '%s' 없음" % (a["key"], fk))
    return errs


def check_scene(name, sc, by_key, colors):
    errs = []
    for k in sc.get("tiles", {}).values():
        if k and k not in by_key:
            errs.append("scene %s: 타일 '%s' 없음" % (name, k))
    for ob in sc.get("objects", []) + sc.get("ui", []):
        f = by_key.get(ob["sprite"])
        if not f:
            errs.append("scene %s: 스프라이트 '%s' 없음" % (name, ob["sprite"]))
            continue
        if POINT_ROLE in ob.get("swap", {}).values() and f["group"] not in POINT_GROUPS:
            errs.append("scene %s: %s 에 point 치환 금지(group=%s)" % (name, ob["sprite"], f["group"]))
    return errs


# ---------------------------------------------------------------- 시트·애니메이션


def pack(frames, max_w=SHEET_W, pad=1, same=None):
    """선반(shelf) 패킹. 입력 순서를 그대로 지켜 결정적이다.
    same: {프레임 인덱스: 앞선 같은 그림 인덱스} → 그 프레임은 앞선 영역을 공유(v2.5)."""
    x = y = shelf_h = 0
    placed = []
    pos = {}
    for i, f in enumerate(frames):
        if same and i in same:
            px, py = pos[same[i]]
            placed.append((f, px, py))
            pos[i] = (px, py)
            continue
        if x + f["w"] > max_w:
            x, y, shelf_h = 0, y + shelf_h + pad, 0
        placed.append((f, x, y))
        pos[i] = (x, y)
        x += f["w"] + pad
        shelf_h = max(shelf_h, f["h"])
    return placed, max_w, y + shelf_h


def build_sheet(frames, legend, colors, out_dir, png_dir=None, final=False):
    frames = list(frames)
    imgs = [render(f, legend, colors) for f in frames]
    if final:  # T-450: 게임 출력에만 거는 마무리(색·그늘·재질). 원본 JSON은 22색 그대로
        for f, img in zip(frames, imgs):
            finish(f["key"], img, colors)
        for key, w, h, org, px in bighead.frames():  # T-451: 큰 머리·표정·만화 기호
            img = Canvas(w, h)
            for (x, y), c in px.items():
                img.put(x, y, c)
            frames.append({"key": key, "w": w, "h": h, "origin": org, "lean": True})
            imgs.append(img)
        polish.limit_colors(imgs, set(colors.values()) | finish_mod.fixed_colors())  # T-460
    first, same = {}, {}
    for i, (f, img) in enumerate(zip(frames, imgs)):  # 같은 그림·같은 원점이면 영역 공유(키는 그대로)
        sig = (img.w, img.h, tuple(f["origin"] or ()), tuple(img.px))
        if sig in first:
            same[i] = first[sig]
        else:
            first[sig] = i
    placed, sw, sh = pack(frames, same=same)
    if sw > SHEET_MAX or sh > SHEET_MAX:
        raise SystemExit("ERROR 시트 %dx%d 가 %dpx 를 넘음" % (sw, sh, SHEET_MAX))
    sheet = Canvas(sw, sh)
    atlas = {"frames": {}, "meta": {"image": "sheet.png", "size": {"w": sw, "h": sh},
                                    "format": "RGBA8888", "scale": "1",
                                    "app": "molrae-toegeun art/tools/pixelgen.py v2.5"}}
    for (f, x, y), img in zip(placed, imgs):
        sheet.blit(img, x, y)
        if png_dir:
            img.save(os.path.join(png_dir, f["key"].replace("/", "__") + ".png"))
        ent = {"frame": {"x": x, "y": y, "w": f["w"], "h": f["h"]}}
        if not f.get("lean"):  # lean(v2.5): Phaser 기본값과 같은 필드 생략(rotated·trimmed false, 원본 크기 = 프레임)
            ent.update({"rotated": False, "trimmed": False,
                        "spriteSourceSize": {"x": 0, "y": 0, "w": f["w"], "h": f["h"]},
                        "sourceSize": {"w": f["w"], "h": f["h"]}})
        if f["origin"]:
            # Phaser JSON Hash 파서는 anchor 를 customPivot(원점)으로 읽는다
            ent["anchor"] = {"x": f["origin"][0], "y": f["origin"][1]}
        atlas["frames"][f["key"]] = ent
    sheet.save(os.path.join(out_dir, "sheet.png"))
    write_json(os.path.join(out_dir, "sheet.json"), atlas)
    return sheet


def build_anims(anims, texture_key, out_dir):
    data = {"anims": []}
    for a in anims:
        if a.get("lean"):  # lean(v2.5): 기본값 필드 생략 + defaultTextureKey(Phaser 3.90 Animation 기본값과 같음)
            data["anims"].append({"key": a["key"], "defaultTextureKey": texture_key,
                                  "frames": [{"frame": fk} for fk in a["frames"]],
                                  "frameRate": a["frameRate"], "repeat": a["repeat"]})
            continue
        data["anims"].append({
            "key": a["key"], "type": "frame",
            "frames": [{"key": texture_key, "frame": fk, "duration": 0} for fk in a["frames"]],
            "frameRate": a["frameRate"], "repeat": a["repeat"], "delay": 0,
            "repeatDelay": 0, "yoyo": False, "showOnStart": False,
            "hideOnComplete": False, "skipMissedFrames": True})
    write_json(os.path.join(out_dir, "anims.json"), data)
    return data


# ---------------------------------------------------------------- 장면


def draw_cone(c, cone, rgba, edge_rgba, ox, oy, dash=None):
    """시선 콘(부채꼴). 게임에서는 코드로 그리며, 여기서는 미리보기용으로 합성한다."""
    cx, cy = cone["x"] + ox, cone["y"] + oy
    ang, half, ln = math.radians(cone["dir"]), math.radians(cone["half"]), cone["len"]

    def inside(px, py):
        dx, dy = px + 0.5 - cx, py + 0.5 - cy
        d = math.hypot(dx, dy)
        if d > ln or d < 1:
            return False
        da = math.atan2(dy, dx) - ang
        da = (da + math.pi) % (2 * math.pi) - math.pi
        return abs(da) <= half

    x0, x1 = int(cx - ln) - 1, int(cx + ln) + 1
    y0, y1 = int(cy - ln) - 1, int(cy + ln) + 1
    for y in range(max(0, y0), min(c.h, y1 + 1)):
        for x in range(max(0, x0), min(c.w, x1 + 1)):
            if not inside(x, y):
                continue
            edge = not (inside(x - 1, y) and inside(x + 1, y) and inside(x, y - 1) and inside(x, y + 1))
            if edge and dash and ((x + y) // dash[0]) % 2:
                c.blend(x, y, rgba)  # 점선 콘(전조): 테두리를 dash[0]px 간격으로 끊는다
                continue
            c.blend(x, y, edge_rgba if edge else rgba)


def draw_shadow(c, cx, by, w, h, rgba):
    """발밑 그림자 타원(코드 드로잉 전제)."""
    rx, ry = w / 2.0, h / 2.0
    cy = by - ry
    for y in range(int(by - h), int(by) + 1):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 1):
            if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1.0:
                c.blend(x, y, rgba)


def overlay_rgba(pal, colors, name, alpha_key="alpha"):
    o = pal["overlay"][name]
    r, g, b, _ = colors[o["base"]]
    return (r, g, b, int(round(o[alpha_key] * 255)))


def build_scene(sc, by_key, legend, colors, pal):
    tw, th = sc["tile"]
    W, H = sc.get("size") or (len(sc["map"][0]) * tw, len(sc["map"]) * th)
    ox, oy = sc.get("offset", [0, 0])
    c = Canvas(W, H, colors[sc.get("bg", "wall")])
    for layer in sc.get("layers", [sc.get("map", [])]):
        for ty, line in enumerate(layer):
            for tx, ch in enumerate(line):
                key = sc["tiles"].get(ch)
                if key:
                    c.blit(render(by_key[key], legend, colors), tx * tw + ox, ty * th + oy)
    obs = []
    for i, ob in enumerate(sc.get("objects", [])):
        f = by_key[ob["sprite"]]
        if "tx" in ob:  # 격자 배치: 바닥(발밑)을 타일 아래 변에 맞춘다
            x = ob["tx"] * tw + (tw - f["w"]) // 2 + ob.get("dx", 0)
            y = (ob["ty"] + 1) * th - f["h"] + ob.get("dy", 0)
        else:
            x, y = ob["x"], ob["y"]
        foot = y + f["h"] + ob.get("depth_bias", 0)
        obs.append((foot if sc.get("depth_sort") else 0, i, x, y, f, ob))
    obs.sort(key=lambda t: (t[0], t[1]))
    # 그림자 → 시선 콘 → 오브젝트(깊이 정렬) → UI
    if "shadow" in pal.get("overlay", {}):
        sh = overlay_rgba(pal, colors, "shadow")
        for _, _, x, y, f, ob in obs:
            if ob.get("shadow"):
                draw_shadow(c, x + ox + f["w"] / 2.0, y + oy + f["h"] + 1, 11, 4, sh)
    for cone in sc.get("cones", []):
        draw_cone(c, cone, overlay_rgba(pal, colors, cone["color"]),
                  overlay_rgba(pal, colors, cone["color"], "edge_alpha"), ox, oy,
                  pal["overlay"][cone["color"]].get("dash"))
    for _, _, x, y, f, ob in obs:
        c.blit(render(f, legend, colors, ob.get("swap")), x + ox, y + oy, ob.get("flip", False))
    for ob in sc.get("ui", []):
        c.blit(render(by_key[ob["sprite"]], legend, colors), ob["x"], ob["y"])
    for lb in sc.get("labels", []):  # 견본 이름표(v2.3): 흰 바탕 + 3x5 글자
        n = len(lb["text"])
        c.rect(lb["x"] - 1, lb["y"] - 1, n * 4 + 1, 7, colors["white"])
        draw_text(c, lb["text"], lb["x"], lb["y"], colors[lb.get("color", "outline")])
    return c


# ---------------------------------------------------------------- 라벨 폰트 (3x5)

FONT = {
    "A": "010101111101101", "B": "110101110101110", "C": "011100100100011",
    "D": "110101101101110", "E": "111100110100111", "F": "111100110100100",
    "G": "011100101101011", "H": "101101111101101", "I": "111010010010111",
    "K": "101101110101101", "L": "100100100100111", "M": "101111111101101",
    "N": "110101101101101", "O": "010101101101010", "P": "110101110100100",
    "R": "110101110101101", "S": "011100010001110", "T": "111010010010010",
    "U": "101101101101111", "V": "101101101101010", "W": "101101111111101",
    "Y": "101101010010010", "X": "101101010101101", "+": "000010111010000",
    " ": "000000000000000", "-": "000000111000000", "/": "001001010100100",
    "0": "111101101101111", "1": "010110010010111", "2": "110001010100111",
}


def draw_text(c, text, x, y, col, k=1):
    for ch in text:
        g = FONT.get(ch, FONT[" "])
        for i, bit in enumerate(g):
            if bit == "1":
                c.rect(x + (i % 3) * k, y + (i // 3) * k, k, k, col)
        x += 4 * k


DIR_ORDER = ["down", "up", "left", "right"]


def build_char_preview(frames, legend, colors, pal):
    """캐릭터 시트 미리보기: 캐릭터별 1행, 방향별 정지+걷기 프레임 + 특수 프레임."""
    groups = ("character", "boss", "npc", "background")
    chars = []
    for g in groups:  # 플레이어 → 상사 → NPC 순
        for f in frames:
            if f["group"] == g and f["sprite"] not in chars:
                chars.append(f["sprite"])
    rows = []
    for ch in chars:
        fs = [f for f in frames if f["sprite"] == ch]
        order = []
        for d in DIR_ORDER:
            order += [f for f in fs if f["frame"] == "idle_" + d]
            order += sorted([f for f in fs if f["frame"].startswith("walk_%s_" % d)],
                            key=lambda f: f["frame"])
        order += [f for f in fs if f not in order]
        rows.append((ch, order))
    cw, chh, gap, lab = 20, 26, 4, 8  # T-375: 캐릭터 20x26
    ncol = max(len(o) for _, o in rows)
    W = gap + ncol * (cw + gap) + gap * 2
    H = lab + gap + len(rows) * (chh + lab + gap * 2)
    c = Canvas(W, H, colors["floor"])
    txt = colors["outline"]
    sh = overlay_rgba(pal, colors, "shadow")
    # 방향 머리글
    x = gap
    heads = []
    for d in DIR_ORDER:
        heads.append((d.upper(), x))
        x += 5 * (cw + gap)
    heads.append(("ETC", x))
    for t, hx in heads:
        draw_text(c, t, hx, 2, colors["dark"])
    y = lab + gap
    for ch, order in rows:
        draw_text(c, ch.upper(), gap, y, txt)
        y += lab
        x = gap
        for i, f in enumerate(order):
            if i == 20:
                x += gap * 2
            draw_shadow(c, x + cw / 2.0, y + chh + 1, 11, 4, sh)
            c.blit(render(f, legend, colors), x, y)
            x += cw + gap
        y += chh + gap * 2
    return c


# ---------------------------------------------------------------- 메인


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=os.path.join(ART, "src"), help="원본 폴더(legend.json, sprites/, scenes/)")
    ap.add_argument("--palette", default=os.path.join(ART, "palette.json"))
    ap.add_argument("--build", default=os.path.join(ART, "build", "topdown"), help="시안 빌드 폴더")
    ap.add_argument("--preview-dir", default=os.path.join(ART, "preview"))
    ap.add_argument("--out", help="게임 출력 폴더. sheet.png·sheet.json·anims.json 만 쓴다")
    ap.add_argument("--texture-key", default="sprites", help="anims.json 이 참조할 Phaser 텍스처 키")
    ap.add_argument("--check", action="store_true", help="검사만")
    ap.add_argument("--preview-tag", help="미리보기 파일 접두어(기본: 빌드 폴더 이름)")
    args = ap.parse_args()

    legend = load_json(os.path.join(args.src, "legend.json"))["keys"]
    pal = load_json(args.palette)
    colors = {k: hex_rgba(v) for k, v in pal["colors"].items()}
    frames, anims, errors = load_sprites(args.src, legend)
    by_key = {f["key"]: f for f in frames}
    errors += check_palette(pal, colors) + check_finish(colors)
    if not errors:
        errors += check_frames(frames, anims, legend, colors)
    scenes = []
    sdir = os.path.join(args.src, "scenes")
    if os.path.isdir(sdir):
        for fn in sorted(os.listdir(sdir)):
            if fn.endswith(".json"):
                sc = load_json(os.path.join(sdir, fn))
                name = sc.get("name") or fn[:-5]
                errors += check_scene(name, sc, by_key, colors)
                scenes.append((name, sc))
    if errors:
        print("\n".join("ERROR " + e for e in errors))
        sys.exit(1)
    npt = sum(1 for f in frames if f["group"] in POINT_GROUPS)
    print("OK: %d frames, %d anims, %d scenes, palette %d colors (point 허용 프레임 %d)"
          % (len(frames), len(anims), len(scenes), len(pal["colors"]), npt))
    if args.check:
        return

    if args.out:
        build_sheet(frames, legend, colors, args.out, final=True)
        build_anims(anims, args.texture_key, args.out)
        print("game out: %s (sheet.png, sheet.json, anims.json)" % args.out)
        return

    out = args.build
    sheet = build_sheet(frames, legend, colors, out, png_dir=os.path.join(out, "png"))
    build_anims(anims, args.texture_key, out)
    tag = args.preview_tag or os.path.basename(os.path.normpath(out))
    sheet.scaled(PREVIEW_SCALE).save(os.path.join(args.preview_dir, "%s-sheet.png" % tag))
    print("sheet %dx%d -> %s" % (sheet.w, sheet.h, out))
    if any(f["group"] in ("character", "boss", "npc", "background") and f["frame"].startswith("idle_") for f in frames):
        cp = build_char_preview(frames, legend, colors, pal)
        cp.scaled(PREVIEW_SCALE).save(os.path.join(args.preview_dir, "%s-characters.png" % tag))
        print("characters preview %dx%d" % (cp.w, cp.h))
    for name, sc in scenes:
        img = build_scene(sc, by_key, legend, colors, pal)
        img.save(os.path.join(out, "scenes", name + ".png"))
        img.scaled(PREVIEW_SCALE).save(os.path.join(args.preview_dir, sc.get("preview", name) + ".png"))
        print("scene %s %dx%d" % (name, img.w, img.h))


if __name__ == "__main__":
    main()
