#!/usr/bin/env python3
"""T-375 미리보기(4배): art/preview/req048/t375-{walk,faces,specials,gray,pfull}.png.
의존성: Pillow(12.3.0 확인). 미리보기 전용, 게임 출력과 무관."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pixelgen as pg
from PIL import Image

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ART, "preview", "req048")
legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
pal = pg.load_json(os.path.join(ART, "palette.json"))
colors = {k: pg.hex_rgba(v) for k, v in pal["colors"].items()}
frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
by = {f["key"]: f for f in frames}
BG = colors["floor"]
FAMS = ["player", "senior", "teamlead", "exec", "ceo", "guard", "snitch", "accomplice", "hr",
        "bg_a", "bg_b", "bg_c", "bg_buddy", "helper"]


def img(k):
    c = pg.render(by[k], legend, colors)
    return Image.frombytes("RGBA", (c.w, c.h), bytes(v for p in c.px for v in p))


def board(rows, cw=22, ch=32, gray=False, name="x"):
    W = max(len(r) for r in rows) * cw + 4
    im = Image.new("RGBA", (W, len(rows) * ch + 4), BG)
    for ri, r in enumerate(rows):
        for i, it in enumerate(r):
            if it is None:
                continue
            t = it if isinstance(it, Image.Image) else img(it)
            im.alpha_composite(t, (2 + i * cw + (cw - t.width) // 2, 2 + ri * ch + ch - 2 - t.height))
    if gray:
        im = im.convert("L").convert("RGBA")
    im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(OUT, name))


def face(fam, ex):
    b = img(fam + "/idle_down")
    b.alpha_composite(img("face/%s_%s" % (fam, ex)), (2, 7))
    return b


def main():
    walk = []
    for fam in ("player_m", "player_f", "teamlead_m", "teamlead_f", "ceo_f", "guard_m", "helper_f", "bg_buddy_m"):
        r = []
        for d in ("down", "right", "up"):
            r += ["%s/idle_%s" % (fam, d)] + ["%s/walk_%s_%d" % (fam, d, k) for k in range(4)] + [None]
        walk.append(r)
    board(walk, name="t375-walk.png")
    fr = []
    for fam in FAMS:
        for v in ("_m", "_f"):
            k = fam + v
            ex = sorted({x.split("/")[1][len(k) + 1:] for x in by if x.startswith("face/%s_" % k)
                         and x.split("/")[1][len(k) + 1:].isalpha()})
            fr.append([k + "/idle_down"] + [face(k, e) for e in ex])
    board(fr, name="t375-faces.png")
    sp = [["player_m/caught", "player_f/caught", "player_m/hide", "player_f/hide", "player_m/disguise", "player_f/disguise",
           "player_m/stretch_0", "player_f/wave", "player_m/high5"]]
    sp.append(["%s/found_down" % f for f in ("teamlead_m", "teamlead_f", "senior_m", "senior_f", "exec_m", "ceo_f", "guard_m", "hr_f", "snitch_m")])
    sp.append(["teamlead_m/sit_down", "teamlead_m/rise_down_1", "teamlead_f/wait_up_0", "bg_a_f/sit_type_0", "bg_b_m/stand_phone_right_0",
               "helper_f/wave_down_0", "player_m/carry_box_down_0", "player_f/pose_check_phone_right_0", "accomplice_f/clap_0"])
    board(sp, ch=36, name="t375-specials.png")
    gr = [[f + v + "/idle_down" for f in FAMS] for v in ("_m", "_f")] + [[f + v + "/idle_right" for f in FAMS] for v in ("_m", "_f")]
    board(gr, gray=True, name="t375-gray.png")
    # 전높이 칸막이 뒤(북쪽 칸)에 선 캐릭터
    im = Image.new("RGBA", (96, 64), BG)
    for i, k in enumerate(["player_m/idle_up", "teamlead_f/idle_down", "ceo_m/idle_down", "guard_f/idle_down"]):
        x = 4 + i * 23
        t = img(k)
        im.alpha_composite(t, (x - 2, 30 - t.height))
        p = img("pfull/o")
        im.alpha_composite(p, (x, 46 - p.height))
    im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(OUT, "t375-pfull.png"))


if __name__ == "__main__":
    main()
