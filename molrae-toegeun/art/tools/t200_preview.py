#!/usr/bin/env python3
"""T-200 미리보기(4배, 내부 검토 전용). 표준 라이브러리만.

  python3 art/tools/t200_preview.py
  → art/preview/t200-assets.png       새 에셋 보드(땀방울 3프레임 남녀 x 4방향 겹침, '?' 갸웃 3프레임 + 의심 '?' 비교,
                                       세이프 도장·체크·튀는 효과 3단계, 칭호 틀 3종 + 잠김, 슬쩍 퇴근 16·8 + 기존 pack·exit 비교)
    art/preview/t200-mock-play.png    목업: 판 중 갸웃(팀장·선배 '?') + 플레이어 땀 + 슬쩍 퇴근 버튼·머리 위 표시 180x320
    art/preview/t200-mock-safe.png    목업: 판 중 '세이프!' 도장 + 튀는 효과(글자 자리 = 회색 막대) 180x320
    art/preview/t200-mock-result.png  목업: 결과 화면 하이라이트 + 칭호 틀 3종(글자 자리 = 회색 막대) 180x320
    (-1x 접미어 = 2배, 실기기 화면 배율 근사)
"""
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402
import t149_preview as base  # noqa: E402
import t169_preview as t169  # noqa: E402
from t178_preview import Ctx, bar, num, btn  # noqa: E402

DIRS = ["down", "up", "left", "right"]


def char(ctx, c, key, x, y, sweat=None, shadow=True):
    """캐릭터 16x20 왼쪽 위 (x, y). sweat = 땀 프레임 이름(겹침 24x24, 왼쪽 위 = (x-4, y-4)), 왼쪽을 보면 flipX."""
    base.put(c, ctx.by, ctx.legend, ctx.colors, ctx.pal, key, x, y, shadow)
    if sweat:
        ctx.put(c, "fx/sweat/" + sweat, x - 4, y - 4, flip="_left" in key)


def over_head(ctx, c, key, x, y):
    """머리 위 아이콘(원점 (0.5, 1)): 캐릭터 왼쪽 위 (x, y) 기준 가운데, 바닥 = y - 1."""
    f = ctx.by[key]
    ctx.put(c, key, x + 8 - f["w"] // 2, y - 1 - f["h"])


def board_assets(ctx):
    col = ctx.colors
    W, H = 324, 300
    c = pg.Canvas(W, H, col["wall"])
    lb = lambda s, x, y: base.label(c, s, x, y, col["dark"])  # noqa: E731
    lb("SWEAT 0 1 2  (M/F X DOWN UP LEFT RIGHT, CAUGHT, DISGUISE)", 4, 2)
    fl = pg.Canvas(W - 8, 64, col["floor"])
    for i, n in enumerate(["drop_0", "drop_1", "drop_2"]):
        char(ctx, fl, "player_m/idle_down", 6 + i * 26, 10, n)
    x = 90
    for g in ("m", "f"):
        for d in DIRS:
            char(ctx, fl, "player_%s/idle_%s" % (g, d), x, 10, "drop_1")
            x += 24
    for g in ("m", "f"):
        for k in ("disguise", "caught"):
            char(ctx, fl, "player_%s/%s" % (g, k), 6 + (["m", "f"].index(g) * 2 + ["disguise", "caught"].index(k)) * 26,
                 38, "drop_2")
    char(ctx, fl, "player_f/walk_left_0", 120, 38, "drop_1")
    char(ctx, fl, "player_m/walk_right_1", 146, 38, "drop_1")
    c.blit(fl, 4, 10)

    lb("HUH 0 1 2   VS SUSPECT/ALERT", 4, 80)
    for i in range(3):
        ctx.put(c, "fx/huh_%d" % i, 4 + i * 16, 90)
    ctx.put(c, "ui/suspect", 60, 90)
    ctx.put(c, "ui/alert", 76, 90)
    fl2 = pg.Canvas(120, 40, col["floor"])
    for i, k in enumerate(["teamlead/idle_down", "teamlead_f/idle_left", "senior/idle_right", "exec/idle_down",
                           "hr/idle_down"]):
        if k not in ctx.by:
            continue
        char(ctx, fl2, k, 4 + i * 23, 16)
        over_head(ctx, fl2, "fx/huh_%d" % (i % 3), 4 + i * 23, 16)
    c.blit(fl2, 96, 76)

    lb("SAFE STAMP / CHECK / BURST 0 1 2 (+CHECK)", 4, 122)
    ctx.put(c, "ui/safe_stamp", 4, 132)
    bar(c, 20, 139, 40, 14, col["green_sh"])  # 글자 영역 표시
    ctx.put(c, "ui/safe_check", 80, 134)
    for i, (bx, by) in enumerate([(108, 120), (212, 120), (4, 166)]):
        cv = pg.Canvas(96, 44, col["floor"])
        ctx.put(cv, "fx/safe_burst_%d" % i, 0, 0)
        ctx.put(cv, "ui/safe_stamp", 12, 8)
        c.blit(cv, bx, by)
    cv = pg.Canvas(96, 44, col["floor"])
    ctx.put(cv, "fx/safe_burst_1", 0, 0)
    ctx.put(cv, "ui/safe_check", 36, 10)
    c.blit(cv, 108, 166)

    lb("TITLE RIBBON / CARD / PLATE  + LOCKED", 4, 214)
    ctx.put(c, "ui/title_ribbon", 4, 224)
    ctx.put(c, "ui/title_ribbon_locked", 4, 248)
    ctx.put(c, "ui/title_card", 96, 222)
    ctx.put(c, "ui/title_card_locked", 96, 248)
    ctx.put(c, "ui/title_plate", 180, 224)
    ctx.put(c, "ui/title_plate_locked", 180, 250)
    bar(c, 18, 228, 60, 9, col["mid"])
    bar(c, 118, 230, 52, 11, col["mid"])
    bar(c, 188, 232, 64, 9, col["mid"])

    lb("SNEAK-OUT 16 / 8  VS PACK EXIT  (BTN RIGHT)", 4, 276)
    t169.draw_btn(ctx, c, 300, 270, "sneak_out")
    ctx.put(c, "ui/action_icon/sneak_out", 4, 284)
    ctx.put(c, "fx/head_icon/sneak_out", 24, 288)
    ctx.put(c, "ui/action_icon/pack", 44, 284)
    ctx.put(c, "ui/action_icon/exit", 64, 284)
    ctx.put(c, "fx/head_icon/pack", 84, 288)
    ctx.put(c, "fx/head_icon/exit", 96, 288)
    return c


def play_base(ctx):
    """t169 오른손 목업에서 게임 화면만 다시 그림(플레이어 자리 정리)."""
    col = ctx.colors
    c = t169.mock(ctx, False)
    sc = dict(pg.load_json(os.path.join(base.SRC, "scenes", "t135-sample.json")))
    sc["objects"] = [o for o in sc["objects"] if not o["sprite"].startswith("player/")]
    scene = pg.build_scene(sc, ctx.by, ctx.legend, col, ctx.pal)
    game = pg.Canvas(180, 224, col["outline"])
    game.blit(scene, 2, -16)
    return c, game


def mock_play(ctx):
    c, game = play_base(ctx)
    T = lambda tx, ty: (2 + tx * 16, -16 + ty * 16)  # noqa: E731
    # F1: 팀장이 돌아봄 → 플레이어 위장 + 땀, 팀장 머리 위 '?'
    x, y = T(3, 3)
    char(ctx, game, "teamlead/idle_down", x, y - 4)
    over_head(ctx, game, "fx/huh_0", x, y - 4)
    px, py = T(4, 8)
    char(ctx, game, "player_m/disguise", px, py - 4, "drop_2")
    # 선배(장면 오른쪽 아래)도 갸웃
    sx, sy = T(9, 10)
    over_head(ctx, game, "fx/huh_2", sx, sy - 4 - 1)
    # F3: 다른 쪽 플레이어(여)는 슬쩍 퇴근 가능 → 머리 위 8px
    qx, qy = T(7, 6)
    char(ctx, game, "player_f/idle_down", qx, qy - 4)
    ctx.put(game, "fx/head_icon/sneak_out", qx + 4, qy - 4 - 10)
    c.blit(game, 0, 24)
    # 행동 버튼 = 슬쩍 퇴근(노랑 맥박 테)
    dk = pg.Canvas(180, 72)
    ctx.put(dk, "ui/deck_bg", 0, 0)
    t169.draw_btn(ctx, dk, 74, 32, "sneak_out", "_pulse_1")
    for i, (ic, st) in enumerate([("icon_coffee", "_done"), ("icon_snack", "_done"), ("icon_nap", "_done"),
                                  ("icon_shopping", "_done")]):
        t169.draw_chip(ctx, dk, 3 + (i % 2) * 22, 5 + (i // 2) * 22, ic, st)
    t169.draw_pad(ctx, dk, 141, 36)
    bar(dk, 60, 57, 28, 5, ctx.colors["mid"])
    c.blit(dk, 0, 248)
    return c


def mock_safe(ctx):
    col = ctx.colors
    c, game = play_base(ctx)
    T = lambda tx, ty: (2 + tx * 16, -16 + ty * 16)  # noqa: E731
    px, py = T(5, 8)
    char(ctx, game, "player_f/disguise", px, py - 4, "drop_1")
    x, y = T(5, 3)
    char(ctx, game, "teamlead_f/idle_down", x, y - 4)
    c.blit(game, 0, 24)
    # 도장: 게임 화면 가운데 위쪽
    ctx.put(c, "fx/safe_burst_1", 90 - 48, 92 - 22)
    ctx.put(c, "ui/safe_stamp", 90 - 36, 92 - 14)
    bar(c, 90 - 20, 92 - 7, 40, 14, col["green_sh"])   # '세이프!' 글자 자리
    return c


def mock_result(ctx):
    col = ctx.colors
    c = pg.Canvas(180, 320, col["white"])
    bar(c, 0, 0, 180, 40, col["wall"])
    bar(c, 50, 14, 80, 12, col["dark"])        # 제목 자리
    ctx.put(c, "ui/star_8", 70, 46)
    ctx.put(c, "ui/star_8", 86, 46)
    ctx.put(c, "ui/star_8", 102, 46)
    # 오늘의 하이라이트(리본 = 새 칭호)
    ctx.put(c, "ui/title_ribbon", 46, 64)
    bar(c, 60, 68, 60, 9, col["outline"])
    bar(c, 20, 90, 140, 6, col["mid"])         # 하이라이트 한 줄
    ctx.put(c, "ui/safe_check", 4, 100)
    bar(c, 32, 108, 110, 6, col["mid"])
    # 점수
    num(c, "1240", 70, 132, col["outline"])
    bar(c, 20, 146, 140, 1, col["light"])
    # 도감 칭호 칸(카드 / 잠김)
    ctx.put(c, "ui/title_card", 4, 156)
    bar(c, 26, 164, 52, 9, col["mid"])
    ctx.put(c, "ui/title_card_locked", 96, 156)
    ctx.put(c, "ui/lock", 140, 164)
    # 공유 카드 견본(명패)
    bar(c, 20, 196, 140, 66, col["wall"])
    ctx.put(c, "ui/title_plate", 50, 210)
    bar(c, 58, 218, 64, 9, col["outline"])
    bar(c, 40, 242, 100, 6, col["mid"])
    btn(ctx, c, 10, 276, 78, 30, col["white"])
    btn(ctx, c, 92, 276, 78, 30, col["shirt"])
    return c


def main():
    ctx = Ctx()
    for name, img in [("assets", board_assets(ctx)), ("mock-play", mock_play(ctx)), ("mock-safe", mock_safe(ctx)),
                      ("mock-result", mock_result(ctx))]:
        for k, suf in ((4, ""), (2, "-1x")):
            p = os.path.join(base.OUT, "t200-%s%s.png" % (name, suf))
            img.scaled(k).save(p)
            print("%s %dx%d" % (p, img.w * k, img.h * k))


if __name__ == "__main__":
    main()
