"""T-450(D-291, 오너 확정 C안) 도트 마무리 단계. pixelgen --out 이 프레임을 그린 직후 부른다(원본 JSON은 22색 그대로).
- 인물: 머리색을 역할마다 다르게 + 윤기·그늘 3단, 짙은 옷에 색과 그늘, 외곽선을 부드러운 남보라로
- 가구: 책상·의자 다시 그림(GRID), 나머지는 재질별 색 묶음. 바닥·벽: 마루·타일 무늬
지킬 것
- 빨강(point)은 만들지도 바꾸지도 않는다(상사·경고 전용). 마무리 색은 point 와 색상 차이·채도로 구분(check_finish)
- 주인공(player*)과 fx/hair·fx/gear 는 진화 코드가 옷 색을 정확한 값으로 찾아 바꾸므로 머리색만 바꾼다
- 글자·아이콘·HUD(ui, icon, hud …)는 초상만 빼고 그대로
"""
import colorsys
from fnmatch import fnmatch

import polish

H = lambda s: (int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16), 255)
SOFT = "#2a2140"
# 역할: (머리 바탕, 윤기, 그늘, 짙은 옷 바탕, 옷 그늘). 남녀 같은 규칙
PEOPLE = [
    ("player*",          "#6b4433", "#a8745a", "#4a2d26", None, None),
    ("teamlead*",        "#50345c", "#80588c", "#382444", "#514a86", "#3b3566"),
    ("snitch*",          "#4a4668", "#7a769e", "#343150", "#3f7566", "#2d574c"),
    ("accomplice*",      "#8a5a36", "#bd8656", "#643f26", "#3f6280", "#2e4a64"),
    ("senior*",          "#5a4638", "#8c705a", "#40312a", "#46608c", "#33486c"),
    ("exec*",            "#5c5a68", "#8e8c9c", "#434150", "#4a4570", "#363254"),
    ("ceo*",             "#8d90a4", "#c2c5d6", "#6a6d84", "#4b3f66", "#372d4e"),
    ("guard*",           "#463a40", "#73626a", "#32292e", "#3c5278", "#2c3d5c"),
    ("hr*",              "#6a3f3a", "#9c665c", "#4c2c2a", "#5c5478", "#443d5c"),
    ("helper*",          "#75503a", "#a87c5e", "#54382a", "#4f6690", "#3a4c70"),
    ("bg_buddy*",        "#94683c", "#c89a62", "#6c4a2a", "#4a6a78", "#364f5c"),
    ("bg_a*",            "#5e4a3e", "#927862", "#44352e", "#56648c", "#404b6c"),
    ("bg_b*",            "#7a4e38", "#ac785a", "#583728", "#5a7062", "#435549"),
    ("bg_c*",            "#454060", "#746f94", "#312d48", "#6c5c78", "#50445c"),
]
ALIAS = [("fx/hair/*", "player"), ("fx/gear/*", "player"), ("ui/charsel_portrait_*", "player"), ("icon_face_player*", "player"),
         ("icon_face_teamlead*", "teamlead"), ("ui/helper_look_[0-9]", "helper")]

MON = ["..oooooooooo....", "..oscccccccso...", "..osLCCcCCcso...", "..osCcCCCccso...", "..oscCCcCCcso...", "..osssssssso....", "..ooooggoooo...."]
MON[1], MON[2], MON[3], MON[4], MON[5] = "..osccccccso....", "..osLCCcCcso....", "..osCcCCccso....", "..oscCCcCcso....", "..ossssssgso...."
TOP = ["owwwwwggggwwwwwo", "owwwwwwwwwwwwwwo", "owwhPhPhPwwmmwwo", "owWgggggggWnqWWo", "oWWWWWWWWWWWWWWo", "ovvvvvvvvvvvvvvo",
       "obbbbbbbbbbbbbbo", "oBBBBBBBBBBBBBBo", "oooooooooooooooo"]
CHAIR = ["." * 16] * 3 + ["....oooooooo....", "...oRRRRRRRRo...", "...oRrrrrrrro...", "...oRrrrrrrro...", "...ornnnnnnro...", "....oooooooo....",
         "...oRRrrrrrro...", "...onnnnnnnno...", "....oooooooo....", ".......og.......", "....oggggggo....", "....og.og.go....", "." * 16]
DARKWOOD = {"w": "W", "W": "v", "v": "b", "b": "B", "B": "K"}
_sub = lambda rows, m: ["".join(m.get(c, c) for c in r) for r in rows]
_edge = lambda rows, l, r: [("w" if l and "w" in x[:3] else x[1] if l else x[0]) + x[1:15] + (x[14] if r else x[15]) if i >= 7 else x for i, x in enumerate(rows)]
GRID = {
    "furn/desk_monitor": MON + TOP,
    "furn/desk_boss": MON + _sub(TOP, DARKWOOD),
    "furn/desk_papers": ["." * 16] * 6 + ["o" * 16, "owwwwwwwwwwwwwwo", "owppppwwpppwwtwo", "owpPPpwwpPpwtTto", "owppppwwpppwwDwo", "oWWWWWWWWWWWWWWo",
                                         "ovvvvvvvvvvvvvvo", "obbbbbbbbbbbbbbo", "oBBBBBBBBBBBBBBo", "o" * 16],
    "furn2/desk_row_l": _edge(MON + TOP, 0, 1), "furn2/desk_row_m": _edge(MON + TOP, 1, 1), "furn2/desk_row_r": _edge(MON + TOP, 1, 0),
    "furn/chair": CHAIR, "furn/chair_exec": _sub(CHAIR, {"R": "W", "r": "b", "n": "B"}),
}
INK = {k: H(v) for k, v in dict(o=SOFT, w="#f0c98c", W="#e0ae6a", v="#c98f4e", b="#9a6535", B="#74482a", K="#54331f", s="#1c2342", c="#2a6f9e", C="#46b7d8",
                                L="#bff3ff", g="#8a90ad", h="#e6eaf6", p="#fbfaf4", P="#cfd6ea", r="#5a70a8", R="#8198cc", n="#40528a", m="#8fc6a0",
                                q="#5f9c78", t="#2f9e5c", T="#4fd07f", D="#a9683a").items()}
# n 은 의자 그늘과 컵 그늘을 함께 쓴다(색 수 절약)
WOODY = {"white": "#f0c98c", "light": "#e0ae6a", "mid": "#b57c43"}
CLOTH = {"white": "#dceaf6", "light": "#a9c6e4", "wall": "#dceaf6", "wall_sh": "#8fb0d4", "mid": "#6684ae", "dark": "#4a5f88"}
METAL = {"light": "#d7deee", "mid": "#8e98bd", "dark": "#5a6288"}
MATERIAL = [("isle*/island*", WOODY), ("isle32/cubicle_low", WOODY), ("pfull/*", CLOTH), ("phalf/*", CLOTH), ("furn/partition_*", CLOTH),
            ("cube52/*", CLOTH), ("tall/copier", METAL), ("tall2/cabinet*", METAL), ("wide24/mfp", METAL), ("tall/fridge", METAL), ("tall2/purifier", METAL),
            ("wide2/sofa_lounge", {"dark": "#6d5a9a", "mid": "#8f7cc0", "light": "#b3a3da"}),
            ("wide/sofa", {"cool": "#5fc0c4", "cool_sh": "#3a8f98"}), ("furn/chair*", {"dark": "#5a70a8", "mid": "#8198cc"}), ("furn/stool", {}),
            ("tall/plant", {"light": "#d8784a", "mid": "#a94e2b", "white": "#efa070"}), ("furn2/plant_small", {"light": "#d8784a", "mid": "#a94e2b", "white": "#efa070"}),
            ("furn/*", {}), ("furn2/*", {}), ("tall/*", {}), ("tall2/*", {}), ("wide/*", {}), ("wide2/*", {}), ("wide24/*", {}), ("big*/*", {}), ("booth/*", {})]
LEAF = polish.LEAFC


def _pantry(x, y):
    k = (x // 8 + y // 8) % 2
    if x % 8 == 7 or y % 8 == 7:
        return H("#b9d2d6")
    return H("#f7fafc") if k else H("#cfe3e6")


def _carpet(a, b, c):
    a, b, c = H(a), H(b), H(c)
    return lambda x, y: c if (x * 3 + y * 5) % 16 == 0 else a if (x // 2 + y // 2) % 2 else b


FLOOR = {"tile/floor": polish.plank(-1), "tile/floor_b": polish.plank(1), "tile/floor_pantry": _pantry,
         "tile/floor_meet": _carpet("#b6c2e0", "#b1bddc", "#a6b3d5"), "tile2/floor_team2": _carpet("#c6d2e8", "#c1cde5", "#b5c2de"),
         "tile/floor_rest": polish.rest_tile, "tile2/floor_lounge": polish.lounge_rug, "tile2/floor_print": polish.vinyl, "tile/floor_lobby": polish.marble, "tile/floor_wood": polish.dark_plank}
ICONS = polish.new_icons()


def _person(key):
    k = next((v for p, v in ALIAS if fnmatch(key, p)), None)
    k = k or (key.split("/")[1] if key.startswith("face/") else key.split("/")[0] if "/" in key else "")
    return next((p[1:] for p in PEOPLE if fnmatch(k, p[0])), None) if k else None


def finish(key, img, colors):
    """img(pixelgen.Canvas)를 제자리에서 마무리."""
    role = {v: k for k, v in colors.items()}
    w, h, px = img.w, img.h, img.px
    src = [role.get(p) if p[3] else None for p in px]
    at = lambda x, y: src[y * w + x] if 0 <= x < w and 0 <= y < h else None
    if key in GRID:
        rows = GRID[key]
        assert len(rows) == h and all(len(r) == w for r in rows), key
        img.px = [INK[c] if c != "." else (0, 0, 0, 0) for r in rows for c in r]
        return
    if key in FLOOR:
        img.px = [FLOOR[key](x, y) for y in range(h) for x in range(w)]
        return
    who = _person(key)
    if who:
        base, hl, sd, cloth, cloth_sh = who
        player = cloth is None
        ys = [y for y in range(h) for x in range(w) if at(x, y) == "hair"]
        top = min(ys) if ys else 0
        for y in range(h):
            row = [x for x in range(w) if at(x, y) == "hair"]
            for x in range(w):
                r, i = at(x, y), y * w + x
                if r == "hair":
                    span = (row[0], row[-1])
                    mid = (x - span[0] + 1) / (span[1] - span[0] + 2)
                    face = key.startswith("face/")
                    if not face and top + 2 <= y <= top + 3 and .22 < mid < .62 and len(row) > 5 and not (y == top + 3 and .32 < mid < .5):
                        px[i] = H(hl)
                    elif not face and (at(x, y + 1) in ("outline", None) or at(x + 1, y) in ("outline", None)):
                        px[i] = H(sd)
                    else:
                        px[i] = H(base)
                elif r == "outline" and not player and not key.startswith(("ui/", "icon")):
                    px[i] = H(SOFT)
                elif r == "dark" and not key.startswith(("ui/", "icon")) and ys and y <= max(ys) and sum(at(x + dx, y + dy) == "hair" for dx in (-1, 0, 1) for dy in (-1, 0, 1)) >= 3:
                    px[i] = H(sd)
                elif r == "dark" and not player and not key.startswith(("face/", "ui/", "icon")):
                    px[i] = H(cloth_sh if at(x + 1, y) == "outline" or at(x, y + 1) == "outline" else cloth)
        if ys and not key.startswith(("face/", "ui/", "icon", "fx/")):
            polish.body_shade(img, src, max(ys) - 1, player)
        return
    if key.startswith(("tile/wall_", "tile2/wall_")):
        cap = "cap" in key
        m = {"outline": SOFT, "dark": "#4a4668"} if cap else {"outline": SOFT}
        for y in range(h):
            for x in range(w):
                r, i = at(x, y), y * w + x
                if r in m:
                    px[i] = H(m[r])
                elif not cap and r == "wall":
                    px[i] = H("#f1f7fa" if y < 4 else "#dfeaf0")
                elif not cap and r == "wall_sh":
                    px[i] = H("#b98a57" if y > 9 else "#c3d3dc")
        if key == "tile/wall_window":
            polish.window(img, px, w, src)
        if cap:                                       # 벽 윗면: 넓은 단색에 옅은 결
            for i, r in enumerate(src):
                x, y = i % w, i // w
                if r == "dark" and (y % 8 == 0 and (x + y // 8 * 8) % 16 < 9 or (x * 7 + y * 3) % 41 == 0):
                    px[i] = H("#545072")
        return
    if key in ICONS:
        img.px = list(ICONS[key])
        return
    if key.startswith(("ui/action_icon/", "icon_", "ui/craft", "item/", "mat/")) and w <= 20:
        for i, r in enumerate(src):
            if r == "outline":
                px[i] = H(SOFT)
        polish.shade_object(img, src)
        return
    if key == "ui/title_building":
        polish.title_building(img, src)
        return
    mat = next((m for p, m in MATERIAL if fnmatch(key, p)), None)
    if mat is None:
        return
    leafy = key in ("tall/plant", "furn2/plant_small", "wide24/plant_group")
    greens = [(x, y) for y in range(h) for x in range(w) if at(x, y) in ("green", "green_sh")] if leafy else []
    if greens:                                        # 넓은 잎 화분으로 다시 그림(자리·크기 같음)
        foot = max(y for _, y in greens)
        for i, r in enumerate(src):
            if i // w <= foot and r in ("green", "green_sh", "outline") and not (r == "outline" and (i // w == foot or key == "wide24/plant_group" and i // w > foot - 2)):
                px[i] = (0, 0, 0, 0)
                src[i] = None
        spots = [("tall", 0, foot)] if key == "tall/plant" else [("small", 3, foot)] if key == "furn2/plant_small" else [("tall", 0, foot), ("tall", 16, foot)]
        for kind, x0, y1 in spots:
            for (x, y), c in polish.bush(kind, x0, y1).items():
                if 0 <= x < w and 0 <= y:
                    px[y * w + x], src[y * w + x] = c, "green"
    for i, r in enumerate(src):
        if r == "outline":
            px[i] = H(SOFT)
        elif r in mat:
            px[i] = H(mat[r])
    if key.startswith(("furn/partition_v", "pfull/", "phalf/")):      # 천 칸막이 결
        for i, r in enumerate(src):
            if r in ("wall", "light", "white") and (i // w) % 4 == 3 and (i % w + i // w // 4) % 2 == 0:
                px[i] = polish.mix(px[i], SOFT, .14)
    polish.shade_object(img, src)


def fixed_colors():
    """색을 합칠 때 건드리지 않는 색"""
    keep = {c for v in ICONS.values() for c in v if c[3]} | {polish.SHOE, polish.SHOE_HL, polish.cloth_hl(H("#2f9bff")), polish.cloth_hl(H("#3b3a5e"))}
    keep |= {f(x, y) for k, f in FLOOR.items() if k in ("tile/floor_rest", "tile2/floor_lounge", "tile2/floor_print", "tile/floor_lobby", "tile/floor_wood") for x in range(16) for y in range(16)}
    return keep | {v for v in INK.values()} | set(LEAF) | {H(c) for p in PEOPLE for c in p[1:] if c} | {H(c) for _, m in MATERIAL for c in m.values()}


def check_finish(colors):
    """마무리 색이 빨강(point)과 헷갈리지 않는가: 색상 차이 25도 이상이거나 채도·명도가 낮음."""
    out, pr = [], colors["point"]
    ph = colorsys.rgb_to_hsv(*[c / 255 for c in pr[:3]])[0] * 360
    used = fixed_colors()
    for c in used:
        hh, s, v = colorsys.rgb_to_hsv(*[q / 255 for q in c[:3]])
        d = abs(hh * 360 - ph) % 360
        d = min(d, 360 - d)
        if d < 25 and s > .55 and v > .7:
            out.append("finish 색 #%02x%02x%02x 가 point 와 가까움(색상 차 %.0f도)" % (c[0], c[1], c[2], d))
    return out
