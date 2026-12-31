#!/usr/bin/env python3
"""T-461 읽는 글자용 고딕(mt-ui.woff2) 만들기. 문구가 바뀌어도 다시 돌릴 필요 없음(KS X 1001 한글 2,350자 전부 포함).

원본: vendor/fonts/pretendard/Pretendard-SemiBold.otf (Pretendard 1.3.9, OFL 1.1, 예약명 'Pretendard')
→ public/fonts/mt-ui.woff2(이름 바꾼 서브셋) + public/licenses/OFL-pretendard.txt
준비: pip install fonttools brotli · 실행: python3 scripts/build-ui-font.py
"""
import pathlib
from fontTools import subset
from fontTools.ttLib import TTFont

G = pathlib.Path(__file__).resolve().parent.parent
V = G / 'vendor/fonts/pretendard'
chars = [chr(c) for c in range(0x20, 0x7F)] + [chr(c) for c in range(0x3131, 0x3164)]
for a in range(0xB0, 0xC9):
    for b in range(0xA1, 0xFF):
        try: chars.append(bytes([a, b]).decode('euc-kr'))
        except UnicodeDecodeError: pass
chars += '·…—–‘’“”→←↑↓↔★☆♥♡○●×÷°※~「」『』♪▶◀▲▼■□◆◇①②③④⑤✓'

f = TTFont(V / 'Pretendard-SemiBold.otf')
o = subset.Options()
o.flavor = 'woff2'; o.layout_features = ['kern', 'ccmp']; o.hinting = False; o.desubroutinize = False; o.name_IDs = [0, 13, 14]
o.notdef_outline = True; o.drop_tables += ['DSIG', 'vhea', 'vmtx', 'VORG']
s = subset.Subsetter(o); s.populate(text=''.join(chars)); s.subset(f)
for i, t in ((1, 'mt-ui'), (2, 'Regular'), (4, 'mt-ui'), (6, 'mt-ui')): f['name'].setName(t, i, 3, 1, 0x409)
if 'CFF ' in f:
    c = f['CFF '].cff; c.fontNames[0] = 'mt-ui'
    for k in ('FullName', 'FamilyName'): setattr(c.topDictIndex[0], k, 'mt-ui')
out = G / 'public/fonts/mt-ui.woff2'
f.flavor = 'woff2'; f.save(out)
lic = (V / 'LICENSE.txt').read_text(encoding='utf-8')
(G / 'public/licenses/OFL-pretendard.txt').write_text(
    'mt-ui.woff2 is a Modified Version (renamed subset) of Pretendard 1.3.9 SemiBold.\n'
    '이 게임의 mt-ui 폰트는 Pretendard 1.3.9 SemiBold를 서브셋한 수정 버전이며 SIL 오픈 폰트 라이선스 1.1로 배포됩니다.\n\n'
    + '-' * 70 + '\n\n' + lic, encoding='utf-8')
print(len(f.getBestCmap()), '자', out.stat().st_size, 'B')
