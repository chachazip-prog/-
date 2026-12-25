#!/usr/bin/env python3
"""T-178 미리보기(4배, 내부 검토 전용). 표준 라이브러리만.

  python3 art/tools/t178_preview.py
  → art/preview/t178-assets.png      새 에셋 보드(아이콘 16·32, 무한·먼지, 칸·별·자물쇠·탭, 망토 버튼·게이지, 슬롯·카드, 간판·건물·현판)
    art/preview/t178-cloak.png       망토 겹침: 플레이어 기본·남·여 x 4방향(정지·걷기), 망토 없음 | 있음 + 멈춤 위장·들고 걷기 겹침 확인
    art/preview/t178-helper.png      도우미 남·여 x 옷 3벌 4방향 + 인사·수다, 다른 역할(플레이어·옆 팀 동기·배경 C·고자질)과 나란히
    art/preview/t178-mock-stages.png 목업: 출근부(사원 탭, 칸 5상태) 180x320
    art/preview/t178-mock-prep.png   목업: 출근 준비(아이템 슬롯 3) 180x320
    art/preview/t178-mock-play.png   목업: 판 중 HUD 망토 게이지 + 망토 두른 플레이어 + 운동화 먼지 + 도우미 180x320
    art/preview/t178-mock-title.png  목업: 타이틀 건물 + 간판 180x320
    (-1x 접미어 = 2배, 실기기 화면 배율 근사)
목업의 한글 글자 자리는 회색 막대(글자 없음), 숫자만 미리보기용 3x5 글꼴.
"""
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402
import t149_preview as base  # noqa: E402
import t169_preview as t169  # noqa: E402

ITEMS = ["mission_boost", "move_boost", "cloak"]
DIRS = ["down", "up", "left", "right"]


class Ctx(t169.Ctx):
    def put_o(self, c, key, x, y, flip=False):
        """원점 기준 배치."""
        f = self.by[key]
        o = f["origin"] or (0, 0)
        self.put(c, key, x - o[0] * f["w"], y - o[1] * f["h"], flip)


def bar(c, x, y, w, h, col):
    c.rect(x, y, w, h, col)


DIGITS = {  # 미리보기 전용 3x5 숫자(게임 글꼴 아님)
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
    "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001010010010",
    "8": "111101111101111", "9": "111101111001111", "/": "001001010100100", ":": "000010000010000",
    "X": "101101010101101", " ": "000000000000000",
}


def num(c, s, x, y, col):
    for ch in s:
        g = DIGITS[ch]
        for i, bit in enumerate(g):
            if bit == "1":
                c.put(x + i % 3, y + i // 3, col)
        x += 4


def put_char(ctx, c, key, x, y, cloak=None, shadow=True):
    """캐릭터(16x20) 왼쪽 위 (x, y). cloak = 망토 프레임 이름(겹침 깊이 규칙 적용)."""
    col, pal = ctx.colors, ctx.pal
    f = ctx.by[key]
    if shadow:
        pg.draw_shadow(c, x + f["w"] / 2.0, y + f["h"] + 1, 11, 4, pg.overlay_rgba(pal, col, "shadow"))
    front = cloak and "_up" in cloak
    if cloak and not front:
        ctx.put(c, "fx/cloak/" + cloak, x, y)
    ctx.put(c, key, x, y)
    if cloak and front:
        ctx.put(c, "fx/cloak/" + cloak, x, y)


def cloak_for(frame):
    for d in ("up", "left", "right"):
        if "_" + d in frame:
            return frame if frame.startswith(("idle_", "walk_")) else "idle_" + d
    return frame if frame.startswith(("idle_", "walk_")) else "idle_down"


# ------------------------------------------------------------------ 보드

def board_assets(ctx):
    col = ctx.colors
    W, H = 320, 300
    c = pg.Canvas(W, H, col["wall"])
    lb = lambda s, x, y: base.label(c, s, x, y, col["dark"])  # noqa: E731
    lb("ITEM 16 / 32 + NIGHT SNACK", 4, 2)
    for i, n in enumerate(ITEMS + ["night"]):
        k16 = "icon_night_snack" if n == "night" else "icon_item_" + n
        ctx.put(c, k16, 4 + i * 56, 12)
        ctx.put(c, k16 + "_l", 22 + i * 56, 12)
    ctx.put(c, "ui_endless", 232, 14)
    fl = pg.Canvas(40, 20, col["floor"])
    ctx.put(fl, "fx_speed_dust_0", 6, 6)
    ctx.put(fl, "fx_speed_dust_1", 24, 6)
    c.blit(fl, 248, 10)
    lb("CELL LOCK NEW0 NEW1 TRY CLEAR PERFECT +SELECT +SHORT", 4, 50)
    names = ["locked", "new_0", "new_1", "try", "clear", "perfect"]
    for i, n in enumerate(names):
        x = 4 + i * 32
        ctx.put(c, "ui/stage_cell_" + n, x, 58)
        draw_cell_content(ctx, c, x, 58, n, 6 + i)
    ctx.put(c, "ui/stage_cell_try", 196, 58)
    draw_cell_content(ctx, c, 196, 58, "clear", 8, stars=1)
    ctx.put(c, "ui/stage_cell_select", 196, 58)
    ctx.put(c, "ui/stage_cell_clear", 228, 58)
    draw_cell_content(ctx, c, 228, 58, "clear", 9, stars=1)
    ctx.put(c, "ui/stage_cell_short", 228, 58)
    for i, k in enumerate(["ui/lock", "ui/star_8", "ui/item_check", "ui/star_full", "ui/star_empty"]):
        ctx.put(c, k, 264 + (i % 3) * 12, 60 + (i // 3) * 12)
    lb("TAB PREV/NEXT N-P-D   CLOAK BTN N-P-D  GAUGE 15..0 OFF", 4, 98)
    for i, k in enumerate(["tab_prev", "tab_prev_pressed", "tab_prev_dim", "tab_next", "tab_next_pressed",
                           "tab_next_dim"]):
        ctx.put(c, "ui/" + k, 4 + i * 22, 106)
    for i, k in enumerate(["cloak_btn", "cloak_btn_pressed", "cloak_btn_dim"]):
        ctx.put(c, "ui/" + k, 140 + i * 26, 104)
    for i, n in enumerate(list(range(15, -1, -1)) + ["off"]):
        ctx.put(c, "ui/cloak_gauge_%s" % n, 4 + (i % 12) * 26, 132 + (i // 12) * 26)
    lb("SLOT N/ON/OFF  SHOP CARD X3", 4, 186)
    for i, s in enumerate(["", "_on", "_off"]):
        x = 4 + i * 54
        ctx.put(c, "ui/item_slot" + s, x, 194)
        ctx.put(c, "icon_item_%s_l" % ITEMS[i], x + 10, 198)
        if s == "_on":
            ctx.put(c, "ui/item_check", x + 42, 196)
        num(c, "X%d" % [3, 1, 0][i], x + 21, 236, col["dark"])
    for i, it in enumerate(ITEMS):
        ctx.put(c, "ui/shop_card_" + it, 166 + i * 52 - i * 0, 194)
    return c


def draw_cell_content(ctx, c, x, y, state, day, stars=None):
    col = ctx.colors
    s = str(day)
    num(c, s, x + 14 - len(s) * 2, y + 5, col["mid"] if state == "locked" else col["outline"])
    if state == "locked":
        ctx.put(c, "ui/lock", x + 10, y + 23)
        return
    if state.startswith("new"):
        bar(c, x + 8, y + 25, 12, 5, col["shirt"])  # 'NEW' 글자 자리(코드)
        return
    n = {"try": 0, "clear": 2, "perfect": 3}[state] if stars is None else stars
    for i in range(3):
        ctx.put(c, "ui/star_full" if i < n else "ui/star_empty", x + 3 + i * 8, y + 25)


def board_cloak(ctx):
    col = ctx.colors
    seq = []
    for d in DIRS:
        seq += ["idle_" + d, "walk_%s_0" % d, "walk_%s_1" % d]
    roles = ["player", "player_m", "player_f"]
    W = 8 + len(seq) * 18
    H = 14 + len(roles) * 2 * 26 + 40
    c = pg.Canvas(W, H, col["floor"])
    base.label(c, "NO CLOAK / CLOAK  (DOWN UP LEFT RIGHT)", 4, 2, col["dark"])
    y = 12
    for r in roles:
        for withc in (False, True):
            for j, fr in enumerate(seq):
                put_char(ctx, c, "%s/%s" % (r, fr), 4 + j * 18, y, fr if withc else None)
            y += 26
    base.label(c, "CLOAK ON POSES (DISGUISE STEPBACK CARRY READ)", 4, y + 2, col["dark"])
    for j, fr in enumerate(["disguise", "disguise_step_back_down_0", "carry_box_down", "carry_box_up_0",
                            "carry_paper_right", "pose_read_document_right", "pose_read_document_left",
                            "caught"]):
        for k, r in enumerate(["player_m", "player_f"]):
            key = "%s/%s" % (r, fr)
            if key in ctx.by:
                put_char(ctx, c, key, 4 + j * 38 + k * 18, y + 12, cloak_for(fr))
    return c


def board_helper(ctx):
    col = ctx.colors
    seq = []
    for d in DIRS:
        seq += ["idle_" + d, "walk_%s_0" % d]
    seq += ["wave_down_0", "wave_down_1", "talk_right_0", "talk_right_1", "talk_left_1"]
    keys = ["helper_f_outfit_a", "helper_m_outfit_a", "helper_f_outfit_b", "helper_m_outfit_b", "helper_f_outfit_c", "helper_m_outfit_c"]
    W = 8 + len(seq) * 18
    H = 14 + len(keys) * 26 + 44
    c = pg.Canvas(W, H, col["floor"])
    base.label(c, "HELPER M/F X OUTFIT A B C", 4, 2, col["dark"])
    for i, k in enumerate(keys):
        for j, fr in enumerate(seq):
            put_char(ctx, c, "%s/%s" % (k, fr), 4 + j * 18, 12 + i * 26)
    y = 12 + len(keys) * 26
    base.label(c, "VS PLAYER BUDDY BG-C SNITCH ACCOMPLICE HR", 4, y + 2, col["dark"])
    others = ["helper_m", "helper_f", "player_m", "player_f", "bg_buddy_m", "bg_buddy_f", "bg_c_m", "bg_c_f",
              "snitch_m", "snitch_f", "accomplice_m", "accomplice_f", "hr_m", "hr_f"]
    for j, k in enumerate(others):
        put_char(ctx, c, "%s/idle_down" % k, 4 + j * 18, y + 12)
    return c


# ------------------------------------------------------------------ 목업

def header(ctx, c, title_w):
    col = ctx.colors
    bar(c, 0, 0, 180, 24, col["white"])
    bar(c, 0, 23, 180, 1, col["outline"])
    ctx.put(c, "ui/tab_prev", 2, 2)
    bar(c, 26, 9, title_w, 7, col["mid"])


def mock_stages(ctx):
    col = ctx.colors
    c = pg.Canvas(180, 320, col["wall"])
    header(ctx, c, 30)
    ctx.put(c, "ui/star_8", 132, 8)
    num(c, "31/192", 142, 10, col["outline"])
    bar(c, 0, 24, 180, 34, col["white"])
    ctx.put(c, "ui/tab_prev", 6, 25)
    ctx.put(c, "ui/tab_next", 154, 25)
    bar(c, 58, 31, 64, 8, col["dark"])        # 직급 이름 '사원 6~15일'
    bar(c, 44, 47, 92, 6, col["mid"])         # '승진까지 별 3개 · 14/17'
    bar(c, 0, 58, 180, 1, col["wall_sh"])
    states = [("perfect", None), ("clear", 2), ("clear", 1), ("try", 0), ("new_0", None),
              ("locked", None), ("locked", None), ("locked", None), ("locked", None), ("locked", None)]
    for i, (st, s) in enumerate(states):
        x = 8 + (i % 5) * 34
        y = 64 + (i // 5) * 42
        ctx.put(c, "ui/stage_cell_" + st, x, y)
        draw_cell_content(ctx, c, x, y, st, 6 + i, s)
        if i == 2:
            ctx.put(c, "ui/stage_cell_short", x, y)
            ctx.put(c, "ui/stage_cell_select", x, y)
    bar(c, 0, 184, 180, 1, col["wall_sh"])
    bar(c, 8, 192, 96, 8, col["dark"])        # '8일차 · 사원 · 화요일'
    ctx.put(c, "ui/star_full", 8, 206)
    bar(c, 16, 206, 104, 6, col["mid"])       # '최고 ★1 야근 · 최고 640점'
    bar(c, 8, 220, 110, 6, col["mid"])
    btn(ctx, c, 10, 236, 160, 36, col["shirt"])
    bar(c, 62, 251, 56, 7, col["white"])      # '8일차 출근'
    bar(c, 30, 298, 120, 6, col["mid"])
    return c


def btn(ctx, c, x, y, w, h, face):
    col = ctx.colors
    bar(c, x, y, w, h, col["outline"])
    bar(c, x + 1, y + 1, w - 2, h - 2, face)
    bar(c, x + 1, y + h - 3, w - 2, 2, col["shirt_sh"] if face == col["shirt"] else col["wall_sh"])


def mock_prep(ctx):
    col = ctx.colors
    c = pg.Canvas(180, 320, col["wall"])
    bar(c, 0, 0, 180, 34, col["white"])
    bar(c, 8, 5, 80, 8, col["dark"])          # '눈치상사 · 출근 준비'
    bar(c, 8, 20, 130, 6, col["mid"])
    bar(c, 0, 34, 180, 1, col["wall_sh"])
    bar(c, 8, 40, 110, 7, col["dark"])
    for i, ic in enumerate(["icon_coffee", "icon_nap", "icon_shopping"]):
        ctx.put(c, "ui/chip_small", 8 + i * 24, 52)
        ctx.put_c(c, ic, 18 + i * 24, 61.5)
    bar(c, 8, 78, 90, 6, col["mid"])
    bar(c, 8, 92, 120, 6, col["mid"])
    bar(c, 0, 108, 180, 1, col["wall_sh"])
    bar(c, 8, 114, 60, 7, col["dark"])        # '오늘의 아이템'
    states = [("_on", 3), ("_off", 0), ("", 1)]
    for i, (s, n) in enumerate(states):
        x = 8 + i * 58
        ctx.put(c, "ui/item_slot" + s, x, 126)
        ic = ctx.img("icon_item_%s_l" % ITEMS[i])
        if s == "_off":  # 개발이 알파 0.4 → 미리보기는 연회색으로 근사
            for k, p in enumerate(ic.px):
                if p[3]:
                    ic.px[k] = col["light"] if sum(p[:3]) > 450 else col["mid"]
        c.blit(ic, x + 10, 130)
        if s == "_on":
            ctx.put(c, "ui/item_check", x + 42, 128)
        num(c, "X%d" % n, x + 21, 168, col["mid"] if s == "_off" else col["outline"])
    bar(c, 8, 188, 90, 6, col["mid"])
    btn(ctx, c, 10, 200, 160, 28, col["white"])
    ctx.put(c, "icon_item_move_boost", 18, 205)
    bar(c, 40, 210, 100, 6, col["mid"])       # '광고 보고 운동화 받기 2/3'
    btn(ctx, c, 10, 268, 160, 36, col["shirt"])
    bar(c, 74, 283, 32, 7, col["white"])
    return c


def mock_play(ctx):
    col = ctx.colors
    c = t169.mock(ctx, False)
    # 게임 화면 다시 그리기(플레이어 자리 정리): 견본 장면 위에 망토 플레이어 + 먼지 + 도우미
    sc = dict(pg.load_json(os.path.join(base.SRC, "scenes", "t135-sample.json")))
    sc["objects"] = [o for o in sc["objects"] if not o["sprite"].startswith("player/")]
    scene = pg.build_scene(sc, ctx.by, ctx.legend, col, ctx.pal)
    game = pg.Canvas(180, 224, col["outline"])
    game.blit(scene, 2, -16)
    T = lambda tx, ty: (2 + tx * 16, -16 + ty * 16)  # noqa: E731
    x, y = T(5, 11)
    ctx.put(game, "fx_speed_dust_1", x + 4, y + 13)
    ctx.put(game, "fx_speed_dust_0", x + 8, y + 18)
    put_char(ctx, game, "player_f/walk_up_0", x, y - 4, "walk_up_0")
    x2, y2 = T(8, 8)
    put_char(ctx, game, "player_m/walk_right_0", x2, y2 - 4, "walk_right_0")
    x3, y3 = T(2, 9)
    put_char(ctx, game, "helper_f/wave_down_0", x3, y3 - 4)
    c.blit(game, 0, 24)
    # HUD: 시계 · 12/64 · 의심 · 업무 · 망토 게이지
    bar(c, 0, 0, 180, 24, col["white"])
    bar(c, 0, 23, 180, 1, col["outline"])
    num(c, "09:42", 3, 9, col["outline"])
    num(c, "12/64", 26, 9, col["dark"])
    bar(c, 50, 9, 40, 6, col["light"])
    bar(c, 50, 9, 14, 6, col["point2"])
    bar(c, 96, 9, 40, 6, col["light"])
    bar(c, 96, 9, 26, 6, col["green"])
    ctx.put(c, "icon_snack", 140, 6)
    ctx.put(c, "ui/cloak_gauge_9", 155, 0)
    return c


def mock_title(ctx):
    col = ctx.colors
    c = pg.Canvas(180, 320, col["white"])
    bar(c, 0, 0, 180, 168, col["wall"])
    bar(c, 4, 4, 22, 22, col["light"])         # 설정 버튼 자리
    bar(c, 50, 34, 80, 14, col["dark"])       # 게임 로고 자리
    ctx.put(c, "ui/title_building", 18, 72)
    ctx.put(c, "ui/company_sign", 38, 84)
    bar(c, 70, 89, 40, 7, col["outline"])     # {company} 글자 자리(10px)
    bar(c, 0, 168, 180, 4, col["floor_sh"])
    bar(c, 40, 180, 100, 6, col["mid"])
    ctx.put(c, "ui/star_8", 40, 193)
    bar(c, 52, 194, 88, 6, col["mid"])
    btn(ctx, c, 10, 214, 160, 36, col["shirt"])
    btn(ctx, c, 10, 258, 78, 28, col["white"])
    btn(ctx, c, 92, 258, 78, 28, col["white"])
    # 현판 견본(게이트 위 벽, P2)
    wall = pg.Canvas(80, 16)
    keys = ["tile2/wall_plaque_l", "tile2/wall_plaque_m", "tile2/wall_plaque_m", "tile2/wall_plaque_r", "tile/wall_face"]
    for i, k in enumerate(keys):
        ctx.put(wall, k, i * 16, 0)
    bar(wall, 14, 6, 32, 4, col["dark"])      # 글자 자리
    c.blit(wall, 50, 296)
    return c


def main():
    ctx = Ctx()
    for name, img in [("assets", board_assets(ctx)), ("cloak", board_cloak(ctx)), ("helper", board_helper(ctx)),
                      ("mock-stages", mock_stages(ctx)), ("mock-prep", mock_prep(ctx)),
                      ("mock-play", mock_play(ctx)), ("mock-title", mock_title(ctx))]:
        for k, suf in ((4, ""), (2, "-1x")):
            p = os.path.join(base.OUT, "t178-%s%s.png" % (name, suf))
            img.scaled(k).save(p)
            print("%s %dx%d" % (p, img.w * k, img.h * k))


if __name__ == "__main__":
    main()
