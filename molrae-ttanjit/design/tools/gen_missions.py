"""미션 3,000개 생성·검증. 사용: python3 design/tools/gen_missions.py  → data/pieces.json, design/missions-3000.csv
조각: (이름, 난이도 가중치, 손맛/설명). 배열 순서 = 처음 나오는 순서."""
import csv, json, os, random
from collections import Counter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
P = {
 '딴짓': [('만화책 보기', 1, '꾹'), ('과자 먹기', 1, '천천히'), ('책상 낙서', 1, '그리기'), ('지우개 탑', 2, '박자'), ('졸음 참기', 2, '톡톡'), ('종이비행기', 2, '밀기'),
  ('실뜨기', 2, '그리기'), ('젤리 나눠 먹기', 1, '밀기'), ('연필 돌리기', 2, '박자'), ('창밖 구경', 1, '꾹'), ('색종이 접기', 2, '순서'), ('딱풀 슬라임', 2, '천천히'),
  ('공기놀이', 3, '박자'), ('지우개 싸움', 3, '밀기'), ('도시락 미리 먹기', 3, '천천히'), ('볼펜 분해', 2, '순서'), ('짝꿍 그려 주기', 2, '그리기'), ('종이 개구리 경주', 3, '톡톡'),
  ('하품 참기', 3, '톡톡'), ('자 튕기기', 3, '밀기'), ('비밀 응원 연습', 3, '순서'), ('필통 인형극', 3, '순서'), ('종이컵 전화', 3, '꾹'), ('깜짝 생일 준비', 4, '순서')],
 '선생님': [('수학: 짧게 자주 돌아봄', 1, ''), ('국어: 책 읽으며 걸어 다님', 2, ''), ('미술: 뒤에서 구경함', 1, ''), ('과학: 실험하다 펑', 2, ''), ('음악: 노래가 멈추면 돌아봄', 2, ''), ('사회: 지도를 펼치면 안 보임', 1, ''),
  ('체육 이론: 호루라기 예고', 2, ''), ('영어: 따라 읽기를 시킴', 2, ''), ('기술: 거울로 봄', 3, ''), ('한문: 천천히 돌다 갑자기', 3, ''), ('담임: 다 알고 웃음', 3, ''), ('교장 선생님 참관', 4, '')],
 '사건': [('없음', 0, ''), ('발표해 볼 사람?', 1, ''), ('분필이 부러짐', 0, ''), ('비둘기가 들어옴', 1, ''), ('짝꿍이 웃음 터짐', 1, ''), ('준비물 검사', 1, ''), ('형광등이 깜빡', 1, ''), ('옆 반이 시끄러움', 0, ''), ('소나기', 1, ''), ('급식 냄새', 1, ''),
  ('방송이 나옴', 0, ''), ('자리 바꾸기', 2, ''), ('의자가 삐걱', 2, ''), ('모둠 활동', 1, ''), ('전학생이 옴', 1, ''), ('선풍기 바람에 종이 날림', 2, ''), ('쪽지 시험', 2, ''), ('첫눈', 0, ''), ('정전', 2, ''), ('학부모 참관', 3, '')],
 '부탁': [('없음', 0, ''), ('응원 쪽지 전달', 1, ''), ('지우개 빌려주기', 1, ''), ('급식 메뉴 알려 주기', 1, ''), ('자는 친구 깨우기', 1, ''), ('두 칸 건너 전달', 2, ''), ('과자 돌려 먹기', 2, ''), ('떨어진 연필 줍기', 1, ''), ('웃는 친구 진정', 2, ''), ('한 줄 끝까지 전달', 3, ''), ('답 귀띔 대신 힌트 그림', 2, ''), ('반 전체 롤링 페이퍼', 3, '')],
 '조건': [('없음', 0, ''), ('짧은 수업', 1, ''), ('눈치 절반에서 시작', 2, ''), ('조용한 교실', 2, ''), ('맨 앞자리', 2, ''), ('한 번에 이어서', 2, ''), ('예고 소리만', 3, ''), ('두 가지 번갈아', 3, '')],
}
K = list(P); N = 3000
MONTHS = ['3월 새 학기', '4월 벚꽃', '5월 체육대회', '6월 장마', '7월 방학 전', '9월 개학', '10월 축제', '11월 첫 추위', '12월 첫눈', '2월 마지막 수업']
# 계절이 맞는 달에만 나오는 사건
SEASON = {'첫눈': (8, 9), '소나기': (1, 2, 3, 4, 5), '선풍기 바람에 종이 날림': (3, 4, 5)}
def fits(i, j): return i // 100 % 10 in SEASON.get(P['사건'][j][0], range(10))
def unlocks():
    left = {k: list(range(len(P[k]))) for k in K}; seq = []
    for k in K: seq.append((k, left[k].pop(0)))
    tot = {k: len(left[k]) or 1 for k in K}
    while any(left.values()):
        k = max((k for k in K if left[k]), key=lambda k: (len(left[k]) / tot[k], -K.index(k))); seq.append((k, left[k].pop(0)))
    # 첫 주는 새 딴짓이 자주 나오게 앞당김
    front = [('딴짓', 1), ('딴짓', 2), ('선생님', 1), ('딴짓', 3), ('부탁', 1), ('딴짓', 4), ('사건', 1), ('딴짓', 5), ('선생님', 2)]
    seq = seq[:len(K)] + front + [q for q in seq[len(K):] if q not in front]
    n = len(seq) - len(K); early = [1, 2, 3, 5, 6, 9, 11, 14, 17]
    out = {q: (0 if i < len(K) else early[i - len(K)] if i - len(K) < len(early) else max(i - len(K) + 14, round(2800 * ((i - len(K) + 1) / n) ** 2.1))) for i, q in enumerate(seq)}
    for q in out:  # 계절 사건은 맞는 달이 올 때까지 첫 등장을 미룸
        while q[0] == '사건' and out[q] and (not fits(out[q], q[1]) or sum(v == out[q] for v in out.values()) > 1): out[q] += 1
    return out
U = unlocks()
def target(i):
    day = i // 4 % 5; return 1.5 + 9.5 * (i / N) ** 0.55 + (-1.2, -.4, .2, .6, 1.4)[day] + (.4 if i % 4 == 3 else 0) + (2 if i % 100 == 99 else 0)
def main():
    r = random.Random(20261228); used, rows, last = set(), [], []
    debut = {}
    for q, m in U.items():
        if m: debut.setdefault(m, q)
    assert len(debut) == sum(1 for m in U.values() if m)
    for i in range(N):
        best = None; av = {k: [j for j in range(len(P[k])) if U[(k, j)] <= i and (k != '사건' or fits(i, j))] for k in K}
        for _ in range(900):
            c = tuple(r.choice(av[k]) for k in K)
            if i in debut: k, j = debut[i]; c = tuple(j if kk == k else v for kk, v in zip(K, c))
            if i < 2: c = (0, 0, 0, 0, 0) if i == 0 else c
            if c in used: continue
            d = sum(P[k][v][1] for k, v in zip(K, c)); s = abs(d - target(i)) * 1.5
            for b, p in enumerate(reversed(last[-20:])):
                if p[0] == c[0]: s += 30 if b == 0 else 3 / (b + 1)
                if p[1] == c[1]: s += 12 if b == 0 else 1 / (b + 1)
                if p[2] == c[2] and c[2]: s += 2 / (b + 1)
                if p[:2] == c[:2]: s += 8
                if b == 0 and P['딴짓'][p[0]][2] == P['딴짓'][c[0]][2]: s += 8
            if best is None or s < best[0]: best = (s, c, d)
        _, c, d = best; used.add(c); last.append(c); rows.append((i, c, d))
    return rows
def check(rows):
    C = [c for _, c, _ in rows]; new = sorted(m for m in U.values() if m)
    seen = {k: Counter(P[k][c[a]][0] for c in C) for a, k in enumerate(K)}
    feel = [P['딴짓'][c[0]][2] for c in C]
    print('조각', {k: len(P[k]) for k in K}, '합', sum(map(len, P.values())))
    print('완전히 같은 미션', N - len(set(C)), '| 바로 앞과 같은 딴짓', sum(a[0] == b[0] for a, b in zip(C, C[1:])), '| 바로 앞과 같은 선생님', sum(a[1] == b[1] for a, b in zip(C, C[1:])), '| 바로 앞과 같은 손맛', sum(a == b for a, b in zip(feel, feel[1:])))
    print('20개 안에서 같은 딴짓+선생님 재등장', sum(C[i][:2] in [x[:2] for x in C[max(0, i - 19):i]] for i in range(N)))
    print('한 주(20개) 안의 딴짓 종류 최소/평균', min(len({c[0] for c in C[w:w + 20]}) for w in range(0, N, 20)), round(sum(len({c[0] for c in C[w:w + 20]}) for w in range(0, N, 20)) / 150, 1))
    print('새 조각: 첫 20개', sum(m < 20 for m in new), '첫 100개', sum(m < 100 for m in new), '첫 1000개', sum(m < 1000 for m in new), '최대 간격', max(b - a for a, b in zip(new, new[1:])))
    print('난이도 평균(300개 단위)', [round(sum(d for _, _, d in rows[a:a + 300]) / 300, 1) for a in range(0, N, 300)], '최대 가능', sum(max(x[1] for x in P[k]) for k in K))
    print('가장 적게 나온 조각', {k: min(v.items(), key=lambda x: x[1]) for k, v in seen.items()})
    print('계절에 안 맞는 사건', sum(not fits(i, c[2]) for i, c, _ in rows))
    print('이론 조합 수', eval('*'.join(str(len(P[k])) for k in K)))
if __name__ == '__main__':
    rows = main(); check(rows)
    json.dump({k: [{'name': n, 'weight': w, 'touch': t, 'from': U[(k, j)] + 1} for j, (n, w, t) in enumerate(v)] for k, v in P.items()}, open(f'{ROOT}/data/pieces.json', 'w'), ensure_ascii=False, indent=1)
    first = {q: m for q, m in U.items()}
    with open(f'{ROOT}/design/missions-3000.csv', 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['번호', '학년', '달', '주', '요일', '교시', *K, '손맛', '난이도', '처음 나오는 것', '특별'])
        for i, c, d in rows:
            deb = [P[k][v][0] for k, v in zip(K, c) if first[(k, v)] == i and P[k][v][0] != '없음']
            w.writerow([i + 1, i // 1000 + 1, MONTHS[i // 100 % 10], i // 20 % 5 + 1, '월화수목금'[i // 4 % 5], i % 4 + 1, *[P[k][v][0] for k, v in zip(K, c)], P['딴짓'][c[0]][2], d, ', '.join(deb), '월말 특별 교시' if i % 100 == 99 else ''])
