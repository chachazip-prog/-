"""T-303: 덮개 켬(A)·끔(B)·끔+인물 숨김(C) 비교. 인물 픽셀 = B≠C, 그중 A≠B인 수(덮개가 인물을 어둡게 한 픽셀). 사용: python3 -I t303-pngdiff.py 접두"""
import zlib, struct, sys
def rd(p):
    b = open(p, 'rb').read(); i = 8; dat = b''
    while i < len(b):
        n = struct.unpack('>I', b[i:i+4])[0]; t = b[i+4:i+8]; c = b[i+8:i+8+n]
        if t == b'IHDR': w, h, bd, ct = struct.unpack('>IIBB', c[:10])
        if t == b'IDAT': dat += c
        i += 12 + n
    raw = zlib.decompress(dat); bpp = 4 if ct == 6 else 3; st = w * bpp; out = []; prev = bytearray(st)
    for y in range(h):
        f = raw[y*(st+1)]; line = bytearray(raw[y*(st+1)+1:(y+1)*(st+1)])
        for x in range(st):
            a = line[x-bpp] if x >= bpp else 0; up = prev[x]; c = prev[x-bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + up) & 255
            elif f == 3: line[x] = (line[x] + ((a + up) >> 1)) & 255
            elif f == 4:
                p = a + up - c; pa, pb, pc = abs(p-a), abs(p-up), abs(p-c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else (up if pb <= pc else c))) & 255
        out.append(bytes(line)); prev = line
    return w, h, bpp, out
P = sys.argv[1]
w, h, b, A = rd(P + 'A.png'); _, _, _, B = rd(P + 'B.png'); _, _, _, C = rd(P + 'C.png')
px = lambda I, x, y: I[y][x*b:x*b+3]
spr = [(x, y) for y in range(h) for x in range(w) if px(B, x, y) != px(C, x, y)]
dim = sum(1 for x, y in spr if px(A, x, y) != px(B, x, y))
floor = [(x, y) for y in range(h) for x in range(w) if px(B, x, y) == px(C, x, y)]
fdim = sum(1 for x, y in floor if px(A, x, y) != px(B, x, y))
print(f'인물 픽셀 {len(spr)} 중 덮개로 바뀐 {dim} / 바닥 픽셀 {len(floor)} 중 덮개로 바뀐 {fdim}')
