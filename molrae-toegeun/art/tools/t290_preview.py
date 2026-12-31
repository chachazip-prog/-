#!/usr/bin/env python3
"""T-290 미리보기(4배, 내부 검토 전용): art/preview/t290-hide-lean.png. 위: 숨음(player, _m, _f) 가구 가림 예시 포함, 아래: 상사 3종x(m/f/기본) idle_right 와 lean_right 나란히."""
import os, sys
ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402


def main():
    pal = pg.load_json(os.path.join(ART, "palette.json"))["colors"]
    leg = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), leg)
    assert not errs, errs
    by = {f["key"]: f for f in frames}
    colors = {k: pg.hex_rgba(v) for k, v in pal.items()}
    c = pg.Canvas(16 * 9 + 10, 16 * 4 + 6, colors["floor"])

    def draw(key, ox, oy):
        f = by[key]
        for y, r in enumerate(f["rows"]):
            for x, ch in enumerate(r):
                role = pg.resolve_role(ch, leg, f["swap"])
                if role:
                    c.put(ox + x, oy + y, colors[role])
    for i, n in enumerate(["player", "player_m", "player_f"]):
        draw(n + "/idle_down", 2 + i * 32, 2)
        draw(n + "/hide", 18 + i * 32, 2)
        for y in range(16, 20):  # 가구 가림 예시(책상 단면)
            for x in range(16, 32):
                c.put(i * 32 + 2 + x, 2 + y, colors["wood"] if y > 16 else colors["wood_sh"])
    for j, s in enumerate(["senior", "teamlead", "exec"]):
        for i, v in enumerate(["", "_m", "_f"]):
            draw("%s%s/idle_right" % (s, v), 2 + j * 48 + i * 16, 26)
            draw("%s%s/lean_right" % (s, v), 2 + j * 48 + i * 16, 48)
    out = os.path.join(ART, "preview", "t290-hide-lean.png")
    c.scaled(4).save(out)
    print("write", out)


if __name__ == "__main__":
    main()
