#!/usr/bin/env python3
"""T-375 일회성: 옆모습·뒷모습 머리 덩어리감 줄이기(시안 피드백).
캐릭터 원본(변형 아닌 char-*.json)마다 합성된 idle_right / idle_up 의 머리카락(H) 모양을 읽어
'D'(한 톤 밝은 남색) 머리결 스탬프를 over:["H"] 로 덧붙인다(머리카락 위에만 찍힘, 변형도 상속).
이미 붙어 있으면(slot hair_detail) 다시 만들어 교체한다. 표준 라이브러리만 사용."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pixelgen as pg

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SD = os.path.join(ART, "src", "sprites")


def strands(rows, d):
    H = [(x, y) for y, r in enumerate(rows[:14]) for x, c in enumerate(r) if c == "H"]
    if not H:
        return []
    yt = min(y for _, y in H)
    xs = [x for x, y in H if y == yt + 3] or [x for x, _ in H]
    x0, x1 = min(xs), max(xs)
    pts = []
    if d == "right":  # 뒤통수(왼쪽) 쪽 머리결 2줄
        a = x0 + 3
        pts = [(a + 1, yt + 2), (a, yt + 3), (a, yt + 4), (a - 1, yt + 5), (a - 1, yt + 6),
               (a + 3, yt + 4), (a + 2, yt + 5), (a + 2, yt + 6), (a + 1, yt + 7)]
    else:  # 뒷모습: 정수리 가마 + 좌우 머리결
        c = (x0 + x1 + 1) // 2
        pts = [(c, yt + 2), (c - 1, yt + 3), (c, yt + 4), (c + 1, yt + 4),
               (c - 4, yt + 4), (c - 5, yt + 5), (c - 5, yt + 6),
               (c + 4, yt + 4), (c + 5, yt + 5), (c + 5, yt + 6)]
    return [(x, y) for x, y in pts if (x, y) in set(H)]


def main():
    legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
    by = {f["key"]: f for f in frames}
    for fn in sorted(os.listdir(SD)):
        if not fn.startswith("char-"):
            continue
        p = os.path.join(SD, fn)
        d = json.load(open(p, encoding="utf-8"))
        if d.get("variantOf"):
            continue
        d["stamps"] = [s for s in d.get("stamps", []) if s.get("slot") != "hair_detail"]
        if "dark" in d.get("swap", {}):  # 'D'가 다른 색으로 바뀌는 캐릭터(helper 청바지)는 건너뜀
            continue
        for dr in ("right", "up"):
            f = by.get("%s/idle_%s" % (d["name"], dr))
            if not f:
                continue
            pts = strands(f["rows"], dr)
            if not pts:
                continue
            ys = [y for _, y in pts]
            y0 = min(ys)
            rows = ["".join("D" if (x, y) in pts else "." for x in range(20)) for y in range(y0, max(ys) + 1)]
            d["stamps"].append({"dir": dr, "x": 0, "y": y0, "over": ["H"], "slot": "hair_detail", "rows": rows})
        with open(p, "w", encoding="utf-8", newline="\n") as fp:
            json.dump(d, fp, ensure_ascii=False, indent=1)
            fp.write("\n")
        print(fn)


if __name__ == "__main__":
    main()
