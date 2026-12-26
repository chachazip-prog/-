#!/usr/bin/env python3
"""game/data/*.json v2 정합성 검사 (기획 소유, 표준 라이브러리만 사용).

실행: python3 -I molrae-toegeun/design/tools/validate_data.py
검사: schemaVersion, 문자열 키 존재, 테이블 간 ID 참조, 전조 ≥ 0.4초, 페이크 상한,
      맵 크기·legend·스폿/웨이포인트 통행 가능·경로 존재, 층 동시 인원 ≤ 12·화면 안 ≤ 8(D-049),
      사원증 줄 색(D-037·D-052), 하루 예상 길이 범위,
      T-132: 말걸기 warnSec·catchRadius·releaseSec(D-043·D-054), 결과 화면 입력 보호,
      유리벽(D-053), 배경 동료(D-049), 광고 첫 5판 면제 삭제(D-048), 이어하기 수용 기준(D-050·D-056),
      문자열 이모지(D-047)·내부 ID 노출, 수작업 날 공범 제안 고정,
      sfx 키 ⊂ 오디오 매니페스트(T-113), 무음 대응 시각 신호,
      T-134: spriteKey ⊂ 아트 anims.json(idle·walk 4방향).
      T-136: 이어하기 재개 의심·컷인 길이·alert 임계·H7 간격·대표님 재확인·얼음 안전장치·공범 제안 종료·간식 판정 시점·광고 문구 키.
      T-139: 생성기 시간 예산 검사(budgetCheck)·예산 모델 키, 인사 QTE 창 하한, 탈출 보너스 시각 범위, ★3 임계 범위, INT-05 퇴근 시 취소.
      T-148: 남녀 변형(variants 2종·spriteKey 중복 없음, 아트 미반영은 WARN)·casting(fixed|rotate), 플레이어 선택(기본값 없음),
             직급별·전체 출연 여성 비율, 고정 인물 집합 양성 포함, 성별 시설 모듈 대칭(크기·칸 수·포트 기준 거리 차 ≤ 3·가림막 문·두 시설 분리),
             절대 성별 값 금지(mine/other·same/other만), facilityStop 회전 인물·벌 상한, 성별 호칭·고정관념 단어.
      T-152: 동료 집합(고정 + 회전 0.5) 여성 비율 범위(D-095 A안), 옆 팀 동기 회전(D-090), 시설 안 콘 그리지 않음·'!' 전조 ≥ 0.4초,
             샤워 칸 김 아이콘 금지, 시설 그림 범위, 말걸기 취소 시 NPC 문 접근 금지, player.variant 분석 전송 금지,
             '몰래'+시설 단어 금지 조합(문자열·시설 미션 칩), 공유 카드 성별 변수·화장실 트리거 금지,
             고정 인물 명부(명부 밖 새 고정 = 여성만, D-098), 시설 대사 {name} 금지(D-099), 시설 미션 외 변형의 시설 목적지 금지(D-100).
      T-157: 회전 해시 FNV-1a 32비트(rules.casting.rotation.hash 상수·기준값을 직접 계산해 대조, 슬롯 id 문자 집합, 7일 창 same/other 차 ≤ 1),
             수리 개구부 시설 칸 보호, 본부장 들름 trigger·scheduleGuard·세면대 자세(문 쪽), 말걸기 문 취소 정지 최소 시간.
      T-177(v4): 스테이지 총수 = ranks.dayRange(64, 엔드리스 시작·구간 연속·회귀 400일), 아이템 배율 범위(이어폰 1.3~1.75·운동화 1.1~1.3·
             1칸 < 전조 최소·망토 8~20초·시선 배율 1.0)·판당 종류별 1개·하루 한도 null(D-144)·확률 필드 금지·낱개 상품(D-145),
             미션 itemBoost(params 숫자 필드·판정 창 금지·퇴근 제외), 광고 상한(보상형 ≤ 12·전면 ≤ 5(D-031)·자리별 ≤ 전체·
             item_grant = 종류별 3 × 3·야식 1·아이템 광고 + 이어하기 ≤ 전체 − 1·광고 제거 범위/2,900원), 랭킹(이어하기·아이템·동료 판 포함 D-140,
             '랭킹에 안 올라감' 문구 금지), {company}·{helper}·{item} 뒤 조사, 회사 이름 기본·추천 글자, 동료(링크 숫자 코드·화이트리스트·
             보상 필드 금지·남녀 대칭·별명 톤·전조 ≥ 0.4초).
      T-240: social.json(플래그 꺼짐·보상/확률/자유 입력 필드 금지·고스트 판정 무관·경로 크기·한마디/쪽지 문구 수·길이·금칙어·
             쪽지 하루 2장·층당 표시 ≤ 3·시설 금지 구역·카운터 동기화 간격·공유 문구 등록).
      T-286: tension.json(플래그 꺼짐·보상/확률 필드 금지·전조 ≥ 0.4/예고 ≥ 0.6·복귀 인원·화면 밖 생성·잠깐만 결정론 발생표·
             스침 판정 불변·점프스케어 가드·숨는 곳 시설 제외(D-087)·확인 여유·들킴 즉시 적발 금지).
      T-299: tension.json 2차(플래그·공포 톤·어둡게 상한·소음 게이지·엘리베이터 상사 일정·같이 퇴근 가림·절전 구역 제외).
      T-337: moments.json(판정 불변·입력 무차단·슬로/정지는 결과 구간만·카메라 효과 금지·볼륨/페이드 인/맥동/덮개/배율/띠 상한·
             진동 7종·introSec·컷인 안 읽기 1.5초·성공 추가 시간·흠칫 화면 안·벼랑 끝 히스테리시스·말걸기 규칙 덮어쓰기 금지·
             피로 횟수·설정 2종·새 소리 1~3개·moment.* 금칙어·글꼴·16자).
      T-269: live.json(플래그 꺼짐·킬 스위치·보상 필드 금지·변형 손잡이 범위·감사×성격 조합 합산·팀장 전조 ≥ 0.4초·페이크 상한 잘림 집계·
             성격 비율·문구 금칙어(개인 탓·비하)·레이스 판정 무관·리그 별 점수 상한·참가 동의·고자질 동료 경로 필터).
"""
import itertools
import json
import math
import os
import re
import sys
from collections import deque

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "game", "data"))
errors, warns = [], []
TOUR_SHORT_REPORT = []  # T-165


def err(msg):
    errors.append(msg)


def load(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return json.load(f)


T = {n[:-5]: load(n) for n in sorted(os.listdir(ROOT)) if n.endswith(".json")}
V3_TABLES = {"layout", "missions", "cinematics"}  # T-142: 생성기·미션 풀 새 테이블(schemaVersion 3, design/data-schema-v3-draft.md). T-342: cinematics 3(목표 보드·장면 결과)
for name, t in T.items():
    want = 3 if name in V3_TABLES else 2
    if t.get("schemaVersion") != want:
        err(f"{name}: schemaVersion != {want}")

S = T["strings.ko"]["strings"]
S3 = {}  # T-142: v3 테이블의 병합 대기 문자열(missions.json stringsKo). strings.ko.json 병합 전까지 키 출처로 인정
for _t in T.values():
    S3.update(_t.get("stringsKo", {}))
rules = T["rules"]
MIN_TELL = rules["tell"]["minSec"]
FAKE_CAP = rules["fake"]["absoluteCapProb"]


def walk_json(o, path=""):
    if isinstance(o, dict):
        for k, v in o.items():
            yield path + "." + k, k, v
            yield from walk_json(v, path + "." + k)
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from walk_json(v, f"{path}[{i}]")


# 1) 문자열 키 (spriteKey류는 아트 키라 §T-134에서 따로 검사)
NON_STRING_KEYS = {"key", "spriteKey", "playerSpriteKey", "storageKey"}  # T-311: cinematics.fatigue.storageKey = 앱 Storage 키
for name, t in T.items():
    if name == "strings.ko":
        continue
    for p, k, v in walk_json(t):
        if isinstance(v, str) and (k.endswith("Key") and k not in NON_STRING_KEYS) and v not in S and v not in S3:
            err(f"{name}{p}: 문자열 키 없음 '{v}'")
        if k in ("reactionKeys", "failReactionKeys") and isinstance(v, list):
            for s in v:
                if s not in S and s not in S3:
                    err(f"{name}{p}: 리액션 키 없음 '{s}'")

# 2) 전조·페이크
for name in ("bosses", "npcs", "interrupts"):
    for p, k, v in walk_json(T[name]):
        if k in ("tellSec", "secondTellSec", "stopLookTellSec") and isinstance(v, (int, float)) and v < MIN_TELL:
            err(f"{name}{p}: 전조 {v} < {MIN_TELL}")
        if k in ("tellSecRange",) and isinstance(v, list) and min(v) < MIN_TELL:
            err(f"{name}{p}: 전조 범위 {v} 최소 < {MIN_TELL}")
        if k == "sec" and ".tell" in p and isinstance(v, (int, float)) and v < MIN_TELL:
            err(f"{name}{p}: 전조 {v} < {MIN_TELL}")
        if k.endswith("fake.chance") or (k == "chance" and ".fake" in p):
            if isinstance(v, (int, float)) and v > FAKE_CAP:
                err(f"{name}{p}: 페이크 {v} > 전역 상한 {FAKE_CAP}")
        if k == "sim.tellSecRange" and min(v) < MIN_TELL:
            err(f"{name}{p}: 보간 전조 {v} < {MIN_TELL}")
for b in T["bosses"]["bosses"]:
    f = b["sim"]["fake"]
    if f["chance"] > f["capChance"] or f["capChance"] > FAKE_CAP:
        err(f"bosses.{b['id']}: fake chance/cap 위반")
    for r, se in b.get("rankScaling", {}).items():
        for side in ("start", "end"):
            c = se[side].get("sim.fake.chance")
            if c is not None and c > f["capChance"]:
                err(f"bosses.{b['id']}.{r}.{side}: fake {c} > cap {f['capChance']}")
            dl = se[side].get("sim.doubleLook.chance")
            if dl is not None and dl > b["sim"]["doubleLook"]["capChance"]:
                err(f"bosses.{b['id']}.{r}.{side}: doubleLook {dl} > cap")

# 3) 맵
m = T["maps"]["maps"][0]
rows, legend = m["rows"], m["legend"]
W, H = m["widthTiles"], m["heightTiles"]
if len(rows) != H or any(len(r) != W for r in rows):
    err("maps: rows 크기 불일치")
for y, r in enumerate(rows):
    for x, c in enumerate(r):
        if c not in legend:
            err(f"maps: legend에 없는 문자 {c} ({x},{y})")


def walkable(x, y):
    return 0 <= x < W and 0 <= y < H and legend[rows[y][x]]["walkable"] is True


def reach(a, b):
    q, seen = deque([a]), {a}
    while q:
        c = q.popleft()
        if c == b:
            return True
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (c[0] + dx, c[1] + dy)
            if n not in seen and walkable(*n):
                seen.add(n)
                q.append(n)
    return False


ps = (m["playerStart"]["x"], m["playerStart"]["y"])
if not walkable(*ps):
    err("maps: playerStart 통행 불가")
for sid, s in m["spots"].items():
    t = tuple(s["tile"])
    if not walkable(*t):
        err(f"maps.spots.{sid}: 통행 불가 {t}")
    elif not reach(ps, t):
        err(f"maps.spots.{sid}: 내 자리에서 도달 불가")
for c in m["coverSpots"]:
    if not walkable(*c["tile"]):
        err(f"maps.coverSpots {c['tile']} 통행 불가")
if not any(legend[ch].get("zone") == m["exitZone"] for ch in set("".join(rows))):
    err("maps: exitZone 타일 없음")

# 4) 참조
boss_ids = {b["id"] for b in T["bosses"]["bosses"]}
npc_ids = {n["id"] for n in T["npcs"]["npcs"]}
actors = boss_ids | npc_ids
patrols = {p["id"]: p for p in T["patrols"]["patrols"]}
ints = {i["id"]: i for i in T["interrupts"]["interrupts"]}
events = {e["id"] for e in T["events"]["events"]}
for p in patrols.values():
    if p["actorId"] not in actors:
        err(f"patrols.{p['id']}: actor 없음")
    for w in p["waypoints"]:
        if not walkable(w["x"], w["y"]):
            err(f"patrols.{p['id']}: 웨이포인트 통행 불가 ({w['x']},{w['y']})")
    if p.get("thenPatrol") and p["thenPatrol"] not in patrols:
        err(f"patrols.{p['id']}: thenPatrol 없음")
for i in ints.values():
    for a in i["actors"]:
        if a not in actors:
            err(f"interrupts.{i['id']}: actor {a} 없음")
    eff = i.get("effect", {})
    for k in ("patrolId", "leaveVariant"):
        if k in eff and eff[k] not in patrols:
            err(f"interrupts.{i['id']}: {k} {eff[k]} 없음")
    for k in ("patrolIds", "patrolVariants"):
        for pid in eff.get(k, []):
            if pid not in patrols:
                err(f"interrupts.{i['id']}: {pid} 없음")
for r in T["ranks"]["ranks"]:
    for b in r["cast"]["bosses"]:
        if b not in boss_ids:
            err(f"ranks.{r['id']}: boss {b} 없음")
    for n in r["cast"]["npcs"]:
        if n not in npc_ids:
            err(f"ranks.{r['id']}: npc {n} 없음")
    for e in r["eventPool"]:
        if e["eventId"] not in events:
            err(f"ranks.{r['id']}: event 없음")
    for key in ("dayInterrupts", "leaveInterrupts"):
        for e in r[key]["pool"]:
            if e["id"] not in ints:
                err(f"ranks.{r['id']}.{key}: {e['id']} 없음")
            elif key == "leaveInterrupts" and "leave" not in ints[e["id"]]["phases"]:
                err(f"ranks.{r['id']}: {e['id']}은 퇴근 단계 불가")
CH = rules["characters"]
MAX_FLOOR, MAX_SCREEN, SCREEN_ROWS = CH["maxOnFloor"], CH["maxOnScreen"], CH["screenRowsTiles"]
BG = T["npcs"].get("background", [])


def patrol_yrange(pid):
    ys = [w["y"] for w in patrols[pid]["waypoints"]]
    return (min(ys), max(ys))


RANK_ORDER = [r["id"] for r in T["ranks"]["ranks"]]


def bg_active(b, rank_id, day=None):
    """배경 동료 등장 여부: fromDay ≤ day(생성 날은 day=None → 16일차 이후라 항상 참), 직급 ≤ untilRank."""
    if day is not None and b["fromDay"] > day:
        return False
    u = b.get("untilRank")
    return u is None or RANK_ORDER.index(rank_id) <= RANK_ORDER.index(u)


def bg_yrange(b):
    if b["behavior"] in ("sit", "stand"):
        p = b["seat"] if b["behavior"] == "sit" else b["spot"]
        return (p["y"], p["y"])
    ys = [w["y"] for w in b["waypoints"]]
    return (min(ys), max(ys))


def int_patrols(i):
    e = i.get("effect", {})
    return [e[k] for k in ("patrolId", "leaveVariant") if k in e] + e.get("patrolIds", []) + e.get("patrolVariants", [])


def presence(cast_pids, int_ids):
    """캐릭터별로 있을 수 있는 y 범위 목록. 범위를 모르면 빈 목록 = 어디에나 있을 수 있음(보수적)."""
    A = {}
    for pid in cast_pids:
        A.setdefault(patrols[pid]["actorId"] + str(patrols[pid].get("instance", 1)), []).append(patrol_yrange(pid))
    for iid in int_ids:
        i = ints[iid]
        for pid in int_patrols(i):
            A.setdefault(patrols[pid]["actorId"] + str(patrols[pid].get("instance", 1)), []).append(patrol_yrange(pid))
        if iid == "INT-09" and "p_ceo_visit" in patrols:
            A.setdefault("ceo1", []).append(patrol_yrange("p_ceo_visit"))
        for a2 in i["actors"]:
            A.setdefault(a2 + "1", [])
    return A


def worst_screen(A, bg_ranges):
    """세로 SCREEN_ROWS 타일 창을 위아래로 밀며 창 안에 있을 수 있는 최대 인원(플레이어 포함)."""
    best = (0, 0)
    for y0 in range(0, max(1, H - SCREEN_ROWS + 1)):
        y1 = y0 + SCREEN_ROWS - 1
        hit = lambda r: not (r[1] < y0 or r[0] > y1)
        n = 1 + sum(1 for rs in A.values() if not rs or any(hit(r) for r in rs)) + sum(1 for r in bg_ranges if hit(r))
        best = max(best, (n, y0))
    return best


lo, hi = rules["day"]["targetDurationSec"]
tlo, thi = rules["day"]["tutorialDayDurationSec"]
for d in T["days"]["authoredDays"]:
    for pid in d["castPatrols"]:
        if pid not in patrols:
            err(f"days.{d['day']}: patrol {pid} 없음")
    for mm in d["missions"]:
        if mm["eventId"] not in events:
            err(f"days.{d['day']}: event 없음")
    for key in ("dayInterrupts", "leaveInterrupts"):
        for e in d[key]:
            i = ints.get(e["id"])
            if not i:
                err(f"days.{d['day']}: {e['id']} 없음")
                continue
            phase = "day" if key == "dayInterrupts" else "leave"
            if phase not in i["phases"]:
                err(f"days.{d['day']}: {e['id']} phase {phase} 불가")
            if i["unlockDay"] > d["day"] or i.get("lastDay", 999) < d["day"]:
                err(f"days.{d['day']}: {e['id']} unlockDay 위반")
            if phase == "leave" and i.get("trigger", {}).get("leaveUnlockDay", 0) > d["day"]:
                err(f"days.{d['day']}: {e['id']} leaveUnlockDay 위반")
    if d["missionsRequired"] > len(d["missions"]):
        err(f"days.{d['day']}: 필수 미션 수 > 미션 수")
    a, b = (tlo, thi) if d["rankId"] == "intern" else (lo, hi)
    if not (a <= d["expectedDurationSec"] <= b):
        err(f"days.{d['day']}: 예상 길이 {d['expectedDurationSec']} 범위 밖 [{a},{b}]")
    for t in d.get("tutorialIds", []):
        if "tutorial." + t not in S:
            err(f"days.{d['day']}: 튜토리얼 문구 없음 {t}")
    # 인원: 플레이어 + 상주 + 방해 등장 인원(겹칠 수 있는 최대) + 배경 동료(D-049)
    A = presence(d["castPatrols"], [e["id"] for e in d["dayInterrupts"] + d["leaveInterrupts"]])
    bgs = [bg_yrange(b) for b in BG if bg_active(b, d["rankId"], d["day"])]
    if not (2 <= len(bgs) <= 3):
        err(f"days.{d['day']}: 배경 동료 {len(bgs)}명 (D-049: 2~3명)")
    if 1 + len(A) + len(bgs) > MAX_FLOOR:
        err(f"days.{d['day']}: 층 인원 {1 + len(A) + len(bgs)} > {MAX_FLOOR}")
    n_scr, y0 = worst_screen(A, bgs)
    if n_scr > MAX_SCREEN:
        err(f"days.{d['day']}: 화면 안 최대 {n_scr}명 > {MAX_SCREEN} (y {y0}~{y0 + SCREEN_ROWS - 1})")
    # 수작업 날 공범 제안 고정(T-132): scripted accomplice_offer의 미션이 그날 미션에 있어야 함
    for sc in d.get("scripted", []):
        if sc.get("type") == "accomplice_offer" and sc["eventId"] not in [mm["eventId"] for mm in d["missions"]]:
            err(f"days.{d['day']}: 공범 제안 미션 {sc['eventId']}이 그날 미션에 없음")
RANK_SCREEN = {}
gen_cast = re.findall(r"p_\w+", T["days"]["generator"]["castPatrols"])
for r in T["ranks"]["ranks"]:
    n = 1 + sum(r["cast"]["bosses"].values()) + len(r["cast"]["npcs"])
    if "ceo" in r["cast"]["bosses"]:
        n -= 1  # H7: 대표님 순시 중 본부장·인사팀 없음 → 대표님 대신 둘 중 최대 인원으로 계산
    rbg = [b for b in BG if bg_active(b, r["id"])]
    n += len(rbg)  # 생성 날(16일차~): untilRank 안의 배경 동료 전원
    if not (2 <= len(rbg) <= 3):
        err(f"ranks.{r['id']}: 배경 동료 {len(rbg)}명 (D-049: 2~3명)")
    if n > MAX_FLOOR:
        err(f"ranks.{r['id']}: 층 인원 {n} > {MAX_FLOOR}")
    # 화면 안: 생성기 상주 순찰 + (근무 방해 countRange 최대 개수 조합) ∪ (퇴근 방해 countRange 최대 개수 조합)의
    # 모든 경우 중 최악. 한 날 안의 방해는 시각이 달라도 동시에 있다고 가정(보수적). 대표님 순시 날은 H7로
    # 본부장·인사팀 방해가 없고 INT-09가 추가됨. 근접형(INT-01~03)은 이동 경로를 만들지 않아 상주 인원으로 이미 셈
    cast = [p for p in gen_cast if p != "p_tl2_seat" or r["cast"]["bosses"].get("team_lead", 0) >= 2]
    bgr = [bg_yrange(b) for b in rbg]
    worst = (0, 0, ())
    for ceo_day in ([False, True] if "ceo" in r["cast"]["bosses"] else [False]):
        def ok(i):
            return not (ceo_day and set(ints[i]["actors"]) & {"director", "hr_inspector"})
        dp = [e["id"] for e in r["dayInterrupts"]["pool"] if ok(e["id"])]
        lp = [e["id"] for e in r["leaveInterrupts"]["pool"] if ok(e["id"])]
        kd = min(len(dp), r["dayInterrupts"]["countRange"][1])
        kl = min(len(lp), r["leaveInterrupts"]["countRange"][1] if not ceo_day else min(2, r["leaveInterrupts"]["countRange"][1]))
        for cd in itertools.combinations(dp, kd):
            for cl in itertools.combinations(lp, kl):
                v = set(cd) | set(cl) | ({"INT-09"} if ceo_day else set())
                n_scr, y0 = worst_screen(presence(cast, sorted(v)), bgr)
                if n_scr > worst[0]:
                    worst = (n_scr, y0, tuple(sorted(v)))
    if worst[0] > MAX_SCREEN:
        err(f"ranks.{r['id']}: 화면 안 최대 {worst[0]}명 > {MAX_SCREEN} (y {worst[1]}~{worst[1] + SCREEN_ROWS - 1}, 방해 {worst[2]})")
    RANK_SCREEN[r["id"]] = worst

# 5) D-037 사원증 줄 색
for b in T["bosses"]["bosses"]:
    if "lanyard_red" not in b["props"]:
        err(f"bosses.{b['id']}: lanyard_red 없음(D-037)")
want = {"security_guard": "lanyard_black", "snitch": "lanyard_blue", "accomplice": "lanyard_green", "hr_inspector": "lanyard_purple"}
for n in T["npcs"]["npcs"]:
    if want[n["id"]] not in n["props"]:
        err(f"npcs.{n['id']}: {want[n['id']]} 없음(D-037)")
    if any(re.search(r"red|orange", p) for p in n["props"]):
        err(f"npcs.{n['id']}: 빨강·주황 소품 금지(D-037)")

if "lanyard_sky" not in CH.get("playerProps", []):
    err("rules.characters.playerProps: lanyard_sky 없음(D-052)")
role_lanyards = set(want.values()) | {"lanyard_red"}
if role_lanyards & set(CH.get("playerProps", [])):
    err("rules.characters.playerProps: 다른 역할과 같은 줄 색(D-052)")

# 6) T-132 말걸기 (D-043, D-054)
TALK_MIN = rules["talk"]["tellSecMin"]
HOLD = rules["movement"]["postTalkHoldSec"]
for name, key in (("bosses", "bosses"), ("npcs", "npcs")):
    for a in T[name][key]:
        t = a["sim"].get("talk")
        if not t:
            continue
        tells = [a["sim"]["tellSec"]] + list(a["sim"].get("tellSecRange", []))
        for se in a.get("rankScaling", {}).values():
            for side in ("start", "end"):
                tells += list(se.get(side, {}).get("sim.tellSecRange", []))
        for fld in ("warnSec", "catchRadius", "releaseSec", "warnLineKey", "dodgedLineKey"):
            if fld not in t:
                err(f"{name}.{a['id']}.sim.talk: {fld} 없음(T-132)")
        if "warnSec" in t and t["warnSec"] < TALK_MIN:
            err(f"{name}.{a['id']}.sim.talk.warnSec {t['warnSec']} < {TALK_MIN}")
        if "catchRadius" in t and not (t["radius"] < t["catchRadius"] <= 2 * t["radius"]):
            err(f"{name}.{a['id']}.sim.talk.catchRadius {t['catchRadius']}: radius < c ≤ 2×radius 위반")
        if "releaseSec" in t and "warnSec" in t:
            need = max([t["warnSec"]] + tells) + HOLD
            if t["releaseSec"] + 1e-9 < need:
                err(f"{name}.{a['id']}.sim.talk.releaseSec {t['releaseSec']} < 최대 전조 + 대기 {need:.2f}")
if rules["suspicion"].get("talkedPerSec", 0) != 0:
    err("rules.suspicion.talkedPerSec != 0 (D-043 폐지, 0 고정)")
g = rules["input"].get("resultInputGuardSec")
if g is None or g < 0.4:
    err("rules.input.resultInputGuardSec 없음 또는 < 0.4 (BUG-006)")

# 7) D-053 유리벽
for ch, lg in legend.items():
    if lg["kind"] == "glass" and (lg["walkable"] is not False or lg["blocksSight"] is not False):
        err(f"maps.legend.{ch}: 유리벽은 walkable=false, blocksSight=false (D-053)")

# 8) D-049 배경 동료
seen_bg = set()
for b in BG:
    bid = b["id"]
    if bid in actors or bid in seen_bg:
        err(f"npcs.background.{bid}: ID 중복")
    seen_bg.add(bid)
    if any(v is not False for v in b["mechanics"].values()):
        err(f"npcs.background.{bid}: 메카닉은 모두 false여야 함(D-049)")
    if "lanyard_gray" not in b["props"] or any(re.search(r"red|orange", p) for p in b["props"]):
        err(f"npcs.background.{bid}: 회색 줄 필수·빨강·주황 소품 금지")
    if role_lanyards & set(b["props"]) or "lanyard_sky" in b["props"]:
        err(f"npcs.background.{bid}: 역할 줄 색 사용 금지")
    if b["behavior"] == "sit":
        st = b["seat"]
        if rows[st["y"]][st["x"]] != "h":
            err(f"npcs.background.{bid}: 자리 ({st['x']},{st['y']})가 다른 사람 의자(h)가 아님")
        for p in patrols.values():
            if any((w["x"], w["y"]) == (st["x"], st["y"]) for w in p["waypoints"]):
                err(f"npcs.background.{bid}: 자리가 순찰 {p['id']}와 겹침")
    elif b["behavior"] == "stand":
        st = b["spot"]
        if not walkable(st["x"], st["y"]) or not reach(ps, (st["x"], st["y"])):
            err(f"npcs.background.{bid}: 서 있는 자리 통행 불가·도달 불가")
        if any(tuple(sp["tile"]) == (st["x"], st["y"]) for sp in m["spots"].values()):
            err(f"npcs.background.{bid}: 미션·NPC 스폿과 겹침")
    elif b["behavior"] == "walk":
        wps = b["waypoints"]
        for k, w in enumerate(wps):
            if not walkable(w["x"], w["y"]):
                err(f"npcs.background.{bid}: 경유점 통행 불가 ({w['x']},{w['y']})")
            nxt = wps[(k + 1) % len(wps)]
            if not reach((w["x"], w["y"]), (nxt["x"], nxt["y"])):
                err(f"npcs.background.{bid}: 경유점 {k} → 다음 경로 없음")
        if b["speedTilesPerSec"] >= T["rules"]["playerSpeedTilesPerSec"]:
            err(f"npcs.background.{bid}: 플레이어보다 빠름")
    else:
        err(f"npcs.background.{bid}: behavior는 sit|stand|walk")
    u = b.get("untilRank")
    if u is not None and u not in RANK_ORDER:
        err(f"npcs.background.{bid}: untilRank {u} 없음")

# 9) 광고·이어하기 (D-048, D-050, D-056)
inter = T["ads"]["interstitial"]
if "exemptFirstGamesLifetime" in inter:
    err("ads.interstitial.exemptFirstGamesLifetime 남아 있음(D-048 삭제)")
cont = next(p for p in T["ads"]["rewarded"]["placements"] if p["id"] == "continue")
if cont.get("autoCountdown") is not False or cont.get("declineButtonSameSize") is not True:
    err("ads.continue: 자동 카운트다운 금지·거절 버튼 같은 크기(D-050 ②③)")
if cont.get("submitScoreToLeaderboard") is not False or rules["continueAd"].get("submitScoreToLeaderboard") is not False:
    err("이어하기 판 리더보드 제출 금지(D-056)")
if not T["npcs"]["npcs"][[n["id"] for n in T["npcs"]["npcs"]].index("accomplice")]["offer"].get("authoredDaysScriptedOnly"):
    err("npcs.accomplice.offer.authoredDaysScriptedOnly 필요(수작업 날 제안 고정)")

# 10) 문자열: 이모지(D-047)·내부 ID 노출
EMOJI = re.compile("[\U0001F000-\U0001FFFF\u2600-\u2604\u2606-\u27BF\u2B00-\u2BFF\uFE0F\u200D]")  # ★(U+2605)만 허용
INTERNAL = re.compile(r"\b(" + "|".join(sorted(actors | seen_bg | events)) + r")\b")
for p, k, v in walk_json(T["strings.ko"]["strings"]):
    for txt in (v if isinstance(v, list) else [v]):
        if not isinstance(txt, str):
            continue
        if EMOJI.search(txt):
            err(f"strings{p}: 이모지 포함(D-047)")
        if INTERNAL.search(txt):
            err(f"strings{p}: 내부 ID 노출 '{INTERNAL.search(txt).group(0)}'")
        if re.search(r"\{n\}원", txt):
            err(f"strings{p}: 실제 화폐 단위 '원' 사용(컴플라이언스 T-132)")

# 11) 사운드 키(T-113 매니페스트, 읽기 전용)·무음 대응 시각 신호
AUDIO = os.path.join(ROOT, "..", "assets", "audio", "audio-manifest.json")
if os.path.exists(AUDIO):
    with open(AUDIO, encoding="utf-8") as fa:
        am = json.load(fa)
    akeys = {x["key"] for x in am["sfx"]} | set(am["bgm"])
    akeys |= {x["key"] for x in am.get("aliases", []) if isinstance(x, dict) and "key" in x}  # T-198: 별칭 키(파일 없이 of를 재생)도 유효
    for a_, v_ in T.get("fun", {}).get("shrug", {}).get("sfx", {}).items():  # T-198: 갸웃 상사별 소리(값이 딕셔너리라 아래 일반 검사에 안 걸림)
        if isinstance(v_, str) and v_ not in akeys:
            err(f"fun.shrug.sfx.{a_}: 오디오 키 없음 '{v_}'")
    for k_, v_ in (T.get("fun", {}).get("excuse", {}).get("sfx", {}) or {}).items():  # T-206: 추궁 소리(딕셔너리 ask·ok·wrong)
        if isinstance(v_, str) and v_ not in akeys:
            err(f"fun.excuse.sfx.{k_}: 오디오 키 없음 '{v_}'(새 파일 금지, 기존 키·별칭만)")
    for k_ in ("combo", "backPass"):
        b_ = T.get("fun", {}).get(k_, {}) or {}
        for sk_ in ("sfx", "breakSfx"):
            if b_.get("enabled") is not False and sk_ in b_ and b_[sk_] is not None and b_[sk_] not in akeys:
                err(f"fun.{k_}.{sk_}: 오디오 키 없음 '{b_[sk_]}'(새 파일 금지)")
    for name, t in T.items():
        for p, k, v in walk_json(t):
            if isinstance(v, str) and (k == "sfx" or k.endswith("Sfx") or (".walkTellSfx." in p + "." and k != "onScreenOnly")):
                if v.startswith("sfx_") and v not in akeys:
                    err(f"{name}{p}: 오디오 키 없음 '{v}'")
else:
    warns.append("audio-manifest.json 없음: sfx 키 검사 생략")
for name, key, ids in (("bosses", "bosses", ("director", "team_lead")), ("npcs", "npcs", ("security_guard", "hr_inspector"))):
    for a in T[name][key]:
        if a["id"] in ids and "walkTellSfx" not in a["sim"]:
            err(f"{name}.{a['id']}.sim.walkTellSfx 없음(걷는 NPC 전조 소리, tell.mustHaveAudio)")
gate = next(n for n in T["npcs"]["npcs"] if n["id"] == "security_guard")["gate"]
for fld in ("failSfx", "okSfx", "failVisual", "okVisual"):
    if fld not in gate:
        err(f"npcs.security_guard.gate.{fld} 없음")
VC = rules.get("visualCues", {})
for fld in ("gateFail", "gateOk", "tapDestination", "missionChipDone", "suspicionHigh", "dangerBorder"):
    if fld not in VC:
        err(f"rules.visualCues.{fld} 없음(무음 대응)")
if VC:
    for p, k, v in walk_json(VC):
        if k == "pulseHz" and v > 3:
            err(f"rules.visualCues{p}: 깜빡임 {v}Hz > 3 (광과민)")
    if os.path.exists(AUDIO) and set(am["bgm"]["bgm_office"]["stages"]) - {"_doc"} - set(VC["dangerBorder"]["byStage"]):
        err("rules.visualCues.dangerBorder.byStage: BGM 단계 누락")

# T-134) spriteKey ⊂ 아트 출력 anims.json (읽기 전용). 캐릭터마다 idle·walk 4방향이 있어야 함
ANIMS = os.path.join(ROOT, "..", "assets", "sprites", "anims.json")
if os.path.exists(ANIMS):
    with open(ANIMS, encoding="utf-8") as fa:
        anim_keys = {a["key"] for a in json.load(fa)["anims"]}
    ANIM_NEED = need = [f"{st}_{d}" for st in ("idle", "walk") for d in ("down", "up", "left", "right")]
    sprite_refs = [("rules.characters.playerSpriteKey", rules["characters"].get("playerSpriteKey"))]
    for name, key in (("bosses", "bosses"), ("npcs", "npcs")):
        for a in T[name][key]:
            sprite_refs.append((f"{name}.{a['id']}.spriteKey", a.get("spriteKey")))
    for b in T["npcs"].get("background", []):
        sprite_refs.append((f"npcs.background.{b['id']}.sprite", b.get("sprite")))
    for where, sk in sprite_refs:
        if not sk:
            err(f"{where} 없음(T-134)")
            continue
        miss = [n for n in need if f"{sk}/{n}" not in anim_keys]
        if miss:
            err(f"{where} '{sk}': anims.json에 없는 애니 {', '.join(miss)}")
else:
    warns.append("assets/sprites/anims.json 없음: spriteKey 검사 생략")

# T-136) 개발 임시 상수 → 데이터(필드 추가만)
ca = rules["continueAd"]
rs = ca.get("resumeSuspicion")
if not isinstance(rs, (int, float)) or not (0 < rs < VC.get("suspicionHigh", {}).get("threshold", 1)):
    err("rules.continueAd.resumeSuspicion 없음 또는 danger 임계 이상(T-136)")
elif rules["suspicion"].get("continueResetTo", rs) != rs:
    err("rules.suspicion.continueResetTo != continueAd.resumeSuspicion (T-136, 구 필드와 값 일치)")
cs = rules.get("caughtCutin", {}).get("durationSec")
if not isinstance(cs, (int, float)) or not (1.5 <= cs <= 3.0):
    err("rules.caughtCutin.durationSec 없음 또는 1.5~3.0 밖(T-136)")
if "caught_cutin" not in T["ads"]["global"]["playStates"]:
    err("ads.global.playStates에 caught_cutin 없음(컷인 중 광고 금지)")
am_ = VC.get("dangerBorder", {}).get("alertSuspicionMin")
hi_ = VC.get("suspicionHigh", {}).get("threshold", 1)
if not isinstance(am_, (int, float)) or not (rules["suspicion"]["star3PeakBelow"] <= am_ < hi_):
    err("rules.visualCues.dangerBorder.alertSuspicionMin 없음 또는 star3PeakBelow ≤ x < suspicionHigh.threshold 위반(T-136)")
elif os.path.exists(AUDIO):
    mm = re.search(r"의심\s*>=\s*([0-9.]+)", am["bgm"]["bgm_office"]["stages"].get("alert", {}).get("when", ""))
    if mm and abs(float(mm.group(1)) - am_) > 1e-9:
        err(f"alertSuspicionMin {am_} != 오디오 매니페스트 alert.when {mm.group(1)}")
h7 = T["days"]["generator"]["dayInterrupts"].get("h7", {})
if not isinstance(h7.get("ceoDirectorMinGapSec"), (int, float)) or h7["ceoDirectorMinGapSec"] < 20:
    err("days.generator.dayInterrupts.h7.ceoDirectorMinGapSec 없음 또는 < 20(순시 전체 ≈20초, T-136)")
_dig = T["days"]["generator"]["dayInterrupts"].get("minGapSec")
if not isinstance(_dig, (int, float)) or _dig < 6:
    err("days.generator.dayInterrupts.minGapSec 없음 또는 < 6(방해 전조를 읽을 간격, T-161)")
else:
    for _r in T["ranks"]["ranks"]:
        _c = _r.get("dayInterrupts", {}).get("countRange", [0, 0])[1]
        _dp = _r.get("dayPhaseSec")
        if isinstance(_dp, (int, float)) and _c > 1 and 8 + (_c - 1) * _dig > _dp - 10:
            warns.append(f"ranks.{_r['id']}: dayInterrupts 상한 {_c}개가 minGapSec {_dig}초 간격으로 [8, dayPhaseSec−10]에 다 안 들어감(T-161)")
ceo_ = next(b for b in T["bosses"]["bosses"] if b["id"] == "ceo")
fk = ceo_["sim"].get("fake", {})
if fk.get("type") == "recheck":
    if fk.get("asRealLookAtRecheckWaypoint") is not True:
        err("bosses.ceo.sim.fake: recheck는 asRealLookAtRecheckWaypoint true 필요(T-136)")
    if fk.get("tellSec", 0) < MIN_TELL:
        err("bosses.ceo.sim.fake.tellSec < rules.tell.minSec")
    if not any(w.get("lookIsRecheck") for w in patrols[ceo_["visit"]["patrolId"]]["waypoints"]):
        err("bosses.ceo 재확인 웨이포인트(lookIsRecheck) 없음")
fz = ceo_["visit"]["freeze"]
if not (0 < fz.get("safetyExtraSec", -1) <= 5):
    err("bosses.ceo.visit.freeze.safetyExtraSec 없음 또는 0~5 밖(T-136)")
acc_ = next(n for n in T["npcs"]["npcs"] if n["id"] == "accomplice")["offer"]
if acc_.get("forcedHoldsUntil") != "mission_commit" or set(acc_.get("missionCommit", {})) != {"awayFromDesk", "atDesk"}:
    err("npcs.accomplice.offer.forcedHoldsUntil·missionCommit 필요(T-136)")
for e_ in T["events"]["events"]:
    if e_["mechanic"] == "rhythm_tap" and e_["params"].get("judgeOn") != "release":
        err(f"events.{e_['id']}.params.judgeOn != release (T-136)")
for k_ in ("ad.today_done", "ad.ceo_pass_not_completed"):
    if k_ not in S:
        err(f"strings: {k_} 없음(T-136)")

# T-139) 밸런스 조정(필드 추가·값 수정만)
bm_ = T["ranks"]["budgetModel"]
ev_ids_ = {e["id"] for e in T["events"]["events"] if e["mechanic"] != "leave_sequence"}
if set(bm_.get("missionExpectedSec", {})) != ev_ids_ or not all(isinstance(v, (int, float)) and v > 0 for v in bm_["missionExpectedSec"].values()):
    err("ranks.budgetModel.missionExpectedSec: 미션 이벤트 id 전부(퇴근 제외)에 양수 필요(T-139)")
int_ids_ = {i["id"] for i in T["interrupts"]["interrupts"]}
for k_, v_ in bm_.get("dayInterruptReserveSec", {}).items():
    if k_ not in int_ids_ or not (isinstance(v_, (int, float)) and 0 <= v_ <= 10):
        err(f"ranks.budgetModel.dayInterruptReserveSec.{k_}: 없는 방해 id 또는 0~10 밖(T-139)")
if not (1.0 <= bm_.get("perLeaveInterruptSec", 0) <= 3.0):
    err("ranks.budgetModel.perLeaveInterruptSec 1.0~3.0 밖(T-139, QA 실측 1.4~1.7)")
bc_ = T["days"]["generator"]["missions"].get("budgetCheck")
if not isinstance(bc_, dict) or bc_.get("enabled") is not True or bc_.get("onOver") != "drop_required" \
        or not (isinstance(bc_.get("minRequired"), int) and bc_["minRequired"] >= 1) or not (0 <= bc_.get("minSlackSec", -1) <= 10):
    err("days.generator.missions.budgetCheck: enabled true·onOver drop_required·minRequired ≥ 1·minSlackSec 0~10 필요(T-139)")
q_min_ = [ceo_["greetingQte"]["windowSec"]] + [v[x]["greetingQte.windowSec"] for v in ceo_["rankScaling"].values() for x in ("start", "end") if "greetingQte.windowSec" in v.get(x, {})]
if min(q_min_) < 0.4:
    err(f"bosses.ceo greetingQte.windowSec 최솟값 {min(q_min_)} < 0.4(반응 창 하한, T-139)")
if not (0 < ceo_["survival"]["maxSuspicionGain"] <= 0.2):
    err("bosses.ceo.survival.maxSuspicionGain 0~0.2 밖(T-139)")
if not ceo_["sim"].get("coneActiveIn"):
    err("bosses.ceo.sim.coneActiveIn 비어 있음(재확인 look 필요, T-139)")
dy_ = T["rules"]["day"]
_m = lambda t: int(t.split(":")[0]) * 60 + int(t.split(":")[1])
if not (_m(dy_["leaveClockStart"]) < _m(dy_["earlyLeaveBefore"]) < _m(dy_["overtimeAt"])):
    err("rules.day.earlyLeaveBefore가 leaveClockStart~overtimeAt 사이가 아님(T-139)")
if not (0.1 <= T["rules"]["suspicion"]["star3PeakBelow"] <= 0.3):
    err("rules.suspicion.star3PeakBelow 0.1~0.3 밖(T-139)")
i5_ = next(i for i in T["interrupts"]["interrupts"] if i["id"] == "INT-05")
if i5_["effect"].get("cancelOnLeaveStart") is not True:
    err("interrupts.INT-05.effect.cancelOnLeaveStart true 필요(D-070)")

# T-142: 생성 맵(layout.json)·미션 풀(missions.json) 기본 검사
if "layout" in T:
    LY = T["layout"]
    LEG3 = dict(T["maps"]["maps"][0]["legend"]); LEG3.update(LY["legendAdd"])
    W3 = LY["grid"]["width"]
    WILD3 = set(LY["wildcards"])
    for ch, opts in LY["wildcards"].items():
        for o in opts:
            if o["ch"] not in LEG3:
                err(f"layout.wildcards['{ch}']: 문자 '{o['ch']}' legend 없음")
            if len(o["weight"]) != 2 or min(o["weight"]) < 0:
                err(f"layout.wildcards['{ch}']: weight는 [c0, c1] 0 이상")
    for e in ("P",):
        if LEG3[e]["blocksSight"] is not True:
            err("layout: P(전높이 칸막이)는 blocksSight true(D-080)")
    if LY["legendAdd"].get("i", {}).get("blocksSight") is not False or LY["legendAdd"].get("i", {}).get("cover"):
        err("layout: i(반높이 칸막이)는 blocksSight false·cover 없음(D-080)")
    all_spots = set()
    for m in LY["modules"]:
        for y, r in enumerate(m["rows"]):
            if len(r) != W3:
                err(f"layout.modules.{m['id']}: {y}행 길이 {len(r)} ≠ {W3}")
            for x, ch in enumerate(r):
                if ch not in LEG3 and ch not in WILD3:
                    err(f"layout.modules.{m['id']}: ({x},{y}) 문자 '{ch}' legend·와일드카드 없음")
        for k, sp in m["spots"].items():
            all_spots.add(k)
            x, y = sp["tile"]
            ch = m["rows"][y][x] if 0 <= y < len(m["rows"]) and 0 <= x < W3 else "#"
            ok_ = ch in WILD3 or LEG3.get(ch, {}).get("walkable")
            if sp.get("type") == "door":
                ok_ = ok_ or ch == "="
            if not ok_:
                err(f"layout.modules.{m['id']}.spots.{k}: ({x},{y}) '{ch}' 통행 불가")
        for side in ("top", "bottom"):
            for x in m.get("ports", {}).get(side, []):
                if not (0 < x < W3 - 1):
                    err(f"layout.modules.{m['id']}.ports.{side}: 열 {x} 범위 밖")
    for need in ("player_seat", "gate_use", "tl_seat", "elevator_service_spawn", "ceo_greet_spot", "hr_inspect_spot"):
        if need not in all_spots:
            err(f"layout: 필수 스폿 {need}가 어떤 모듈에도 없음")
    LR = LY["leadRoaming"]
    if LR["standTell"]["sec"] < MIN_TELL or LR["standTell"]["minSec"] < MIN_TELL:
        err(f"layout.leadRoaming.standTell < {MIN_TELL}")
    for d in LR["destinations"]:
        if not any(sp in all_spots for sp in d["spots"]):
            err(f"layout.leadRoaming.destinations.{d['id']}: 스폿 {d['spots']} 없음")
        if "endTell" in d and d["endTell"]["sec"] < MIN_TELL:
            err(f"layout.leadRoaming.destinations.{d['id']}.endTell < {MIN_TELL}")
    for rk, v in LR["byRank"].items():
        if rk.startswith("_"):
            continue
        if not (2 <= v["countRange"][0] <= v["countRange"][1] <= 4):
            err(f"layout.leadRoaming.byRank.{rk}: 하루 2~4회(D-075) 밖")
        if v["speedTilesPerSec"] >= T["rules"]["playerSpeedTilesPerSec"]:
            err(f"layout.leadRoaming.byRank.{rk}: 팀장 순회 속도가 플레이어 이상")
        # T-161: 대표님 날 회차 ≤ 평소, 상한은 전역 범위 안(근무 구간 절반 이하)
        cdr = v.get("ceoDayCountRange")
        if cdr and not (1 <= cdr[0] <= cdr[1] <= v["countRange"][1]):
            err(f"layout.leadRoaming.byRank.{rk}.ceoDayCountRange: 1 ≤ 범위 ≤ countRange 상한 위반(T-161)")
        amx = v.get("awayMaxSec")
        if amx is not None and not (LR["awaySecRange"][0] < amx <= LR["awaySecRange"][1]):
            err(f"layout.leadRoaming.byRank.{rk}.awayMaxSec {amx}: awaySecRange 밖(T-161)")
    # T-161: 자리 비움 추정 재료
    if not (0 <= LR.get("sitSec", -1) <= 1.0):
        err("layout.leadRoaming.sitSec 없음 또는 0~1.0초 밖(T-161, GDD v3 §3-1 앉기 0.5초)")
    if not (0 <= LR.get("cornerTellShare", -1) <= 1):
        err("layout.leadRoaming.cornerTellShare 없음 또는 0~1 밖(T-161)")
    # T-165(D-120): 팀 모듈 짧은 목적지(teamShort) — 임원 추정 자리 비움 ∈ [8, awayMaxSec] (경고), V09 편도 6~22(오류: 벗어나면 그날 후보에서 늘 빠짐)
    TS_ = [d for d in LR["destinations"] if d.get("teamShort")]
    if TS_:
        BX_ = LR["byRank"]["executive"]
        for m in LY["modules"]:
            if m.get("group") != "team" or "tl_seat" not in m["spots"]:
                continue
            rows_ = m["rows"]; Hm, Wm = len(rows_), len(rows_[0])
            occ_ = {tuple(m["spots"][k]["tile"]) for k in ("snitch_seat", "accomplice_seat", "player_seat") if k in m["spots"]}
            def okm(x, y):
                if not (0 <= x < Wm and 0 <= y < Hm) or (x, y) in occ_:
                    return False
                c = rows_[y][x]
                return c != "?" and LEG3.get(c, {}).get("walkable") is True
            src = tuple(m["spots"]["tl_seat"]["tile"])
            dist_, prev_ = {src: 0}, {src: None}
            q_ = deque([src])
            while q_:
                cx, cy = q_.popleft()
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nb = (cx + dx, cy + dy)
                    if nb not in dist_ and okm(*nb):
                        dist_[nb] = dist_[(cx, cy)] + 1; prev_[nb] = (cx, cy); q_.append(nb)
            for d in TS_:
                sp_ = next((m["spots"][s_] for s_ in d["spots"] if s_ in m["spots"]), None)
                if not sp_:
                    err(f"layout.modules.{m['id']}: teamShort 목적지 {d['id']} 스팟 없음(팀 모듈마다 필요, D-120)")
                    continue
                t_ = tuple(sp_["tile"])
                for k_, o_ in m["spots"].items():
                    if not k_.startswith("tour_") or k_ in d["spots"]:
                        continue
                    if tuple(o_["tile"]) == t_:
                        err(f"layout.modules.{m['id']}.spots.{d['spots'][0]}: 다른 스팟 {k_}와 같은 칸")
                for k_ in ("tl_greet_spot", "ceo_talk_spot", "hr_inspect_spot", "ceo_greet_spot", "snitch_report_spot", "copier_use", "player_seat", "snitch_seat", "accomplice_seat"):
                    if k_ in m["spots"] and tuple(m["spots"][k_]["tile"]) == t_:
                        err(f"layout.modules.{m['id']}.spots.{d['spots'][0]}: {k_}와 같은 칸(D-120 §4-1)")
                one = dist_.get(t_)
                if one is None or not (6 <= one <= 22):
                    err(f"layout.modules.{m['id']}: teamShort {d['id']} 편도 {one} — V09(편도 6~22) 밖이라 늘 후보에서 빠짐")
                    continue
                # 임원 추정(§3-7 awayOf 근사): 전조 + 왕복 ÷ 속도 + 앉기 + 대기 × 배수 + 뒤돌아보기 + 모퉁이 + 둘러보기
                path_, c_ = [], t_
                while c_:
                    path_.append(c_); c_ = prev_[c_]
                corners_ = sum(1 for i in range(2, len(path_)) if (path_[i][0] - path_[i-1][0], path_[i][1] - path_[i-1][1]) != (path_[i-1][0] - path_[i-2][0], path_[i-1][1] - path_[i-2][1]))
                look_ = 1.7  # 돌아보기 1회 기대 길이(임원 팀장: 전조 0.5 + 유지·페이크 가중 약 1.2)
                base_ = LR["standTell"]["sec"] + 2 * one / BX_["speedTilesPerSec"] + LR["sitSec"]
                base_ += 2 * max(0, one - 1) * LR["walk"]["glanceBackChancePerTile"] * look_ + 2 * corners_ * 0.5 * LR["cornerTellShare"] + d["lookChance"] * look_
                lo_ = round(base_ + d["waitSecRange"][0] * BX_["waitMul"], 1)
                hi_ = round(base_ + d["waitSecRange"][1] * BX_["waitMul"], 1)
                TOUR_SHORT_REPORT.append(f"{m['id']}.{d['id']} 편도 {one} 임원 {lo_}~{hi_}초")
                if lo_ < 8 or hi_ > BX_["awayMaxSec"]:
                    warns.append(f"layout.leadRoaming.{d['id']}@{m['id']}: 임원 추정 자리 비움 {lo_}~{hi_}초가 [8, {BX_['awayMaxSec']}] 밖(D-120 §3: 8 미만 = during_tour 자격 경계, 상한 초과 = 다시 고르기)")
    for tr in LY["complexityByRank"]:
        c0, c1 = tr["complexity"]
        if not (0 <= c0 <= c1 <= 1):
            err(f"layout.complexityByRank.{tr['rankId']}: complexity 범위")
    V12 = next(v for v in LY["validators"]["list"] if v["id"] == "V12_time_budget")
    if V12["ceoDayMaxPredictedSec"] > 81.0 or V12["normalDayMaxPredictedSec"] > 85.0:
        err("layout.validators.V12: 1판 예측 상한이 T-139 여유(95초 최댓값)를 넘음")
if "missions" in T:
    MS = T["missions"]
    ev_ids = {e["id"] for e in T["events"]["events"]}
    pool_ids = {e["id"] for e in MS["missionPool"]["existing"]} | {e["id"] for e in MS["missionPool"]["new"]}
    for e in MS["missionPool"]["existing"]:
        if e["id"] not in ev_ids:
            err(f"missions.existing.{e['id']}: events.json에 없음")
    for e in MS["missionPool"]["new"]:
        if e["id"] in ev_ids:
            err(f"missions.new.{e['id']}: events.json과 id 중복")
        if e["timeLimitSec"] < e["expectedDurationSec"] + 4:
            err(f"missions.new.{e['id']}: timeLimitSec < expectedDurationSec + 4")
    mod_ids = {m["id"] for m in MS["modifiers"]}
    cond_ids = {c["id"] for c in MS["conditions"]}
    for m in MS["modifiers"]:
        c = m.get("condition")
        if c and c["id"] not in cond_ids:
            err(f"missions.modifiers.{m['id']}: 조건 {c['id']} 정의 없음")
        if "chance" in json.dumps(m) or "Prob" in json.dumps(m):
            err(f"missions.modifiers.{m['id']}: 확률 필드 금지(보상은 결정적, D-004)")
        if m.get("rewardMul", 1) <= 0:
            err(f"missions.modifiers.{m['id']}: rewardMul ≤ 0")
        for mid in m.get("missions", []):
            if mid not in pool_ids:
                err(f"missions.modifiers.{m['id']}: 미션 {mid} 없음")
    for d, lst in MS["authoredOverlays"]["days"].items():
        for it in lst:
            for mid in it["modifiers"]:
                if mid not in mod_ids:
                    err(f"missions.authoredOverlays.{d}: 변형 {mid} 없음")
    for rk, w in MS["missionPool"]["poolByRank"].items():
        if rk.startswith("_"):
            continue
        for mid in w:
            if mid not in pool_ids:
                err(f"missions.poolByRank.{rk}: 미션 {mid} 없음")

# T-148) 성별 다양화(REQ-016, D-087·D-088): 변형 키·배치 규칙·등장 비율·시설 대칭·성별 고정 값 금지·문자열
CAST = rules["characters"].get("casting", {})
ROT_IDS = {CAST.get("rotation", {}).get("id")}
GENDERS = {"male", "female"}
cast_slots = []  # (where, actor dict, kind) — kind: boss | npc | bg | buddy
for a in T["bosses"]["bosses"]:
    cast_slots.append((f"bosses.{a['id']}", a, "boss"))
for a in T["npcs"]["npcs"]:
    cast_slots.append((f"npcs.{a['id']}", a, "npc"))
for a in BG:
    cast_slots.append((f"npcs.background.{a['id']}", a, "bg"))
if "buddy" in T["npcs"]:
    cast_slots.append(("npcs.buddy", T["npcs"]["buddy"], "buddy"))
else:
    err("npcs.buddy 없음(옆 팀 동기 남녀 변형, T-148)")
all_variant_sprites = []
for where, a, kind in cast_slots:
    vs = a.get("variants")
    if not isinstance(vs, list) or {v.get("gender") for v in vs} != GENDERS or len(vs) != 2:
        err(f"{where}.variants: 남녀 변형 2개(gender male·female) 필요(T-148)")
        continue
    vids = {v["id"] for v in vs}
    for v in vs:
        if not v.get("spriteKey"):
            err(f"{where}.variants.{v.get('id')}: spriteKey 없음")
        all_variant_sprites.append((where, v.get("spriteKey")))
    c = a.get("casting", {})
    if c.get("mode") == "fixed":
        picks = list(c.get("byInstance", {}).values()) if "byInstance" in c else [c.get("variant")]
        if not picks or any(pk not in vids for pk in picks):
            err(f"{where}.casting: 고정 변형이 variants에 없음")
        if kind == "boss" and "byInstance" in c:
            need_n = max(r_["cast"]["bosses"].get(a["id"], 0) for r_ in T["ranks"]["ranks"])
            if any(str(k_) not in c["byInstance"] for k_ in range(1, need_n + 1)):
                err(f"{where}.casting.byInstance: 인스턴스 1~{need_n} 전부 필요")
    elif c.get("mode") == "rotate":
        if c.get("rule") not in ROT_IDS:
            err(f"{where}.casting.rule '{c.get('rule')}' 이 rules.characters.casting.rotation에 없음")
    else:
        err(f"{where}.casting.mode는 fixed|rotate(T-148)")
sk_seen = {}
for where, sk in all_variant_sprites + [("rules.characters.playerVariants", v.get("spriteKey")) for v in rules["characters"].get("playerVariants", [])]:
    if sk in sk_seen:
        err(f"{where}: 변형 spriteKey '{sk}'가 {sk_seen[sk]}와 중복")
    sk_seen[sk] = where
if os.path.exists(ANIMS):
    miss_v = sorted(sk for sk in sk_seen if not any(f"{sk}/idle_down" == k for k in anim_keys))
    if miss_v:
        warns.append(f"T-148 변형 스프라이트 {len(miss_v)}종이 anims.json에 아직 없음(아트 T-149 대기, 그 전엔 기존 spriteKey로 대체): {', '.join(miss_v[:6])}{' …' if len(miss_v) > 6 else ''}")

# 플레이어 선택(D-088): 남/여 2종, 기본값 없음, 첫 출근 전 필수, 설정에서 변경
PV = rules["characters"].get("playerVariants", [])
PSel = rules["characters"].get("playerSelection", {})
if {v.get("gender") for v in PV} != GENDERS or len(PV) != 2:
    err("rules.characters.playerVariants: 남녀 2종 필요(D-088)")
if PSel.get("defaultVariant", "x") is not None or PSel.get("preselected") is not False or PSel.get("requiredBeforeFirstDay") is not True:
    err("rules.characters.playerSelection: 기본값 없음(null)·미리 선택 없음·첫 출근 전 필수(D-088)")
if PSel.get("changeableIn") != "settings" or PSel.get("appliesFrom") != "next_run" or PSel.get("sameSizeSameEmphasis") is not True:
    err("rules.characters.playerSelection: 설정에서 변경·다음 판부터 적용·같은 크기 버튼 필요")
if set(PSel.get("displayOrder", [])) != {v.get("id") for v in PV}:
    err("rules.characters.playerSelection.displayOrder ≠ playerVariants id")

# 등장 비율: 직급별 출연(상사 수·NPC·배경 동료·동기) 기준 여성 비율. 고정 = 0/1, 회전 = rotateCountsAs(0.5)
BAL = CAST.get("balance", {})
RCA = BAL.get("rotateCountsAs", 0.5)


def f_share(a, inst=1):
    c = a.get("casting", {})
    if c.get("mode") == "rotate":
        return RCA
    pick = c.get("byInstance", {}).get(str(inst)) if "byInstance" in c else c.get("variant")
    g = next((v["gender"] for v in a.get("variants", []) if v["id"] == pick), None)
    return 1.0 if g == "female" else 0.0


boss_by = {a["id"]: a for a in T["bosses"]["bosses"]}
npc_by = {a["id"]: a for a in T["npcs"]["npcs"]}
buddy_ = T["npcs"].get("buddy", {})
tot_w = tot_f = 0.0
share_report = []
for r_ in T["ranks"]["ranks"]:
    sl = []
    for bid, n_ in r_["cast"]["bosses"].items():
        sl += [f_share(boss_by[bid], k_) for k_ in range(1, n_ + 1)]
    sl += [f_share(npc_by[nid]) for nid in r_["cast"]["npcs"]]
    sl += [f_share(b) for b in BG if bg_active(b, r_["id"])]
    d0, d1 = r_["dayRange"]
    if buddy_ and (d1 is None or d1 >= buddy_.get("fromDay", 999)):
        sl.append(f_share(buddy_))
    sh = sum(sl) / len(sl)
    share_report.append(f"{r_['id']} {sh:.2f}")
    lo_, hi_ = BAL.get("femaleSharePerRank", [0.35, 0.65])
    if not (lo_ <= sh <= hi_):
        err(f"ranks.{r_['id']}: 출연 여성 비율 {sh:.2f} 범위 [{lo_}, {hi_}] 밖(T-148)")
    days_ = (d1 - d0 + 1) if d1 is not None else BAL.get("endlessRankDaysForWeight", 30)
    tot_w += days_ * len(sl)
    tot_f += days_ * sum(sl)
ov = tot_f / tot_w if tot_w else 0
lo_, hi_ = BAL.get("femaleShareOverall", [0.45, 0.55])
if not (lo_ <= ov <= hi_):
    err(f"전체 출연 여성 비율 {ov:.2f} 범위 [{lo_}, {hi_}] 밖(T-148)")
for grp, items in (("fixed_bosses", [(a, k_) for a in T["bosses"]["bosses"] if a.get("casting", {}).get("mode") == "fixed"
                                     for k_ in (range(1, 3) if "byInstance" in a["casting"] else [1])]),
                   ("fixed_npcs", [(a, 1) for a in T["npcs"]["npcs"] + [buddy_] if a and a.get("casting", {}).get("mode") == "fixed"])):
    if grp in BAL.get("requireBothGendersIn", []) and {f_share(a, k_) for a, k_ in items} != {0.0, 1.0}:
        err(f"{grp}: 고정 인물이 한 성별로만 채워짐(역할-성별 연결 금지, T-148)")

# T-152) 동료 집합 여성 비율(D-095 A안): 고정 = 0/1, 회전 = 0.5. 동기는 회전(D-090)
CW = BAL.get("coworkerSet")
cw_share = None
if not CW:
    err("rules.characters.casting.balance.coworkerSet 없음(T-152, D-095)")
else:
    cw_sl = []
    for mem in CW.get("members", []):
        if mem == "npcs.background":
            cw_sl += [f_share(b) for b in BG]
        elif mem == "npcs.buddy":
            cw_sl.append(f_share(buddy_))
        elif mem.startswith("npcs.") and mem[5:] in npc_by:
            cw_sl.append(f_share(npc_by[mem[5:]]))
        else:
            err(f"coworkerSet.members: '{mem}' 없음")
    cw_share = sum(cw_sl) / len(cw_sl) if cw_sl else 0
    lo_, hi_ = CW.get("femaleShareRange", [0.3, 0.7])
    if not (lo_ <= cw_share <= hi_):
        err(f"동료 집합 여성 비율 {cw_share:.2f} 범위 [{lo_}, {hi_}] 밖(T-152, D-095)")
# T-152 D-098: 승인된 고정 배정 명부. 명부 밖 새 고정 인물은 여성만
FR_ = BAL.get("fixedRoster", {})
if not FR_.get("approved"):
    err("rules.characters.casting.balance.fixedRoster.approved 없음(D-098)")
else:
    need_g = {"female": "f", "male": "m"}.get(FR_.get("newFixedMustBe"), "f")
    fixed_now = {}
    for where, a, kind in cast_slots:
        c = a.get("casting", {})
        if c.get("mode") != "fixed":
            continue
        if "byInstance" in c:
            for k_, v_ in c["byInstance"].items():
                fixed_now[f"{where}#{k_}"] = v_
        else:
            fixed_now[where] = c.get("variant")
    for key_, v_ in fixed_now.items():
        if key_ in FR_["approved"]:
            if FR_["approved"][key_] != v_:
                err(f"{key_}: 고정 배정 {v_} ≠ 승인 명부 {FR_['approved'][key_]}(D-090·D-098, PM 결정 필요)")
        elif v_ != need_g:
            err(f"{key_}: 명부에 없는 새 고정 인물은 {need_g}만 가능(아니면 rotate, D-098)")
if buddy_.get("casting", {}).get("mode") != "rotate":
    err("npcs.buddy.casting.mode는 rotate(D-090: '수다 상대 = 한 성별' 고정 금지)")
if "fixed_npcs" in BAL.get("requireBothGendersIn", []):
    err("requireBothGendersIn.fixed_npcs는 coworkerSet으로 대체됨(D-095)")
PSA = rules["characters"]["playerSelection"].get("analytics", {})
if PSA.get("sendVariant") is not False or PSA.get("logVariant") is not False:
    err("rules.characters.playerSelection.analytics: player.variant 분석·로그 전송 금지(B-02, D-095)")

# T-157) 회전 해시(relation_block2): 개발 gender.ts fnv1a32와 같은 알고리즘을 직접 계산해 기준값 대조
ROT = CAST.get("rotation", {})
ROT_REPORT = None
RH = ROT.get("hash", {})


def fnv1a32(s_):
    h_ = int(RH.get("offsetBasis", "0x811c9dc5"), 16)
    for b_ in s_.encode("ascii"):
        h_ ^= b_
        h_ = (h_ * int(RH.get("prime", "0x01000193"), 16)) & 0xFFFFFFFF
    return h_


def fmix32(h_):
    # T-183(D-155): murmur3 finalizer. 개발 gender.ts fmix32와 같은 식
    h_ &= 0xFFFFFFFF
    h_ ^= h_ >> 16
    h_ = (h_ * 0x85EBCA6B) & 0xFFFFFFFF
    h_ ^= h_ >> 13
    h_ = (h_ * 0xC2B2AE35) & 0xFFFFFFFF
    h_ ^= h_ >> 16
    return h_


def cast_relation(day_, slot_):
    bd_ = max(1, int(ROT.get("blockDays", 2)))
    blk_, off_ = (day_ - 1) // bd_, (day_ - 1) % bd_
    first_same = fmix32(fnv1a32(ROT["seedFormat"].replace("{block}", str(blk_)).replace("{slot}", slot_))) % 2 == 0
    return "same" if (first_same if off_ % 2 == 0 else not first_same) else "other"


if RH.get("id") != "fnv1a32" or RH.get("offsetBasis") != "0x811c9dc5" or RH.get("prime") != "0x01000193" or RH.get("firstDaySameIf") != "fmix32(hash) % 2 == 0":
    err("rules.characters.casting.rotation.hash: FNV-1a 32비트(0x811c9dc5·0x01000193)·fmix32(hash) % 2 == 0 필요(T-157·T-183 D-155, 개발 gender.ts와 일치)")
elif "{block}" not in ROT.get("seedFormat", "") or "{slot}" not in ROT.get("seedFormat", ""):
    err("rules.characters.casting.rotation.seedFormat에 {block}·{slot} 필요")
else:
    for tv in RH.get("testVectors", []):
        got = fnv1a32(tv["seed"])
        if got != tv["hash"] or (fmix32(got) % 2 == 0) != tv["firstSame"]:
            err(f"rotation.hash.testVectors '{tv['seed']}': 계산 {got} ≠ 기준 {tv['hash']}")
    if len(RH.get("testVectors", [])) < 2:
        err("rotation.hash.testVectors ≥ 2 필요")
    rot_slots = [a["id"] for _w, a, _k in cast_slots if a.get("casting", {}).get("mode") == "rotate"]
    gfc = T["layout"].get("genderFacilities", {})
    rot_slots += [gfc.get("mineSide", {}).get("slot", "restroom_side")]
    lf_ = gfc.get("mineSide", {}).get("lockerFollows", "")
    if lf_.startswith("independent_slot:"):
        rot_slots.append(lf_.split(":", 1)[1])
    cs_ = re.compile(r"^[a-z0-9_]+$")
    for sl_ in rot_slots:
        if not cs_.match(sl_):
            err(f"회전 슬롯 id '{sl_}': 문자 집합 [a-z0-9_] 밖(해시 입력은 ASCII만, T-157)")
            continue
        rel_ = [cast_relation(d_, sl_) for d_ in range(1, 201)]
        worst_ = max(abs(rel_[i_:i_ + 7].count("same") - rel_[i_:i_ + 7].count("other")) for i_ in range(0, 194))
        if worst_ > 1:
            err(f"회전 슬롯 '{sl_}': 7일 창 same/other 차 {worst_} > 1(G10)")
    d_same = [d_ for d_ in range(18, 61) if cast_relation(d_, "director") == "same"]
    ROT_REPORT = f"회전 해시 fnv1a32: 슬롯 {len(rot_slots)}개 7일 창 차 ≤ 1, 본부장 same 날(18~60일) {len(d_same)}일·첫 same {d_same[0] if d_same else '-'}일"

# 시설 대칭(layout.genderFacilities): 모듈 안 두 쪽의 크기·칸 수·문→가운데 복도 거리, 플레이어 기준 표현만
GF = T["layout"].get("genderFacilities")
if GF:
    LEG3 = dict(T["maps"]["maps"][0]["legend"]); LEG3.update(T["layout"]["legendAdd"])
    if GF.get("resolve") != "player_relative":
        err("layout.genderFacilities.resolve != player_relative")
    mods = {m_["id"]: m_ for m_ in T["layout"]["modules"]}
    gf_mods = [m_ for m_ in T["layout"]["modules"] if "genderFacility" in m_]
    types_ = {m_["genderFacility"]["type"] for m_ in gf_mods}
    if not {"restroom", "locker_room"} <= types_:
        err("layout: 성별 화장실·탈의실 모듈 둘 다 필요(T-148)")
    cap_mod = 3
    v15 = next((v for v in GF.get("validators", []) if v["id"] == "V15_facility_symmetry"), None)
    if not v15 or not (1 <= v15.get("maxOneWayDiffTiles", 0) <= 6):
        err("layout.genderFacilities.validators.V15 maxOneWayDiffTiles 1~6 필요")
    for m_ in gf_mods:
        rows_ = m_["rows"]; W_ = len(rows_[0]); H_ = len(rows_)
        sides = m_["genderFacility"]["sides"]
        if set(sides) != {"a", "b"}:
            err(f"layout.modules.{m_['id']}: genderFacility.sides는 a·b")
            continue

        def walk3(x, y):
            return 0 <= x < W_ and 0 <= y < H_ and LEG3.get(rows_[y][x], {}).get("walkable") is True

        def bfs3(src, block):
            dist = {src: 0}; q_ = deque([src])
            while q_:
                c_ = q_.popleft()
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    n_ = (c_[0] + dx, c_[1] + dy)
                    if n_ not in dist and walk3(*n_) and n_ not in block:
                        dist[n_] = dist[c_] + 1; q_.append(n_)
            return dist
        info = {}
        for sd, ref in sides.items():
            sp_ = m_["spots"]
            for f_ in ("stall", "sink", "door"):
                if ref.get(f_) not in sp_:
                    err(f"layout.modules.{m_['id']}.{sd}.{f_}: 스폿 {ref.get(f_)} 없음")
            z_ = next((z for z in m_["zones"] if z["id"] == ref["zone"]), None)
            if not z_:
                err(f"layout.modules.{m_['id']}.{sd}: 구역 {ref['zone']} 없음")
                continue
            x0, y0, zw, zh = z_["rect"]
            room = [(x, y) for y in range(y0, y0 + zh) for x in range(x0, x0 + zw) if walk3(x, y)]
            stalls = [p_ for p_ in room if LEG3[rows_[p_[1]][p_[0]]].get("safeZone")]
            door = tuple(m_["spots"][ref["door"]]["tile"])
            if LEG3.get(rows_[door[1]][door[0]], {}).get("kind") != "door_screened":
                err(f"layout.modules.{m_['id']}.{sd}: 문이 가림막 문(+)이 아님(밖에서 안이 보이면 안 됨)")
            info[sd] = (len(room), len(stalls), door)
        if len(info) == 2:
            if info["a"][0] != info["b"][0] or info["a"][1] != info["b"][1]:
                err(f"layout.modules.{m_['id']}: 두 쪽 크기·칸 수 다름 {info['a'][:2]} vs {info['b'][:2]}")
            # 모듈 위·아래 포트에서 각 쪽 칸까지 거리(다른 쪽 문은 벽) 차이
            for side_ in ("top", "bottom"):
                for px in m_["ports"].get(side_, []):
                    src = (px, 0 if side_ == "top" else H_ - 1)
                    if not walk3(*src):
                        continue
                    ds = []
                    for sd in ("a", "b"):
                        other = info["b" if sd == "a" else "a"][2]
                        dd = bfs3(src, {other})
                        st_ = tuple(m_["spots"][sides[sd]["stall"]]["tile"])
                        ds.append(dd.get(st_))
                    if None in ds:
                        err(f"layout.modules.{m_['id']}: 포트 {side_}{px}에서 한쪽 칸 도달 불가 {ds}")
                    elif abs(ds[0] - ds[1]) > cap_mod:
                        err(f"layout.modules.{m_['id']}: 포트 {side_}{px} 기준 두 쪽 거리 차 {abs(ds[0] - ds[1])} > {cap_mod}")
            # 한쪽 시설 안에서 다른 쪽 시설로 바로 통하면 안 됨(내 쪽 문만 지남)
            a_room = bfs3(tuple(m_["spots"][sides["a"]["stall"]]["tile"]), {info["a"][2], info["b"][2]})
            if tuple(m_["spots"][sides["b"]["stall"]]["tile"]) in a_room:
                err(f"layout.modules.{m_['id']}: 두 시설이 문을 거치지 않고 이어짐")
    rg = GF.get("groupReplace", {})
    for g_old, g_new in rg.items():
        if not any(m_["group"] == g_new for m_ in gf_mods):
            err(f"layout.genderFacilities.groupReplace: {g_new} 모듈 없음")
    # 성별 고정 값 금지: 케이스·시설 규칙·본부장 시설 들름은 mine/other·same/other로만
    i10 = ints.get("INT-10", {}).get("effect", {}).get("facilityStop")
    for where_, blk in (("layout.genderFacilities", GF), ("interrupts.INT-10.effect.facilityStop", i10 or {}),
                        ("missions.genderModifiers", T["missions"].get("genderModifiers", []))):
        for p_, k_, v_ in walk_json(blk):
            if isinstance(v_, str) and re.search(r"\b(male|female)\b|남자|여자|남성|여성", v_) and not k_.startswith("_"):
                err(f"{where_}{p_}: 절대 성별 값 '{v_}'(플레이어 기준 mine/other·same/other만, T-148)")
    if not i10:
        err("interrupts.INT-10.effect.facilityStop 없음(C2·C3)")
    else:
        if boss_by[i10["relationOf"]].get("casting", {}).get("mode") != "rotate":
            err("facilityStop.relationOf는 회전 인물이어야 함(고정 인물 성별이 메카닉에 쓰이면 비대칭)")
        if set(i10.get("target", {})) != {"same", "other"}:
            err("facilityStop.target은 same·other 둘 다 필요")
        if i10.get("seenInsideEffect", {}).get("suspicionOnce", 1) > T["missions"]["modifiers"][[m_["id"] for m_ in T["missions"]["modifiers"]].index("bonus.clean")]["condition"]["args"]["max"]:
            err("facilityStop.seenInsideEffect.suspicionOnce > bonus.clean 기준(벌이 너무 큼)")
    # T-152 S-01: 시설 안 콘은 판정만(그리지 않음), 대신 머리 위 '!' ≥ 0.4초
    if i10:
        ic_ = i10.get("insideCone", {})
        if ic_.get("renderCone") is not False:
            err("facilityStop.insideCone.renderCone은 false(시설 안 시선 콘 그리지 않음, S-01)")
        if i10.get("insideCue", {}).get("minSec", 0) < rules["tell"]["minSec"]:
            err("facilityStop.insideCue.minSec < rules.tell.minSec")
    # T-157) 본부장 들름 조건·세면대 자세, 수리 개구부 시설 보호, 말걸기 문 취소 정지
    if not T["layout"].get("repair", {}).get("protectFacilityTiles"):
        err("layout.repair.protectFacilityTiles는 true(수리 개구부가 시설 칸 위·아래를 열면 시설 관통 지름길, T-157)")
    if i10:
        tg_ = i10.get("trigger", {})
        rm_g = next((m_ for m_ in gf_mods if m_["genderFacility"]["type"] == "restroom"), None)
        if tg_.get("mode") != "enter_node_tile" or not tg_.get("nodes"):
            err("facilityStop.trigger: mode enter_node_tile + nodes 필요(T-157)")
        elif rm_g and any(n_ not in rm_g.get("routeNodes", {}) for n_ in tg_["nodes"]):
            err(f"facilityStop.trigger.nodes {tg_['nodes']}가 {rm_g['id']}.routeNodes에 없음")
        sg_ = i10.get("scheduleGuard", {})
        if sg_.get("enabled") is not True or not (0 <= sg_.get("marginSec", -1) <= 15) or sg_.get("onConflict") != "keep_original":
            # T-165(BUG-021): 상한 5 → 15. 여유는 길목 앞 정지·둘러보기·인사 hold를 흡수하는 값(12). 15 넘으면 INT-10이 근무 앞쪽에 몰림
            err("facilityStop.scheduleGuard: enabled true·marginSec 0~15·onConflict keep_original 필요(T-157·T-165)")
        if i10.get("insideFacing") == "toward_door" and rm_g:
            DV = {"right": (1, 0), "left": (-1, 0), "down": (0, 1), "up": (0, -1)}
            for sd, ref in rm_g["genderFacility"]["sides"].items():
                sk_ = rm_g["spots"][ref["sink"]]; dr_ = rm_g["spots"][ref["door"]]["tile"]
                v_ = DV.get(sk_.get("facing"))
                dx_, dy_ = dr_[0] - sk_["tile"][0], dr_[1] - sk_["tile"][1]
                if not v_ or v_[0] * dx_ + v_[1] * dy_ <= 0:
                    err(f"layout.modules.{rm_g['id']}.spots.{ref['sink']}: facing이 문 쪽이 아님(facilityStop.insideFacing toward_door)")
                st_ = rm_g["spots"][ref["stall"]]["tile"]
                if v_ and v_[0] * (st_[0] - sk_["tile"][0]) + v_[1] * (st_[1] - sk_["tile"][1]) > 0:
                    err(f"layout.modules.{rm_g['id']}.{sd}: 세면대 자세가 칸 S 쪽을 봄(칸 안 안전 원칙)")
    hold_ = GF.get("access", {}).get("talkCancelNpcHold", {})
    if hold_.get("mode") != "remaining_tell" or hold_.get("minSec", 0) < rules["tell"]["minSec"]:
        err("genderFacilities.access.talkCancelNpcHold: mode remaining_tell, minSec ≥ rules.tell.minSec(T-157)")
    # T-152 S-02·S-03·S-05
    W_ = T["layout"]["legendAdd"].get("W", {})
    if W_.get("steamIcon") is not False or W_.get("drawOccupantInside") is not False or W_.get("occupiedDisplay") != "closed_door_in_use":
        err("layout.legendAdd.W: 샤워 칸은 닫힌 문 + '사용 중'만(김 아이콘·인물 금지, S-02)")
    AR_ = GF.get("artRules", {})
    if AR_.get("bothSidesIdentical") is not True or not {"urinal", "toilet", "use_pose", "steam"} <= set(AR_.get("insideForbidden", [])):
        err("layout.genderFacilities.artRules: 두 쪽 같은 그림·소변기·변기·사용 포즈·김 금지 필요(S-03)")
    if GF.get("access", {}).get("talkCancelNpcApproachDoor") is not False:
        err("layout.genderFacilities.access.talkCancelNpcApproachDoor는 false(S-05)")
    if len(GF.get("cases", [])) < 5:
        err("layout.genderFacilities.cases ≥ 5 필요(T-148)")
    acc_ = GF.get("access", {})
    if acc_.get("fixedActorsEnter") != "never" or acc_.get("playerEnters") != "mine_only" or acc_.get("inspectionsInside") != "never":
        err("layout.genderFacilities.access: 고정 인물 출입 never·플레이어 mine_only·시설 안 점검 never 필요")
    for e_ in T["missions"]["missionPool"]["existing"]:
        if e_["id"] == "restroom" and e_.get("targetFacility") != "restroom.mine":
            err("missions.existing.restroom.targetFacility != restroom.mine (T-148)")
    for gm in T["missions"].get("genderModifiers", []):
        if "chance" in json.dumps(gm) or "Prob" in json.dumps(gm):
            err(f"missions.genderModifiers.{gm['id']}: 확률 필드 금지(D-004)")
        tf = gm.get("closes") or gm.get("targetFacility")
        if tf and not tf.endswith(".mine"):
            err(f"missions.genderModifiers.{gm['id']}: 대상은 내 쪽(.mine)만")
        if gm.get("params", {}).get("otherSideAllowed", False):
            err(f"missions.genderModifiers.{gm['id']}: 다른 쪽 시설 이용 금지")

# 문자열: 성별 호칭·고정관념 단어(대사는 '○○ 씨'·직함, 성별 무관 문장)
GENDER_WORDS = re.compile(r"누나|오빠|언니|형님|아저씨|아줌마|아주머니|아가씨|총각|그녀|여직원|남직원|여사원|남사원|미녀|미남|여자가|남자가|여자는|남자는|여자라서|남자라서|여자답|남자답|김여사")
ALLOW_GENDER_KEYS = {"charsel.option.m", "charsel.option.f"}
for p_, k_, v_ in walk_json(T["strings.ko"]["strings"]):
    for txt in (v_ if isinstance(v_, list) else [v_]):
        if isinstance(txt, str) and GENDER_WORDS.search(txt) and p_.lstrip(".").split("[")[0] not in ALLOW_GENDER_KEYS:
            err(f"strings{p_}: 성별 호칭·고정관념 단어 '{GENDER_WORDS.search(txt).group(0)}'(T-148 §4)")
for _t in T.values():
    for k_, v_ in _t.get("stringsKo", {}).items():
        if isinstance(v_, str) and GENDER_WORDS.search(v_):
            err(f"stringsKo.{k_}: 성별 호칭·고정관념 단어 '{GENDER_WORDS.search(v_).group(0)}'")
# T-152 S-04: '몰래'류 + 시설 단어 금지 조합(한 문자열, 시설 미션 칩 = 미션 이름 + 변형 라벨)
CR_ = T["strings.ko"].get("copyRules", {})
FC_ = CR_.get("facilityCombo")
all_str = {}
for p_, k_, v_ in walk_json(T["strings.ko"]["strings"]):
    for txt in (v_ if isinstance(v_, list) else [v_]):
        if isinstance(txt, str):
            all_str.setdefault(p_.lstrip(".").split("[")[0], []).append(txt)
for _t in T.values():
    for k_, v_ in _t.get("stringsKo", {}).items():
        if isinstance(v_, str):
            all_str.setdefault(k_, []).append(v_)
if not FC_:
    err("strings.ko.copyRules.facilityCombo 없음(T-152)")
else:
    sneaky_ = re.compile("|".join(map(re.escape, FC_["sneakyWords"])))
    fac_ = re.compile("|".join(map(re.escape, FC_["facilityWords"])))

    def bad_combo(t):
        t2 = t.replace("몰래퇴근", "")  # 게임명 자체는 조합 판정에서 뺌(시설 문장에 쓰지 않는 건 검토로)
        return bool(sneaky_.search(t2) and fac_.search(t2))
    for k_, txts in all_str.items():
        if k_ in FC_.get("allowKeys", []):
            continue
        for txt in txts:
            if bad_combo(txt):
                err(f"strings.{k_}: '몰래'류 + 시설 단어 조합 금지 '{txt}'(T-152 S-04)")
    first_ = lambda k: (all_str.get(k) or [""])[0]
    mp_ = T["missions"]
    ev_by_ = {e["id"]: e for e in T["events"]["events"]}
    fac_missions = [e_ for e_ in mp_["missionPool"]["existing"] if e_.get("targetFacility")]
    for e_ in fac_missions:
        ev_ = ev_by_.get(e_["id"], {})
        nm = first_(ev_.get("nameKey", ""))
        tags_ = set(e_.get("tags", []))
        for md in mp_["modifiers"] + mp_.get("genderModifiers", []):
            if md.get("missions") and e_["id"] not in md["missions"]:
                continue
            at_ = md.get("appliesToTags")
            if at_ and "any" not in at_ and not (set(at_) & tags_):
                continue
            lk = md.get("facilityLabelKey") or md.get("labelKey")
            chip = f"{nm} · {first_(lk)}"
            if bad_combo(chip):
                err(f"시설 미션 칩 '{chip}'({e_['id']} + {md['id']}): '몰래'류 + 시설 조합. facilityLabelKey 필요(T-152 S-04)")
    for md in mp_["modifiers"]:
        if md.get("facilityLabelKey") and md["facilityLabelKey"] not in all_str:
            err(f"missions.modifiers.{md['id']}.facilityLabelKey '{md['facilityLabelKey']}' 문자열 없음")
# T-152 D-099: 시설 장면 문구에 {name} 금지(키 접두사 또는 시설 단어 포함)
FL_ = CR_.get("facilityLines")
if not FL_:
    err("strings.ko.copyRules.facilityLines 없음(D-099)")
else:
    fac_w = re.compile("|".join(map(re.escape, (FC_ or {}).get("facilityWords", ["화장실"]))))
    for k_, txts in all_str.items():
        is_fac_key = any(k_.startswith(px) for px in FL_["keyPrefixes"])
        for txt in txts:
            if (is_fac_key or fac_w.search(txt)) and any(ph in txt for ph in FL_["forbidPlaceholders"]):
                err(f"strings.{k_}: 시설 장면 문구에 {{name}} 금지 '{txt}'(D-099)")
# T-152 D-100: 시설 미션이 아닌 미션의 변형은 시설 칸·탈의실을 목적지로 쓰지 않음
FAC_SPOT = re.compile(r"restroom|locker|shower")
fac_ids = {e_["id"] for e_ in T["missions"]["missionPool"]["existing"] if e_.get("targetFacility")}
for md in T["missions"]["modifiers"]:
    if md.get("spot") and FAC_SPOT.search(md["spot"]) and not set(md.get("missions", [])) <= fac_ids:
        err(f"missions.modifiers.{md['id']}: 시설 밖 미션의 목적지가 시설 '{md['spot']}'(D-100)")
for t_ in T["missions"]["modifierTemplates"]:
    for mid_, sp_ in (t_.get("appliesTo") or {}).items():
        if isinstance(sp_, str) and FAC_SPOT.search(sp_) and mid_ not in fac_ids:
            err(f"missions.modifierTemplates.{t_['type']}.appliesTo.{mid_}: 시설 목적지 금지(D-100)")
# T-152 공유 카드: 성별 변수·성별 라벨 금지, 화장실 미션 트리거 금지
SC_ = CR_.get("shareCard")
if not SC_:
    err("strings.ko.copyRules.shareCard 없음(T-152)")
else:
    for k_, txts in all_str.items():
        if k_.startswith("share."):
            for txt in txts:
                if any(fv in txt for fv in SC_["forbiddenVars"]):
                    err(f"strings.{k_}: 공유 카드에 성별 변수 금지(M-03)")
    for eid in SC_.get("excludeEventIds", []):
        sc_ev = next((e for e in T["events"]["events"] if e["id"] == eid), {}).get("shareCard", {})
        if sc_ev.get("trigger") is not False or sc_ev.get("eventVarAllowed") is not False:
            err(f"events.{eid}.shareCard: trigger·eventVarAllowed false 필요(T-152)")
# ── T-171 방향 패드(design/control-dpad.md, data-schema.md §12-6) ──
INP_ = rules.get("input", {})
if INP_.get("inputScheme") not in ("tap_to_move", "dpad"):
    err("rules.input.inputScheme: 'tap_to_move' | 'dpad' 필요(T-171)")
if INP_.get("inputScheme") == "dpad":
    DP_ = INP_.get("dpad", {})
    AC_ = INP_.get("action", {})
    CH_ = INP_.get("chips", {})
    for f_ in ("deadZonePx", "axisHysteresisDeg", "releaseSnapMaxSec", "freezeStartHoldSec", "heldResumeAfterTalkSec"):
        if not isinstance(DP_.get(f_), (int, float)):
            err(f"rules.input.dpad.{f_}: 숫자 필요(T-171)")
    if DP_.get("directions") != 4:
        err("rules.input.dpad.directions: 4 고정(코어 4방향, T-171)")
    if DP_.get("releaseSnapMaxSec", 1) > rules["suspicion"]["disguiseSettleSec"] + 1e-9:
        err("rules.input.dpad.releaseSnapMaxSec > suspicion.disguiseSettleSec(칸 중심 붙기는 안착 시간 안, T-171)")
    if DP_.get("firstTileCommit") and 1.0 / rules["playerSpeedTilesPerSec"] >= MIN_TELL:
        err(f"첫 칸 보장 1칸 이동 {1.0 / rules['playerSpeedTilesPerSec']:.2f}초 ≥ 전조 최소 {MIN_TELL}초(T-171 §3-3)")
    if DP_.get("freezeStartHoldSec", 0) < 0.2:
        err("rules.input.dpad.freezeStartHoldSec < 0.2(스치는 터치와 구분, T-171 §3-4)")
    if abs(DP_.get("heldResumeAfterTalkSec", 0) - rules["movement"].get("postTalkHoldSec", 0.5)) > 1e-9:
        err("rules.input.dpad.heldResumeAfterTalkSec != movement.postTalkHoldSec(T-171 §3-1)")
    if CH_.get("guideTrailTiles", 0) < 1:
        err("rules.input.chips.guideTrailTiles < 1(T-171)")
    bad_ctx = set(AC_.get("playfieldTapCountsIn", [])) - {"qte", "talk", "activity", "gate", "pack"}
    if bad_ctx:
        err(f"rules.input.action.playfieldTapCountsIn: 모르는 상황 {sorted(bad_ctx)}(T-171)")
    for ev_ in T["events"]["events"] + T["missions"]["missionPool"]["new"]:
        if ev_.get("id") == "leave":
            continue
        if ev_.get("startBy") not in ("action", "auto_on_stop"):
            err(f"{ev_.get('id')}.startBy: 'action' | 'auto_on_stop' 필요(T-171)")
        elif ev_["startBy"] == "auto_on_stop" and ev_.get("mechanic") != "trip_safe_zone":
            err(f"{ev_.get('id')}.startBy auto_on_stop: 안전 구역 미션만(멈춤 = 안전 반사가 수상한 행동을 시작하면 안 됨, §4-1 ④)")
LR_ = T["layout"].get("leadRoaming", {})
if LR_.get("returnTell", {}).get("sec", MIN_TELL) < MIN_TELL:
    err(f"layout.leadRoaming.returnTell.sec < 전조 최소 {MIN_TELL}(T-171, BUG-018)")
V09_ = next((v for v in T["layout"]["validators"]["list"] if v["id"] == "V09_lead_watch"), {})
tw_ = V09_.get("tourOneWayTiles")
if tw_ is not None and not (isinstance(tw_, list) and len(tw_) == 2 and 1 <= tw_[0] <= tw_[1]):
    err("layout.validators.V09_lead_watch.tourOneWayTiles: [하한, 상한] 필요(T-171)")
gh_ = next(b for b in T["bosses"]["bosses"] if b["id"] == "team_lead").get("hierarchy", {}).get("greetHoldMaxSec")
if gh_ is not None and not (0 < gh_ <= 5):
    err("bosses.team_lead.hierarchy.greetHoldMaxSec: 0~5초 밖(D-124 = 3초)")
CR_T171 = T["strings.ko"].get("copyRules", {})
AL_ = CR_T171.get("actionLabels", {})
for k_, v_ in S.items():
    if k_.startswith(AL_.get("keyPrefix", "action.")) and isinstance(v_, str) and len(v_) > AL_.get("maxChars", 3):
        err(f"strings.{k_}: 행동 버튼 라벨 '{v_}' {len(v_)}자 > {AL_.get('maxChars', 3)}자(T-171)")
DEP_ = set(CR_T171.get("deprecatedKeys", {}).get("keys", []))
for k_ in DEP_:
    if k_ not in S:
        err(f"copyRules.deprecatedKeys.{k_}: strings에 없음(v3 정리 전까지 남겨 둠)")
for d_ in T["days"]["authoredDays"]:
    for tid_ in d_.get("tutorialIds", []):
        if f"tutorial.{tid_}" in DEP_:
            err(f"days[{d_['day']}].tutorialIds: 폐지 키 {tid_}(T-171)")
for p_, k_, v_ in walk_json({n_: t_ for n_, t_ in T.items() if n_ != "strings.ko"}):
    if k_ == "hintKey" and v_ in DEP_:
        err(f"{p_}: 폐지 키 {v_}(T-171)")
# ── T-177 v4 기능(design/features-v4.md, data-schema.md §13): 스테이지·아이템·광고 상한·랭킹·회사 이름·동료 ──
V4_REPORT = []
# (1) 스테이지 총수 = ranks.dayRange (D-146 Q1)
ST_ = T["days"].get("stages")
RK_ = sorted(T["ranks"]["ranks"], key=lambda r: r["order"])
if not ST_:
    err("days.stages 없음(T-177)")
else:
    finite_ = [r["dayRange"][1] for r in RK_ if r["dayRange"][1] is not None]
    open_ = [r for r in RK_ if r["dayRange"][1] is None]
    if ST_.get("careerTotalDays") != max(finite_):
        err(f"days.stages.careerTotalDays {ST_.get('careerTotalDays')} != max(ranks.dayRange 끝) {max(finite_)}(D-146 Q1)")
    if len(open_) != 1 or ST_.get("endlessFromDay") != open_[0]["dayRange"][0]:
        err("days.stages.endlessFromDay != 끝이 null인 직급(엔드리스)의 시작일, 또는 엔드리스 직급이 1개가 아님")
    for a_, b_ in zip(RK_, RK_[1:]):
        if a_["dayRange"][1] is None or a_["dayRange"][1] + 1 != b_["dayRange"][0]:
            err(f"ranks.dayRange: {a_['id']}→{b_['id']} 구간이 이어지지 않음(스테이지 번호가 끊김)")
    if RK_[0]["dayRange"][0] != 1:
        err("ranks.dayRange: 첫 직급이 1일차에서 시작하지 않음")
    if ST_.get("successMinStars") != rules["stars"]["leaveSuccess"]:
        err("days.stages.successMinStars != rules.stars.leaveSuccess(출근부 '성공' = 밸런스 성공 정의 ★2)")
    if not (ST_.get("regressionMaxDay", 0) >= 400 and ST_["regressionMaxDay"] > ST_.get("careerTotalDays", 0)):
        err("days.stages.regressionMaxDay < 400(D-146 엔드리스 회귀 400일)")
    if not (1 <= ST_.get("selectUnlockAfterDay", 0) < ST_.get("careerTotalDays", 1)):
        err("days.stages.selectUnlockAfterDay 범위 밖")
    V4_REPORT.append(f"스테이지 {ST_.get('careerTotalDays')}일 + 엔드리스 {ST_.get('endlessFromDay')}일~ (ranks 계산 {max(finite_)})")

# (2) 아이템 배율·한도 (D-141·D-144·D-145·D-146 Q3)
IT_ = T.get("items")
NO_RANDOM = re.compile(r"(chance|prob|random|weight|gacha)", re.I)
if not IT_:
    err("items.json 없음(T-177)")
else:
    by_ = {i["id"]: i for i in IT_.get("items", [])}
    if set(by_) != {"mission_boost", "move_boost", "cloak"}:
        err(f"items.items: 3종(mission_boost·move_boost·cloak)이어야 함, 지금 {sorted(by_)}")
    for p_, k_, v_ in walk_json(IT_):
        if NO_RANDOM.search(k_):
            err(f"items{p_}: 확률·무작위 필드 금지(D-004, 고정 원칙)")
    lim_ = IT_.get("limits", {})
    mb_ = by_.get("mission_boost", {}).get("effect", {})
    if mb_.get("type") != "mission_progress_mul" or not (1.3 <= mb_.get("mul", 0) <= 1.75):
        err(f"items.mission_boost.effect.mul {mb_.get('mul')}: 1.3~1.75 밖(×1.3은 체감 약함, ×2는 미션이 무의미, features-v4 §4-3)")
    mv_ = by_.get("move_boost", {}).get("effect", {})
    if mv_.get("type") != "player_speed_mul" or not (1.1 <= mv_.get("mul", 0) <= 1.3):
        err(f"items.move_boost.effect.mul {mv_.get('mul')}: 1.1~1.3 밖(×1.5는 콘을 뚫는 아이템, features-v4 §4-4)")
    else:
        sp_ = rules["playerSpeedTilesPerSec"] * mv_["mul"]
        if 1.0 / sp_ >= MIN_TELL:
            err(f"아이템 속도 {sp_:.2f}칸/초: 1칸 {1.0 / sp_:.2f}초 ≥ 전조 최소 {MIN_TELL}")
        if abs(mv_.get("animSpeedMul", mv_["mul"]) - mv_["mul"]) > 1e-9:
            err("items.move_boost.effect.animSpeedMul != mul(보이는 걸음 = 실제 속도)")
        lead_tiles = (sp_ + 2.6) * (MIN_TELL + rules.get("input", {}).get("inputGraceSec", 0.12))
        V4_REPORT.append(f"운동화 {sp_:.2f}칸/초 → 화면 밖 화살표 필요 선행 거리 {lead_tiles:.1f}칸(접근 최악 +2.6칸/초, I-7)")
    ck_ = by_.get("cloak", {}).get("effect", {})
    if ck_.get("type") != "suppress_talk" or not (8 <= ck_.get("durationSec", 0) <= 20):
        err(f"items.cloak.effect.durationSec {ck_.get('durationSec')}: 8~20초 밖")
    if ck_.get("gazeMultiplier") != 1.0:
        err("items.cloak.effect.gazeMultiplier != 1.0(D-146 Q3 A: 말걸기만 0, 시선·의심 그대로)")
    if ck_.get("endBlinkHz", 99) > 3:
        err("items.cloak.effect.endBlinkHz > 3Hz(visualCues 깜빡임 상한)")
    if ck_.get("endWarnSec", 0) < MIN_TELL:
        err(f"items.cloak.effect.endWarnSec < 전조 최소 {MIN_TELL}(끝남 예고)")
    if ck_.get("returnIfUnused") is not True or by_.get("cloak", {}).get("use") != "equip_prep_activate_in_play":
        err("items.cloak: 판 중 버튼(equip_prep_activate_in_play)·미사용 반환 필요(D-144·D-146 Q4)")
    for iid_ in ("mission_boost", "move_boost"):
        if by_.get(iid_, {}).get("use") != "equip_prep_consume_on_start":
            err(f"items.{iid_}.use: 판 전 장착(equip_prep_consume_on_start) 필요(D-146 Q4 A, 플레이 중 결제·광고 0 D-023)")
    if lim_.get("perGamePerType") != 1:
        err("items.limits.perGamePerType != 1(D-144: 판당 종류별 1개 유지)")
    if lim_.get("dailyUseCap", "x") is not None:
        err("items.limits.dailyUseCap: null이어야 함(D-144 오너 결정, 하루 사용 한도 없음)")
    if not (1 <= lim_.get("inventoryMaxPerType", 0) <= 99):
        err("items.limits.inventoryMaxPerType 1~99 밖(유실 피해 상한, D-142)")
    if lim_.get("unlockDay") != T["ranks"]["ranks"][1]["dayRange"][0] or lim_.get("starterGiftOnce", {}).get("day") != lim_.get("unlockDay"):
        err("items.limits.unlockDay·starterGiftOnce.day != 사원 첫날(D-146 Q12)")
    for pr_ in IT_.get("iap", {}).get("products", []):
        g_ = pr_.get("grants", {})
        if pr_.get("type") != "consumable" or not g_ or set(g_) - set(by_) or any((not isinstance(n_, int)) or n_ <= 0 for n_ in g_.values()):
            err(f"items.iap.{pr_.get('sku')}: 소모성·고정 수량·알려진 아이템만")
        if len(g_) != 1:
            err(f"items.iap.{pr_.get('sku')}: 종류별 낱개 상품이어야 함(D-145)")
        if max(g_.values() or [0]) > lim_.get("inventoryMaxPerType", 0):
            err(f"items.iap.{pr_.get('sku')}: 한 번 구매량 > 보유 상한")
    if IT_.get("iap", {}).get("enabledUntilBusinessApproved") is not False:
        err("items.iap.enabledUntilBusinessApproved: false 필요(D-028)")
    V4_REPORT.append(f"아이템 기능 {'켜짐' if IT_.get('enabled') else '꺼짐'} · 이어폰 ×{mb_.get('mul')} · 운동화 ×{mv_.get('mul')} · 망토 {ck_.get('durationSec')}초")

# (3) 미션 itemBoost: 진행 수치만, 판정 창 금지
JUDGE_FIELDS = {"targetBand", "perfectWindowSec", "pickupWindowSec", "pickupTellSec", "checkoutHoldSec", "minIntervalSec", "maxPressSec", "overflowAt", "insideBonusMaxSec"}
BOOST_OPS = {"mul", "div", "ceilDiv"}
for ev_ in T["events"]["events"] + T["missions"]["missionPool"]["new"]:
    ib_ = ev_.get("itemBoost")
    if ev_.get("id") == "leave" or ev_.get("isFinale"):
        if ib_:
            err(f"{ev_['id']}.itemBoost: 퇴근(피날레)에는 적용 금지(features-v4 §4-3)")
        continue
    if not ib_:
        warns.append(f"{ev_.get('id')}.itemBoost 없음: 초집중 이어폰 효과 0(새 미션이면 의도 확인)")
        continue
    prm_ = ev_.get("params", {})
    for b_ in ib_:
        pn_ = b_.get("param")
        if pn_ in JUDGE_FIELDS:
            err(f"{ev_['id']}.itemBoost.{pn_}: 판정 창 필드는 바꾸지 않음(features-v4 §4-3)")
        elif not isinstance(prm_.get(pn_), (int, float)) or isinstance(prm_.get(pn_), bool):
            err(f"{ev_['id']}.itemBoost.{pn_}: params에 숫자 필드 없음")
        if b_.get("op") not in BOOST_OPS:
            err(f"{ev_['id']}.itemBoost.op '{b_.get('op')}': mul|div|ceilDiv")
        if b_.get("belowBandOnly") and "targetBand" not in prm_:
            err(f"{ev_['id']}.itemBoost.belowBandOnly: targetBand 없는 미션")

# (4) 광고 상한 (D-031·D-138·D-141·D-145)
ADS_ = T["ads"]
RW_ = ADS_["rewarded"]
pl_ = {p["id"]: p for p in RW_["placements"]}
if RW_.get("maxPerDay", 99) > 12:
    err(f"ads.rewarded.maxPerDay {RW_.get('maxPerDay')} > 12(D-031, 바꾸려면 오너 승인)")
if ADS_["interstitial"].get("maxPerDay", 99) > 5:
    err(f"ads.interstitial.maxPerDay > 5(D-031)")
for id_, p_ in pl_.items():
    if p_.get("maxPerDay", 0) > RW_["maxPerDay"]:
        err(f"ads.{id_}.maxPerDay > 보상형 전체 상한 {RW_['maxPerDay']}")
for id_ in ("item_grant", "night_snack"):
    if id_ not in pl_:
        err(f"ads.rewarded.placements.{id_} 없음(T-177)")
    elif pl_[id_].get("buttonOnlyNoPopup") is not True or pl_[id_].get("onAdUnavailable") != "hide_button" or pl_[id_].get("effect") != "grant_chosen_item_1":
        err(f"ads.{id_}: 버튼만(팝업 금지)·미지원 시 숨김·고른 아이템 1개(D-050 ⑥·D-141)")
if "item_grant" in pl_ and IT_:
    ig_ = pl_["item_grant"]
    per_ = IT_["limits"].get("adGrantPerTypePerDay")
    if ig_.get("screen") != "prep":
        err("ads.item_grant.screen: 출근 준비 화면에서만(D-141)")
    if ig_.get("perTypePerDay") != per_ or ig_.get("maxPerDay") != per_ * len(IT_["items"]):
        err(f"ads.item_grant: perTypePerDay == items.limits.adGrantPerTypePerDay({per_}), maxPerDay == 종류별 × {len(IT_['items'])}(D-141)")
if "night_snack" in pl_:
    ns_ = pl_["night_snack"]
    if ns_.get("maxPerDay") != 1 or "salary_double" not in ns_.get("hidesPlacements", []):
        err("ads.night_snack: 하루 1회·같은 화면 월급 2배 숨김(D-141·D-146 Q8)")
item_ads_ = sum(pl_.get(i, {}).get("maxPerDay", 0) for i in ("item_grant", "night_snack", "continue"))
if item_ads_ > RW_["maxPerDay"] - 1:
    err(f"아이템 광고 + 이어하기 상한 합 {item_ads_} > 보상형 전체 {RW_['maxPerDay']} − 1(대표님 패스 최소 1회 자리 보장, D-031)")
RA_ = ADS_["iap"]["remove_ads"]
if not {"interstitial", "continue_ad"} <= set(RA_.get("removes", [])):
    err("ads.iap.remove_ads.removes: interstitial·continue_ad(D-138)")
krp_ = RA_.get("keepsRewardedPlacements", [])
if set(krp_) - set(pl_) or "continue" in krp_ or set(pl_) - set(krp_) - {"continue"}:
    err(f"ads.iap.remove_ads.keepsRewardedPlacements {krp_}: continue를 뺀 모든 보상형 자리와 같아야 함(D-138)")
if RA_.get("priceKrw") != 2900:
    err("ads.iap.remove_ads.priceKrw != 2900(D-145 오너 결정)")
if pl_.get("continue", {}).get("freeWhenEntitled") != "remove_ads":
    err("ads.continue.freeWhenEntitled: remove_ads(D-138 바로 이어하기)")
V4_REPORT.append("보상형 자리 상한: " + ", ".join(f"{i} {p.get('maxPerDay')}" for i, p in pl_.items()) + f" / 전체 {RW_['maxPerDay']} · 아이템 광고 + 이어하기 {item_ads_}")

# (5) 랭킹 기준 (D-140·D-146 Q2·Q11)
LB_ = rules.get("leaderboard")
if not LB_:
    err("rules.leaderboard 없음(T-177)")
else:
    if LB_.get("excludeContinued") is not False:
        err("rules.leaderboard.excludeContinued: false(D-140, 이어하기 판도 랭킹 포함)")
    if LB_.get("includeItemGames") is not True or LB_.get("includeHelperGames") is not True:
        err("rules.leaderboard: 아이템·동료 판 포함(D-135·D-146 Q11)")
    if LB_.get("metric") != "career_best_slack_sum" or LB_.get("submitOnlyWhenIncreased") is not True:
        err("rules.leaderboard: 커리어 점수(날짜별 최고 합)·올랐을 때만 제출(D-146 Q2)")
    nt_ = S.get(LB_.get("noticeKey", ""), "")
    for w_ in ("아이템", "이어하기") + (("동료",) if rules.get("helper") else ()):
        if w_ not in nt_:
            err(f"rules.leaderboard.noticeKey 문구에 '{w_}' 없음(D-140 고지, 동료 판 포함 D-146 Q11·D-148)")
SUP_ = T["strings.ko"].get("copyRules", {}).get("supersededKeys", {})
for old_ in ("ad.continue_leaderboard_note", "result.leaderboard_skipped_continue"):
    if old_ in S and old_ not in SUP_.get("keys", {}):
        err(f"copyRules.supersededKeys에 {old_} 없음(D-140과 정반대 문구, T-180)")
for old_, new_ in SUP_.get("keys", {}).items():
    if old_ not in S or (new_ is not None and new_ not in S):
        err(f"copyRules.supersededKeys: {old_} → {new_} 키 없음")
NO_RANK_TXT = re.compile(r"랭킹(에는|에)\s*(안|올라가지 않|올라가지 않아|못)")
for k_, v_ in S.items():
    if k_ in SUP_.get("keys", {}):
        continue
    for txt in (v_ if isinstance(v_, list) else [v_]):
        if isinstance(txt, str) and NO_RANK_TXT.search(txt):
            err(f"strings.{k_}: '랭킹에 안 올라감' 문구 폐지(D-140) '{txt}'")

# (6) 이름 변수 뒤 조사·회사 이름 규칙 (D-136, features-v4 §3-4)
CN_ = rules.get("companyName", {})
VP_ = T["strings.ko"].get("copyRules", {}).get("variableParticles", {})
allowed_p = sorted(VP_.get("allowed", CN_.get("allowedParticlesAfter", [])), key=len, reverse=True)
var_re = re.compile("(" + "|".join(map(re.escape, VP_.get("vars", ["{company}"]))) + r")['’]?([가-힣]+)")
fac_w2 = re.compile("|".join(map(re.escape, T["strings.ko"]["copyRules"]["facilityCombo"]["facilityWords"])))
FLP_ = T["strings.ko"]["copyRules"]["facilityLines"]["keyPrefixes"]
for k_, v_ in S.items():
    for txt in (v_ if isinstance(v_, list) else [v_]):
        if not isinstance(txt, str):
            continue
        for m_ in var_re.finditer(txt):
            if not any(m_.group(2).startswith(p) for p in allowed_p):
                err(f"strings.{k_}: {m_.group(1)} 뒤 '{m_.group(2)}' — 받침 무관 조사({'·'.join(allowed_p)})만(features-v4 §3-4)")
        if "{company}" in txt and (any(k_.startswith(px) for px in FLP_) or fac_w2.search(txt)):
            err(f"strings.{k_}: 시설 문구에 {{company}} 금지(D-136·D-099 취지)")


def font_ok(txt):
    try:
        txt.encode("euc-kr")  # KS X 1001 완성형 + ASCII = 비트맵 글꼴 서브셋
        return True
    except UnicodeEncodeError:
        return False


if CN_:
    if (CN_.get("minLen"), CN_.get("maxLen")) != (1, 8):
        err("rules.companyName: 길이 1~8자(간판 폭 96px, features-v4 §3-1)")
    for key_ in [CN_.get("defaultKey")] + CN_.get("suggestKeys", []):
        nm_ = S.get(key_, "")
        if not (1 <= len(nm_) <= CN_.get("maxLen", 8)) or not font_ok(nm_) or not re.fullmatch(r"[가-힣A-Za-z0-9 ]+", nm_):
            err(f"strings.{key_} '{nm_}': 회사 이름 규칙(길이·글자) 위반")
    if not {"share", "leaderboard", "eventLog", "invite_link"} <= set(CN_.get("neverExport", [])):
        err("rules.companyName.neverExport: share·leaderboard·eventLog·invite_link(D-136·D-143)")

# (7) 동료(도우미) — 링크 숫자 코드·등장 조건·프리셋 별명 (D-143·D-146 Q11)
HP_ = rules.get("helper")
if not HP_:
    err("rules.helper 없음(T-177)")
else:
    for p_, k_, v_ in walk_json(HP_):
        if NO_RANDOM.search(k_):
            err(f"rules.helper{p_}: 확률 필드 금지(등장은 사용자 선택, 시각만 시드)")
    if HP_.get("arriveTellSec", 0) < MIN_TELL:
        err(f"rules.helper.arriveTellSec < 전조 최소 {MIN_TELL}")
    ar_ = HP_.get("appearAtRatio", [0, 0])
    if not (0 < ar_[0] < ar_[1] < 1):
        err("rules.helper.appearAtRatio: 0 < a < b < 1")
    if HP_.get("perGameMax") != 1:
        err("rules.helper.perGameMax != 1")
    if "ceo_visit" not in HP_.get("blockedDays", []) or "leave_phase" not in HP_.get("blockedDuring", []):
        err("rules.helper: 대표님 순시 날·퇴근 구간 차단(피날레·순시 보호)")
    dm_ = HP_.get("effects", {}).get("do_mission", {})
    dl_ = HP_.get("effects", {}).get("distract_lead", {})
    if not (0 < dm_.get("slackPointsMul", 0) <= 0.5):
        err("rules.helper.effects.do_mission.slackPointsMul: 0 초과 0.5 이하(대신 한 미션 점수 절반, D-146 Q11)")
    if not (4 <= dl_.get("durationSec", 0) <= 12):
        err("rules.helper.effects.distract_lead.durationSec: 4~12초 밖")
    if HP_.get("lanyard") in (role_lanyards | {"lanyard_sky"}) or re.search(r"red|orange", HP_.get("lanyard", "")):
        err(f"rules.helper.lanyard {HP_.get('lanyard')}: 다른 역할 줄 색·빨강·주황 금지(D-037·D-052)")
    looks_ = HP_.get("looks", [])
    if [l["id"] for l in looks_] != list(range(1, len(looks_) + 1)):
        err("rules.helper.looks.id: 1부터 연속 정수(링크 코드)")
    fm_ = {v: sorted(l["outfit"] for l in looks_ if l["variant"] == v) for v in ("f", "m")}
    if fm_["f"] != fm_["m"] or set(l["variant"] for l in looks_) != {"f", "m"}:
        err("rules.helper.looks: 남녀 같은 수·같은 옷 구성(D-087 대칭)")
    if os.path.exists(ANIMS):
        miss_sk = sorted({l["spriteKey"] for l in looks_ if not all(f"{l['spriteKey']}/{n}" in anim_keys for n in ANIM_NEED)})
        if miss_sk:
            (err if HP_.get("enabled") else warns.append)(f"rules.helper.looks spriteKey {miss_sk}: anims.json에 idle·walk 4방향 없음(아트 T-178 진행 중이면 정상)")
        miss_of = sorted({f"{l['spriteKey']}_{l['outfit']}" for l in looks_ if not all(f"{l['spriteKey']}_{l['outfit']}/{n}" in anim_keys for n in ANIM_NEED)})
        if miss_of:
            (err if HP_.get("enabled") else warns.append)(f"rules.helper.looks 옷 색 시트 {miss_of}: anims.json에 idle·walk 4방향 없음(T-181)")
    nk_ = HP_.get("nicknameKeys", [])
    NN_ = T["strings.ko"].get("copyRules", {}).get("helperNicknames", {})
    sneaky_ = T["strings.ko"]["copyRules"]["facilityCombo"]["sneakyWords"]
    seen_nick = set()
    for i_, key_ in enumerate(nk_, 1):
        if key_ != f"{NN_.get('keyPrefix', 'helper.nick.')}{i_:02d}":
            err(f"rules.helper.nicknameKeys[{i_}]: 번호 순서 키 필요({key_})")
        nm_ = S.get(key_)
        if not isinstance(nm_, str):
            err(f"strings.{key_} 없음(동료 별명)")
            continue
        if len(nm_) > NN_.get("maxChars", 8) or not font_ok(nm_):
            err(f"strings.{key_} '{nm_}': 8자 이하·글꼴 글자만")
        bad_ = [w for w in NN_.get("forbiddenWords", []) + sneaky_ if w in nm_] + ([fac_w2.search(nm_).group(0)] if fac_w2.search(nm_) else [])
        if bad_:
            err(f"strings.{key_} '{nm_}': 별명 금지 단어 {bad_}(톤 원칙)")
        if re.search(r"[김이박최정강조윤장임][가-힣]?(대리|과장|차장|부장|사원|팀장)", nm_):
            err(f"strings.{key_} '{nm_}': 성+직함 금지(실존 인물처럼 읽힘)")
        if nm_ in seen_nick:
            err(f"strings.{key_}: 별명 중복 '{nm_}'")
        seen_nick.add(nm_)
    if not (10 <= len(nk_) <= 99):
        err("rules.helper.nicknameKeys: 10~99개(링크 코드 2자리 이내)")
    inv_ = HP_.get("invite", {})
    if inv_.get("payloadFormat") != "{version}.{look}.{nick}" or not re.fullmatch(r"[a-z]{1,8}", inv_.get("queryParam", "")):
        err("rules.helper.invite: 숫자 코드만(payloadFormat {version}.{look}.{nick}, D-143)")
    if any(v_ != "ignore_link" for v_ in inv_.get("parse", {}).values()) or not inv_.get("parse"):
        err("rules.helper.invite.parse: 범위 밖·형식 오류는 링크 무시(화이트리스트)")
    if inv_.get("autoPrompt") is not False:
        err("rules.helper.invite.autoPrompt: false(공유 반복 권유 금지)")
    if inv_.get("senderMustPickLook") is not True:
        err("rules.helper.invite.senderMustPickLook: true(플레이어 성별 선택값이 링크로 나가지 않게, D-095)")
    for p_, k_, v_ in walk_json(HP_):
        if k_ in ("reward", "rewards", "senderReward", "inviteReward"):
            err(f"rules.helper{p_}: 초대 보상 필드 금지(D-143 보내는 쪽 보상 없음)")
    SH_ = T["strings.ko"].get("copyRules", {}).get("shareText", {})
    sh_words = SH_.get("forbiddenWords") or ["지급", "보상", "받아", "선물", "공짜", "무료"]
    for w_ in ("혜택", "경품"):
        if w_ not in sh_words:
            err(f"copyRules.shareText.forbiddenWords에 '{w_}' 없음(T-180)")
    for key_ in set(SH_.get("keys", [])) | {inv_.get("shareTextKey", "")}:
        hit_ = [w_ for w_ in sh_words if w_ in S.get(key_, "")]
        if hit_:
            err(f"strings.{key_}: 공유 문구 금지어 {hit_}(보상·혜택 약속 금지, D-143·copy-review-v4 §3-1)")
    V4_REPORT.append(f"동료 기능 {'켜짐' if HP_.get('enabled') else '꺼짐'} · 모습 {len(looks_)} · 별명 {len(nk_)} · 하루 {HP_.get('perRealDayMax')}판")

# (7b) 효과 수치 자리표시자 ↔ 데이터 대조 (T-180, copy-review-v4 RF-1)
def data_path(path_):
    cur_ = T
    for part_ in re.findall(r"[^.\[\]]+|\[[^\]]+\]", path_):
        if part_.startswith("["):
            k_, v_ = part_[1:-1].split("=")
            cur_ = next((x for x in cur_ if isinstance(x, dict) and str(x.get(k_)) == v_), None)
        else:
            cur_ = cur_.get(part_) if isinstance(cur_, dict) else None
        if cur_ is None:
            return None
    return cur_


def fmt_num(v_):
    return ("%f" % v_).rstrip("0").rstrip(".") if isinstance(v_, float) else str(v_)


DPH_ = T["strings.ko"].get("copyRules", {}).get("dataPlaceholders", {}).get("keys", {})
if not DPH_:
    err("strings.ko.copyRules.dataPlaceholders 없음(T-180)")
dph_report = []
for key_, phs_ in DPH_.items():
    txt_ = S.get(key_)
    if not isinstance(txt_, str):
        err(f"copyRules.dataPlaceholders.{key_}: 문자열 없음")
        continue
    for ph_, path_ in phs_.items():
        val_ = data_path(path_)
        if not isinstance(val_, (int, float)) or isinstance(val_, bool):
            err(f"copyRules.dataPlaceholders.{key_}.{ph_}: 데이터 경로 {path_} 값이 숫자가 아님")
            continue
        if ph_ not in txt_:
            err(f"strings.{key_}: 자리표시자 {ph_} 없음(효과 수치는 데이터에서 채움, T-180)")
        if re.search(r"(?<![\d.])" + re.escape(fmt_num(val_)) + r"(?![\d.])", txt_):
            err(f"strings.{key_}: 데이터 값 {fmt_num(val_)}을 숫자로 직접 씀 → {ph_}로(T-180)")
        dph_report.append(f"{key_} {ph_}={fmt_num(val_)}")
# 아이템·동료 효과 수치가 다른 문구에 하드코딩됐는지(배·초 단위)
eff_vals_ = {}
if IT_:
    for it_ in IT_.get("items", []):
        e_ = it_.get("effect", {})
        if "mul" in e_ and it_["id"] == "mission_boost":
            eff_vals_[fmt_num(e_["mul"]) + "배"] = "items.mission_boost.mul"
        if "durationSec" in e_:
            eff_vals_[fmt_num(e_["durationSec"]) + "초"] = f"items.{it_['id']}.durationSec"
if HP_:
    eff_vals_[fmt_num(HP_.get("effects", {}).get("distract_lead", {}).get("durationSec", -1)) + "초"] = "helper.distract_lead.durationSec"
for k_, v_ in S.items():
    if not (k_.startswith(("item.", "helper.", "shop.", "ad.item_grant", "ad.night_snack"))) or not isinstance(v_, str):
        continue
    for lit_, src_ in eff_vals_.items():
        if re.search(r"(?<![\d.])" + re.escape(lit_), v_):
            err(f"strings.{k_}: 효과 수치 '{lit_}' 하드코딩 → 자리표시자 + copyRules.dataPlaceholders({src_}), T-180")
if "{left}" not in S.get("ad.item_grant", "") or "남은" not in S.get("ad.item_grant", ""):
    err("strings.ad.item_grant: '남은 횟수' {left}/{max}로 의미 명시(T-180)")
if dph_report:
    V4_REPORT.append("문구 수치 자리표시자: " + " · ".join(dph_report))

# (8) 문구 형식
if len(S.get("item.cloak.button_hint", "")) > 3:
    err("strings.item.cloak.button_hint > 3자")
for k_, v_ in S.items():
    if k_.startswith("shop.") and isinstance(v_, str) and re.search(r"\d[\d,]*\s*원", v_):
        err(f"strings.{k_}: 가격은 SDK 금액 문자열 {{price}}로(원화 숫자 직접 금지)")
if "{price}" not in S.get("shop.price", ""):
    err("strings.shop.price: {price} 필요")

# ── T-198 재미 1차(D-168, design/fun-1st.md, data-schema.md §17) ──
FUN_REPORT = []
FUN_ = T.get("fun")
if FUN_ is None:
    err("fun.json 없음(T-198 재미 1차, D-168)")
    FUN_ = {}
if T.get("rules", {}).get("fun") is not None:
    err("rules.fun 블록과 fun.json이 함께 있음: 로더는 fun.json을 먼저 읽으므로 한 곳에만 둠(T-199 funRules.ts)")
_ACTORS_ALL = {b["id"] for b in T["bosses"]["bosses"]} | {n["id"] for n in T["npcs"]["npcs"]}
# 톤 금칙어(공감 코미디: 비하·나이·성별 고정관념·음주 연상·결과 보상 약속·'실력' 랭킹 표현 금지)
_FUN_BANNED = ["바보", "멍청", "한심", "늙", "노안", "꼰대", "아줌마", "아저씨", "할머니", "할아버지", "여자", "남자", "언니", "오빠",
               "소주", "맥주", "회식", "한잔", "건배", "취했", "숙취", "2차", "노래방", "실력", "랭킹", "포인트", "경품", "현금"]
# T-203(D-171): '술'은 단어로만 잡음(기술·수술·마술·술술 등 앞뒤에 한글이 붙은 경우는 제외, 조사가 붙은 '술이·술을·술집'은 잡음)
_FUN_SUL = re.compile(r"(?<![가-힣])술(?![술])")
def _fun_text_ok(key_):
    v_ = S.get(key_)
    if v_ is None:
        err(f"fun: 문구 키 {key_} 없음")
        return
    for t_ in (v_ if isinstance(v_, list) else [v_]):
        for w_ in _FUN_BANNED:
            if w_ in t_:
                err(f"strings.{key_}: 금칙어 '{w_}'(T-198 톤 원칙)")
        if _FUN_SUL.search(t_):
            err(f"strings.{key_}: 금칙어 '술'(음주 연상, T-203)")
def _fun_on(b_):
    return isinstance(b_, dict) and b_.get("enabled") is not False
# F1 갸웃
sh_ = FUN_.get("shrug")
if _fun_on(sh_):
    if not (isinstance(sh_.get("maxPerActorPerDay"), int) and 1 <= sh_["maxPerActorPerDay"] <= 6):
        err("fun.shrug.maxPerActorPerDay: 정수 1~6(필수, 화면 소음)")
    if not (isinstance(sh_.get("maxPerDay"), int) and sh_.get("maxPerActorPerDay", 0) <= sh_["maxPerDay"] <= 8):
        err("fun.shrug.maxPerDay: maxPerActorPerDay 이상 8 이하(목표 하루 3~6회)")
    if not (0.2 <= sh_.get("minSeenSec", -1) <= 1.0):
        err("fun.shrug.minSeenSec: 0.2~1.0초(스친 접촉 제외)")
    if not (1.0 <= sh_.get("cooldownSec", -1) <= 10):
        err("fun.shrug.cooldownSec: 1~10초")
    for a_ in sh_.get("actors", []):
        if a_ not in _ACTORS_ALL:
            err(f"fun.shrug.actors: {a_} 없는 액터")
    lk_ = sh_.get("lineKeys", {})
    if "default" not in lk_:
        err("fun.shrug.lineKeys.default 없음")
    for a_, keys_ in lk_.items():
        if a_ != "default" and a_ not in _ACTORS_ALL:
            err(f"fun.shrug.lineKeys.{a_}: 없는 액터")
        if len(keys_) < 2 or len(set(keys_)) != len(keys_):
            err(f"fun.shrug.lineKeys.{a_}: 서로 다른 대사 2개 이상(같은 대사 연속 금지)")
        for k_ in keys_:
            _fun_text_ok(k_)
            if isinstance(S.get(k_), list):
                err(f"strings.{k_}: 갸웃 대사는 문자열 하나(목록 순환은 lineKeys가 함)")
    for a_ in sh_.get("actors", []):
        if a_ not in lk_:
            err(f"fun.shrug.actors.{a_}: lineKeys 없음(default로 떨어짐, 상사별 성격 표현 누락)")
    FUN_REPORT.append(f"갸웃 액터 {len(sh_.get('actors', []))} · 대사 {sum(len(v) for v in lk_.values())}키 · 상한 {sh_.get('maxPerActorPerDay')}/{sh_.get('maxPerDay')}")
# F2 세이프
sf_ = FUN_.get("safe")
if _fun_on(sf_):
    if not (0.25 <= sf_.get("slowMoScale", -1) < 1):
        err("fun.safe.slowMoScale: 0.25~1 미만(너무 느리면 조작감 손상)")
    if not (0 < sf_.get("slowMoSec", -1) <= 0.4):
        err("fun.safe.slowMoSec: 0~0.4초(회당 실제 시간 증가 ≤ 0.3초)")
    if not (0.3 <= sf_.get("stampSec", 0.9) <= 1.5):
        err("fun.safe.stampSec: 0.3~1.5초")
    for k_ in (sf_.get("textKey", "hud.safe"), sf_.get("countTextKey", "hud.safe_count")):
        _fun_text_ok(k_)
    if "{n}" not in S.get(sf_.get("countTextKey", "hud.safe_count"), ""):
        err("strings.hud.safe_count: {n} 필요")
    if rules["disguise"].get("closeCallWindowSec") != [-0.3, 0.12] or rules["disguise"].get("closeCallMaxPerDay") != 3:
        err("rules.disguise 아슬아슬 판정·점수 상한 변경 감지: F2는 기존 판정 그대로(fun-review §4 F2). 바꾸려면 PM 결정")
# F3 슬쩍 퇴근
sn_ = FUN_.get("sneakLeave")
def _hm(v_):
    m_ = re.match(r"^(\d{1,2}):(\d{2})$", str(v_))
    return int(m_.group(1)) * 60 + int(m_.group(2)) if m_ else None
if _fun_on(sn_):
    mc_ = _hm(sn_.get("minClock"))
    lc_ = _hm(rules["day"]["leaveClockStart"])
    if mc_ is None or lc_ is None or not (lc_ - 120 <= mc_ < lc_):
        err("fun.sneakLeave.minClock: HH:MM, 정시 퇴근(leaveClockStart) 2시간 전 ~ 직전(최소 근무 + 판 길이 하한)")
    if not (isinstance(sn_.get("fromDay"), int) and sn_["fromDay"] >= 3):
        err("fun.sneakLeave.fromDay: 3 이상(1~2일차는 튜토리얼 집중)")
    if sn_.get("workQuotaRatio", 0) < 1.0 or sn_.get("requireRequiredMissions") is not True or sn_.get("requireAtSeat") is False:
        err("fun.sneakLeave: 할당량 100%·필수 미션·자리에서 시작 조건은 유지(★2 조건과 같아야 '일찍 끝낸 사람'의 선택)")
    if not (1.0 < sn_.get("suspicionMulBeforeLeaveClock", 0) <= 2.0):
        err("fun.sneakLeave.suspicionMulBeforeLeaveClock: 1 초과 2 이하(위험이 있어야 선택이 됨, 위장 0은 배율과 무관하게 0)")
    if rules["suspicion"].get("disguisedPerSec") != 0.0 or rules["suspicion"].get("anyStopIsDisguised") is not True:
        err("rules.suspicion: 멈춤 = 위장(0/초) 공정성 장치 변경 감지(D-168 불변)")
    bm_ = sn_.get("bonusMax")
    if not (isinstance(sn_.get("bonusPerMin"), (int, float)) and 0 < sn_["bonusPerMin"] <= 5 and isinstance(bm_, (int, float)) and 0 < bm_ <= 150):
        err("fun.sneakLeave.bonusPerMin(0~5]·bonusMax(0~150]: 게임 점수만, 결정적")
    if sn_.get("bonusBeforeClock") is not None and _hm(sn_["bonusBeforeClock"]) != _hm(rules["day"]["earlyLeaveBefore"]):
        err("fun.sneakLeave.bonusBeforeClock은 rules.day.earlyLeaveBefore와 같게(같은 '칼퇴' 기준)")
    cps_ = sn_.get("clockMinPerSecBeforeLeaveClock")
    if cps_ is not None and not (isinstance(cps_, (int, float)) and 0 < cps_ <= 5):
        err("fun.sneakLeave.clockMinPerSecBeforeLeaveClock: null 또는 0~5")
    for k_ in ("labelKey", "startToastKey", "bonusToastKey", "caughtReactionKey", "caughtTitleKey"):
        if sn_.get(k_):
            _fun_text_ok(sn_[k_])
    if len(S.get(sn_.get("labelKey", "action.sneak_leave"), "")) > 3:
        err("strings.action.sneak_leave > 3자(행동 버튼 라벨)")
    FUN_REPORT.append(f"슬쩍 {sn_.get('fromDay')}일~ {sn_.get('minClock')} 이후 · 의심 ×{sn_.get('suspicionMulBeforeLeaveClock')} · 1분 +{sn_.get('bonusPerMin')} 상한 {bm_}")
# F5 하이라이트·칭호: 통계 이름은 개발 src/core/day/fun.ts statValue와 같아야 함
_STATS = {"spotted", "endured", "shrugs", "closeCalls", "talkDodged", "talked", "gateFails", "missionsDone", "missionsFailed",
          "sneak", "sneakBonus", "enduredMax", "outcome", "stars", "peakSuspicionPct", "clockMin", "slackPoints", "timeSec", "eyeContact", "day",
          # T-206(D-175): 재미 2차 통계(해당 블록이 켜진 날만 값이 있음, 꺼진 날은 조건 불충족)
          "comboMax", "comboBonus", "backPasses", "backPassPoints", "excuse", "excuseOk", "excuseWrong"}
_MISSION_IDS = {e["id"] for e in T["events"].get("events", [])} | {m.get("id") for m in T["missions"].get("missionPool", {}).get("new", []) if isinstance(m, dict)}
_OUTCOMES = {"leave", "leave_short", "overtime", "caught"}
def _conds_ok(where_, conds_):
    if not conds_:
        err(f"{where_}: when 비어 있음")
    for c_ in conds_:
        st_ = c_.get("stat", "")
        head_, _, key_ = st_.partition(".")
        if key_:
            if head_ in ("spottedBy", "enduredBy", "backPassesBy"):
                if key_ not in _ACTORS_ALL:
                    err(f"{where_}: {st_} 없는 액터")
            elif head_ == "missionDoneBy":
                if key_ not in _MISSION_IDS:
                    err(f"{where_}: {st_} 없는 미션")
                if key_ == "restroom":
                    err(f"{where_}: 화장실 피신은 하이라이트·칭호 조건 금지(공유 카드 시설 제외 원칙 S-04)")
            else:
                err(f"{where_}: 지원하지 않는 통계 {st_}")
        elif st_ not in _STATS:
            err(f"{where_}: 지원하지 않는 통계 {st_}(fun.ts statValue)")
        if st_ == "outcome":
            for v_ in ([c_["eq"]] if "eq" in c_ else c_.get("in", [])):
                if v_ not in _OUTCOMES:
                    err(f"{where_}: outcome 값 {v_}")
        if not any(k_ in c_ for k_ in ("gte", "lte", "eq", "in")):
            err(f"{where_}: 비교(gte/lte/eq/in) 없음")
        for bad_ in ("item", "cloak", "continued", "ad"):
            if bad_ in st_.lower().split("."):
                err(f"{where_}: 아이템·광고·이어하기 조건 금지(구매·광고로 얻는 칭호 없음)")
hl_ = FUN_.get("highlights")
if _fun_on(hl_):
    ids_ = [r_.get("id") for r_ in hl_.get("rules", [])]
    if len(ids_) != len(set(ids_)):
        err("fun.highlights.rules: id 중복")
    for r_ in hl_.get("rules", []):
        _conds_ok(f"fun.highlights.{r_.get('id')}", r_.get("when", []))
        _fun_text_ok(r_.get("textKey", ""))
        txt_ = S.get(r_.get("textKey", ""), "")
        if "{n}" in txt_ and not (r_.get("nStat") or r_.get("when")):
            err(f"fun.highlights.{r_.get('id')}: {{n}}을 채울 통계 없음")
        succ_ = any(c_.get("stat") == "stars" and (c_.get("gte", 0) >= 2 or c_.get("eq", 0) >= 2) for c_ in r_.get("when", []))
        fail_ = any(c_.get("stat") == "outcome" for c_ in r_.get("when", []))
        if not (succ_ or fail_):
            err(f"fun.highlights.{r_.get('id')}: 성공 규칙은 stars ≥ 2, 실패 규칙은 outcome 조건 필요(실패 날 칭찬 방지)")
        if len(txt_) > 26:
            err(f"strings.{r_.get('textKey')}: 하이라이트 26자 초과(결과 화면 한 줄)")
    if hl_.get("fallbackKey"):
        _fun_text_ok(hl_["fallbackKey"])
    FUN_REPORT.append(f"하이라이트 {len(ids_)}종")
ti_ = FUN_.get("titles")
if _fun_on(ti_):
    lst_ = ti_.get("list", [])
    ids_ = [t_.get("id") for t_ in lst_]
    if len(ids_) != len(set(ids_)):
        err("fun.titles.list: id 중복")
    if len(lst_) != 24:
        err(f"fun.titles.list: {len(lst_)}종(기획 20종 + T-206 2종 + T-334 마감 날 2종 = 24종)")
    for t_ in lst_:
        if t_.get("source"):  # T-334: 다른 표의 누적 조건으로 해금(when 비움, 설명 숫자 = 그 조건 값)
            src_ = t_["source"].split(".")
            sv_ = T.get(src_[0], {})
            for k_ in src_[1:]:
                sv_ = sv_.get(k_, {}) if isinstance(sv_, dict) else {}
            if not sv_ or t_.get("when"):
                err(f"fun.titles.{t_.get('id')}: source '{t_['source']}' 없음 또는 when이 비어 있지 않음")
            _fun_text_ok(t_.get("nameKey", ""))
            _fun_text_ok(t_.get("descKey", ""))
            dsc_ = S.get(t_.get("descKey", ""), "")
            for w_ in ("단속", "지켰", "하나만 더", "막은", "붙잡"):  # D-220 톤(마감 날 칭호)
                if w_ in dsc_ + S.get(t_.get("nameKey", ""), ""):
                    err(f"fun.titles.{t_.get('id')}: 금칙어 '{w_}'(D-220)")
            vals_ = {fmt_num(v_) for v_ in sv_.values() if isinstance(v_, (int, float)) and not isinstance(v_, bool)}
            for num_ in re.findall(r"\d+(?:\.\d+)?", dsc_):
                if num_ not in vals_:
                    err(f"strings.{t_.get('descKey')}: 숫자 {num_}이 source 조건 값({sorted(vals_)})에 없음")
            if len(S.get(t_.get("nameKey", ""), "")) > 6:
                err(f"strings.{t_.get('nameKey')}: 칭호 이름 6자 초과(리본 88px)")
            continue
        _conds_ok(f"fun.titles.{t_.get('id')}", t_.get("when", []))
        _fun_text_ok(t_.get("nameKey", ""))
        if t_.get("descKey"):
            _fun_text_ok(t_["descKey"])
        # T-203(D-171): 칭호 설명의 숫자는 조건 값과 같아야 함(조건을 바꾸면 설명도 같이)
        dsc_ = S.get(t_.get("descKey", ""), "")
        vals_ = {fmt_num(c_[k_]) for c_ in t_.get("when", []) for k_ in ("gte", "lte", "eq") if isinstance(c_.get(k_), (int, float)) and not isinstance(c_.get(k_), bool)}
        for num_ in re.findall(r"\d+(?:\.\d+)?", dsc_):
            if num_ not in vals_:
                err(f"strings.{t_.get('descKey')}: 숫자 {num_}이 칭호 조건 값({sorted(vals_)})에 없음")
        if t_.get("when") and any(c_.get("stat") == "stars" for c_ in t_["when"]) and t_.get("descKey") and not any(w_ in dsc_ for w_ in ("칼퇴", "별 3개")):
            err(f"strings.{t_.get('descKey')}: 별 조건이 있는 칭호는 설명에 '칼퇴' 또는 '별 3개' 명시(T-203)")
        if len(S.get(t_.get("nameKey", ""), "")) > 6:
            err(f"strings.{t_.get('nameKey')}: 칭호 이름 6자 초과(리본 88px)")
    FUN_REPORT.append(f"칭호 {len(lst_)}종")
# ── T-206 재미 2차(D-175·D-176, 개발 T-205 src/content/funRules.ts) ──
def _fun_from_ok(where_, b_, lo_):
    if not (isinstance(b_.get("fromDay"), int) and b_["fromDay"] >= lo_):
        err(f"fun.{where_}.fromDay: 정수 {lo_} 이상")
cb_ = FUN_.get("combo")
if _fun_on(cb_):
    _fun_from_ok("combo", cb_, 1)
    ml_ = cb_.get("multipliers")
    if not (isinstance(ml_, list) and ml_ and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in ml_)):
        err("fun.combo.multipliers: 숫자 목록(필수)")
    else:
        if ml_[0] != 1.0 or any(b < a for a, b in zip(ml_, ml_[1:])) or max(ml_) > 1.5:
            err("fun.combo.multipliers: 첫 값 1.0·오름차순·상한 ×1.5(랭킹 점수 분포 변화 작게, T-206)")
    if not (isinstance(cb_.get("breakGain"), (int, float)) and 0 <= cb_["breakGain"] <= 0.05):
        err("fun.combo.breakGain: 0~0.05(들킴 = 의심 상승)")
    if cb_.get("breakWhen") not in ("moving", "any"):
        err("fun.combo.breakWhen: moving|any")
    if cb_.get("breakOnMissionFail") is not True:
        err("fun.combo.breakOnMissionFail: true(실패한 미션 뒤 연속 유지 금지)")
    if not (isinstance(cb_.get("showFromStreak"), int) and 2 <= cb_["showFromStreak"] <= 3):
        err("fun.combo.showFromStreak: 2~3(첫 미션 토스트 소음 방지)")
    for k_ in ("toastKey", "breakToastKey"):
        if cb_.get(k_):
            _fun_text_ok(cb_[k_])
    if "{n}" not in S.get(cb_.get("toastKey", ""), "") or "{mul}" not in S.get(cb_.get("toastKey", ""), ""):
        err("strings.toast.combo: {n}·{mul} 필요")
    FUN_REPORT.append(f"콤보 {cb_.get('fromDay')}일~ 배율 {ml_}")
bp_ = FUN_.get("backPass")
if _fun_on(bp_):
    _fun_from_ok("backPass", bp_, 1)
    if not (1.0 <= bp_.get("radiusTiles", 0) <= 2.0):
        err("fun.backPass.radiusTiles: 1~2칸(말걸기 반경과 비슷한 '바로 뒤')")
    if not (1.0 <= bp_.get("confirmSec", 0) <= 3.0):
        err("fun.backPass.confirmSec: 1~3초(지나간 뒤 들키면 무효)")
    if not (90 <= bp_.get("behindMinDeg", 0) <= 180):
        err("fun.backPass.behindMinDeg: 90~180도(정면에서는 성립 금지)")
    if bp_.get("requireMoving") is not True:
        err("fun.backPass.requireMoving: true(멈춤 = 위장, 서 있기로 점수 금지)")
    if not (isinstance(bp_.get("maxPerActorPerDay"), int) and 1 <= bp_["maxPerActorPerDay"] <= 2 and isinstance(bp_.get("maxPerDay"), int) and bp_["maxPerActorPerDay"] <= bp_["maxPerDay"] <= 3):
        err("fun.backPass: 액터별 1~2·하루 ≤ 3회(목표 하루 1~3회, fun-review F7)")
    cc_pts_ = rules["disguise"].get("closeCallBonusPoints", 30)
    for a_, v_ in bp_.get("points", {}).items():
        if a_ != "default" and a_ not in _ACTORS_ALL:
            err(f"fun.backPass.points.{a_}: 없는 액터")
        if not (isinstance(v_, (int, float)) and 0 <= v_ <= cc_pts_):
            err(f"fun.backPass.points.{a_}: 0~{cc_pts_}(아슬아슬 점수 이하)")
    for a_ in bp_.get("actors", []):
        if a_ not in _ACTORS_ALL:
            err(f"fun.backPass.actors: {a_} 없는 액터")
        if not bp_.get("points", {}).get(a_, bp_.get("points", {}).get("default", 0)):
            err(f"fun.backPass.actors.{a_}: 점수 0(대상인데 점수 없음)")
    _fun_text_ok(bp_.get("toastKey", "toast.back_pass"))
    if "{n}" not in S.get(bp_.get("toastKey", "toast.back_pass"), ""):
        err("strings.toast.back_pass: {n} 필요")
    FUN_REPORT.append(f"등 뒤 {bp_.get('fromDay')}일~ 반경 {bp_.get('radiusTiles')}칸 · 상한 {bp_.get('maxPerActorPerDay')}/{bp_.get('maxPerDay')}")
ex_ = FUN_.get("excuse")
_ZONE_IDS = set()
def _zones_walk(o_):
    if isinstance(o_, dict):
        if isinstance(o_.get("zones"), list):
            _ZONE_IDS.update(z_["id"] for z_ in o_["zones"] if isinstance(z_, dict) and "id" in z_)
        for v_ in o_.values():
            _zones_walk(v_)
    elif isinstance(o_, list):
        for v_ in o_:
            _zones_walk(v_)
_zones_walk(T.get("maps", {}))
_zones_walk(T.get("layout", {}))
_CARRY = {str(m_.get("params", {}).get("carryProp")) for m_ in list(T["events"].get("events", [])) + list(T["missions"].get("missionPool", {}).get("new", [])) if isinstance(m_, dict) and m_.get("params", {}).get("carryProp")}
if _fun_on(ex_):
    _fun_from_ok("excuse", ex_, 3)
    if ex_.get("maxPerDay") != 1 or ex_.get("triggerRatio") != 1.0 or ex_.get("wrongOutcome") != "caught":
        err("fun.excuse: 하루 1회·triggerRatio 1.0·오답 = 적발(D-176)")
    if not (4.0 <= ex_.get("timeLimitSec", 0) <= 5.0):
        err("fun.excuse.timeLimitSec: 4~5초(T-206)")
    if ex_.get("choices") != 3:
        err("fun.excuse.choices: 3(보기 읽기 시간 기준)")
    if not (0 < ex_.get("okSuspicionRelief", 0) <= rules["suspicion"]["max"] - rules["continueAd"]["resumeSuspicion"]):
        err("fun.excuse.okSuspicionRelief: 0 초과, 이어하기 재개 의심보다 덜 내림(광고 이어하기 가치 유지)")
    if not set(ex_.get("phases", [])) <= {"day", "leave"}:
        err("fun.excuse.phases: day|leave")
    for a_ in ex_.get("actors", []) + [ex_.get("fallbackActor")]:
        if a_ not in _ACTORS_ALL:
            err(f"fun.excuse.actors: {a_} 없는 액터")
    for mk_ in ("askKeys", "okReplyKeys", "wrongReplyKeys"):
        mp_ = ex_.get(mk_, {})
        if "default" not in mp_:
            err(f"fun.excuse.{mk_}.default 없음")
        for a_, keys_ in mp_.items():
            if a_ != "default" and a_ not in _ACTORS_ALL:
                err(f"fun.excuse.{mk_}.{a_}: 없는 액터")
            for k_ in keys_:
                _fun_text_ok(k_)
    for a_ in ex_.get("actors", []):
        if a_ not in ex_.get("askKeys", {}):
            err(f"fun.excuse.askKeys.{a_}: 없음(상사별 말투)")
    for k_ in ("timeoutKey", "titleKey", "caughtReactionKey", "caughtTitleKey"):
        if ex_.get(k_):
            _fun_text_ok(ex_[k_])
    exs_ = ex_.get("excuses", [])
    exids_ = [e_.get("id") for e_ in exs_]
    if len(exids_) != len(set(exids_)) or not (10 <= len(exids_) <= 15):
        err(f"fun.excuse.excuses: id 중복 없이 10~15개(현재 {len(exids_)})")
    for e_ in exs_:
        _fun_text_ok(e_.get("textKey", ""))
        if len(S.get(e_.get("textKey", ""), "")) > 13:
            err(f"strings.{e_.get('textKey')}: 변명 13자 초과(버튼 136px · 10px 글꼴 한 줄)")
        if e_.get("wrongReplyKey"):
            _fun_text_ok(e_["wrongReplyKey"])
    sits_ = ex_.get("situations", [])
    sids_ = [x_.get("id") for x_ in sits_]
    if len(sids_) != len(set(sids_)) or not (6 <= len(sids_) <= 10):
        err(f"fun.excuse.situations: id 중복 없이 6~10종(현재 {len(sids_)})")
    answers_ = [x_.get("answer") for x_ in sits_]
    if len(answers_) != len(set(answers_)):
        err("fun.excuse.situations: 상황마다 정답 변명이 달라야 함(같은 변명이 두 상황 정답이면 보기에서 헷갈림)")
    for x_ in sits_:
        w_ = f"fun.excuse.situations.{x_.get('id')}"
        if x_.get("answer") not in exids_:
            err(f"{w_}: 정답 변명 {x_.get('answer')} 없음")
        for m_ in x_.get("missions", []):
            if m_ not in _MISSION_IDS:
                err(f"{w_}: 없는 미션 {m_}")
            if m_ == "restroom":
                err(f"{w_}: 화장실 피신은 추궁 상황 조건 금지(시설 단어 금지 원칙, 자리 밖 공통으로 처리)")
        for z_ in x_.get("zones", []):
            if z_ not in _ZONE_IDS:
                err(f"{w_}: 없는 구역 {z_}")
            if z_.startswith("restroom") or z_.startswith("locker") or z_ == "fitness":
                err(f"{w_}: 시설 구역 조건 금지")
        for c_ in x_.get("carry", []):
            if c_ not in _CARRY:
                err(f"{w_}: 없는 소품 {c_}")
        if not set(x_.get("phases", [])) <= set(ex_.get("phases", [])):
            err(f"{w_}: phases가 excuse.phases 밖")
    # 마지막 공통 상황(자리/자리 밖 day)이 있어야 근무 중 추궁이 '상황 없음'으로 빠지지 않음
    cov_ = {(tuple(x_.get("phases", [])), x_.get("atSeat")) for x_ in sits_ if not any(k_ in x_ for k_ in ("missions", "zones", "carry"))}
    if not ({(("day",), True), (("day",), False)} <= cov_ or ((), None) in cov_):
        err("fun.excuse.situations: 근무 중 자리/자리 밖 공통 상황 필요(일치 없음 = 추궁 없이 적발)")
    if not any(x_.get("phases") == ["leave"] and len(x_) == 3 for x_ in sits_):
        err("fun.excuse.situations: 퇴근 단계 공통 상황 필요")
    FUN_REPORT.append(f"추궁 {ex_.get('fromDay')}일~ {ex_.get('timeLimitSec')}초 · 상황 {len(sids_)} · 변명 {len(exids_)} · 정답 −{ex_.get('okSuspicionRelief')}")
# F4 긴장 재조정: 팀장 시선 배율 상한(D-195, 오너 승인): 사원 ≤ 1.5, 대리 이후 ≤ 1.2, 인턴 불변
_tl_ = next((b_ for b_ in T["bosses"]["bosses"] if b_["id"] == "team_lead"), {})
for rk_, sc_ in _tl_.get("rankScaling", {}).items():
    for se_ in ("start", "end"):
        g_ = sc_.get(se_, {}).get("sim.gazeMultiplier")
        if g_ is None:
            continue
        cap_ = 1.5 if rk_ == "staff" else 1.2
        if rk_ == "intern":
            err(f"bosses.team_lead.rankScaling.intern.{se_}.sim.gazeMultiplier: 인턴은 팀장 미등장(불변)")
        elif not (1.0 <= g_ <= cap_):
            err(f"bosses.team_lead.rankScaling.{rk_}.{se_}.sim.gazeMultiplier {g_}: 1.0~{cap_}(D-195)")
        else:
            FUN_REPORT.append(f"F4 {rk_} 팀장 시선 ×{g_}({se_})")
if rules["suspicion"].get("graceSec", 0) < 0.12 or MIN_TELL < 0.4 or FAKE_CAP > 0.35:
    err("공정성 장치(입력 유예 0.12·전조 0.4·페이크 상한 0.35) 변경 감지(D-168 불변)")
# ── T-240 서버 소셜 1차(REQ-039, D-197, design/server-social-spec.md) ──
SOC_ = T.get("social")
SOC_REPORT = []
if SOC_ is None:
    err("social.json 없음(T-240)")
    SOC_ = {}
if SOC_:
    if SOC_.get("enabled") is not False or any(SOC_.get(b_, {}).get("enabled") is not False for b_ in ("ghost", "notes", "counter")):
        err("social: enabled·ghost·notes·counter 기본 false(D-197 플래그 기본 꺼짐)")
    _soc_banned_ = re.compile(r"reward|prize|point|bonus|gacha|chance|prob|freeText|customText", re.I)
    for p_, k_, v_ in walk_json(SOC_):
        if _soc_banned_.search(k_):
            err(f"social{p_}: 보상·확률·자유 입력 필드 금지(D-197·D-021)")
    if not re.fullmatch(r"d\{day\}-g\{gen\}-\{hash\}", SOC_.get("floorKey", {}).get("format", "")):
        err("social.floorKey.format: d{day}-g{gen}-{hash}(같은 시드·층 판별)")
    _fac_words_ = T["strings.ko"]["copyRules"]["facilityCombo"]["facilityWords"]
    def _soc_text_(key_, max_):
        v_ = S.get(key_)
        if not isinstance(v_, str):
            err(f"social: 문구 키 {key_} 없음")
            return
        if len(v_) > max_ or not font_ok(v_):
            err(f"strings.{key_}: {max_}자 이내·글꼴 서브셋(현재 {len(v_)}자)")
        hit_ = [w_ for w_ in _FUN_BANNED + _fac_words_ + ["몰래", "팀장", "상사", "임원", "대표"] if w_ in v_]
        if hit_ or _FUN_SUL.search(v_):
            err(f"strings.{key_}: 금칙어 {hit_}(톤·시설 단어·상사 실시간 정보 금지)")
    G_ = SOC_.get("ghost", {})
    gr_ = G_.get("rules", {})
    if any(gr_.get(f_) is not False for f_ in ("affectsJudgement", "interactsWithBosses", "blocksMovement", "visibleToNpcs")):
        err("social.ghost.rules: 판정·상사·이동·NPC 시야 영향 모두 false")
    if gr_.get("tie") != "success":
        err("social.ghost.rules.tie: success(동점은 받는 사람 편)")
    rec_ = G_.get("recording", {})
    vmax_ = rules["playerSpeedTilesPerSec"] * 1.75 * 1.3 / rec_.get("sampleHz", 1) / rec_.get("quantTile", 1)
    if vmax_ >= 7.5:
        err(f"social.ghost.recording: 최고 속도 차이 {vmax_:.1f}단위가 4비트(−8~7)를 넘음 → sampleHz↑ 또는 quantTile↑")
    need_ = rec_.get("maxRunSec", 0) * rec_.get("sampleHz", 0)
    if not (need_ <= rec_.get("maxPathBytes", 0) <= 2048) or rec_.get("maxBodyBytes", 0) > 4096:
        err(f"social.ghost.recording: 경로 {need_}바이트 ≤ maxPathBytes ≤ 2048, 본문 ≤ 4KB")
    if rec_.get("maxRunSec", 0) < 95:
        err("social.ghost.recording.maxRunSec ≥ 95(판 최대 상한)")
    if not (0.3 <= G_.get("display", {}).get("alpha", 0) <= 0.6) or G_.get("display", {}).get("sound") is not False:
        err("social.ghost.display: alpha 0.3~0.6, 소리 없음")
    if "red" in G_.get("display", {}).get("tint", "") or "orange" in G_.get("display", {}).get("tint", ""):
        err("social.ghost.display.tint: 위험색 금지(D-025)")
    rx_ = G_.get("reactions", [])
    if not (4 <= len(rx_) <= 8) or len({r_.get("id") for r_ in rx_}) != len(rx_):
        err("social.ghost.reactions: id 중복 없이 4~8개")
    for w_ in ("success", "fail"):
        if sum(1 for r_ in rx_ if r_.get("when") in ("any", w_)) < 3:
            err(f"social.ghost.reactions: {w_} 때 고를 수 있는 한마디 ≥ 3")
    for r_ in rx_:
        _soc_text_(r_.get("textKey", ""), 13)
        if not str(r_.get("icon", "")).startswith("ui_icon_") or r_.get("when") not in ("any", "success", "fail"):
            err(f"social.ghost.reactions.{r_.get('id')}: icon=ui_icon_*(이모지 글자 금지 D-047), when any|success|fail")
    gl_ = G_.get("limits", {})
    if gl_.get("reactPerReceiverPerGhost") != 1 or not (1 <= gl_.get("retentionDays", 0) <= 30) or not (1 <= gl_.get("createPerUserPerDay", 0) <= 10):
        err("social.ghost.limits: 회신 1회, 보관 ≤ 30일, 생성 하루 1~10")
    if G_.get("shareTextKey") not in T["strings.ko"]["copyRules"]["shareText"]["keys"]:
        err("social.ghost.shareTextKey: copyRules.shareText.keys에 등록(보상 약속 금지어 검사)")
    pr_ = G_.get("practice", {})
    if G_.get("receiverDayRule") != "practiceIfLocked" or not pr_:
        err("social.ghost: 못 연 일차 = 체험 판(receiverDayRule practiceIfLocked + practice 블록, D-198)")
    for f_ in ("records", "progress", "stars", "salary", "leaderboard", "codex", "titles", "missionsRecord", "counter", "items", "helper", "continueAd"):
        if pr_ and pr_.get(f_) is not False:
            err(f"social.ghost.practice.{f_}: false(체험 판은 기록 없음·유료/광고 아이템 소모 없음, D-198)")
    N_ = SOC_.get("notes", {})
    ph_ = N_.get("phrases", [])
    if not (10 <= len(ph_) <= 16) or len({x_.get("id") for x_ in ph_}) != len(ph_):
        err(f"social.notes.phrases: id 중복 없이 10~16개(현재 {len(ph_)})")
    _zone_all_ = set(_ZONE_IDS) | {"locker_room", "fitness", "player_seat", "gate", "exit"}
    for x_ in ph_:
        _soc_text_(x_.get("textKey", ""), 13)
        pl_ = x_.get("place")
        if pl_ != "any":
            if not isinstance(pl_, dict) or not ({"nearZone", "adjacentTileFlag", "adjacentTileKind", "nearTileKind"} & set(pl_)):
                err(f"social.notes.phrases.{x_.get('id')}: place = any 또는 장소 조건")
            elif pl_.get("nearZone") and pl_["nearZone"] not in _zone_all_:
                err(f"social.notes.phrases.{x_.get('id')}: 없는 구역 {pl_['nearZone']}")
    npl_ = N_.get("place", {})
    if npl_.get("where") != "result_screen_visited_tiles" or npl_.get("fromPractice") is not False:
        err("social.notes.place: 결과 화면에서 이번 판에 지나간 칸만, 체험 판 불가(D-198)")
    if not (1 <= npl_.get("perUserPerRealDay", 0) <= 2) or npl_.get("perUserPerFloor") != 1:
        err("social.notes.place: 하루 1~2장, 한 층 1장(D-197)")
    if not {"restroom", "locker_room", "fitness", "gate", "exit"} <= set(npl_.get("forbiddenZones", [])):
        err("social.notes.place.forbiddenZones: 시설·게이트·출구 포함")
    nd_ = N_.get("display", {})
    if not (1 <= nd_.get("maxPerFloor", 0) <= 3) or nd_.get("minSpacingTiles", 0) < 4 or nd_.get("textMaxOnScreen") != 1 or nd_.get("iconPx", 99) > 8:
        err("social.notes.display: 층당 ≤ 3장, 간격 ≥ 4칸, 글 동시 1개, 아이콘 ≤ 8px(화면 가림 최소)")
    if not {"leavePhase", "cutin", "qte"} <= set(nd_.get("hideTextDuring", [])):
        err("social.notes.display.hideTextDuring: 퇴근 단계·컷인·QTE 포함")
    pk_ = nd_.get("pick", {})
    if pk_.get("topHelpful", 0) + pk_.get("newest", 0) > nd_.get("maxPerFloor", 0):
        err("social.notes.display.pick 합 ≤ maxPerFloor")
    if N_.get("helpful", {}).get("perUserPerNote") != 1 or N_.get("helpful", {}).get("selfVote") is not False:
        err("social.notes.helpful: 쪽지당 1회, 내 쪽지 금지")
    if N_.get("limits", {}).get("retentionDays") != 14 or gl_.get("retentionDays") != 30:
        err("social: 보관 쪽지 14일·도전장 30일(D-198)")
    C_ = SOC_.get("counter", {})
    cs_ = C_.get("sync", {})
    if cs_.get("minIntervalSec", 0) < 300 or cs_.get("maxCallsPerUserPerDay", 99) > 6:
        err("social.counter.sync: 간격 ≥ 300초, 하루 ≤ 6회(D1 쓰기 한도)")
    if C_.get("display", {}).get("edgeCacheSec", 0) < 60 or C_.get("display", {}).get("clientCacheSec", 0) < 300:
        err("social.counter.display: 엣지 캐시 ≥ 60초, 기기 캐시 ≥ 300초")
    for k_ in (C_.get("display", {}).get("textKey"), C_.get("display", {}).get("textKeyRounded")):
        if "{n}" not in S.get(k_, ""):
            err(f"strings.{k_}: {{n}} 필요")
    if not (0 < SOC_.get("server", {}).get("socialWriteCutoffRatio", 1) <= 0.7):
        err("social.server.socialWriteCutoffRatio: 0~0.7(진행 저장·주문 쓰기 몫 보호)")
    SOC_REPORT.append(f"소셜 {'켜짐' if SOC_.get('enabled') else '꺼짐'} · 한마디 {len(rx_)} · 쪽지 문구 {len(ph_)} · 고스트 경로 ≤ {rec_.get('maxPathBytes')}B(필요 {need_}) · 최고 속도 차이 {vmax_:.1f}/7")
# ── T-269 서버 긴장 요소 4종(REQ-040, D-206, design/server-tension-spec.md) ──
LIVE_ = T.get("live")
LIVE_REPORT = []
if LIVE_ is None:
    err("live.json 없음(T-269)")
    LIVE_ = {}
if LIVE_:
    DV_ = LIVE_.get("dailyVariants", {})
    AU_ = DV_.get("audit", {})
    BM_ = DV_.get("bossMood", {})
    GRc_ = LIVE_.get("ghostRace", {})
    LG_ = LIVE_.get("league", {})
    FS_ = LIVE_.get("friendSnitch", {})
    _flags_ = [LIVE_.get("enabled"), DV_.get("enabled"), AU_.get("enabled"), BM_.get("enabled"), GRc_.get("enabled"), LG_.get("enabled"), FS_.get("enabled")]
    if any(f_ is not False for f_ in _flags_):
        err("live: enabled·dailyVariants(audit·bossMood)·ghostRace·league·friendSnitch 기본 false(D-206 플래그 기본 꺼짐)")
    if LIVE_.get("enabled") and not SOC_.get("enabled"):
        err("live.enabled true인데 social.enabled false(서버·소셜 전제)")
    _live_banned_ = re.compile(r"reward|prize|point|bonus|gacha|freeText|customText", re.I)
    for p_, k_, v_ in walk_json(LIVE_):
        if _live_banned_.search(k_):
            err(f"live{p_}: 보상·자유 입력 필드 금지(D-206·D-021)")
    _rc_paths_ = {a_.get("path") for a_ in SRV_.get("remoteConfig", {}).get("allow", []) if a_.get("offOnly")} if (SRV_ := T.get("server", {})) else set()
    for b_ in ("dailyVariants", "ghostRace", "league", "friendSnitch"):
        if f"live.{b_}.enabled" not in _rc_paths_:
            err(f"server.remoteConfig.allow: live.{b_}.enabled 끄기 전용 킬 스위치 필요")
    _live_bad_words_ = _FUN_BANNED + T["strings.ko"]["copyRules"]["facilityCombo"]["facilityWords"] + ["몰래", "때문", "탓", "책임", "꼴찌", "최하", "낙제", "루저", "패배", "하위"]
    def _live_text_(key_, max_):
        v_ = S.get(key_)
        if not isinstance(v_, str):
            err(f"live: 문구 키 {key_} 없음")
            return
        if len(v_) > max_ or not font_ok(v_):
            err(f"strings.{key_}: {max_}자 이내·글꼴 서브셋(현재 {len(v_)}자)")
        hit_ = [w_ for w_ in _live_bad_words_ if w_ in v_]
        if hit_ or _FUN_SUL.search(v_):
            err(f"strings.{key_}: 금칙어 {hit_}(톤·시설·개인 탓·비하 금지)")
    for k_ in [k_ for k_ in S if k_.startswith("live.")]:
        _live_text_(k_, 40)
    # ②⑤ 변형: 손잡이 범위·공정성
    KN_ = DV_.get("knobs", {})
    if DV_.get("appliesFromDay", 0) < 6:
        err("live.dailyVariants.appliesFromDay ≥ 6(인턴 주간 초반 성공률 보호)")
    sc_ = DV_.get("scope", {})
    if sc_.get("actor") != "team_lead" or "ceo" not in sc_.get("excludeActors", []):
        err("live.dailyVariants.scope: 팀장만, 대표님 제외(CEO 생존율 40~60% 보호)")
    if DV_.get("lockAt") != "run_start":
        err("live.dailyVariants.lockAt: run_start(판 도중 수치 변경 금지)")
    if KN_.get("tellSecAdd", {}).get("min", -1) < 0:
        err("live.dailyVariants.knobs.tellSecAdd.min ≥ 0(전조는 늘리기만)")
    if not (0.85 <= KN_.get("idleMul", {}).get("combinedMin", 0) <= 1 <= KN_.get("idleMul", {}).get("combinedMax", 0) <= 1.2):
        err("live.dailyVariants.knobs.idleMul: 합산 0.85~1.2 안(찍힘 ×0.85·시계 가속 ×0.8보다 약하게)")
    if abs(KN_.get("longLookExtra", {}).get("combinedMax", 9)) > 1 or KN_.get("longLookExtra", {}).get("floor") != 0:
        err("live.dailyVariants.knobs.longLookExtra: 합산 ±1, 하한 0")
    if "staff" not in KN_.get("longLookExtra", {}).get("excludeRanks", []):
        err("live.dailyVariants.knobs.longLookExtra: 사원 제외(T-276: 사원 1→2회 = 6~15일 위장 칼퇴 −10~−13.5p)")
    if "staff" not in KN_.get("roamingExtra", {}).get("excludeRanks", []):
        err("live.dailyVariants.knobs.roamingExtra: 사원 제외(T-211 위장 칼퇴 75→60%)")
    if KN_.get("fakeChanceAdd", {}).get("clampTo") != "capChance" or KN_.get("doubleLookChanceAdd", {}).get("clampTo") != "capChance":
        err("live.dailyVariants.knobs: 페이크·연속 보기는 capChance로 자름")
    fr_ = DV_.get("fairness", {})
    if not all(fr_.get(f_) is True for f_ in ("tellNeverShorter", "fakeCapUnchanged", "offscreenNoJudgement", "disguiseZeroUnchanged", "mapUnchanged")):
        err("live.dailyVariants.fairness: 공정성 장치 5개 true")
    def _ops_ok_(where_, ops_):
        for o_, v_ in ops_.items():
            kn_ = KN_.get(o_)
            if kn_ is None:
                err(f"{where_}: 없는 손잡이 {o_}")
            elif not (kn_.get("min", 0) <= v_ <= kn_.get("max", 0)):
                err(f"{where_}.{o_}={v_}: 손잡이 범위 [{kn_.get('min')}, {kn_.get('max')}] 밖")
    au_v_ = AU_.get("variants", [])
    if {v_.get("id") for v_ in au_v_} != {"none", AU_.get("lowCatchMeans"), AU_.get("highCatchMeans")}:
        err("live.dailyVariants.audit.variants: none + lowCatchMeans + highCatchMeans 3개")
    if not (0 < AU_.get("lowCatchDelta", 0) <= 0.1 and 0 < AU_.get("highCatchDelta", 0) <= 0.1) or AU_.get("minSamples", 0) < 100:
        err("live.dailyVariants.audit: 기준선 대비 차이 0~0.1, 최소 표본 ≥ 100")
    if AU_.get("maxConsecutiveDays", 9) > 2 or AU_.get("maxDaysPer7", 9) > 3:
        err("live.dailyVariants.audit: 연속 ≤ 2일, 7일 중 ≤ 3일(평소 날 과반)")
    for v_ in au_v_:
        _ops_ok_(f"live.audit.{v_.get('id')}", v_.get("ops", {}))
        if v_.get("id") != "none":
            _live_text_(v_.get("nameKey", ""), 12)
            _live_text_(v_.get("lineKey", ""), 28)
    pool_ = BM_.get("pool", [])
    if not (4 <= len(pool_) <= 10) or len({m_.get("id") for m_ in pool_}) != len(pool_):
        err("live.dailyVariants.bossMood.pool: id 중복 없이 4~10개")
    wsum_ = sum(m_.get("weight", 0) for m_ in pool_) or 1
    if any(not isinstance(m_.get("weight"), int) or m_["weight"] < 1 for m_ in pool_):
        err("live.dailyVariants.bossMood.pool.weight: 1 이상 정수(돌림 비율)")
    w_norm_ = sum(m_.get("weight", 0) for m_ in pool_ if m_.get("kind") in ("normal", "easy")) / wsum_
    w_hard_ = sum(m_.get("weight", 0) for m_ in pool_ if m_.get("kind") == "hard") / wsum_
    if w_norm_ < 0.6 or w_hard_ > 0.3:
        err(f"live.dailyVariants.bossMood: 보통·쉬움 비율 ≥ 0.6, 어려움 ≤ 0.3(현재 {w_norm_:.2f}/{w_hard_:.2f})")
    for m_ in pool_:
        _ops_ok_(f"live.mood.{m_.get('id')}", m_.get("ops", {}))
        if m_.get("kind") not in ("normal", "easy", "hard"):
            err(f"live.mood.{m_.get('id')}.kind: normal|easy|hard")
        _live_text_(m_.get("nameKey", ""), 12)
        _live_text_(m_.get("lineKey", ""), 28)
    # 조합(감사 × 성격) 합산 범위와 팀장 직급별 결과의 공정성
    tl_ = next((b_ for b_ in T["bosses"]["bosses"] if b_.get("id") == "team_lead"), {})
    tls_ = tl_.get("sim", {})
    rs_ = [x_ for r_ in tl_.get("rankScaling", {}).values() if isinstance(r_, dict) for x_ in (r_.get("start", {}), r_.get("end", {}))]
    env_look_ = (min(x_.get("sim.lookSecRange", tls_["lookSecRange"])[0] for x_ in rs_), max(x_.get("sim.lookSecRange", tls_["lookSecRange"])[1] for x_ in rs_)) if rs_ else tuple(tls_["lookSecRange"])
    fcap_ = min(tls_.get("fake", {}).get("capChance", FAKE_CAP), FAKE_CAP)
    dcap_ = tls_.get("doubleLook", {}).get("capChance", 0)
    combos_, clipped_, comb_clip_, worst_tell_ = 0, 0, 0, 9.0
    for a_ in au_v_:
        for m_ in pool_:
            if BM_.get("avoidHardOnAuditHard") and a_.get("kind") == "hard" and m_.get("kind") == "hard":
                continue
            combos_ += 1
            ao_, mo_ = a_.get("ops", {}), m_.get("ops", {})
            idle_ = ao_.get("idleMul", 1) * mo_.get("idleMul", 1)
            # 합산 범위는 런타임이 자름(knobs.combinedMin/Max). 검사기는 잘리는 조합 수만 집계
            ll_ = ao_.get("longLookExtra", 0) + mo_.get("longLookExtra", 0)
            if not (KN_["idleMul"]["combinedMin"] - 1e-9 <= idle_ <= KN_["idleMul"]["combinedMax"] + 1e-9) \
                    or not (KN_["longLookExtra"]["combinedMin"] <= ll_ <= KN_["longLookExtra"]["combinedMax"]) \
                    or ao_.get("roamingExtra", 0) + mo_.get("roamingExtra", 0) > KN_["roamingExtra"].get("combinedMax", 1):
                comb_clip_ += 1
            for x_ in rs_ or [{}]:
                tr_ = x_.get("sim.tellSecRange", tls_["tellSecRange"])
                t_ = tr_[0] + ao_.get("tellSecAdd", 0) + mo_.get("tellSecAdd", 0)
                worst_tell_ = min(worst_tell_, t_)
                f_ = x_.get("sim.fake.chance", tls_.get("fake", {}).get("chance", 0)) + ao_.get("fakeChanceAdd", 0) + mo_.get("fakeChanceAdd", 0)
                d_ = x_.get("sim.doubleLook.chance", tls_.get("doubleLook", {}).get("chance", 0)) + ao_.get("doubleLookChanceAdd", 0) + mo_.get("doubleLookChanceAdd", 0)
                if f_ > fcap_ + 1e-9 or d_ > dcap_ + 1e-9:
                    clipped_ += 1
    if worst_tell_ < MIN_TELL:
        err(f"live 변형: 팀장 전조 최소 {worst_tell_:.2f}초 < {MIN_TELL}(전조 ≥ 0.4초)")
    # ① 고스트 레이스
    gr_r_ = GRc_.get("rules", {})
    if any(gr_r_.get(f_) is not False for f_ in ("affectsJudgement", "interactsWithBosses", "blocksMovement", "visibleToNpcs")):
        err("live.ghostRace.rules: 판정·상사·이동·NPC 시야 영향 모두 false")
    if GRc_.get("runRules") != "ghost.practice" or gr_r_.get("compare") != "display_only":
        err("live.ghostRace: 체험 판 규칙(기록·아이템 없음)·비교는 표시만")
    gg_ = GRc_.get("ghosts", {})
    if gg_.get("top", 9) > 3 or gg_.get("friendsMax", 9) > 5 or gg_.get("maxOnScreen", 99) > 8:
        err("live.ghostRace.ghosts: 상위 ≤ 3, 친구 ≤ 5, 화면 ≤ 8(D-049 화면 안 인원)")
    vr_ = GRc_.get("map", {}).get("virtualDayRange", [0, 0])
    am_ = next((r_["dayRange"] for r_ in T["ranks"]["ranks"] if r_["id"] == "assistant_manager"), [16, 27])
    if not (T["days"]["generator"]["appliesFromDay"] <= vr_[0] <= vr_[1] <= am_[1]) or GRc_.get("unlockAfterDay", 0) < vr_[0] - 1:
        err("live.ghostRace.map.virtualDayRange: 생성 맵 시작 ~ 대리 끝 안, 해금은 그 앞 일차 완료 뒤")
    gu_ = GRc_.get("upload", {})
    if gu_.get("maxPerUserPerDay", 99) > 5 or gu_.get("retentionDays", 99) > 2:
        err("live.ghostRace.upload: 하루 ≤ 5회, 보관 ≤ 2일")
    gv_ = GRc_.get("validate", {})
    if not {"path_on_walkable_tiles", "ends_at_exit", "time_ge_floor_min"} <= set(gv_.get("client", [])) or gv_.get("fetchTopN", 0) < gg_.get("top", 3) * 2:
        err("live.ghostRace.validate: 받는 쪽 검증 3종, 예비 포함 상위 ≥ 2배 받기")
    if gv_.get("timeMaxSec", 999) < rec_.get("maxRunSec", 0) and gv_.get("timeMaxSec", 0) < 95:
        err("live.ghostRace.validate.timeMaxSec ≥ 95(판 최대)")
    # ④ 주간 리그
    lsc_ = LG_.get("score", {})
    if lsc_.get("unit") != "stars" or lsc_.get("dailyMax") != lsc_.get("bestRunsPerDay", 0) * 3 or lsc_.get("weeklyMax") != lsc_.get("dailyMax", 0) * 7:
        err("live.league.score: 별 단위, dailyMax = 하루 판 수 × 3, weeklyMax = dailyMax × 7")
    if LG_.get("optIn") is not True or not (20 <= LG_.get("group", {}).get("size", 0) <= 50):
        err("live.league: 참가 동의(optIn) 필수, 그룹 20~50명")
    lst_ = LG_.get("standings", {})
    if lst_.get("zeroScoreRanked") is not False or lst_.get("minMembersForSteady", 0) < lst_.get("minMembersForTop", 99):
        err("live.league.standings: 0점 순위 없음, 꾸준 칭호 최소 인원 ≥ 상위 칭호 최소 인원")
    if any(t_.get("range", "").startswith(("last", "bottom")) for t_ in LG_.get("titles", [])) or any(t_.get("id") == "steady" and t_.get("scoreBased") is not False for t_ in LG_.get("titles", [])):
        err("live.league.titles: 하위 순위 칭호 금지, 참여 칭호는 점수 무관(T-272 compliance T4)")
    for b_, nm_ in ((LG_, "league"), (GRc_, "ghostRace")):
        if not all(b_.get("screenRules", {}).get(f_) is True for f_ in ("noAds", "noPurchase", "noRetryNudge")):
            err(f"live.{nm_}.screenRules: 순위·칭호·결과 화면 광고·결제·재도전 재촉 금지(T-272 T12·T13)")
    for k_ in ("joinPrivacyKey", "itemsNoteKey"):
        _live_text_(LG_.get(k_, ""), 40)
    gcs_ = GRc_.get("consent", {})
    if gcs_.get("noticeOnFirstEntry") is not True or gcs_.get("offMeans") != "view_only":
        err("live.ghostRace.consent: 첫 진입 고지, 끄면 보기만(T-272 T2)")
    for k_ in ("noticeTitleKey", "noticeBodyKey", "settingsNoteKey", "uploadToggleKey"):
        _live_text_(gcs_.get(k_, ""), 40)
    if "2일" not in S.get(gcs_.get("noticeBodyKey", ""), "") or "2일" not in S.get("live.race.note", ""):
        err("live.race: 고지·안내 문구에 보관 2일 명시(T-272 T1·T2)")
    if "2주" not in S.get(LG_.get("joinPrivacyKey", ""), ""):
        err("live.league.joinPrivacyKey: 보관 2주 명시(T-272 T3)")
    if BM_.get("showWeights") is not False:
        err("live.dailyVariants.bossMood.showWeights: false(비중 비표시)")
    for t_ in LG_.get("titles", []):
        _live_text_(t_.get("nameKey", ""), 12)
        if not str(t_.get("icon", "")).startswith("ui_icon_"):
            err(f"live.league.titles.{t_.get('id')}: icon=ui_icon_*")
    if LG_.get("close", {}).get("mode") != "lazy_on_read":
        err("live.league.close: lazy_on_read(주간 마감 일괄 쓰기 없음, D1 쓰기 한도)")
    # ③ 친구 고자질 동료
    i3_ = next((i_ for i_ in T["interrupts"]["interrupts"] if i_.get("id") == FS_.get("rules", {}).get("inheritsInterrupt")), None)
    if i3_ is None:
        err("live.friendSnitch.rules.inheritsInterrupt: INT-03 없음")
    else:
        if FS_.get("minDay", 0) < i3_.get("unlockDay", 99):
            err("live.friendSnitch.minDay ≥ INT-03 unlockDay")
        if i3_.get("tell", {}).get("sec", 0) < MIN_TELL:
            err("live.friendSnitch: INT-03 전조 < 0.4초")
    ff_ = FS_.get("filters", {})
    if not {"restroom", "locker_room", "fitness", "exec_office", "gate", "exit"} <= set(ff_.get("forbiddenZones", [])):
        err("live.friendSnitch.filters.forbiddenZones: 시설·임원실·게이트·출구 포함")
    if ff_.get("minTilesFromPlayerSeat", 0) < 3 or ff_.get("noChokeTile") is not True or ff_.get("minValidStops", 0) < 1 or ff_.get("fallback") != "default_patrol":
        err("live.friendSnitch.filters: 자리 3칸 밖, 출구 단절점 금지, 부족하면 기본 동료")
    fro_ = FS_.get("route", {})
    sn_ = next((n_ for n_ in T["npcs"]["npcs"] if n_.get("id") == "snitch"), {}) if isinstance(T["npcs"].get("npcs"), list) else {}
    if fro_.get("pathfinding") != "own_bfs" or fro_.get("returnToSeatBeforeLeaveSec", 0) < 4 or sn_.get("sim", {}).get("speedTilesPerSec", 9) > rules["playerSpeedTilesPerSec"] * 0.6:
        err("live.friendSnitch.route: 자기 길찾기·자기 속도(≤ 플레이어 60%)·퇴근 4초 전 자리 복귀")
    for k_ in ("lendNoteKey", "lendRevokeKey"):
        _live_text_(FS_.get(k_, ""), 40)
    frl_ = FS_.get("rules", {})
    if frl_.get("coneActiveIn") != ["look"] or frl_.get("offscreenNoJudgement") is not True or frl_.get("tattleCapUnchanged") is not True:
        err("live.friendSnitch.rules: 콘은 look 상태만, 화면 밖 무판정, 고자질 하루 상한 불변")
    LIVE_REPORT.append(f"라이브 {'켜짐' if LIVE_.get('enabled') else '꺼짐'} · 감사 {len(au_v_) - 1} · 상사 성격 {len(pool_)}(보통·쉬움 {w_norm_:.2f}) · 조합 {combos_} · 팀장 전조 최소 {worst_tell_:.2f}초 · 합산 자름 조합 {comb_clip_} · 페이크/연속 상한에 잘린 직급×조합 {clipped_} · 문구 live.* {sum(1 for k_ in S if k_.startswith('live.'))}")
# ── T-286 로컬 긴장 요소 4종(REQ-041, D-211, design/local-tension-spec.md) ──
TEN_ = T.get("tension")
TEN_REPORT = []
TEN_LAUNCH_ = "긴장 끔"
if TEN_ is None:
    err("tension.json 없음(T-286)")
    TEN_ = {}
if TEN_:
    OR_, WC_, GZ_, HD_ = (TEN_.get(k_, {}) or {} for k_ in ("overtimeReturn", "waitCall", "graze", "hide"))
    # T-299(D-214): 출시 설정 = 플래그. ①②③ 켬 허용, ④는 BUG-060·062 수정(pattern·missionTimers) 전제
    if HD_.get("enabled") and (HD_.get("check", {}).get("fake", {}).get("mode") != "pattern" or HD_.get("whileHidden", {}).get("missionTimers") != "paused"):
        err("tension.hide.enabled: 페이크 pattern·숨은 동안 미션 타이머 정지 필요(D-214, BUG-060·062)")
    if any(b_.get("enabled") for b_ in (OR_, WC_, GZ_, HD_)) and not TEN_.get("enabled"):
        warns.append("tension: 블록이 켜져 있지만 전역 enabled false라 동작 안 함")
    TEN_LAUNCH_ = ("긴장 " + ("켬(" + "·".join(k_ for k_, b_ in (("①", OR_), ("②", WC_), ("③", GZ_), ("④", HD_), ("⑤", TEN_.get("noiseGauge", {})), ("⑥", TEN_.get("elevatorBoss", {})), ("⑦", TEN_.get("coWalk", {})), ("⑧", TEN_.get("powerSave", {}))) if b_.get("enabled")) + ")" if TEN_.get("enabled") else "끔"))
    FA_ = TEN_.get("fairness", {})
    if FA_.get("minTellSec") != MIN_TELL or FA_.get("fakeCap") != FAKE_CAP or FA_.get("offscreenNoJudgement") is not True or FA_.get("stopIsDisguise") is not True:
        err("tension.fairness: minTellSec·fakeCap = rules 값, offscreenNoJudgement·stopIsDisguise true(공정성 가드 불변)")
    MIN_NOTICE_ = FA_.get("minNoticeSec", 0)
    if MIN_NOTICE_ < 0.6:
        err("tension.fairness.minNoticeSec ≥ 0.6(REQ-041 예고)")
    JS_ = FA_.get("noJumpScare", {})
    if JS_.get("maxSfxVolume", 1) > 0.5 or JS_.get("minSfxFadeInSec", 0) < 0.1 or JS_.get("maxZoom", 9) > 1.08 or JS_.get("noFlash") is not True or JS_.get("noShake") is not True:
        err("tension.fairness.noJumpScare: 볼륨 ≤ 0.5·페이드 인 ≥ 0.1·줌 ≤ 1.08·번쩍임/흔들림 금지")
    # 보상·확률형 필드 금지(fake 아래 chance만 허용)
    _ten_banned_ = re.compile(r"reward|prize|point|bonus|gacha|score|prob|chance", re.I)
    for p_, k_, v_ in walk_json(TEN_):
        if _ten_banned_.search(k_) and not (k_ in ("chance", "capChance") and ".fake" in p_) and not k_.startswith("_") and not k_.endswith("Unchanged"):
            err(f"tension{p_}: 보상·점수·확률 필드 금지(결정적 연출·규칙만, 페이크 제외)")
        if k_ in ("tellSec", "peekTellSec", "turnTellSec", "minLeadSec") and isinstance(v_, (int, float)) and v_ < MIN_TELL:
            err(f"tension{p_}: 전조 {v_} < {MIN_TELL}")
        if k_ in ("chance", "capChance") and ".fake" in p_ and isinstance(v_, (int, float)) and v_ > FAKE_CAP:
            err(f"tension{p_}: 페이크 {v_} > 전역 상한 {FAKE_CAP}")
    for b_ in (OR_, WC_, GZ_, HD_):
        for p_, k_, v_ in walk_json(b_):
            if k_ in ("lineKeys",) and isinstance(v_, list):
                for s_ in v_:
                    _fun_text_ok(s_)
            if isinstance(v_, str) and k_.endswith("Key") and v_.startswith("tension."):
                _fun_text_ok(v_)
    for k_, v_ in S.items():
        if k_.startswith("tension.") and not font_ok(v_):
            err(f"strings.{k_}: 비트맵 글꼴 밖 글자")
    RANK_IDS_ = [r_["id"] for r_ in T["ranks"]["ranks"]]
    # ① 야근 팀 복귀
    BR_ = OR_.get("byRank", {})
    if set(BR_) != set(RANK_IDS_):
        err("tension.overtimeReturn.byRank: 직급 7종 모두 필요")
    or_max_ = {}
    for r_, se_ in BR_.items():
        for side_ in ("start", "end"):
            x_ = se_.get(side_, {})
            if not (0 <= x_.get("max", -1) <= 3):
                err(f"tension.overtimeReturn.byRank.{r_}.{side_}.max 0~3(화면 8명·층 12명 상한, D-049)")
            if x_.get("max", 0) > 0 and (x_.get("intervalSec", 0) < 2 or x_.get("firstAtLateSec", -1) < 0 or x_.get("firstAtLateSec", 0) + (x_["max"] - 1) * x_["intervalSec"] > 20):
                err(f"tension.overtimeReturn.byRank.{r_}.{side_}: 간격 ≥ 2초(T-294), 마지막 복귀 ≤ 18:20(야근 기준 L=20)")
        or_max_[r_] = max(se_.get("start", {}).get("max", 0), se_.get("end", {}).get("max", 0))
    if or_max_.get("intern", 0) != 0 or OR_.get("fromDay", 0) < 6:
        err("tension.overtimeReturn: 인턴 주간(1~5일) 제외(fromDay ≥ 6, intern max 0)")
    if sum(or_max_.values()) == 0:
        err("tension.overtimeReturn: 모든 직급 0명(켜도 효과 없음, BUG-059)")
    # T-297(D-212): 직급별 배율로 난이도를 조절하므로 인원 단조 조건 대신, 인원이 있는 직급은 배율을 명시(사원 제외 시 팀장 배율 미만)
    gbr_ = (OR_.get("walker", {}).get("cone", {}).get("gazeMultiplierByRank") or {})
    for r_ in RANK_IDS_:
        if r_ not in ("intern", "staff") and or_max_.get(r_, 0) > 0 and not (0 < gbr_.get(r_, 0) <= 0.75):
            err(f"tension.overtimeReturn: {r_} 복귀자 있으면 gazeMultiplierByRank 0~0.75 필요(D-212, 16~30일 적발 +1%p 이하)")
        if r_ not in ("intern", "staff") and or_max_.get(r_, 0) > 2:
            err(f"tension.overtimeReturn: {r_} 최대 2명(D-212, 2명 이상은 출시 후 판단)")
    b16_ = TEN_.get("targets", {}).get("band16to30", {})
    if b16_.get("disguiseBotCaughtMaxIncreasePp", 99) > 1 or b16_.get("disguiseBotLeaveDropMaxPp", 99) > 5:
        err("tension.targets.band16to30: 끔 대비 위장 적발 +1%p·칼퇴 하락 5%p 이하(D-212)")
    SP_ = OR_.get("spawn", {})
    if SP_.get("offscreenOnly") is not True or SP_.get("offscreenMarginTiles", 0) < 1 or not {"gate_hall", "lobby"} <= set(SP_.get("forbidZones", [])):
        err("tension.overtimeReturn.spawn: 화면 밖 생성(여유 ≥ 1칸)·게이트 홀/로비 금지")
    wk_ = OR_.get("walker", {})
    lead_ = SP_.get("offscreenMarginTiles", 0) / max(wk_.get("speedTilesPerSec", 99), 0.1)
    if OR_.get("offscreenArrow", {}).get("minLeadSec", 0) < MIN_NOTICE_ or OR_.get("announceSec", 0) + lead_ < MIN_NOTICE_:
        err("tension.overtimeReturn: 화살표 선행 ≥ 0.6초(예고)")
    if wk_.get("speedTilesPerSec", 99) >= rules["playerSpeedTilesPerSec"]:
        err("tension.overtimeReturn.walker: 속도 < 플레이어(움직이는 플레이어를 뒤에서 따라잡지 않음)")
    tlc_ = next(b_ for b_ in T["bosses"]["bosses"] if b_["id"] == "team_lead")["sim"]
    if wk_.get("cone", {}).get("range", 9) > 3 or wk_.get("cone", {}).get("gazeMultiplier", 9) > tlc_.get("gazeMultiplier", 1.0) or wk_.get("cone", {}).get("halfAngleDeg", 99) > 25:
        err("tension.overtimeReturn.walker.cone: 거리 ≤ 3·반각 ≤ 25°·배율 ≤ 팀장(T-294 정면 대면형, 팀장 콘 5칸보다 작게)")
    for r_, g_ in (wk_.get("cone", {}).get("gazeMultiplierByRank") or {}).items():
        if r_ not in RANK_IDS_ or not isinstance(g_, (int, float)) or not (0 < g_ <= tlc_.get("gazeMultiplier", 1.0)):
            err(f"tension.overtimeReturn.walker.cone.gazeMultiplierByRank.{r_}: 직급 id·0 < 배율 ≤ 팀장(T-296)")
    if not (hhmm_ := OR_.get("startClock", "18:00")) or not ("17:48" <= hhmm_ <= "18:05"):
        err("tension.overtimeReturn.startClock: 17:48(퇴근 구간 시작)~18:05")
    if not (OR_.get("caps", {}).get("countsTowardFloorCap") and OR_.get("caps", {}).get("countsTowardScreenCap")):
        err("tension.overtimeReturn.caps: 층·화면 인원 상한에 포함(D-049)")
    spot_ids_ = set()
    for m_ in T["layout"].get("modules", []):
        spot_ids_ |= set((m_.get("spots") or {}).keys())
    for m_ in T["maps"]["maps"]:
        spot_ids_ |= set((m_.get("spots") or {}).keys())
    for s_ in SP_.get("entries", []) + OR_.get("destinations", []):
        if s_ not in spot_ids_:
            err(f"tension.overtimeReturn: 스팟 '{s_}'이 layout·maps 어디에도 없음")
        if s_ in ("gate_use", "elevator_main_use", "guard_post", "ceo_lift_stop"):
            err(f"tension.overtimeReturn: 출구 쪽 스팟 '{s_}' 금지")
    # ② 잠깐만!
    if WC_.get("maxPerDay") != 1 or WC_.get("fromDay", 0) < 6:
        err("tension.waitCall: 하루 1회·6일차부터")
    if WC_.get("tellSec", 0) < MIN_NOTICE_ or WC_.get("decideSec", 0) < 0.8:
        err("tension.waitCall: 예고 ≥ 0.6초·선택 창 ≥ 0.8초")
    band_ = WC_.get("trigger", {}).get("pathTilesToGate", [0, 0])
    if band_[0] < 2 or band_[1] / rules["playerSpeedTilesPerSec"] < WC_.get("tellSec", 0) + WC_.get("decideSec", 0) - 0.2:
        err("tension.waitCall.trigger.pathTilesToGate: 시작 칸 ÷ 3.0 ≥ 예고 + 선택 − 0.2(그대로 걸으면 선택 끝 무렵 게이트)")
    if sch_hash_ := WC_.get("schedule", {}).get("hash"):
        if sch_hash_ != "fnv1a32_fmix32":
            err("tension.waitCall.schedule.hash: fnv1a32_fmix32(검사기 발생표와 같은 식)")
    if WC_.get("decideRule", {}).get("disguiseIf") != "stopped_for_sec":
        err("tension.waitCall.decideRule: 위장 = 멈춤(정지 = 위장 원칙)")
    da_ = WC_.get("dash", {})
    if da_.get("suspicionAdd", 1) != 0 or not (0.5 <= da_.get("gateWindowMul", 0) < 1) or da_.get("gateWindowAttempts") != 1:
        err("tension.waitCall.dash: 의심 0(부르는 사람이 화면 밖일 수 있음), 게이트 칸 ×0.5~1 · 1회만")
    if WC_.get("disguise", {}).get("suspicionPerSec", 1) != 0:
        err("tension.waitCall.disguise: 대화 중 의심 0(D-043)")
    for c_ in WC_.get("callers", []):
        if c_ not in {b_["id"] for b_ in T["bosses"]["bosses"]} or c_ == "ceo":
            err(f"tension.waitCall.callers: '{c_}' 상사 id 아님 또는 대표님")
    sch_ = WC_.get("schedule", {})
    otm_ = sch_.get("onIfModTen", {})
    wc_days_, prev_, wc_by_rank_ = [], False, {}
    ceo_wd_ = next(b_ for b_ in T["bosses"]["bosses"] if b_["id"] == "ceo")["occurrence"]["scheduledWeekday"]
    ceo_debut_ = next((x_["day"] for x_ in T["days"]["generator"].get("debuts", []) if x_.get("bossId") == "ceo"), 1)
    if "skipIfLeaveInterrupts" in sch_:
        err("tension.waitCall.schedule.skipIfLeaveInterrupts: T-291 폐지(16일~ INT-01 상시라 발생 3일) → int01Guard 사용")
    g01_ = WC_.get("int01Guard", {})
    if g01_.get("deferWhileInt01Active") is not True or g01_.get("int01BlockedDuringAndAfterSec", 0) < 2 or not g01_.get("recentInt01CallKey"):
        err("tension.waitCall.int01Guard: INT-01 진행 중 미룸·잠깐만 중/후 INT-01 금지(≥ 2초)·재호출 문구 필요")
    auth_ = {d_["day"]: d_ for d_ in T["days"]["authoredDays"]}
    for d_ in range(1, 65):
        rk_ = next((r_["id"] for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1])), None)
        base_ = d_ >= WC_.get("fromDay", 6) and fmix32(fnv1a32(sch_.get("seedFormat", "waitcall-{day}").replace("{day}", str(d_)))) % 10 < otm_.get(rk_, 0)
        ceo_sched_ = sch_.get("skipOnCeoDay") and d_ >= ceo_debut_ and (d_ - 1) % 5 == ceo_wd_
        on_ = base_ and not ceo_sched_ and not (prev_ and sch_.get("noConsecutiveDays"))
        prev_ = on_
        if on_:
            wc_days_.append(d_)
        a_ = wc_by_rank_.setdefault(rk_, [0, 0])
        a_[1] += 1 if d_ >= WC_.get("fromDay", 6) else 0
        a_[0] += 1 if on_ else 0
    for rk_, (n_, tot_) in wc_by_rank_.items():
        if tot_ and not (0.15 <= n_ / tot_ <= 0.5):
            err(f"tension.waitCall: {rk_} 발생 비율 {n_}/{tot_}가 15~50% 밖(onIfModTen 조정)")
    if not (15 <= len(wc_days_) <= 20):
        err(f"tension.waitCall: 6~64일 발생 {len(wc_days_)}일이 15~20 밖(T-291)")
    if any(b_ - a_ == 1 for a_, b_ in zip(wc_days_, wc_days_[1:])) and sch_.get("noConsecutiveDays"):
        err("tension.waitCall: 연속 발생 날 있음(noConsecutiveDays)")
    # ③ 스침
    if GZ_.get("judgementUnchanged") is not True or GZ_.get("scoreUnchanged") is not True:
        err("tension.graze: 판정·점수 불변 명시 필요")
    cd_ = GZ_.get("condition", {})
    if cd_.get("ownerOnScreen") is not True or cd_.get("playerInsideCone") is not False or cd_.get("edgeDistTiles", 9) > 1.0:
        err("tension.graze.condition: 화면 안 콘 주인·콘 밖·가장자리 ≤ 1칸")
    if not (0.5 <= GZ_.get("slowMoScale", 0) < 1) or GZ_.get("slowMoSec", 9) > 0.8 or GZ_.get("cooldownSec", 0) < 3:
        err("tension.graze: 슬로 0.5~1배·≤ 0.8초·쿨다운 ≥ 3초")
    gz_add_ = GZ_.get("slowMoSec", 0) * (1 - GZ_.get("slowMoScale", 1)) * GZ_.get("maxPerDay", 0)
    if gz_add_ > 1.5:
        err(f"tension.graze: 하루 추가 실제 시간 {gz_add_:.2f}초 > 1.5(판 95초 여유)")
    if GZ_.get("zoom", {}).get("scale", 9) > JS_.get("maxZoom", 1.08) or GZ_.get("breath", {}).get("volume", 9) > JS_.get("maxSfxVolume", 0.5) or GZ_.get("breath", {}).get("fadeInSec", 0) < JS_.get("minSfxFadeInSec", 0.1):
        err("tension.graze: 줌·숨소리 볼륨·페이드 인이 점프스케어 가드 밖")
    if not GZ_.get("breath", {}).get("captionKey"):
        err("tension.graze.breath.captionKey: 무음 대응 시각 짝 필요(visualCues.alwaysOn)")
    # ④ 숨는 곳
    if HD_.get("fromDay", 0) < 6:
        err("tension.hide.fromDay ≥ 6(인턴 주간 제외)")
    PL_ = HD_.get("placement", {})
    fac_zones_ = {"restroom", "restroom_a", "restroom_b", "locker_room", "locker_a", "locker_b", "fitness"}
    if not fac_zones_ <= set(PL_.get("excludeZones", [])) or PL_.get("genderNeutralOnly") is not True or PL_.get("minDistFromFacilityDoorTiles", 0) < 2:
        err("tension.hide.placement: 성별 시설 구역 전부 제외·문 2칸·genderNeutralOnly(D-087 대칭, D-095 시설 금지 구역)")
    if not {"gate_hall", "lobby"} <= set(PL_.get("excludeZones", [])):
        err("tension.hide.placement: 게이트 홀·로비 제외")
    for kd_ in HD_.get("kinds", []):
        if kd_.get("anchorSpot") not in spot_ids_:
            err(f"tension.hide.kinds.{kd_.get('id')}: 기준 스팟 '{kd_.get('anchorSpot')}' 없음")
        if any(w_ in kd_.get("anchorSpot", "") for w_ in ("restroom", "locker", "shower")):
            err(f"tension.hide.kinds.{kd_.get('id')}: 시설 스팟 금지(D-087)")
        nm_ = S.get(kd_.get("nameKey", ""), "")
        if any(w_ in nm_ for w_ in T["strings.ko"]["copyRules"]["facilityCombo"]["facilityWords"]):
            err(f"tension.hide.kinds.{kd_.get('id')}: 이름에 시설 단어 금지")
    if set(HD_.get("spotsByRank", {})) != set(RANK_IDS_) - {"intern"} or any(not (1 <= v_ <= 3) for v_ in HD_.get("spotsByRank", {}).values()):
        err("tension.hide.spotsByRank: 사원~임원 1~3곳")
    LM_ = HD_.get("limits", {})
    if LM_.get("maxHideSec", 99) > 8 or LM_.get("dailyHideSecCap", 99) > 20 or LM_.get("dailyEntries", 99) > 5 or LM_.get("stuffyWarnSec", 99) >= LM_.get("maxHideSec", 0):
        err("tension.hide.limits: 1회 ≤ 8초·하루 ≤ 20초·≤ 5회·답답 경고 < 상한(남용 방지)")
    wh_ = HD_.get("whileHidden", {})
    if wh_.get("workProgress") is not False or wh_.get("suspicionDecayPerSec", 9) > 0.08:
        err("tension.hide.whileHidden: 업무 멈춤·감소 ≤ 0.08/초")
    if wh_.get("suspicionDecayPerSec", 0) * LM_.get("dailyHideSecCap", 0) > LM_.get("dailyExtraDecayCap", 0) + rules["suspicion"]["decayPerSec"] * LM_.get("dailyHideSecCap", 0) + 1e-9 and LM_.get("dailyExtraDecayCap", 9) > 0.5:
        err("tension.hide.limits.dailyExtraDecayCap ≤ 0.5")
    CK_ = HD_.get("check", {})
    if CK_.get("tellSec", 0) < MIN_NOTICE_ or CK_.get("peekTellSec", 0) < MIN_TELL:
        err("tension.hide.check: 확인 전조 ≥ 0.6·들여다보기 전조 ≥ 0.4")
    if CK_.get("minEscapeSec", 0) < CK_.get("tellSec", 0) + CK_.get("peekTellSec", 0) or CK_.get("minEscapeSec", 0) < HD_.get("exitSec", 9) + 1.0:
        err("tension.hide.check.minEscapeSec ≥ 전조 + 들여다보기 전조, ≥ 나오기 + 1.0초")
    if CK_.get("peekOffscreenNoJudgement") is not True or CK_.get("coneWhileChecking") is not False:
        err("tension.hide.check: 화면 밖 들여다보기 무판정·확인 걷기 중 콘 없음")
    if CK_.get("triggers", {}).get("hiddenOverSec", 99) + CK_.get("minEscapeSec", 0) > LM_.get("maxHideSec", 0) + 0.5:
        err("tension.hide.check.triggers.hiddenOverSec: + 최소 여유가 1회 상한 + 0.5 안(확인이 닿을 수 있어야 함)")
    for c_ in CK_.get("checkers", []):
        if c_ not in {b_["id"] for b_ in T["bosses"]["bosses"]} or c_ == "ceo":
            err(f"tension.hide.check.checkers: '{c_}' 상사 id 아님 또는 대표님(CEO 생존율 보호)")
    of_ = CK_.get("onFound", {})
    if of_.get("suspicionClampMax", 1) > 0.8 or of_.get("suspicionAdd", 1) > 0.5 or of_.get("talkSec", 0) < 1.0 or of_.get("checkerConeOffUntilSeat") is not True:
        err("tension.hide.check.onFound: 상한 ≤ 0.8·의심 +0.5 이하·핑계 대화 ≥ 1초·확인 상사 복귀까지 콘 꺼짐(D-214 들킨 뒤 회복 여유)")
    fk_ = CK_.get("fake", {})
    if fk_.get("mode") == "pattern":
        pt_ = fk_.get("pattern", {})
        md_, dm_, of2_ = pt_.get("mod", 1), pt_.get("dayMul", 0), pt_.get("offset", 0)
        if md_ < 3 or 1 / md_ > fk_.get("capChance", 0) + 1e-9:
            err("tension.hide.check.fake.pattern: 비율 1/mod ≤ capChance, mod ≥ 3(같은 날 연속 불가)")
        first_ = [d_ for d_ in range(HD_.get("fromDay", 6), 65) if (dm_ * d_ + of2_) % md_ == 0]
        if any(b2_ - a2_ == 1 for a2_, b2_ in zip(first_, first_[1:])):
            err(f"tension.hide.check.fake.pattern: 첫 확인 페이크가 연속 날 {first_[:8]}(BUG-062)")
    # 기존 fun.json 블록과 이름 겹침 금지
    for k_ in ("overtimeReturn", "waitCall", "graze", "hide"):
        if k_ in T.get("fun", {}):
            err(f"fun.json에 {k_} 블록이 함께 있음(tension.json 한 곳에만)")
    TEN_REPORT.append(f"로컬 긴장 {'켜짐' if TEN_.get('enabled') else '꺼짐'} · 복귀 최대 " + "/".join(str(or_max_.get(r_, 0)) for r_ in RANK_IDS_) + f" · 잠깐만 발생 {len(wc_days_)}일(6~64일, " + " ".join(f"{r_} {n_}/{t_}" for r_, (n_, t_) in wc_by_rank_.items() if t_) + f") · 날짜 {wc_days_} · 스침 하루 추가 ≤ {gz_add_:.2f}초 · 숨기 1회 {LM_.get('maxHideSec')}초/하루 {LM_.get('dailyHideSecCap')}초 · 확인 여유 ≥ {CK_.get('minEscapeSec')}초 · 문구 tension.* {sum(1 for k_ in S if k_.startswith('tension.'))}")
# ── T-299 로컬 긴장 2차 4종(REQ-042, D-213, design/local-tension-spec.md §8~) ──
if TEN_:
    NG_, EB_, CW_, PS_ = (TEN_.get(k_, {}) or {} for k_ in ("noiseGauge", "elevatorBoss", "coWalk", "powerSave"))
    # T-306(D-217): ④⑤⑥⑧ 출시 켬 허용. ⑦은 출시 설정과 함께 16~30일 적발 +1.2p라 끔 유지
    if CW_.get("enabled"):
        err("tension: coWalk는 끔 유지(D-217, 출시 설정 동반 시 16~30일 적발 기준 초과)")
    NH_ = FA_.get("noHorror", {})
    if NH_.get("maxDimAlpha", 1) > 0.35 or not (NH_.get("bossesAlwaysVisible") and NH_.get("conesAlwaysVisible") and NH_.get("noFlicker")):
        err("tension.fairness.noHorror: 어둡게 ≤ 0.35·상사/콘 항상 보임·깜빡임 금지(REQ-042 ④)")
    boss_ids_ = {b_["id"] for b_ in T["bosses"]["bosses"]}
    for b_ in (NG_, EB_, CW_, PS_):
        if b_.get("fromDay", 0) < 6:
            err("tension 2차: fromDay ≥ 6(인턴 주간 제외)")
        for p_, k_, v_ in walk_json(b_):
            if k_ in ("lineKeys",) and isinstance(v_, list):
                for s_ in v_:
                    _fun_text_ok(s_)
            if isinstance(v_, str) and k_.endswith("Key") and v_.startswith("tension."):
                _fun_text_ok(v_)
            if k_ in ("warnSec",) and isinstance(v_, (int, float)) and v_ < MIN_TELL:
                err(f"tension 2차{p_}: 예고 {v_} < {MIN_TELL}")
    _horror_ = re.compile(r"귀신|유령|공포|비명|소름|으스스|오싹|괴담|저주")
    for k_, v_ in S.items():
        if k_.startswith(("tension.power.", "tension.noise.", "tension.elev.", "tension.cowalk.")) and _horror_.search(v_):
            err(f"strings.{k_}: 공포 톤 단어 금지(REQ-042)")
    if len(S.get("tension.elev.stairs", "")) > 6:
        err("strings.tension.elev.stairs: 버튼 6자 이내")
    # ① 소음
    tr_ = NG_.get("trigger", {})
    if tr_.get("tellSec", 0) < MIN_TELL or tr_.get("fake") is not False or "ceo" in tr_.get("listeners", []) or any(l_ not in boss_ids_ for l_ in tr_.get("listeners", [])):
        err("tension.noiseGauge.trigger: 전조 ≥ 0.4·페이크 없음·대표님 제외·상사 id")
    if not (0 < NG_.get("warnAt", 1) < tr_.get("at", 1)) or NG_.get("decayStoppedPerSec", 0) <= 0:
        err("tension.noiseGauge: 경고 < 발동, 멈추면 감소(정지 = 위장)")
    full_tiles_ = 1 / max(NG_.get("gainPerTile", 1), 1e-6)
    if full_tiles_ < 15 or tr_.get("maxPerDay", 9) > 3 or tr_.get("cooldownSec", 0) < 8 or tr_.get("notWithinSecOfOwnLook", 0) < 1.5:
        err("tension.noiseGauge: 가득 ≥ 15칸·하루 ≤ 3회·쿨다운 ≥ 8초·평소 보기와 ≥ 1.5초 간격")
    # ② 엘리베이터
    eo_ = EB_.get("outcomes", {})
    if EB_.get("tellSec", 0) < MIN_NOTICE_ or any(eo_.get(k_, {}).get("suspicionAdd", 1) != 0 for k_ in ("disguise", "stairs", "walkIn")):
        err("tension.elevatorBoss: 예고 ≥ 0.6·결과 의심 0(게이트 뒤 로비 안전)")
    extra_ = max(eo_.get("disguise", {}).get("waitSec", 0), eo_.get("stairs", {}).get("exitSec", 0), eo_.get("walkIn", {}).get("talkSec", 0))
    er_ = T["fun"].get("elevatorRush", {})
    if extra_ > er_.get("missedWaitSec", 3.0):
        err(f"tension.elevatorBoss: 최장 {extra_}초 > 엘리베이터 놓침 대기(판 95초 보호)")
    if EB_.get("choice", {}).get("disguiseIf") != "stopped_at_door_open":
        err("tension.elevatorBoss.choice: 위장 = 멈춤")
    for a_ in EB_.get("actorByDay", []):
        bd_ = next((b_ for b_ in T["bosses"]["bosses"] if b_["id"] == a_.get("actor")), None)
        if bd_ is None or a_.get("actor") == "ceo" or a_.get("fromDay", 0) < bd_.get("firstDay", 1):
            err(f"tension.elevatorBoss.actorByDay: {a_.get('actor')} 상사 id·대표님 금지·데뷔일 이후")
    es_ = EB_.get("schedule", {}); eb_days_, prev_ = [], False
    cw_days_ = []
    for d_ in range(1, 65):
        rk_ = next((r_["id"] for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1])), None)
        cs_ = d_ >= ceo_debut_ and (d_ - 1) % 5 == ceo_wd_
        b_ = d_ >= EB_.get("fromDay", 6) and fmix32(fnv1a32(es_.get("seedFormat", "elevboss-{day}").replace("{day}", str(d_)))) % 10 < es_.get("onIfModTen", {}).get(rk_, 0)
        on_ = b_ and not (es_.get("skipIfWaitCallDay") and d_ in wc_days_) and not (es_.get("skipOnCeoDay") and cs_) and not (prev_ and es_.get("noConsecutiveDays"))
        prev_ = on_
        if on_:
            eb_days_.append(d_)
        cs2_ = CW_.get("schedule", {})
        if d_ >= CW_.get("fromDay", 7) and fmix32(fnv1a32(cs2_.get("seedFormat", "cowalk-{day}").replace("{day}", str(d_)))) % 10 < cs2_.get("onIfModTen", 0) and not (cs2_.get("skipOnCeoDay") and cs_):
            cw_days_.append(d_)
    if set(eb_days_) & set(wc_days_):
        err("tension.elevatorBoss: 잠깐만 날과 겹침")
    if not (8 <= len(eb_days_) <= 20) or not (12 <= len(cw_days_) <= 30):
        err(f"tension 2차: 엘리베이터 상사 {len(eb_days_)}일(8~20)·같이 퇴근 {len(cw_days_)}일(12~30) 범위 밖(6~64일)")
    # ③ 같이 퇴근
    acc_ = next((n_ for n_ in T["npcs"]["npcs"] if n_["id"] == CW_.get("companion")), None)
    if acc_ is None or CW_.get("fromDay", 0) < (acc_.get("firstDay") or 1):
        err("tension.coWalk.companion: npcs id·등장일 이후")
    cv_ = CW_.get("cover", {})
    if cv_.get("renderEqualsJudgement") is not True or cv_.get("followMaxTiles", 9) > 1.5:
        err("tension.coWalk.cover: 보이는 것 = 판정·따라가기 ≤ 1.5칸")
    if not (1.5 <= CW_.get("speedTilesPerSec", 0) < rules["playerSpeedTilesPerSec"]) or CW_.get("chat", {}).get("warnSec", 0) < MIN_TELL:
        err("tension.coWalk: 동료 속도 1.5~플레이어 미만(느림이 대가)·말 걸기 예고 ≥ 0.4")
    # ④ 절전
    if PS_.get("dimAlpha", 1) > NH_.get("maxDimAlpha", 0.35) or PS_.get("fadeSec", 0) < 0.5:
        err("tension.powerSave: 어둡게 ≤ maxDimAlpha·페이드 ≥ 0.5초(번쩍임 금지)")
    if not ({"gate_hall", "lobby", "team"} | fac_zones_) <= set(PS_.get("excludeZones", [])) or set(PS_.get("zonePool", [])) & set(PS_.get("excludeZones", [])):
        err("tension.powerSave: 게이트 홀·로비·팀·성별 시설 제외(D-087), 후보와 제외 겹침 금지")
    if PS_.get("coneRangeReduceTiles", 9) > 1 or PS_.get("minConeRange", 0) < 2:
        err("tension.powerSave: 콘 −1칸 이하·최소 2칸")
    if PS_.get("sensor", {}).get("onAfterMovingSec", 0) < 0.4:
        err("tension.powerSave.sensor: 센서등 켜짐 ≥ 0.4초(예고)")
    TEN_REPORT.append(f"2차 · 소음 가득 {full_tiles_:.0f}칸 · 엘리베이터 상사 {len(eb_days_)}일 {eb_days_} · 같이 퇴근 {len(cw_days_)}일 · 절전 어둡게 {PS_.get('dimAlpha')} · 문구 tension.* {sum(1 for k_ in S if k_.startswith('tension.'))}")
# ── T-311(REQ-043·044, D-218~D-220) 연출(cinematics)·직책자 시나리오(scenario) ──
CIN_ = T.get("cinematics")
SCN_ = T.get("scenario")
SCN_CRACK_DAYS = [29, 31, 35, 37, 39, 45, 47, 49, 51, 55, 57, 59, 61]  # 사양 manager-scenario §1 표(28~64일)
_RANK_RANGES = [(r["id"], r.get("dayRange", [1, None])) for r in T["ranks"]["ranks"]]
_RANK_FIRST = {rg[0] for _, rg in _RANK_RANGES if rg and rg[0] and rg[0] > 1}
_DEBUTS = {d_["day"]: (d_["bossId"] + ("_2" if d_.get("instance") == 2 else "")) for d_ in T["days"]["generator"].get("debuts", []) if d_.get("type") == "boss_debut"}
_CEO_FROM = T["days"]["generator"].get("ceo", {}).get("debutDay", 28)
def _t311_ceo(day_):
    return day_ >= _CEO_FROM and (day_ - 1) % 5 == 2
def _t311_mode(day_):
    if not SCN_:
        return "normal"
    sd_ = SCN_.get("schedule", {})
    if day_ < sd_.get("fromDay", 28):
        return "normal"
    force_ = ("ceo_scheduled" in sd_.get("forceSneakOn", []) and _t311_ceo(day_)) or ("debut" in sd_.get("forceSneakOn", []) and day_ in _DEBUTS and day_ >= sd_.get("fromDay", 28))
    return "crackdown" if (not force_ and (day_ - 28) % 2 == 1) else "leadSneak"
_T311_BANNED = ["단속", "지켰", "하나만 더", "육아", "결혼", "엄마", "아빠", "남편", "아내", "와이프", "막내", "나이", "젊", "어린", "벌금", "혼나", "야근시"]
if CIN_ is not None:
    if CIN_.get("pick", {}).get("hash") != "fnv1a32_fmix32" or CIN_.get("pick", {}).get("seedFormat") != "cine-{slot}-{day}":
        err("cinematics.pick: hash fnv1a32_fmix32·seedFormat 'cine-{slot}-{day}'(결정론, 사양 §6)")
    sk_ = CIN_.get("skip", {})
    if sk_.get("tapAnywhere") is not True or not (0 <= sk_.get("ignoreFirstSec", 9) <= 0.3):
        err("cinematics.skip: 화면 아무 곳 탭 건너뛰기·처음 무시 ≤ 0.3초")
    fg_ = CIN_.get("fatigue", {})
    if fg_.get("noRepeatPrevDay") is not True or not (0.8 <= fg_.get("shortSec", 0) <= 1.5) or fg_.get("settingDefault") not in ("full", "short", "off"):
        err("cinematics.fatigue: noRepeatPrevDay true·짧은 판 0.8~1.5초·설정 기본값 full|short|off")
    _SCENES = {"floor_lobby", "floor_seat", "street", "transit", "card"}
    cine_warn_ = set()
    for slot_ in ("intro", "outro"):
        vs_ = CIN_.get(slot_, [])
        ids_ = [v_["id"] for v_ in vs_]
        if len(ids_) != len(set(ids_)):
            err(f"cinematics.{slot_}: 변형 id 중복")
        seen_g_, last_g_ = set(), None
        for v_ in vs_:  # 우선순위: 같은 group은 붙어 있어야 함(위에서부터 첫 일치 → 그 group 안에서 해시)
            g_ = v_.get("group")
            if g_ != last_g_ and g_ in seen_g_:
                err(f"cinematics.{slot_}.{v_['id']}: group '{g_}'가 떨어져 있음(우선순위 표 깨짐)")
            seen_g_.add(g_); last_g_ = g_
            w_ = f"cinematics.{slot_}.{v_['id']}"
            if not v_.get("when"):
                err(f"{w_}: when 비어 있음")
            fs_ = v_.get("fullSec", 0)
            if not (3.0 <= fs_ <= 4.5):
                err(f"{w_}: fullSec {fs_} (3.0~4.5, 사양 §2)")
            cuts_ = v_.get("cuts", [])
            t_ = 0.0
            for c_ in cuts_:
                if abs(c_["atSec"] - t_) > 1e-6 or c_["durSec"] <= 0:
                    err(f"{w_}: 컷 시각이 이어지지 않음(at {c_['atSec']}, 기대 {t_:.2f})")
                t_ = c_["atSec"] + c_["durSec"]
                if c_.get("scene") not in _SCENES:
                    err(f"{w_}: scene '{c_.get('scene')}' 없음")
                if c_.get("camera", {}).get("zoom", 1.0) > 1.1:
                    err(f"{w_}: 카메라 zoom > 1.1(흔들림·급확대 금지)")
                if c_.get("volume", 0) > 0.6:
                    err(f"{w_}: volume > 0.6(점프스케어 금지)")
                sf_ = c_.get("sfx")
                if sf_ and os.path.exists(AUDIO) and sf_ not in akeys:
                    if not sf_.startswith("sfx_"):  # sfx_ 키는 위 일반 검사가 ERROR. 새 소리(sting_overtime)는 사운드 후속이라 WARN
                        cine_warn_.add(f"소리 {sf_}")
                for a_ in c_.get("actors", []):
                    if "{" not in a_["sprite"] and os.path.exists(ANIMS) and f"{a_['sprite']}/{a_['anim']}" not in anim_keys:
                        cine_warn_.add(f"{a_['sprite']}/{a_['anim']}")
            if abs(t_ - fs_) > 1e-6:
                err(f"{w_}: 컷 합 {t_:.2f} ≠ fullSec {fs_}")
            if not cuts_ or cuts_[-1].get("scene") != "card":
                err(f"{w_}: 마지막 컷은 card(짧은 판 = 마지막 card만)")
    if cine_warn_:
        warns.append(f"T-311 연출 새 포즈·소리 {len(cine_warn_)}종 아직 없음(아트·사운드 후속): {', '.join(sorted(cine_warn_)[:6])}{' …' if len(cine_warn_) > 6 else ''}")
    # 결정론 + 전날 중복 금지: 1~64일 인트로 고르기 재현
    def _t311_ctx(day_):
        return {"day": day_, "weekday": (day_ - 1) % 5, "rankFirstDay": day_ in _RANK_FIRST, "ceoScheduled": _t311_ceo(day_),
                "debutBoss": _DEBUTS.get(day_), "scenarioMode": _t311_mode(day_)}
    def _t311_match(v_, ctx_):
        for c_ in v_["when"]:
            x_ = ctx_.get(c_["stat"])
            if "eq" in c_ and x_ != c_["eq"]:
                return False
            if "in" in c_ and x_ not in c_["in"]:
                return False
        return True
    def _t311_pick(day_, prev_):
        vs_ = CIN_["intro"]; ctx_ = _t311_ctx(day_)
        first_ = next((v_ for v_ in vs_ if _t311_match(v_, ctx_)), None)
        if first_ is None:
            return None
        grp_ = [v_ for v_ in vs_ if v_["group"] == first_["group"]]
        i_ = fmix32(fnv1a32(f"cine-intro-{day_}")) % len(grp_)
        if grp_[i_]["id"] == prev_:
            i_ = (i_ + 1) % len(grp_)
        return grp_[i_]["id"]
    picks_, prev_ = [], None
    for d_ in range(1, 65):
        p_ = _t311_pick(d_, prev_)
        if p_ is None:
            err(f"cinematics.intro: {d_}일차에 맞는 변형 없음")
        elif p_ == prev_:
            err(f"cinematics.intro: {d_}일차가 전날과 같은 변형 {p_}(noRepeatPrevDay)")
        picks_.append(p_); prev_ = p_
    if [_t311_pick(d_, picks_[d_ - 2] if d_ > 1 else None) for d_ in range(1, 65)] != picks_:
        err("cinematics.intro: 같은 날 재계산 결과가 다름(결정론)")
    for d_, want_ in ((1, "in_first_day"), (6, "in_promo"), (16, "in_promo"), (28, "in_promo"), (41, "in_promo"), (53, "in_promo"), (33, "in_ceo_day")):
        if picks_[d_ - 1] != want_:
            err(f"cinematics.intro: {d_}일차 {picks_[d_ - 1]} (기대 {want_}, 우선순위)")
    CIN_REPORT = f"연출 {'켬' if CIN_.get('enabled') else '끔'}(인트로 {len(CIN_.get('intro', []))}·결과 {len(CIN_.get('outro', []))}, 1~64일 고름 {len(set(picks_))}종, 전날 중복 0)"
    n_cine_ = len([k_ for k_ in S if k_.startswith("cine.")])
    if n_cine_ > 24:
        err(f"strings cine.* {n_cine_}키 > 24(용량, 사양 §5)")

    # ── T-342(REQ-046) 오늘의 목표 보드·장면 결과(design/stage-goal-outro-spec.md) ──
    _SHEET = os.path.join(ROOT, "..", "assets", "sprites", "sheet.json")
    _frames = set()
    if os.path.exists(_SHEET):
        with open(_SHEET, encoding="utf-8") as fs_:
            fr_ = json.load(fs_).get("frames", {})
            _frames = set(fr_.keys()) if isinstance(fr_, dict) else {f_["filename"] for f_ in fr_}
    _akeys = anim_keys if os.path.exists(ANIMS) else set()
    def _t342_has(f_):
        return not _frames or f_ in _frames or f_ in _akeys or f"{f_}_0" in _frames
    _T342_IN_BASE = {"in_first_day": 4.5, "in_promo": 4.0, "in_ceo_day": 3.5, "in_debut": 4.0, "in_crackdown": 3.5, "in_sneak_lead": 3.5}
    _T342_OUT_BASE = {"endless": 4.5, "perfect": 3.5, "leave": 3.0, "short": 3.0, "overtime": 3.5}  # caught*·crackdown* = 3.0 (T-311 기준)
    _T342_BAD_KEYS = {"shake", "flash", "preFX", "postFX", "light", "reward", "rewards", "point", "points", "coin", "coins", "salary", "score", "prob", "chance"}
    t342_warn_ = set()
    def _t342_keys(o_, p_):
        if isinstance(o_, dict):
            for k_, v_ in o_.items():
                if k_ in _T342_BAD_KEYS:
                    err(f"{p_}.{k_}: 흔들림·번쩍임·카메라 효과·보상·확률 필드 금지(T-342)")
                _t342_keys(v_, f"{p_}.{k_}")
        elif isinstance(o_, list):
            for i_, v_ in enumerate(o_):
                _t342_keys(v_, f"{p_}[{i_}]")
    _t342_keys({k_: v_ for k_, v_ in CIN_.items() if not k_.startswith("_")}, "cinematics")
    for slot_ in ("intro", "outro"):
        for v_ in CIN_.get(slot_, []):
            w_ = f"cinematics.{slot_}.{v_['id']}"
            cuts_ = v_.get("cuts", [])
            st_ = v_.get("still")
            if not isinstance(st_, int) or not (0 <= st_ < len(cuts_) - 1) or cuts_[st_].get("scene") == "card":
                err(f"{w_}: still = card가 아닌 컷 순번 필요(짧은 판 장면 1컷, T-342)")
            if cuts_ and cuts_[-1].get("scene") == "card":
                need_ = 1.2 if slot_ == "intro" else 1.0
                if cuts_[-1]["durSec"] + 1e-9 < need_:
                    err(f"{w_}: 마지막 보드 컷 {cuts_[-1]['durSec']}초 < {need_}(목표 읽기·체크 찍기 시간)")
            base_ = (_T342_IN_BASE.get(v_["id"], 3.0) if slot_ == "intro" else _T342_OUT_BASE.get(v_.get("group"), 3.0))
            if slot_ == "intro" and abs(v_.get("fullSec", 0) - base_) > 1e-6:
                err(f"{w_}: 인트로 전체 판 길이 {v_.get('fullSec')} ≠ 기존 {base_}(인트로는 +0초, 보드 시간은 앞 컷에서 뺌)")
            if slot_ == "outro":
                if v_.get("fullSec", 0) > base_ + 0.5 + 1e-6:
                    err(f"{w_}: 결과 전체 판 {v_.get('fullSec')} > 기존 {base_} + 0.5")
                if not (3 <= len(cuts_) <= 5):
                    err(f"{w_}: 결과 장면은 2~4비트 + 보드(컷 3~5개)")
            for c_ in cuts_:
                card_ = c_.get("scene") == "card"
                if "tone" in c_ and (card_ or c_["tone"] not in ("day", "sunset", "night")):
                    err(f"{w_}: tone '{c_['tone']}' (day|sunset|night, card 제외)")
                if "propFx" in c_ and (c_["propFx"] not in ("drop", "bob", "slide") or not c_.get("prop")):
                    err(f"{w_}: propFx '{c_['propFx']}'는 drop|bob|slide + prop 필요")
                if c_.get("prop") and not any(_t342_has(f"{pre_}{c_['prop']}") for pre_ in ("cine/prop/", "cine/bg_transit/", "cine/bg_", "prop/")):
                    t342_warn_.add(f"소품 {c_['prop']}")
                for m_ in c_.get("marks", []):
                    if not isinstance(m_.get("on"), int) or not (0 <= m_["on"] < len(c_.get("actors", []))):
                        err(f"{w_}: marks.on {m_.get('on')} 배우 순번 밖")
                    if not (0 <= m_.get("at", -1) < c_["durSec"]):
                        err(f"{w_}: marks.at {m_.get('at')} 컷 길이 밖")
                    if m_.get("hz", 0) > 2:
                        err(f"{w_}: marks.hz {m_['hz']} > 2(광과민, 3Hz 미만)")
                    if not _t342_has(m_.get("f", "")):
                        t342_warn_.add(f"표시 {m_.get('f')}")
    # 결과 덮개: 모든 결과·잡은 사람·모드 조합에 장면이 있어야 함(빈 텍스트 카드로 떨어지지 않게)
    _caught_by_ = sorted(_ACTORS_ALL | {"team_lead_2"}) + [None]
    def _t342_outro(ctx_):
        return next((v_ for v_ in CIN_["outro"] if _t311_match(v_, ctx_)), None)
    _t342_grp = {}
    for mode_ in ("normal", "leadSneak", "crackdown"):
        combos_ = [("leave", 2), ("leave", 3), ("leave_short", 1), ("overtime", 0)] + [("caught", 0)] if mode_ != "crackdown" else [("leave", s_) for s_ in range(4)]
        for oc_, sr_ in combos_:
            for cb_ in (_caught_by_ if oc_ == "caught" else [None]):
                hit_ = _t342_outro({"outcome": oc_, "stars": sr_, "caughtBy": cb_, "scenarioMode": mode_, "firstEndlessResult": False})
                if hit_ is None:
                    err(f"cinematics.outro: {mode_}·{oc_}·★{sr_}·{cb_} 장면 없음(T-342)")
                elif oc_ == "caught":
                    _t342_grp[cb_] = hit_["group"]
    for cb_ in ("team_lead", "team_lead_2", "director", "ceo"):
        if _t342_grp.get(cb_) != "caught_boss":
            err(f"cinematics.outro: {cb_}에게 들킴 → caught_boss 아님({_t342_grp.get(cb_)})")
    for cb_ in ("senior", "snitch", "accomplice"):
        if _t342_grp.get(cb_) != "caught_peer":
            err(f"cinematics.outro: {cb_}에게 들킴 → caught_peer 아님({_t342_grp.get(cb_)})")
    # 목표 보드
    GB_ = CIN_.get("goalBoard")
    if not isinstance(GB_, dict):
        err("cinematics.goalBoard 없음(T-342)")
    else:
        if GB_.get("noReward") is not True:
            err("cinematics.goalBoard.noReward true(목표 달성은 표시만, 결과 연동 보상 금지)")
        mg_ = GB_.get("maxGoals", 0)
        if not (1 <= mg_ <= 3):
            err("cinematics.goalBoard.maxGoals 1~3")
        gl_ = GB_.get("goals", {})
        _CHK = {"outcomeIn", "workGteQuota", "missionsGteRequired", "crackWorkGte", "allTogether"}
        for gid_, g_ in gl_.items():
            if g_.get("labelKey") not in S:
                err(f"goalBoard.goals.{gid_}: 문구 키 없음 '{g_.get('labelKey')}'")
            if not g_.get("check") or set(g_["check"]) - _CHK:
                err(f"goalBoard.goals.{gid_}.check: {set(g_.get('check', {})) - _CHK or '비어 있음'} (허용: 결과 값 읽기 {sorted(_CHK)})")
            ic_ = g_.get("icon", "")
            if "{" not in ic_ and not _t342_has(ic_):
                err(f"goalBoard.goals.{gid_}.icon '{ic_}' 아틀라스에 없음(기존 그림 재사용)")
            if "{" in ic_ and not _t342_has(g_.get("iconFallback", "")):
                err(f"goalBoard.goals.{gid_}.iconFallback 필요")
        sets_ = GB_.get("sets", [])
        if not sets_ or sets_[-1].get("when"):
            err("goalBoard.sets: 마지막 세트는 when [](기본)")
        for st_ in sets_:
            if not (1 <= len(st_.get("goals", [])) <= mg_) or set(st_.get("goals", [])) - set(gl_):
                err(f"goalBoard.sets.{st_.get('id')}: 목표 1~{mg_}개·정의된 id만")
        if [s_ for s_ in sets_ if s_.get("id") == "sneak"] and [s_ for s_ in sets_ if s_["id"] == "sneak"][0]["goals"] != ["leave", "work", "slack"]:
            err("goalBoard.sets.sneak = leave·work·slack(★2 조건과 일치, QA 불변식)")
        for sp_ in GB_.get("specials", []):
            if sp_.get("labelKey") not in S:
                err(f"goalBoard.specials.{sp_.get('id')}: 문구 키 없음")
        ss_ = GB_.get("shortSec", {})
        base_s_ = CIN_.get("fatigue", {}).get("shortSec", 1.2)
        add_ = ss_.get("intro", 9) + ss_.get("outro", 9) - 2 * base_s_
        if add_ > 0.5 + 1e-6:
            err(f"goalBoard.shortSec: 짧은 판 하루 +{add_:.1f}초 > +0.5(판 길이 증가 상한)")
        tm_ = GB_.get("timing", {})
        if ss_.get("intro", 0) - 0.1 - tm_.get("popStepSec", 1) * mg_ < 1.0 - 1e-6:
            err("goalBoard: 짧은 판 인트로에서 마지막 목표가 뜬 뒤 읽기 ≥ 1.0초 필요")
        if ss_.get("outro", 0) - (0.3 + tm_.get("stampStepSec", 1) * (mg_ + 1)) < 0.6 - 1e-6:
            err("goalBoard: 짧은 판 결과에서 체크가 다 찍힌 뒤 보기 ≥ 0.6초 필요")
        if GB_.get("offSec", 9) > 0.8 + 1e-6:
            err("goalBoard.offSec ≤ 0.8(연출 끄기 길이 그대로)")
        # 1~64일 목표 재현: 1~3줄, 도장 0~1
        _AD = {a_["day"]: a_ for a_ in T["days"]["authoredDays"]}
        sp_cnt_ = {}
        for d_ in range(1, 65):
            ctx_ = dict(_t311_ctx(d_)); ctx_["ceoToday"] = ctx_["ceoScheduled"]
            st_ = next((x_ for x_ in sets_ if _t311_match(x_, ctx_)), None)
            n_ = 0
            for gid_ in (st_ or {}).get("goals", []):
                if d_ in _AD and gid_ == "slack" and _AD[d_].get("missionsRequired", 1) == 0:
                    continue
                if d_ in _AD and gid_ == "work" and _AD[d_].get("workQuotaOverride", 1) == 0:
                    continue
                n_ += 1
            if not (1 <= n_ <= mg_):
                err(f"goalBoard: {d_}일차 목표 {n_}줄(1~{mg_})")
            if d_ in _AD and _AD[d_].get("missions"):
                ic_ = f"icon_{_AD[d_]['missions'][0]['eventId']}"
                if not _t342_has(ic_):
                    t342_warn_.add(f"목표 아이콘 {ic_}(대체 icon_coffee)")
            sp_ = next((x_ for x_ in GB_.get("specials", []) if _t311_match(x_, ctx_)), None)
            if sp_:
                sp_cnt_[sp_["id"]] = sp_cnt_.get(sp_["id"], 0) + 1
        # 문구: 금칙어·글꼴·12자(치환 뒤)
        for k_ in [k_ for k_ in S if k_.startswith("goal.")] + ["cine.out.caught_peer", "cine.out.caught_other"]:
            t_ = S[k_] if isinstance(S[k_], str) else ""
            for w_ in _FUN_BANNED + _T311_BANNED:
                if w_ in t_:
                    err(f"strings.{k_}: 금칙어 '{w_}'")
            if not font_ok(t_):
                err(f"strings.{k_}: 비트맵 글꼴(EUC-KR) 밖 글자")
            if k_.startswith("goal.") and len(t_.replace("{clock}", "18:20").replace("{n}", "100")) > 12:
                err(f"strings.{k_}: 12자 초과(보드 한 줄)")
        CIN_REPORT += f" · T-342 목표 보드(세트 {len(sets_)}·목표 {len(gl_)}·도장 {', '.join(f'{k_} {v_}일' for k_, v_ in sp_cnt_.items())}/1~64일, 짧은 판 하루 +{add_:.1f}초)"
    if t342_warn_:
        warns.append(f"T-342 새 그림 대기·대체 {len(t342_warn_)}종: {', '.join(sorted(t342_warn_))}")
if SCN_ is not None:
    sd_ = SCN_.get("schedule", {})
    if sd_.get("fromDay") != 28 or sd_.get("crackdownIf") != "(day-28)%2==1" or set(sd_.get("forceSneakOn", [])) != {"ceo_scheduled", "debut"}:
        err("scenario.schedule: fromDay 28·crackdownIf '(day-28)%2==1'·forceSneakOn ceo_scheduled+debut(D-219)")
    got_ = [d_ for d_ in range(28, 65) if _t311_mode(d_) == "crackdown"]
    if got_ != SCN_CRACK_DAYS:
        err(f"scenario: 마감 챙기는 날 {got_} ≠ 사양 표 {SCN_CRACK_DAYS}")
    if any(_t311_mode(d_) == "crackdown" for d_ in range(28, 65) if _t311_ceo(d_) or d_ in _DEBUTS):
        err("scenario: 대표님 정기 순시·데뷔 날에 마감 챙기는 날이 걸림(D-219 몰래 퇴근 고정)")
    cr_ = SCN_.get("crackdown", {})
    wn_ = cr_.get("window", {})
    if not (wn_.get("endClock", "99:99") < wn_.get("mustEndBefore", "00:00") <= "18:00"):
        err("scenario.crackdown.window: 17:48 마감이 정시(18:00) 전이어야 함(D-220 근무 중 자리 비움만)")
    if not {"gender", "generation"} <= set(cr_.get("assignIgnore", [])):
        err("scenario.crackdown.assignIgnore: gender·generation 필수(D-220 성별·나이 고르게)")
    if cr_.get("seed") != "day-{day}-crackdown":
        err("scenario.crackdown.seed: 'day-{day}-crackdown'(결정론)")
    acts_ = cr_.get("acts", [])
    if {a_["id"] for a_ in acts_} != {"away", "coffee", "phone"}:
        err("scenario.crackdown.acts: id = away·coffee·phone(D-220 'leave' 금지)")
    aw_ = next((a_ for a_ in acts_ if a_["id"] == "away"), {})
    if aw_ and (aw_.get("returnToSeat") is not True or not (3 <= aw_.get("staySec", 0) <= 8)):
        err("scenario.crackdown.acts.away: returnToSeat true·staySec 3~8초(D-221 잠시 뒤 자리 복귀, 고정값)")
    for a_ in acts_:
        if a_.get("tellSec", 0) < 0.4:
            err(f"scenario.crackdown.acts.{a_['id']}: 전조 {a_.get('tellSec')} < 0.4초")
    fk_ = cr_.get("fake", {})
    if not (0 <= fk_.get("chance", 1) <= fk_.get("capChance", 1) <= 0.35) or fk_.get("noConsecutiveSameMember") is not True:
        err("scenario.crackdown.fake: chance ≤ capChance ≤ 0.35·같은 팀원 연속 금지")
    rr_ = cr_.get("reactSecRange", [0, 0])
    if not (0.2 <= rr_[0] <= rr_[1] <= 0.6):
        err("scenario.crackdown.reactSecRange: 0.2~0.6초 안(사람 반응 범위)")
    ct_ = cr_.get("catch", {})
    if ct_.get("offscreenNoGain") is not True or ct_.get("stoppedIsDisguised") is not True:
        err("scenario.crackdown.catch: 화면 밖 무판정·정지 = 위장 필수(공정성 가드)")
    co_ = cr_.get("cough", {})
    if co_.get("tellSec", 0) < 0.4 or co_.get("cooldownSec", 0) < co_.get("freezeSec", 99):
        err("scenario.crackdown.cough: 전조 ≥ 0.4초·쿨다운 ≥ 멈춤 시간")
    if not {"items", "helper", "continueAd", "localTension", "interrupts"} <= set(cr_.get("disabled", [])):
        err("scenario.crackdown.disabled: items·helper·continueAd·localTension·interrupts 모두 필요(D-219)")
    pt_ = cr_.get("points", {})
    if {"catch", "blockReturn", "remainingMember"} & set(pt_):
        err("scenario.crackdown.points: 붙잡은·막은·남긴 인원 점수 금지(D-220)")
    st_ = cr_.get("stars", {})
    if not (0 < st_.get("s1NeedWork", 0) <= st_.get("s2NeedWork", 0) <= st_.get("s3NeedWork", 0)) or {"s1MaxEscaped", "s3MaxEscaped"} & set(st_):
        err("scenario.crackdown.stars: 업무 게이지 기준 s1 ≤ s2 ≤ s3, 탈출 수 기준 금지(D-220)")
    shk_ = cr_.get("ui", {}).get("shareKeys")
    if not (isinstance(shk_, list) and len(shk_) == 3):
        err("scenario.crackdown.ui.shareKeys: [★0, ★1, ★2+] 3개(BUG-070, 별 = 인덱스, 넘치면 마지막)")
    for k_ in (shk_ or []) + list(cr_.get("ui", {}).get("resultKeys", [])) + list(cr_.get("catch", {}).get("lineKeys", [])):
        if k_ not in S:
            err(f"scenario.crackdown: 문구 키 없음 '{k_}'")
    if cr_.get("startRule", "tl_seat") not in ("tl_seat", "teamExit") or not (2 <= cr_.get("exitGapTiles", 3) <= 5):
        err("scenario.crackdown.startRule: tl_seat|teamExit, exitGapTiles 2~5(T-321)")
    _rk_of = lambda d_: next((r_ for r_, rg_ in _RANK_RANGES if rg_[0] <= d_ and (rg_[1] is None or d_ <= rg_[1])), None)
    for dk_, ov_ in (cr_.get("byDay") or {}).items():
        if dk_.startswith("_"):
            continue
        if not dk_.isdigit() or _t311_mode(int(dk_)) != "crackdown":
            err(f"scenario.crackdown.byDay.{dk_}: 마감 챙기는 날이 아님")
            continue
        st3_ = {**st_, **((cr_.get("byRank") or {}).get(_rk_of(int(dk_)), {}).get("stars") or {}), **(ov_.get("stars") or {})}
        if not (0 < st3_.get("s1NeedWork", 0) <= st3_.get("s2NeedWork", 0) <= st3_.get("s3NeedWork", 0)):
            err(f"scenario.crackdown.byDay.{dk_}.stars: s1 ≤ s2 ≤ s3")
        if any(k_ in ov_ for k_ in ("catch", "fake", "acts", "disabled", "window")):
            err(f"scenario.crackdown.byDay.{dk_}: 공정성·규칙 블록 덮어쓰기 금지(stars·exitGapTiles만)")
    for rk_, ov_ in (cr_.get("byRank") or {}).items():
        if rk_.startswith("_"):
            continue
        if rk_ not in RANK_ORDER:
            err(f"scenario.crackdown.byRank.{rk_}: 직급 없음")
        st2_ = {**st_, **(ov_.get("stars") or {})}
        if not (0 < st2_.get("s1NeedWork", 0) <= st2_.get("s2NeedWork", 0) <= st2_.get("s3NeedWork", 0)):
            err(f"scenario.crackdown.byRank.{rk_}.stars: s1 ≤ s2 ≤ s3")
        cg_ = (ov_.get("catch") or {})
        if cg_ and (cg_.get("offscreenNoGain") is False or cg_.get("stoppedIsDisguised") is False):
            err(f"scenario.crackdown.byRank.{rk_}.catch: 공정성 가드 덮어쓰기 금지")
    if cr_.get("titles", {}).get("team_first", {}).get("rule") != "allTogether":
        err("scenario.crackdown.titles.team_first: rule 'allTogether'(D-220 함께 마감)")
    gm_ = SCN_.get("leadSneak", {}).get("subordinates", {}).get("gazeMultiplier", 0)
    if not (0.3 <= gm_ <= 1.0):
        err("scenario.leadSneak.subordinates.gazeMultiplier: 0.3~1.0(사양 §3, T-321)")
    fg2_ = SCN_.get("leadSneak", {}).get("subordinates", {}).get("farewellGlance") or {}
    if fg2_ and (fg2_.get("tellSec", 0) < 0.4 or fg2_.get("onScreenOnly") is not True or fg2_.get("oncePerSubordinate") is not True or not (0 < fg2_.get("lookSec", 0) <= 1.5)):
        err("scenario.leadSneak.subordinates.farewellGlance: 전조 ≥ 0.4초·화면 안만·팀원마다 하루 한 번·보기 ≤ 1.5초(공정성 가드)")
    SCN_REPORT = f"시나리오 {'켬' if SCN_.get('enabled') else '끔'}(마감 챙기는 날 {len(got_)}일/28~64일)"
# 톤 금칙어: cine.*·crack.*·lead.*(공통 금칙어 + D-220 + 성별·나이 연상)
for k_ in [k_ for k_ in S if k_.startswith(("cine.", "crack.", "lead."))]:
    _fun_text_ok(k_)
    for t_ in (S[k_] if isinstance(S[k_], list) else [S[k_]]):
        for w_ in _T311_BANNED:
            if w_ in t_:
                err(f"strings.{k_}: 금칙어 '{w_}'(D-220 톤)")
        if not font_ok(t_):
            err(f"strings.{k_}: 비트맵 글꼴(EUC-KR) 밖 글자")

# ── T-337(REQ-045) 긴장 순간 연출 moments.json ──
MOM_ = T.get("moments")
MOM_REPORT = None
if MOM_ is None:
    err("moments.json 없음(T-337)")
else:
    _mf = MOM_.get("fairness", {})
    if not all(_mf.get(k_) is True for k_ in ("judgementUnchanged", "inputNeverBlocked", "slowMoOnlyAfterResult", "noCameraFx", "noFullScreenFlash", "drawBelowEdgeArrows")):
        err("moments.fairness: 판정 불변·입력 무차단·슬로는 결과 뒤만·카메라 효과 없음·전면 번쩍임 없음·화살표 아래 그림 모두 true")
    _JS = (TEN_ or {}).get("fairness", {}).get("noJumpScare", {})
    _NH = (TEN_ or {}).get("fairness", {}).get("noHorror", {})
    if _mf.get("maxSfxVolume", 9) > _JS.get("maxSfxVolume", 0.5) or _mf.get("minSfxFadeInSecInPlay", 0) < _JS.get("minSfxFadeInSec", 0.1) or _mf.get("minSfxFadeInSec", 0) < 0.05:
        err("moments.fairness: 볼륨 ≤ tension 상한·플레이 중 페이드 인 ≥ tension 하한·결과 구간 ≥ 0.05")
    if _mf.get("maxPulseHz", 9) > 3 or _mf.get("maxOverlayAlpha", 9) > _NH.get("maxDimAlpha", 0.35) or _mf.get("maxSpriteScale", 9) > 1.2 or _mf.get("maxLetterboxPx", 99) > 16:
        err("moments.fairness: 맥동 ≤ 3Hz·덮개 ≤ noHorror.maxDimAlpha·스프라이트 배율 ≤ 1.2·띠 ≤ 16px")
    _MV, _MF, _MFP, _MHZ, _MA, _MS, _MLB = (_mf.get(k_, d_) for k_, d_ in (("maxSfxVolume", 0.5), ("minSfxFadeInSec", 0.05), ("minSfxFadeInSecInPlay", 0.1), ("maxPulseHz", 2.5), ("maxOverlayAlpha", 0.35), ("maxSpriteScale", 1.2), ("maxLetterboxPx", 16)))
    _HAPTIC = {"tap", "tickWeak", "tickMedium", "softMedium", "basicWeak", "basicMedium", "success"}  # platform/types.ts haptic 타입
    _IN_PLAY = ("start", "spotted", "brink", "relief", "talk")
    _mom_banned = re.compile(r"reward|prize|point|bonus|gacha|score|prob|chance|gender|female|male", re.I)
    for p_, k_, v_ in walk_json(MOM_):
        if k_.startswith("_"):
            continue
        if _mom_banned.search(k_) and not k_.endswith("Unchanged"):
            err(f"moments{p_}: 보상·점수·확률·성별 필드 금지(연출만, 남녀 대칭)")
        blk_ = p_.split(".")[1] if p_.count(".") >= 1 else ""
        if k_ in ("volume",) and isinstance(v_, (int, float)) and v_ > _MV:
            err(f"moments{p_}: 볼륨 {v_} > {_MV}")
        if k_ == "fadeInSec" and isinstance(v_, (int, float)) and v_ < (_MFP if blk_ in _IN_PLAY else _MF):
            err(f"moments{p_}: 페이드 인 {v_} < {_MFP if blk_ in _IN_PLAY else _MF}(갑작스러운 소리 금지)")
        if (k_.endswith("pulseHz") or k_.endswith("PulseHz")) and isinstance(v_, (int, float)) and v_ > _MHZ:
            err(f"moments{p_}: 맥동 {v_}Hz > {_MHZ}(광과민)")
        if k_ in ("alpha", "dimAlpha", "alphaIdle") and isinstance(v_, (int, float)) and v_ > _MA and ".letterbox" not in p_:
            err(f"moments{p_}: 덮개 진하기 {v_} > {_MA}(라이트 모드·전면 어둡게 금지)")
        if (k_.endswith("Scale") or k_.startswith("playerScale")) and k_ != "animScale" and isinstance(v_, (int, float)) and v_ > max(_MS, 1.4):
            err(f"moments{p_}: 배율 {v_} 너무 큼")
        if k_.startswith("playerScale") and isinstance(v_, (int, float)) and v_ > _MS:
            err(f"moments{p_}: 인물 배율 {v_} > {_MS}")
        if k_ == "px" and ".letterbox" in p_ and isinstance(v_, (int, float)) and v_ > _MLB:
            err(f"moments{p_}: 띠 {v_}px > {_MLB}")
        if (k_ == "haptic" or k_.endswith("Haptic")) and v_ is not None and isinstance(v_, str) and v_ not in _HAPTIC:
            err(f"moments{p_}: 진동 타입 '{v_}' 없음(SDK triggerHaptic 7종만)")
        if blk_ in _IN_PLAY and k_ in ("slowMo", "hitstopSec", "timeScale"):
            err(f"moments{p_}: 판 진행 중 순간({blk_})에 슬로·정지 프레임 금지(입력·판정 지연)")
        if k_ in ("flash", "shake", "zoom", "cameraZoom"):
            err(f"moments{p_}: 카메라·번쩍임 필드 금지(D-114 번들 제거, 광과민)")
        if (k_.endswith("Keys") and isinstance(v_, list)):
            for s_ in v_:
                if s_ not in S:
                    err(f"moments{p_}: 문구 키 없음 '{s_}'")
    # ① 시작: introSec 안, 배너 읽기 ≥ 1.0초
    _st = MOM_.get("start", {})
    _intro = rules.get("day", {}).get("introSec", 2.0)
    if _st.get("enabled") and not (0.5 <= _st.get("beatFromEndSec", 0) <= _intro - 1.0):
        err(f"moments.start.beatFromEndSec: 0.5 ~ introSec−1.0({_intro - 1.0:.1f}) (배너 읽기 1초 보장, 길이 추가 0)")
    if _st.get("stamp", {}).get("maxAfterDayStartSec", 9) > 0.4:
        err("moments.start.stamp.maxAfterDayStartSec ≤ 0.4(근무 시작 뒤 화면 가림 최소)")
    if _st.get("stamp", {}).get("pick") != "fnv1a32_fmix32" or "{day}" not in _st.get("stamp", {}).get("seedFormat", ""):
        err("moments.start.stamp: 해시 고르기(fnv1a32_fmix32, {day}) 결정론")
    # ② 성공: 결과 확정 outcome만, 추가 시간 상한
    _w = MOM_.get("win", {})
    if _w.get("enabled"):
        if set(_w.get("outcomes", [])) - {"leave", "leave_short"}:
            err("moments.win.outcomes: leave·leave_short만")
        if _w.get("hitstopSec", 9) > 0.2 or (_w.get("slowMo") or {}).get("sec", 0) > 0.8 or not (0.4 <= (_w.get("slowMo") or {}).get("animScale", 0.5) < 1):
            err("moments.win: 정지 프레임 ≤ 0.2·슬로 ≤ 0.8초·0.4~1배")
        if not (_w.get("totalSec", 9) <= 1.5 and (_w.get("condensed") or {}).get("totalSec", 9) <= 0.6):
            err("moments.win.totalSec ≤ 1.5·짧은 판 ≤ 0.6(결과까지 템포)")
        if max(_w.get("fanfareAtSec", 0), _w.get("title", {}).get("atSec", 0), _w.get("exhale", {}).get("atSec", 0)) >= _w.get("totalSec", 0):
            err("moments.win: 소리·글자 시각이 totalSec 안")
    # ③ 들킴: 컷인 안, 리액션 읽기 시간
    _c = MOM_.get("caught", {})
    _cut = rules.get("caughtCutin", {}).get("durationSec", 2.0)
    if _c.get("enabled"):
        _pn = _c.get("panel", {})
        if _pn.get("reactionAtSec", 9) + _pn.get("minReadSec", 1.5) > _cut + 1e-9 or _pn.get("minReadSec", 0) < 1.5:
            err(f"moments.caught.panel: 리액션 시작 + 읽기 1.5초 ≤ 컷인 {_cut}초")
        if _c.get("hitstopSec", 9) > 0.25 or _c.get("hitstopSec", 9) > _pn.get("titleAtSec", 0) + 1e-9:
            err("moments.caught.hitstopSec ≤ 0.25·제목보다 먼저 끝남")
        _sm = _c.get("slowMo") or {}
        if _sm and (_sm.get("fromSec", 0) + _sm.get("sec", 0) > _cut or _sm.get("sec", 0) > 0.8):
            err("moments.caught.slowMo: 컷인 안·≤ 0.8초")
        if (_c.get("condensed") or {}).get("reactionAtSec", 9) > _pn.get("reactionAtSec", 0):
            err("moments.caught.condensed: 짧은 판 리액션이 더 늦으면 안 됨")
    # ④ 흠칫·벼랑 끝·안도
    _sp, _br, _rl = MOM_.get("spotted", {}), MOM_.get("brink", {}), MOM_.get("relief", {})
    if _sp.get("enabled"):
        if _sp.get("onScreenOnly") is not True:
            err("moments.spotted.onScreenOnly true(화면 밖 판정·연출 금지)")
        if set(_sp.get("sources", [])) - _ACTORS_ALL:
            err(f"moments.spotted.sources: 없는 인물 {set(_sp.get('sources', [])) - _ACTORS_ALL}")
        if _sp.get("cooldownSec", 0) < 2 or not (1 <= _sp.get("maxFullPerDay", 0) <= 6):
            err("moments.spotted: 쿨다운 ≥ 2초·하루 전체 판 1~6회(피로)")
        if _sp.get("hop", {}).get("px", 9) > 3 or _sp.get("hop", {}).get("sec", 9) > 0.15:
            err("moments.spotted.hop: ≤ 3px·≤ 0.15초(조작 화면 가림 최소)")
    _SH = rules.get("visualCues", {}).get("suspicionHigh", {}).get("threshold", 0.7)
    if _br.get("enabled") and not (_SH < _br.get("exitAt", 0) < _br.get("enterAt", 0) < 1.0):
        err(f"moments.brink: suspicionHigh({_SH}) < exitAt < enterAt < 1.0(히스테리시스)")
    if _br.get("enabled") and _br.get("vignette", {}).get("alphaIdle", 9) > _br.get("vignette", {}).get("alpha", 0):
        err("moments.brink.vignette: alphaIdle ≤ alpha")
    if _rl.get("enabled") and (_rl.get("cooldownSec", 0) < 3 or _rl.get("maxPerDay", 99) > 5 or not (0.4 <= _rl.get("peakMin", 0) < 1)):
        err("moments.relief: 쿨다운 ≥ 3·하루 ≤ 5·peakMin 0.4~1")
    # ⑤ 말걸기: 띠·남은 시간 막대만, 판정 필드 금지
    _tk = MOM_.get("talk", {})
    if _tk.get("enabled"):
        for k_ in ("durationSec", "tellSec", "warnSec", "radius", "catchRadius", "nodShortenSec"):
            if any(k2_ == k_ for _, k2_, _ in walk_json(_tk)):
                err(f"moments.talk.{k_}: 말걸기 규칙 수치는 bosses/npcs·rules.talk에만(연출 테이블에서 덮어쓰기 금지)")
        if not (1 <= _tk.get("hold", {}).get("hintFirstN", 0) <= 5):
            err("moments.talk.hold.hintFirstN 1~5")
    # 피로·설정
    for b_ in ("start", "win", "caught"):
        n_ = (MOM_.get(b_) or {}).get("fullFirstN", 0)
        if not (1 <= n_ <= 10):
            err(f"moments.{b_}.fullFirstN 1~10(반복 피로)")
    _set = MOM_.get("settings", {})
    if _set.get("haptic", {}).get("default") not in ("on", "off") or _set.get("haptic", {}).get("minIntervalSec", 0) < 0.3:
        err("moments.settings.haptic: default on|off·최소 간격 ≥ 0.3초")
    if _set.get("reduceFx", {}).get("default") not in ("os", "on", "off") or (_set.get("reduceFx", {}).get("whenOn") or {}).get("slowMo") is not False:
        err("moments.settings.reduceFx: default os|on|off·켜면 슬로 끔")
    if _set.get("haptic", {}).get("storageKey") == _set.get("reduceFx", {}).get("storageKey") or MOM_.get("fatigue", {}).get("storageKey") in ("cine.seen", "mt.cine.setting.v1"):
        err("moments: Storage 키 중복")
    # 새 소리: 1~3개, 짧게, 기존 대체음 있음(없어도 무음이 아니라 화면 신호 유지)
    _akeys = akeys if "akeys" in globals() else set()
    _ns = MOM_.get("newSfx", [])
    if not (1 <= len(_ns) <= 3) or any(x_.get("sec", 9) > 1.0 for x_ in _ns):
        err("moments.newSfx: 1~3개·각 ≤ 1.0초(번들 여유)")
    _ns_keys = {x_["key"] for x_ in _ns}
    for p_, k_, v_ in walk_json(MOM_):
        if k_ == "sfxNew" and v_ not in _ns_keys:
            err(f"moments{p_}: sfxNew '{v_}'가 newSfx 목록에 없음")
    for x_ in _ns:
        if x_.get("fallback") and _akeys and x_["fallback"] not in _akeys:
            err(f"moments.newSfx.{x_['key']}: 대체음 '{x_['fallback']}' 매니페스트에 없음")
    _wait_ = [x_["key"] for x_ in _ns if _akeys and x_["key"] not in _akeys]
    if _wait_:
        warns.append(f"moments: 새 소리 대기 {', '.join(_wait_)} (사운드 작업 전까지 fallback 재생)")
    # 문구: 금칙어·글꼴·길이(도장·캡션 16자)
    for k_ in [k_ for k_ in S if k_.startswith("moment.")]:
        _fun_text_ok(k_)
        for t_ in (S[k_] if isinstance(S[k_], list) else [S[k_]]):
            for w_ in _T311_BANNED:
                if w_ in t_:
                    err(f"strings.{k_}: 금칙어 '{w_}'")
            if not font_ok(t_):
                err(f"strings.{k_}: 비트맵 글꼴(EUC-KR) 밖 글자")
            if len(t_) > 16:
                err(f"strings.{k_}: {len(t_)}자 > 16(도장·캡션 한 줄)")
    for k_ in ("settings.haptic", "settings.reduce_fx"):
        for sfx_ in ("", ".on", ".off"):
            if k_ + sfx_ not in S:
                err(f"strings: 설정 문구 키 없음 '{k_ + sfx_}'")
    MOM_REPORT = f"긴장 순간 {'켬' if MOM_.get('enabled') else '끔'}(" + "·".join(n_ for n_, b_ in (("①시작", "start"), ("②성공", "win"), ("③들킴", "caught"), ("④흠칫", "spotted"), ("④벼랑", "brink"), ("④안도", "relief"), ("⑤말걸기", "talk")) if (MOM_.get(b_) or {}).get("enabled")) + f", 새 소리 {len(_ns)})"

# ── T-352(REQ-047) 스테이지 진행 막대·판 길이 곡선 days.pacing·days.stages.progressUi ──
PACE_REPORT = []
PC_ = T["days"].get("pacing")
PU_ = (T["days"].get("stages") or {}).get("progressUi")
if PC_ is not None:
    if not isinstance(PC_.get("enabled"), bool):
        err("days.pacing.enabled: bool 필요(기본 false)")
    dps_ = PC_.get("dayPhaseSec") or {}
    kn_ = dps_.get("knots")
    rt_ = dps_.get("roundTo", 0.5)
    total_ = (T["days"].get("stages") or {}).get("careerTotalDays", 64)
    ok_kn_ = (dps_.get("type") == "piecewiseLinear" and isinstance(kn_, list) and len(kn_) >= 2
              and all(isinstance(k_, list) and len(k_) == 2 and all(isinstance(v_, (int, float)) and not isinstance(v_, bool) for v_ in k_) for k_ in kn_))
    if not ok_kn_:
        err("days.pacing.dayPhaseSec: type piecewiseLinear + knots [[일차, 초], ...] 2개 이상")
    else:
        if kn_[0][0] != 1 or kn_[-1][0] != total_:
            err(f"days.pacing.knots: 첫 일차 1·마지막 일차 {total_}(careerTotalDays)")
        if any(b_[0] <= a_[0] for a_, b_ in zip(kn_, kn_[1:])):
            err("days.pacing.knots: 일차 엄격 증가")
        if any(b_[1] < a_[1] for a_, b_ in zip(kn_, kn_[1:])):
            err("days.pacing.knots: 근무 길이 감소 금지(REQ-047 '조금씩 늘림')")
        if rt_ not in (0.5, 1, 1.0):
            err("days.pacing.roundTo: 0.5 또는 1")
        rk_max_ = max(r_["dayPhaseSec"] for r_ in T["ranks"]["ranks"])
        # T-438(D-281): 판 최대 90초 = 근무 + 퇴근·인트로 약 37초(대표님 날은 순시 정지 포함 약 49초)
        DAY_CAP_, CEO_CAP_ = 52, 42
        if not (12 <= kn_[0][1]) or dps_.get("endlessSec", 0) < kn_[-1][1] or dps_.get("endlessSec", 0) > DAY_CAP_:
            err(f"days.pacing: 첫 값 ≥ 12초, endlessSec는 마지막 knot 이상 {DAY_CAP_}초 이하(1판 최대 90초 가드)")
        for ck2_, cap2_ in (("ceoPhaseSec", CEO_CAP_), ("crackPhaseSec", rk_max_)):
            c2_ = PC_.get(ck2_)
            if c2_ is None:
                continue
            k2_ = c2_.get("knots") or []
            if (c2_.get("type") != "piecewiseLinear" or len(k2_) < 2 or c2_.get("roundTo") not in (0.5, 1) or k2_[-1][0] != total_
                    or any(b_[0] <= a_[0] or b_[1] < a_[1] for a_, b_ in zip(k2_, k2_[1:]))):
                err(f"days.pacing.{ck2_}: piecewiseLinear, 일차 증가·근무 감소 금지, 마지막 일차 {total_}, roundTo 0.5 또는 1")
            elif not (19 <= k2_[0][1] and k2_[-1][1] <= c2_.get("endlessSec", 0) <= cap2_):
                err(f"days.pacing.{ck2_}: 19초 이상, endlessSec는 마지막 knot 이상 {cap2_}초 이하(1판 최대 90초 가드)")
        umf_ = PC_.get("unlockMaxFrac")
        if umf_ is not None and not (isinstance(umf_, (int, float)) and 0.3 <= umf_ <= 0.6):
            err("days.pacing.unlockMaxFrac: 0.3~0.6")

        def pace_(d_):
            if d_ > kn_[-1][0]:
                return dps_.get("endlessSec")
            for a_, b_ in zip(kn_, kn_[1:]):
                if a_[0] <= d_ <= b_[0]:
                    v_ = a_[1] + (b_[1] - a_[1]) * (d_ - a_[0]) / (b_[0] - a_[0])
                    return round(v_ / rt_) * rt_
            return kn_[0][1]
        # 생성 날: 미션 해금 간격 floor((근무−22)/수) ≥ 0, 대표님 날 근무 ≥ 19초(지금 최소 과장 31−12)
        for r_ in T["ranks"]["ranks"]:
            lo_, hi_ = r_["dayRange"][0], (r_["dayRange"][1] or total_ + 1)
            if lo_ < 16:
                continue
            mn_ = min(pace_(d_) for d_ in range(lo_, hi_ + 1))
            if mn_ < 22:
                err(f"days.pacing: {r_['id']} 생성 날 근무 {mn_}초 < 22(미션 해금 간격 음수)")
            if not PC_.get("ceoPhaseSec") and r_.get("ceoDayPhaseReductionSec") and mn_ - r_["ceoDayPhaseReductionSec"] < 19:
                err(f"days.pacing: {r_['id']} 대표님 날 근무 {mn_ - r_['ceoDayPhaseReductionSec']}초 < 19(순시 정지 12.5초 + 미션 여유)")
        # 수작업 날 덮어쓰기(T-358 압축 형태 pacing.ao → 펼친 날. 개발 참조 구현)
        AD_ = {a_["day"]: a_ for a_ in T["days"]["authoredDays"]}
        AOC_ = PC_.get("ao") or {}
        if "authoredOverrides" in PC_:
            err("days.pacing.authoredOverrides: T-358부터 압축 형태 pacing.ao만 사용")

        def _hu_(x_, nd_=0):
            m_ = 10 ** nd_
            return math.floor(x_ * m_ + 0.5) / m_

        def pace_authored_(d_):
            o_ = AOC_.get(str(d_), {})
            src_ = AD_[o_.get("f", d_)]
            ph_ = pace_(d_)
            r_ = ph_ / src_["dayPhaseSec"]
            out_ = {k_: json.loads(json.dumps(v_)) for k_, v_ in src_.items() if k_ not in ("day", "rankId", "weekday", "seed") and not k_.startswith("_")}
            out_["dayPhaseSec"] = ph_
            out_["missions"] = [{**m_, "unlockAtSec": int(_hu_(3 + (m_["unlockAtSec"] - 3) * r_)) if m_["unlockAtSec"] > 3 else m_["unlockAtSec"]} for m_ in src_["missions"]]
            out_["dayInterrupts"] = [{**x_, "atSec": _hu_(x_["atSec"] * r_, 1) if (x_.get("atSec") or 0) > 0 else x_.get("atSec")} for x_ in src_.get("dayInterrupts", [])]
            sc_ = []
            for s_ in src_.get("scripted", []):
                s_ = dict(s_)
                for kk_ in ("atSec", "fallbackAtSec"):
                    if kk_ in s_ and s_[kk_] > 2:
                        s_[kk_] = _hu_(s_[kk_] * r_, 1)
                sc_.append(s_)
            out_["scripted"] = sc_
            for ck_, lk_ in (("q", "workQuotaOverride"), ("rq", "missionsRequired"), ("t", "titleKey")):
                if ck_ in o_:
                    out_[lk_] = o_[ck_]
            if "m" in o_:
                out_["missions"] = [{"eventId": e_, "unlockAtSec": u_} for e_, u_ in o_["m"]]
            if PC_.get("unlockMaxFrac") is not None:  # T-438 capUnlocks(1초 단위 내림)
                cap_ = max(3, math.floor(ph_ * PC_["unlockMaxFrac"] + 1e-6))
                top_ = max([0] + [m_["unlockAtSec"] for m_ in out_["missions"]])
                if top_ > cap_:
                    out_["missions"] = [{**m_, "unlockAtSec": math.floor(3 + (m_["unlockAtSec"] - 3) * (cap_ - 3) / (top_ - 3) + 1e-6)} if m_["unlockAtSec"] > 3 else m_ for m_ in out_["missions"]]
            if "g" in o_:
                out_["scripted"] = [s_ for s_ in out_["scripted"] if s_["type"] != "gate_window_scale"] + [{"type": "gate_window_scale", "scale": o_["g"][0], "attempts": o_["g"][1]}]
            return out_
        for k_, o_ in AOC_.items():
            if k_.startswith("_"):
                continue
            if not k_.isdigit() or int(k_) not in AD_:
                err(f"days.pacing.ao.{k_}: 수작업 날 일차가 아님")
                continue
            bad_ = [x_ for x_ in o_ if x_ not in ("f", "q", "rq", "t", "m", "g")]
            if bad_:
                err(f"days.pacing.ao.{k_}: 허용 밖 키 {bad_}(f·q·rq·t·m·g)")
            if "f" in o_ and (o_["f"] not in AD_ or AD_[o_["f"]]["rankId"] != AD_[int(k_)]["rankId"]):
                err(f"days.pacing.ao.{k_}.f: 같은 직급 수작업 날이어야 함")
            if "m" in o_ and not all(isinstance(x_, list) and len(x_) == 2 for x_ in o_["m"]):
                err(f"days.pacing.ao.{k_}.m: [[eventId, unlockAtSec], ...]")
            if "g" in o_ and not (isinstance(o_["g"], list) and len(o_["g"]) == 2):
                err(f"days.pacing.ao.{k_}.g: [scale, attempts]")
        if not isinstance(PC_.get("ceoRank", False), bool):
            err("days.pacing.ceoRank: bool")
        AO_ = {str(d_): pace_authored_(d_) for d_ in sorted(AD_)}
        WF_ = rules["work"]["fillPerSec"]
        ranks_by_id_ = {r_["id"]: r_ for r_ in T["ranks"]["ranks"]}
        MEXP_ = T["ranks"]["budgetModel"]["missionExpectedSec"]
        gate_max_ = next((n_.get("gate", {}).get("maxAttempts", 3) for n_ in T["npcs"]["npcs"] if n_.get("id") == "security_guard"), 3)
        tut_before_ = sorted(t_ for d_ in range(1, 6) for t_ in AD_[d_].get("tutorialIds", []))
        tut_after_ = []
        short_ = []
        for k_, o_ in AO_.items():
            if not k_.isdigit() or int(k_) not in AD_:
                err(f"days.pacing.authoredOverrides.{k_}: 수작업 날 일차가 아님")
                continue
            d_ = int(k_)
            for bad_ in ("day", "rankId", "weekday", "seed"):
                if bad_ in o_:
                    err(f"days.pacing.ao(펼침).{d_}.{bad_}: 덮어쓰기 금지")
            m_ = {**AD_[d_], **{x_: y_ for x_, y_ in o_.items() if not x_.startswith("_")}}
            ph_ = m_["dayPhaseSec"]
            if abs(ph_ - pace_(d_)) > 1e-6:
                err(f"days.pacing.ao(펼침).{d_}.dayPhaseSec {ph_} ≠ 곡선 {pace_(d_)}")
            req_ = m_.get("missionsRequired", 1)
            if req_ > len(m_["missions"]) or req_ < 0 or (req_ == 0 and d_ > 1):
                err(f"days.pacing.ao(펼침).{d_}: missionsRequired {req_}(0은 1일차만, ≤ 미션 수)")
            for mm_ in m_["missions"]:
                if mm_["eventId"] not in events:
                    err(f"days.pacing.ao(펼침).{d_}: 없는 이벤트 {mm_['eventId']}")
                if not (0 <= mm_["unlockAtSec"] <= ph_ - 6):
                    err(f"days.pacing.ao(펼침).{d_}: {mm_['eventId']} 해금 {mm_['unlockAtSec']}초가 근무 {ph_}−6초 밖")
            q_ = m_.get("workQuotaOverride", ranks_by_id_[m_["rankId"]]["workQuota"])
            need_ = q_ / WF_
            if req_ > 0:
                cheap_ = sorted(mm_["unlockAtSec"] + MEXP_.get(mm_["eventId"], 15) for mm_ in m_["missions"])[req_ - 1]
                need_ += cheap_
            if need_ > ph_:
                err(f"days.pacing.ao(펼침).{d_}: 가장 싼 조합 필요 {need_:.1f}초 > 근무 {ph_}초")
            short_.append(f"{d_}:{ph_}")
            for x_ in m_.get("dayInterrupts", []):
                if (x_.get("atSec") or 0) > ph_ - 3:
                    err(f"days.pacing.ao(펼침).{d_}: {x_['id']} atSec {x_['atSec']} > 근무−3")
            for s_ in m_.get("scripted", []):
                if (s_.get("atSec") or 0) > ph_ - 2 or (s_.get("fallbackAtSec") or 0) > ph_ - 2:
                    err(f"days.pacing.ao(펼침).{d_}: scripted {s_['type']} 시각이 근무 끝 2초 안")
                if "tellSec" in s_ and s_["tellSec"] < 0.4:
                    err(f"days.pacing.ao(펼침).{d_}: 전조 {s_['tellSec']} < 0.4초")
                if s_["type"] == "gate_window_scale" and not (1 <= s_.get("scale", 1) <= 2.0 and 1 <= s_.get("attempts", 1) <= gate_max_):
                    err(f"days.pacing.ao(펼침).{d_}: 게이트 보정 scale 1~2.0·attempts ≤ {gate_max_}")
                if s_["type"] == "gate_window_scale" and d_ > 5 and s_.get("scale", 1) > 1:
                    err(f"days.pacing.ao(펼침).{d_}: 게이트 보정은 1~5일만")
            if "titleKey" in o_ and o_["titleKey"] not in S:
                err(f"days.pacing.ao(펼침).{d_}.titleKey 없는 키 {o_['titleKey']}")
            if d_ <= 5:
                tut_after_ += m_.get("tutorialIds", [])
            if not (30 <= m_.get("expectedDurationSec", 0) <= 75):
                err(f"days.pacing.ao(펼침).{d_}.expectedDurationSec 30~75초")
        if AO_ and sorted(tut_after_) != tut_before_:
            err("days.pacing.ao: 1~5일 튜토리얼 집합이 원래와 다름(빠짐·중복)")
        for d_ in range(1, 16):
            if d_ in AD_ and str(d_) not in AO_:
                err(f"days.pacing.authoredOverrides: {d_}일차 없음(1~15일 모두 곡선 값 필요)")
        PACE_REPORT.append("근무 " + " ".join(f"{d_}:{pace_(d_)}" for d_ in (1, 2, 3, 4, 5, 6, 15, 16, 28, 41, 53, 64)) + f" · 엔드리스 {dps_.get('endlessSec')}")

    def _no_reward_(o_, path_):
        if isinstance(o_, dict):
            for k2_, v2_ in o_.items():
                if re.search(r"(reward|point|chance|prob|gacha|random)", k2_, re.I) and not k2_.startswith("_"):
                    err(f"{path_}.{k2_}: 보상·확률 필드 금지(결과 연동 보상·확률형 금지)")
                _no_reward_(v2_, f"{path_}.{k2_}")
        elif isinstance(o_, list):
            for i2_, v2_ in enumerate(o_):
                _no_reward_(v2_, f"{path_}[{i2_}]")
    _no_reward_({k_: v_ for k_, v_ in PC_.items() if k_ not in ("authoredOverrides", "ao")}, "days.pacing")
    if PU_ is not None:
        _no_reward_(PU_, "days.stages.progressUi")
if PU_ is not None:
    if not isinstance(PU_.get("enabled"), bool):
        err("days.stages.progressUi.enabled: bool")
    if (PU_.get("hud") or {}).get("heightPx", 0) > 4:
        err("days.stages.progressUi.hud.heightPx ≤ 4(판 중 방해 금지)")
    if (PU_.get("result") or {}).get("advanceSec", 0) > 1.0:
        err("days.stages.progressUi.result.advanceSec ≤ 1.0초")
    if (PU_.get("milestones") or {}).get("type") != "rankPromotionOnly":
        err("days.stages.progressUi.milestones.type: rankPromotionOnly(기존 승진 외형만, 새 보상 금지)")
    sfx_ = (PU_.get("result") or {}).get("stampSfx")
    if sfx_ and sfx_ not in json.dumps(load_audio_manifest_ := json.load(open(os.path.join(ROOT, "..", "assets", "audio", "audio-manifest.json"), encoding="utf-8"))):
        err(f"days.stages.progressUi.result.stampSfx {sfx_}: 오디오 매니페스트에 없음")
    for k_ in ("stage.bar_label", "stage.next_rank", "stage.next_rank_today", "stage.advance", "stage.advance_hold", "stage.milestone_preview", "stage.endless_lap"):
        if k_ not in S:
            err(f"strings: {k_} 없음(T-352 진행 막대)")
        elif not font_ok(S[k_]):
            err(f"strings: {k_} 글꼴 밖 글자")
    PACE_REPORT.append(f"진행 막대 {'켬' if PU_.get('enabled') else '끔'}")
if PC_ is not None:
    PACE_REPORT.insert(0, f"판 길이 곡선 {'켬' if PC_.get('enabled') else '끔'}")

# ── T-438(REQ-055) 지도 프롤로그 rules.prologue ──
PRO_ = rules.get("prologue")
if PRO_ is not None:
    if not isinstance(PRO_.get("enabled"), bool):
        err("rules.prologue.enabled: bool")
    for pk_, cap_, need_ in (("slow", 4.4, {"open", "seat", "exit", "need", "extra", "mats", "close"}), ("normal", 2.8, {"open", "seat", "exit", "need", "extra", "mats", "close"}),
                             ("retry", 1.0, {"all", "close"}), ("crackdown", 2.0, {"open", "seat", "team", "exit", "close"})):
        b_ = PRO_.get(pk_) or {}
        if set(b_) != need_ or not all(isinstance(v_, (int, float)) and v_ >= 0 for v_ in b_.values()):
            err(f"rules.prologue.{pk_}: 장면 키 {sorted(need_)}와 0 이상 초")
        elif sum(b_.values()) > cap_ + 1e-6:
            err(f"rules.prologue.{pk_}: 합 {sum(b_.values()):.2f}초 > {cap_}초(지금보다 길어지면 안 됨)")
    if not (0.2 <= PRO_.get("introAfterSec", 0.4) <= 1.0) or PRO_.get("skipCloseSec", 0.4) > 0.5 or PRO_.get("ignoreFirstSec", 0.2) > 0.3:
        err("rules.prologue: introAfterSec 0.2~1.0, skipCloseSec ≤ 0.5, ignoreFirstSec ≤ 0.3")
    sh_ = PRO_.get("show") or {}
    if sh_.get("leadTour") is not False or sh_.get("gifts") is not False:
        err("rules.prologue.show: leadTour·gifts는 false(순회·선물 위치를 알려 주지 않음)")
    rc_ = PRO_.get("recall") or {}
    if rc_.get("pause") is not False or not (0 < rc_.get("maxSec", 3) <= 3):
        err("rules.prologue.recall: pause false(시계 정지 꼼수 방지), maxSec ≤ 3")
    mp_ = PRO_.get("map") or {}
    if mp_.get("iconPitch", 0) < 13 or mp_.get("maxPxPerTile", 0) > 6:
        err("rules.prologue.map: iconPitch ≥ 13(아이콘 12px 안 겹침), maxPxPerTile ≤ 6")
    for k_ in ("title", "seat", "exit", "need", "extra", "mats", "next", "start", "need_names", "crack_team", "crack_exit", "jacket", "recall_moving"):
        if "prol." + k_ not in S:
            err(f"strings: prol.{k_} 없음(지도 프롤로그)")
        elif not font_ok(S["prol." + k_]):
            err(f"strings: prol.{k_} 글꼴 밖 글자")

# T-443 '한 건만 더' 시험판
MO_ = json.load(open(os.path.join(DATA, "proto.json"), encoding="utf-8")).get("more") if "DATA" in globals() else T.get("proto", {}).get("more")
if MO_ is not None:
    if MO_.get("enabled") is not False: err("proto.more.enabled: 저장된 데이터에서는 꺼져 있어야 함(?proto=more에서만 켬)")
    if not (MO_["mul"] == sorted(MO_["mul"]) and MO_["mul"][0] >= 1 and MO_["mul"][-1] <= 2.5): err("proto.more.mul: 오름차순, 1 이상 2.5 이하(랭킹 균형)")
    if not (MO_["barSub"] == sorted(MO_["barSub"]) and MO_["minBarSec"] >= 6): err("proto.more: barSub 오름차순, minBarSec 6 이상")
    if any(w_ in v_ for v_ in MO_["stringsKo"].values() for w_ in ("판돈", "배팅", "베팅", "올인", "한탕")): err("proto.more.stringsKo: 도박을 떠올리는 말 금지")
# D-285 추가 업무 점수: 상한이 가장 싼 미션보다 작아야 함
XW_ = rules["work"].get("extra")
if XW_ is None:
    warns.append("rules.work.extra 없음(D-285 추가 업무 점수 꺼짐)")
else:
    MP_ = min((e_["reward"]["slackPoints"] for e_ in T["events"]["events"] if e_["id"] != "leave" and e_.get("reward")), default=0)
    if not (XW_.get("everySec", 0) >= 0.5 and 0 < XW_.get("points", 0) <= XW_.get("maxPoints", 0) < MP_):
        err(f"rules.work.extra: everySec ≥ 0.5, 0 < points ≤ maxPoints < 가장 싼 미션 {MP_}점")
# T-356 생성 날 일차별 덮어쓰기 days.generator.dayOverrides
GDO_ = (T["days"].get("generator") or {}).get("dayOverrides")
if GDO_ is not None:
    int_ids_ = {i_["id"] for i_ in T["interrupts"]["interrupts"]}
    allow_ = {"dayInterrupts", "leaveInterrupts", "missionsPerDay", "missionsRequired", "workQuota", "ceoDayPhaseReductionSec", "xm"}
    mis_ids_ = {m_["id"] for grp_ in (T["missions"].get("missionPool") or {}).values() if isinstance(grp_, list) for m_ in grp_ if isinstance(m_, dict) and "id" in m_}
    gfrom_ = T["days"]["generator"].get("appliesFromDay", 16)
    for k_, o_ in GDO_.items():
        if k_.startswith("_"):
            continue
        if not k_.isdigit() or int(k_) < gfrom_:
            err(f"days.generator.dayOverrides.{k_}: 생성 날({gfrom_}일~) 일차만")
            continue
        d_ = int(k_)
        rk_ = next((r_ for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1])), None)
        bad_ = [x_ for x_ in o_ if not x_.startswith("_") and x_ not in allow_]
        if bad_:
            err(f"days.generator.dayOverrides.{d_}: 허용 밖 키 {bad_}(판정·전조 수치 금지)")
        if "xm" in o_:  # T-364 그날 후보에서 뺄 미션 id(개발 T-363 bb1db07). 다 빠지면 코드가 원래 목록을 씀
            xm_ = o_["xm"]
            if not (isinstance(xm_, list) and xm_ and all(isinstance(x_, str) and x_ in mis_ids_ for x_ in xm_) and len(set(xm_)) == len(xm_)):
                err(f"days.generator.dayOverrides.{d_}.xm: missions.json missionPool의 미션 id 배열(중복 없음, 빈 배열 금지)")
        m_ = {**rk_, **{x_: y_ for x_, y_ in o_.items() if not x_.startswith("_") and x_ != "xm"}}
        if any(a_ < b_ for a_, b_ in zip(m_["missionsPerDay"], m_["missionsRequired"])):
            err(f"days.generator.dayOverrides.{d_}: missionsPerDay < missionsRequired")
        for key_ in ("dayInterrupts", "leaveInterrupts"):
            b_ = m_[key_]
            cr_ = b_.get("countRange", [0, 0])
            if not (0 <= cr_[0] <= cr_[1] <= rk_[key_]["countRange"][1]):
                err(f"days.generator.dayOverrides.{d_}.{key_}.countRange: 0 ≤ 하한 ≤ 상한 ≤ 직급 상한(난도 올리기 금지)")
            for e_ in b_.get("pool", []):
                if e_.get("id") not in int_ids_:
                    err(f"days.generator.dayOverrides.{d_}.{key_}: 없는 방해 {e_.get('id')}")
        if not (0 <= m_.get("ceoDayPhaseReductionSec", 0) <= rk_.get("ceoDayPhaseReductionSec", 0)):
            err(f"days.generator.dayOverrides.{d_}.ceoDayPhaseReductionSec: 0~직급 값(근무를 더 줄이기 금지)")
        if m_["workQuota"] > rk_["workQuota"]:
            err(f"days.generator.dayOverrides.{d_}.workQuota: 직급 값 이하")
    PACE_REPORT.append("생성 날 덮어쓰기 " + ",".join(k_ for k_ in GDO_ if not k_.startswith("_")) + "일(T-357 연결)")

# ── T-259 출시 플래그(켬 상태 전제) + 등급 표시 ──
LAUNCH_REPORT = []
LAUNCH_REPORT.append(TEN_LAUNCH_)
SRV_ = T.get("server", {})
if SRV_.get("enabled") is not False or any(v_ is not False for v_ in SRV_.get("features", {}).values()):
    err("server: enabled·features 전부 false(출시 빌드 서버 끔, D-200)")
if SOC_.get("enabled") and not SRV_.get("enabled"):
    err("social.enabled true인데 server.enabled false(소셜은 서버 필요)")
RAD_ = T["ads"].get("iap", {}).get("remove_ads", {})
if RAD_.get("enabledUntilBusinessApproved") is not False:
    err("ads.iap.remove_ads.enabledUntilBusinessApproved: false 필요(결제 꺼짐, D-028)")
if IT_ and IT_.get("enabled"):
    # 아이템 켬 = 광고로만 획득: item_grant 보상형 자리 존재·플래그 items, 결제 경로 꺼짐
    ig_ = T["ads"].get("rewarded", {}).get("placements", [])
    ig_ = {p_.get("id"): p_ for p_ in ig_} if isinstance(ig_, list) else ig_
    if "item_grant" not in ig_ or ig_["item_grant"].get("featureFlag") != "items":
        err("items.enabled true: ads.rewarded.placements.item_grant(featureFlag items) 필요(광고 획득 경로)")
    if IT_.get("iap", {}).get("enabledUntilBusinessApproved") is not False:
        err("items.enabled true: items.iap 결제 경로는 false 유지")
    if (IT_.get("limits", {}).get("adGrantPerTypePerDay") or 0) < 1:
        err("items.enabled true: limits.adGrantPerTypePerDay ≥ 1(광고 외 획득 경로 없음)")
for p_, on_ in (("layout", T["layout"].get("enabled")), ("layout.genderFacilities", T["layout"].get("genderFacilities", {}).get("enabled")),
                ("missions", T["missions"].get("enabled")), ("items", (IT_ or {}).get("enabled")),
                ("days.stages", (T["days"].get("stages") or {}).get("enabled")), ("rules.leaderboard", (LB_ or {}).get("enabled")),
                ("rules.companyName", CN_.get("enabled")), ("rules.helper", (HP_ or {}).get("enabled"))):
    LAUNCH_REPORT.append(f"{p_} {'켬' if on_ else '끔'}")
if T["layout"].get("genderFacilities", {}).get("enabled") and not T["layout"].get("enabled"):
    err("layout.genderFacilities 켬은 layout.enabled(생성 맵) 켬 전제(groupReplace는 생성기 안에서만)")
LR_ = T["ads"].get("loadRetry")
if not isinstance(LR_, dict) or not all(isinstance(LR_.get(k_), (int, float)) and not isinstance(LR_.get(k_), bool) for k_ in ("baseSec", "maxSec", "timeoutSec")):
    err("ads.loadRetry: baseSec·maxSec·timeoutSec 숫자 필요(T-264)")
elif not (5 <= LR_["baseSec"] <= LR_["maxSec"] <= 600 and 3 <= LR_["timeoutSec"] <= 15):
    err("ads.loadRetry: 5 <= baseSec <= maxSec <= 600, 3 <= timeoutSec <= 15(T-264)")
RT_ = rules.get("rating")
if not isinstance(RT_, dict):
    err("rules.rating 없음(T-259 브릿지 뷰 등급 표시, R-02)")
else:
    if not isinstance(RT_.get("showSec"), (int, float)) or not (3 <= RT_["showSec"] <= 5):
        err("rules.rating.showSec: 3~5초(R-03 [추정])")
    if not isinstance(RT_.get("contentInfo"), list) or set(RT_["contentInfo"]) - {"sexual", "violence", "fear", "language", "drug", "crime", "gambling"}:
        err("rules.rating.contentInfo: 배열, 허용값 sexual·violence·fear·language·drug·crime·gambling")
    if RT_.get("grade") not in ("", "all", "12", "15", "adult") or not isinstance(RT_.get("number"), str):
        err("rules.rating.grade: ''·all·12·15·adult, number 문자열")
    if RT_.get("enabled") and (not RT_.get("grade") or not RT_.get("number").strip()):
        err("rules.rating.enabled true: grade·number 필수(등급분류번호 받은 뒤 켬)")
    if not RT_.get("enabled"):
        warns.append("rules.rating.enabled false: 출시 빌드 전에 등급분류번호 입력 후 켜야 함(R-02 차단)")
    LAUNCH_REPORT.append(f"등급 표시 {'켬' if RT_.get('enabled') else '끔'} {RT_.get('showSec')}초")
# T-372(REQ-049, D-243, 컴플라이언스 T-373): 사무실 줍기·조합(craft.json). 사양 design/item-craft-spec.md
CF_ = T.get("craft")
if not isinstance(CF_, dict):
    err("craft.json 없음(T-372)")
else:
    def _cf_bad_keys_(o_, p_):
        if isinstance(o_, dict):
            for k_, v_ in o_.items():
                if k_.startswith("_"):
                    continue
                tk_ = {w_.lower() for w_ in re.findall(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])", k_)}
                if tk_ & {"chance", "prob", "probability", "random", "rand", "weight", "sku", "iap", "price", "ad", "ads", "reward", "gacha", "lottery"}:
                    err(f"craft{p_}.{k_}: 확률·결제·광고·보상 필드 금지(T-373 §4)")
                _cf_bad_keys_(v_, f"{p_}.{k_}")
        elif isinstance(o_, list):
            for i_, v_ in enumerate(o_):
                _cf_bad_keys_(v_, f"{p_}[{i_}]")
    _cf_bad_keys_(CF_, "")
    if CF_.get("pause") is not False:
        err("craft.pause: false 고정(일시정지로 콘 읽기 방지)")
    if "crackdown" not in CF_.get("offModes", []):
        err("craft.offModes: crackdown 필수(마감 챙기는 날 처리, T-373 ⑦)")
    sd_ = CF_.get("seed", "")
    if "{day}" not in sd_ or "{k}" not in sd_:
        err("craft.seed: {day}·{k} 필요(일차 + 도전 횟수, T-373 ②)")
    if not (isinstance(CF_.get("cycle"), int) and 1 <= CF_["cycle"] <= 20):
        err("craft.cycle: 1~20 정수(QA가 모든 배치를 전수 검사할 수 있게)")
    tut_ = CF_.get("tut", {})
    if not (1 <= tut_.get("day", 0) <= 5 and tut_.get("day", 0) < CF_.get("fromDay", 0)):
        err("craft.tut.day: 1~5일이고 fromDay보다 앞")
    if CF_.get("fromDay", 0) < 6:
        err("craft.fromDay ≥ 6(인턴 1~5일은 튜토리얼 고정 배치만)")
    mats_ = CF_.get("mats", [])
    if not (6 <= len(mats_) <= 8) or len(set(mats_)) != len(mats_):
        err("craft.mats: 6~8종, 중복 금지")
    rec_ = CF_.get("recipes", [])
    if not (5 <= len(rec_) <= 7):
        err("craft.recipes: 강화 물건 5~7종")
    PAID_FX_ = {i_.get("effect", {}).get("type") for i_ in (T["items"].get("items") or [])}
    OK_FX_ = {"work_add", "unlock_next", "susp_sub", "tell_add", "grace", "score"}
    pairs_ = {}
    score_ids_ = set()
    for r_ in rec_:
        id_, in_, fx_ = r_.get("id"), r_.get("in", []), r_.get("fx", {})
        t_ = fx_.get("t")
        if len(in_) != 2 or len(set(in_)) != 2 or any(m_ not in mats_ for m_ in in_):
            err(f"craft.recipes.{id_}: 서로 다른 재료 2개(mats 안)")
        key_ = frozenset(in_)
        if key_ in pairs_:
            err(f"craft.recipes.{id_}: 같은 재료 쌍이 {pairs_[key_]}와 겹침(결과 고정)")
        pairs_[key_] = id_
        if t_ in PAID_FX_ or t_ not in OK_FX_:
            err(f"craft.recipes.{id_}: 효과 종류 {t_} 금지(유료 3종과 겹침 또는 미정의, T-373 §4-8)")
        v_ = fx_.get("v")
        if t_ == "work_add" and not (0 < v_ <= 0.10):
            err(f"craft.recipes.{id_}: work_add 0~0.10(자리 업무 2.5초 이하)")
        if t_ == "unlock_next" and not (0 <= fx_.get("alt", 0) <= 0.05):
            err(f"craft.recipes.{id_}: unlock_next.alt 0~0.05")
        if t_ == "susp_sub" and not (0 < v_ <= 0.20):
            err(f"craft.recipes.{id_}: susp_sub 0~0.20")
        if t_ in ("tell_add", "grace"):
            if not (0 < fx_.get("sec", 0) <= 20) or "ceo" not in fx_.get("ex", []):
                err(f"craft.recipes.{id_}: sec 0~20, 대표님 제외(ex ceo, CEO 생존율 보호)")
        if t_ == "tell_add" and (not (0.1 <= v_ <= 0.3) or fx_.get("stack") != "max"):
            err(f"craft.recipes.{id_}: tell_add 0.1~0.3초, stack max(동료 선물과 곱하지 않음)")
        if t_ == "grace" and not (rules["suspicion"]["graceSec"] < v_ <= 0.45):
            err(f"craft.recipes.{id_}: grace 기본 graceSec 초과 ~0.45")
        if t_ == "score":
            score_ids_.add(id_)
            minrw_ = min(e_["reward"]["slackPoints"] for e_ in T["events"]["events"])
            if fx_.get("once") is not True or fx_.get("perReq", 999) > 0.10 * minrw_ or fx_.get("cap", 999) > 0.10 * minrw_ * 2:
                err(f"craft.recipes.{id_}: 점수는 판당 1회·필수 미션당 ≤ 최소 미션 보상의 10%({minrw_ * 0.1:.0f})·상한 ≤ {minrw_ * 0.2:.0f}(T-373 ⑤)")
    if len(score_ids_) > 1:
        err("craft: 점수 물건은 1종만")
    R_IN_ = {frozenset(r_.get("in", [])): r_.get("id") for r_ in rec_}
    bag_ = CF_.get("bag", 0)
    def _mis_(ks_):
        best_ = 0
        for n_ in range(len(ks_) + 1):
            for c_ in itertools.combinations(ks_, n_):
                if all(frozenset((a_, b_)) not in R_IN_ for a_, b_ in itertools.combinations(c_, 2)):
                    best_ = max(best_, n_)
        return best_
    for nm_, n_ in (("kits4", 4), ("kits5", 5)):
        kl_ = CF_.get(nm_, [])
        if len(kl_) != 6:
            err(f"craft.{nm_}: 6개(일차 순환)")
        cls_ = CF_.get("slots", {}).get(str(n_), [])
        if len(cls_) != n_ or any(c_ not in CF_.get("place", {}).get("cls", {}) for c_ in cls_):
            err(f"craft.slots.{n_}: 길이 {n_}, 등급은 place.cls 안")
        for i_, k_ in enumerate(kl_):
            if len(k_) != n_ or len(set(k_)) != n_ or any(m_ not in mats_ for m_ in k_):
                err(f"craft.{nm_}[{i_}]: 서로 다른 재료 {n_}개")
                continue
            if frozenset(k_[0:2]) not in R_IN_ or frozenset(k_[2:4]) not in R_IN_:
                err(f"craft.{nm_}[{i_}]: 앞 두 쌍은 레시피여야 함(짝 순서 = slots 등급 순서)")
            if n_ == 5 and not any(frozenset((k_[4], m_)) in R_IN_ for m_ in k_[:4]):
                err(f"craft.{nm_}[{i_}]: 다섯째(공유) 재료는 다른 재료와 조합돼야 함")
            if _mis_(k_) >= bag_:
                err(f"craft.{nm_}[{i_}]: 조합 안 되는 재료 묶음 {_mis_(k_)} ≥ 가방 {bag_}칸(가방이 막힘)")
            if sum(1 for a_, b_ in itertools.combinations(k_, 2) if R_IN_.get(frozenset((a_, b_))) in score_ids_) > 1:
                err(f"craft.{nm_}[{i_}]: 점수 물건 레시피는 키트당 1개 이하")
    tk_ = tut_.get("kit", [])
    if len(tk_) != 2 or frozenset(tk_) not in R_IN_ or R_IN_.get(frozenset(tk_)) in score_ids_:
        err("craft.tut.kit: 레시피 한 쌍(점수 물건 제외)")
    sz_ = CF_.get("size", {})
    for rk_ in T["ranks"]["ranks"]:
        if sz_.get(rk_["id"]) not in (0, 4, 5):
            err(f"craft.size.{rk_['id']}: 0·4·5")
        if rk_["id"] != "intern" and rk_["dayRange"][0] >= CF_.get("fromDay", 99) and sz_.get(rk_["id"]) == 0:
            err(f"craft.size.{rk_['id']}: fromDay 뒤 직급은 4 이상")
    pl_ = CF_.get("place", {})
    for c_, (lo_, hi_) in pl_.get("cls", {}).items():
        if not (0 <= lo_ <= hi_ <= 6):
            err(f"craft.place.cls.{c_}: 우회 0~6칸(판 길이 보호)")
    if not {"seated_look", "stop_look"} <= set(pl_.get("noCone", [])):
        err("craft.place.noCone: seated_look·stop_look 필수(시선 안 미끼 금지)")
    if not {"restroom", "seat", "mission_use", "gate"} <= set(pl_.get("noTiles", [])):
        err("craft.place.noTiles: restroom·seat·mission_use·gate 필수")
    if pl_.get("minGap", 0) < 2 or pl_.get("pairGap", 0) < pl_.get("minGap", 0):
        err("craft.place: minGap ≥ 2, pairGap ≥ minGap")
    # T-391: placeByDay(T-388 코드). [{days:[from,to], ...place 필드 일부}], 첫 일치 1개만, cls는 A/B 개별 병합, 배열은 통째로 교체
    pbd_ = CF_.get("placeByDay")
    if pbd_ is not None:
        _pnum_ = {"minFromSeat": (0, 12), "minGap": (2, 12), "pairGap": (2, 12), "deskGap": (0, 6), "tries": (1, 256)}
        _pok_ = {"days", "cls", "noCone", "noTiles", "fallback", *_pnum_}
        if not isinstance(pbd_, list):
            err("craft.placeByDay: 배열이어야 함")
            pbd_ = []
        seen_ = []
        for i_, e_ in enumerate(pbd_):
            w_ = f"craft.placeByDay[{i_}]"
            if not isinstance(e_, dict):
                err(f"{w_}: 객체여야 함"); continue
            for k_ in e_:
                if not k_.startswith("_") and k_ not in _pok_:
                    err(f"{w_}.{k_}: 허용 안 된 필드(days·cls·minFromSeat·minGap·pairGap·deskGap·noCone·noTiles·tries·fallback)")
            dd_ = e_.get("days")
            if not (isinstance(dd_, list) and len(dd_) == 2 and all(isinstance(x_, int) and not isinstance(x_, bool) for x_ in dd_) and 1 <= dd_[0] <= dd_[1]):
                err(f"{w_}.days: 정수 2개 [from, to], 1 ≤ from ≤ to")
                continue
            for j_, (a_, b_) in enumerate(seen_):
                if dd_[0] <= b_ and a_ <= dd_[1]:
                    err(f"{w_}.days: [{j_}]번 구간과 겹침(첫 일치만 쓰므로 뒤 항목 일부가 무시됨)")
            seen_.append((dd_[0], dd_[1]))
            for k_, (lo_, hi_) in _pnum_.items():
                if k_ in e_ and not (isinstance(e_[k_], int) and not isinstance(e_[k_], bool) and lo_ <= e_[k_] <= hi_):
                    err(f"{w_}.{k_}: 정수 {lo_}~{hi_}")
            if "cls" in e_:
                if not isinstance(e_["cls"], dict) or not set(e_["cls"]) <= {"A", "B"}:
                    err(f"{w_}.cls: A·B만")
                else:
                    for c_, v_ in e_["cls"].items():
                        if not (isinstance(v_, list) and len(v_) == 2 and all(isinstance(x_, int) and not isinstance(x_, bool) for x_ in v_) and 0 <= v_[0] <= v_[1] <= 6):
                            err(f"{w_}.cls.{c_}: 정수 [lo, hi], 우회 0~6칸(판 길이 보호)")
            for k_ in ("noCone", "noTiles"):
                if k_ in e_ and not (isinstance(e_[k_], list) and all(isinstance(x_, str) for x_ in e_[k_])):
                    err(f"{w_}.{k_}: 문자열 배열")
            if "fallback" in e_ and e_["fallback"] != pl_.get("fallback"):
                err(f"{w_}.fallback: place.fallback과 같은 값만({pl_.get('fallback')})")
            # 병합 결과도 place 필수 조건을 지켜야 함
            m_ = {**pl_, **{k_: v_ for k_, v_ in e_.items() if k_ != "cls"}, "cls": {**pl_.get("cls", {}), **(e_.get("cls") if isinstance(e_.get("cls"), dict) else {})}}
            if not {"seated_look", "stop_look"} <= set(m_.get("noCone", [])):
                err(f"{w_}: 병합 후 noCone에 seated_look·stop_look 필수")
            if not {"restroom", "seat", "mission_use", "gate"} <= set(m_.get("noTiles", [])):
                err(f"{w_}: 병합 후 noTiles에 restroom·seat·mission_use·gate 필수")
            if m_.get("minGap", 0) < 2 or m_.get("pairGap", 0) < m_.get("minGap", 0):
                err(f"{w_}: 병합 후 minGap ≥ 2, pairGap ≥ minGap")
    ub_ = CF_.get("use", {}).get("blocked", [])
    if not {"caught_cutin", "ceo_freeze", "qte", "gate_timing"} <= set(ub_):
        err("craft.use.blocked: caught_cutin·ceo_freeze·qte·gate_timing 필수")
    if "ceo_visit" not in CF_.get("use", {}).get("blockedFx", {}).get("susp_sub", []):
        err("craft.use.blockedFx.susp_sub: ceo_visit 필수(눈도장 판정 보호)")
    st_ = CF_.get("str", {})
    for k_ in ("craft.title", "craft.notice", "craft.picked", "craft.made", "craft.pick_one", "craft.bag_full", "craft.blocked", "craft.end", "craft.tut_pick", "craft.tut_make", "craft.tut_use"):
        if k_ not in S:
            err(f"craft: strings.{k_} 없음")
    cr_ = S.get("result.craft_report", "")
    if "{n}" not in cr_ or not font_ok(cr_) or len(cr_) > 24:
        err("strings.result.craft_report: {n} 포함·24자 이하·글꼴 안(T-384)")
    for m_ in mats_:
        if st_.get("mat", "").replace("{id}", m_) not in S:
            err(f"craft: strings {st_.get('mat', '').replace('{id}', m_)} 없음")
    for r_ in rec_:
        for f_ in ("name", "desc", "line"):
            k_ = st_.get(f_, "").replace("{id}", r_.get("id", ""))
            if k_ not in S:
                err(f"craft: strings.{k_} 없음")
        dk_ = st_.get("desc", "").replace("{id}", r_.get("id", ""))
        ph_ = st_.get("ph", {}).get(r_.get("id"))
        if ph_ is None:
            err(f"craft.str.ph.{r_.get('id')} 없음")
        elif dk_ in S:
            for p_ in ph_:
                if "{" + p_ + "}" not in S[dk_]:
                    err(f"strings.{dk_}: 자리표시자 {{{p_}}} 필요")
            if re.search(r"\d", S[dk_]):
                err(f"strings.{dk_}: 효과 수치 하드코딩 금지(자리표시자 사용)")
    for k_, v_ in S.items():
        lim_ = 36 if k_.endswith(".desc") else 24  # T-378: 설명은 완성 토스트 2줄(대표님 순시 제외 고지), 나머지 한 줄
        if k_.startswith("craft.") and (not font_ok(v_) or len(v_) > lim_):
            err(f"strings.{k_}: 글꼴 밖 글자 또는 {lim_}자 초과")
    for k_ in ("craft.i.mirror.desc", "craft.i.clip.desc"):
        if "대표님" not in S.get(k_, ""):
            err(f"strings.{k_}: 대표님 순시 중 효과 없음 고지 필요(T-377)")
        if k_.startswith("craft.") and any(w_ in v_ for w_ in ("아이템", "뽑기", "확률", "랜덤", "대성공", "포인트", "보상", "술", "담배", "약")):
            err(f"strings.{k_}: 금지 단어(유료 아이템·확률·약물 연상, T-373 §4)")
    for t_ in ("items", "ads", "gifts", "social", "live", "server"):
        if '"craft' in json.dumps(T.get(t_, {})):
            err(f"{t_}.json: craft 참조 금지(유료·광고·선물·서버와 분리, T-373 ④)")
    AM_ = json.dumps(json.load(open(os.path.join(ROOT, "..", "assets", "audio", "audio-manifest.json"), encoding="utf-8")))
    for k_, v_ in CF_.get("sfx", {}).items():
        if not k_.startswith("_") and f'"{v_}"' not in AM_:
            (err if CF_.get("enabled") else warns.append)(f"craft.sfx.{k_}: {v_} 오디오 목록에 없음")
    LAUNCH_REPORT.append(f"craft {'켬' if CF_.get('enabled') else '끔'}")
    print(f"T-372 주섬주섬 {'켬' if CF_.get('enabled') else '끔'}: 재료 {len(mats_)}·물건 {len(rec_)}·가방 {bag_}칸·키트 MIS 최대 {max(_mis_(k_) for k_ in CF_.get('kits4', []) + CF_.get('kits5', []))}")


# ── T-402(REQ-050·D-260) 마감 챙기는 날 A 막판·B 본부장 점검·C 분위기/업무 스타일 ──
T402_REPORT = None
if SCN_ is not None and any(k_ in SCN_.get("crackdown", {}) for k_ in ("finale", "inspection", "mood")):
    cr_ = SCN_["crackdown"]
    fi_, ins_, md_ = cr_.get("finale") or {}, cr_.get("inspection") or {}, cr_.get("mood") or {}
    _hm2 = lambda s_: int(s_[:2]) * 60 + int(s_[3:5])
    _T402_BANNED = ["감시", "적발", "벌점", "게으", "농땡", "땡땡이", "불량", "낙오", "꾸중", "혼낸", "잔소리", "평가", "등급", "점수", "1등", "꼴찌"]
    _T402_FORBID_TOKENS = ("point", "score", "reward", "prob", "chanceTo", "gacha", "loot", "catchCount", "gender", "generation")
    # 공통: 세 블록 enabled bool·기본 false(개발 전 기존 판 불변), 보상·점수·확률형·성별 필드 금지
    for nm_, b_ in (("finale", fi_), ("inspection", ins_), ("mood", md_)):
        if not b_:
            continue
        if not isinstance(b_.get("enabled"), bool):
            err(f"scenario.crackdown.{nm_}.enabled: bool 필수(T-402)")
        for p_, k_, v_ in walk_json(b_):
            if k_.startswith("_") or k_ in ("assignIgnore",):
                continue
            if any(t_.lower() in k_.lower() for t_ in _T402_FORBID_TOKENS) and k_ not in ("fakeChance",):
                err(f"scenario.crackdown.{nm_}{p_}: 금지 필드 '{k_}'(점수·보상·확률형·성별 연결 금지, D-220·D-260)")
            if isinstance(v_, str) and v_.startswith("sfx_") and k_ != "sfxNew" and v_ not in akeys:
                err(f"scenario.crackdown.{nm_}{p_}: 오디오 키 없음 '{v_}'")
            if isinstance(v_, str) and (k_.endswith("Key") or k_.endswith("Keys")) and v_ not in S:
                err(f"scenario.crackdown.{nm_}{p_}: 문구 키 없음 '{v_}'")
        for p_, k_, v_ in walk_json(b_):
            if k_.endswith("Keys") and isinstance(v_, list):
                for x_ in v_:
                    if x_ not in S:
                        err(f"scenario.crackdown.{nm_}{p_}: 문구 키 없음 '{x_}'")
    for ov_name_, ov_all_ in (("byDay", cr_.get("byDay") or {}), ("byRank", cr_.get("byRank") or {})):
        for dk_, ov_ in ov_all_.items():
            if not dk_.startswith("_") and isinstance(ov_, dict) and {"finale", "inspection", "mood"} & set(ov_):
                err(f"scenario.crackdown.{ov_name_}.{dk_}: finale·inspection·mood 덮어쓰기 금지(T-402, 일차 난이도는 stars만)")
    # T-410 funStars: A·B·C 켤 때만 쓰는 ★ 기준 덮어쓰기(stars만·마감 날·직급 id). 최종 s2 ≥ 1.0(인트로 '팀 업무 100%'), s3 ≥ s2
    fs_ = cr_.get("funStars")
    if fs_ is not None:
        _rk_ids_ = {r_["id"] for r_ in T["ranks"]["ranks"]}
        def _eff_(d_, rk_, fun_):
            st_ = dict(cr_.get("stars", {}))
            for src_ in ([cr_.get("byRank", {}).get(rk_, {}), cr_.get("byDay", {}).get(str(d_), {})] + ([fs_.get("byRank", {}).get(rk_, {}), fs_.get("byDay", {}).get(str(d_), {})] if fun_ else [])):
                st_.update(src_.get("stars", {}))
            return st_
        for sec_, keys_ok_ in (("byRank", _rk_ids_), ("byDay", {str(d_) for d_ in SCN_CRACK_DAYS} | {"65", "67"})):
            for k_, v_ in (fs_.get(sec_) or {}).items():
                if k_.startswith("_"):
                    continue
                if k_ not in keys_ok_ or not isinstance(v_, dict) or set(v_) - {"stars"} or set(v_.get("stars", {})) - {"s2NeedWork", "s3NeedWork"}:
                    err(f"scenario.crackdown.funStars.{sec_}.{k_}: 마감 날·직급 id만, stars의 s2NeedWork·s3NeedWork만(T-410)")
        _fd_ = []
        for d_ in SCN_CRACK_DAYS + [65, 67]:
            rk_ = next(r_["id"] for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1]))
            e_ = _eff_(d_, rk_, True)
            if e_.get("s2NeedWork", 1) < 1.0 - 1e-9:
                err(f"scenario.crackdown.funStars: {d_}일 켬 상태 s2NeedWork {e_['s2NeedWork']} < 1.0(인트로 '팀 업무 100%'와 어긋남)")
            if e_.get("s3NeedWork", 9) < e_.get("s2NeedWork", 1) - 1e-9 or e_.get("s3NeedWork", 0) > 1.2:
                err(f"scenario.crackdown.funStars: {d_}일 켬 상태 s2 ≤ s3 ≤ 1.2 위반")
            _fd_.append(f"{d_}:{e_.get('s2NeedWork')}/{e_.get('s3NeedWork')}")
        print("T-410 마감 날 A·B·C 켬 ★ 기준(s2/s3) " + " ".join(_fd_))
    # 근무 길이 D(일차) = days.pacing 곡선(켬일 때) 또는 직급 dayPhaseSec
    _pc_ = T["days"].get("pacing") or {}
    _pcv_ = _pc_.get("crackPhaseSec") or _pc_.get("dayPhaseSec") or {}  # T-438: 마감 챙기는 날 전용 곡선
    _kn_ = _pcv_.get("knots") or []
    _rt_ = _pcv_.get("roundTo", 0.5)
    def _t402_D(d_):
        if _pc_.get("enabled") and _kn_:
            if d_ > _kn_[-1][0]:
                return _pcv_.get("endlessSec", _kn_[-1][1])
            for a_, b_ in zip(_kn_, _kn_[1:]):
                if a_[0] <= d_ <= b_[0]:
                    return round((a_[1] + (b_[1] - a_[1]) * (d_ - a_[0]) / (b_[0] - a_[0])) / _rt_) * _rt_
        rk_ = next(r_ for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1]))
        return rk_["dayPhaseSec"]
    _days_ = SCN_CRACK_DAYS + [65, 67]
    _rank_of = lambda d_: next(r_["id"] for r_ in T["ranks"]["ranks"] if r_["dayRange"][0] <= d_ and (r_["dayRange"][1] is None or d_ <= r_["dayRange"][1]))
    act_ids_ = {a_["id"] for a_ in cr_.get("acts", [])}
    wn_ = cr_.get("window", {})
    end_min_ = _hm2(wn_.get("endClock", "17:48"))
    # A 막판
    F_ = lambda D_: D_
    if fi_:
        du_ = fi_.get("durSec", {})
        if not (0.1 <= du_.get("fracOfDay", 0) <= 0.3 and 5 <= du_.get("min", 0) <= du_.get("max", 0) <= 8 and du_.get("roundTo") in (0.5, 1)):
            err("scenario.crackdown.finale.durSec: fracOfDay 0.1~0.3·5 ≤ min ≤ max ≤ 8·roundTo 0.5|1(막판 = 근무의 일부)")
        F_ = lambda D_: min(du_.get("max", 8), max(du_.get("min", 6), round(D_ * du_.get("fracOfDay", 0.2) / du_.get("roundTo", 0.5)) * du_.get("roundTo", 0.5)))
        if not (_hm2(fi_.get("startClock", "99:99")) < end_min_ < _hm2(wn_.get("mustEndBefore", "18:00"))):
            err("scenario.crackdown.finale.startClock: 막판 시작 < 17:48 마감 < 18:00(D-220 정시 이후 장면 금지)")
        wf_ = fi_.get("windowFrac", [0, 1])
        if not (0.1 <= wf_[0] < wf_[1] <= 0.97):
            err("scenario.crackdown.finale.windowFrac: 0.1 ≤ 시작 < 끝 ≤ 0.97")
        if not (0.2 <= fi_.get("planShare", 0) <= 0.35):
            err("scenario.crackdown.finale.planShare: 0.2~0.35(🧪 막판 행동 시작 25~35%)")
        if not set(fi_.get("acts", [])) <= act_ids_ or "away" in fi_.get("acts", []) or not fi_.get("acts"):
            err("scenario.crackdown.finale.acts: 기존 행동 id만, 'away' 금지(정시 직전 로비 = 퇴근 오독, D-220)")
        if not (cr_.get("maxConcurrent", 2) <= fi_.get("maxConcurrent", 0) <= 3):
            err("scenario.crackdown.finale.maxConcurrent: 기본값 이상·3 이하")
        if fi_.get("tellStartGapSec", 0) < 0.8:
            err("scenario.crackdown.finale.tellStartGapSec: ≥ 0.8초(동시 전조 몰림 방지, 공정성)")
        if not (1.0 <= fi_.get("workMul", 0) <= 2.0) or fi_.get("workNormalize") is not True:
            err("scenario.crackdown.finale.workMul 1.0~2.0·workNormalize true(★ 기준 유지, D-222·D-227)")
        if not (1.0 <= fi_.get("bgm", {}).get("rate", 1) <= 1.1):
            err("scenario.crackdown.finale.bgm.rate: 1.0~1.1")
        ec_ = fi_.get("endCut", {})
        if not (0 < ec_.get("sec", 0) <= 0.8) or ec_.get("skippable") is not True:
            err("scenario.crackdown.finale.endCut: 0.8초 이하·건너뛰기 가능(판 길이 가드)")
        fb_ = fi_.get("feedback", {})
        if not (0 < fb_.get("caughtFreezeSec", 0) <= 0.1) or not (0 < fb_.get("brink", {}).get("memberGaugeAt", 0) < 1):
            err("scenario.crackdown.finale.feedback: 정지 프레임 ≤ 0.1초(REQ-045)·벼랑 끝 0~1")
        if fi_.get("ui", {}).get("dots", {}).get("sameAs") != "stars.s3AllTogether":
            err("scenario.crackdown.finale.ui.dots.sameAs: 'stars.s3AllTogether'(표시 = 판정 같은 함수)")
    # B 본부장 점검
    def _clk(D_, hm_):
        pre_ = D_ - (F_(D_) if fi_ else 0)
        span_ = (_hm2(fi_.get("startClock", "17:30")) if fi_ else end_min_) - _hm2(wn_.get("startClock", "09:00"))
        return (_hm2(hm_) - _hm2(wn_.get("startClock", "09:00"))) / span_ * pre_
    def _mood_of(d_):
        if not md_:
            return None
        if str(d_) in md_.get("byDay", {}):
            return md_["byDay"][str(d_)]
        cyc_ = md_.get("endlessCycle") or []
        return cyc_[((d_ - 65) // 2) % len(cyc_)] if d_ >= 65 and cyc_ else None
    def _mood_start(D_, mid_):
        m_ = (md_.get("list") or {}).get(mid_) or {}
        if "event" in m_:
            return _clk(D_, m_["event"]["atClock"]) - m_["event"].get("tellSec", 0)
        if "window" in m_:
            return _clk(D_, m_["window"][0])
        return None
    ins_rows_ = []
    if ins_:
        if ins_.get("count") != 1:
            err("scenario.crackdown.inspection.count: 1(시간 예산, 사양 §3-1)")
        if not (_hm2(ins_.get("mustLeaveBy", "99:99")) <= _hm2("17:20") and (not fi_ or _hm2(ins_["mustLeaveBy"]) < _hm2(fi_.get("startClock", "17:30")))):
            err("scenario.crackdown.inspection.mustLeaveBy: ≤ 17:20 그리고 막판 시작 전(D-260)")
        if ins_.get("tell", {}).get("sec", 0) < 1.0 or ins_.get("tell", {}).get("arrow") is not True:
            err("scenario.crackdown.inspection.tell: 전조 ≥ 1.0초·화면 끝 화살표 필수(공정성)")
        if ins_.get("stopLook", {}).get("tellSec", 0) < 0.4:
            err("scenario.crackdown.inspection.stopLook.tellSec: ≥ 0.4초")
        pl_ = ins_.get("player", {})
        if pl_.get("stoppedGain") != 0 or pl_.get("offscreenNoGain") is not True:
            err("scenario.crackdown.inspection.player: 멈춤 = 0(위장)·화면 밖 무판정 필수(공정성 가드)")
        if not (0 < pl_.get("gainPerSecMovingInCone", 0) <= 1.5) or not (0 < pl_.get("talkSec", 0) <= 2.0) or pl_.get("maxTalksPerInspection") != 1 or pl_.get("coneOffAfterTalk") is not True:
            err("scenario.crackdown.inspection.player: 상승 ≤ 1.5/초(콘 안 이동 ≥ 0.67초 뒤 말걸기)·묶임 ≤ 2.0초·점검당 1회·말걸기 뒤 콘 끔")
        if not (0 <= pl_.get("brinkAt", 0) < pl_.get("fullAt", 1) <= 1):
            err("scenario.crackdown.inspection.player: brinkAt < fullAt ≤ 1")
        tm_ = ins_.get("team", {})
        if tm_.get("seatedWorkContinues") is not True or tm_.get("blockNewTells") is not True:
            err("scenario.crackdown.inspection.team: 자리 팀원 업무 계속·새 전조 막기 필수(팀원 불이익 없음)")
        ru_ = ins_.get("rush", {})
        # T-410: 밀린 행동 전부를 간격 두고 풀도록 최대 4건(간격 ≥ 막판 전조 간격, 4건 × 간격 ≤ 8초 = 막판 전 소화)
        if ru_.get("gapSec", 0) < max(0.8, fi_.get("tellStartGapSec", 0.8) if fi_ else 0.8) or not (1 <= ru_.get("maxActs", 0) <= 4) or ru_.get("maxActs", 0) * ru_.get("gapSec", 0) > 8.0 + 1e-9:
            err("scenario.crackdown.inspection.rush: 간격 ≥ 0.8초(막판 전조 간격 이상)·최대 4건·건수 × 간격 ≤ 8초")
        # T-411(D-266 ①) 점검 중 몰래 행동: 1건 이하·자리 딴짓만(이동 없는 행동)·전조 ≥ 0.4초·#insp 계열 별도 시드·층 위 시간 안
        sn_ = ins_.get("sneak")
        if sn_ is not None:
            _acts_ = {a_["id"]: a_ for a_ in cr_.get("acts", [])}
            ae_ = sn_.get("afterEnterSec") or [0, 99]
            if sn_.get("count") not in (0, 1):
                err("scenario.crackdown.inspection.sneak.count: 0|1(점검당 1건)")
            if sn_.get("act") not in _acts_ or _acts_[sn_["act"]].get("speedTilesPerSec") is not None:
                err("scenario.crackdown.inspection.sneak.act: 이동 없는 행동(자리 딴짓)만, 로비·커피 금지")
            if sn_.get("tellSec", 0) < 0.4 or not (1.0 <= sn_.get("staySec", 0) <= 8.0):
                err("scenario.crackdown.inspection.sneak: tellSec ≥ 0.4초(전조 가드)·staySec 1~8초")
            if not (len(ae_) == 2 and 0.5 <= ae_[0] <= ae_[1] < min(ins_.get("maxOnFloorSecByLooks", {"1": 8}).values())):
                err("scenario.crackdown.inspection.sneak.afterEnterSec: 0.5 ≤ lo ≤ hi < 최소 층 위 시간")
            if "{day}" not in sn_.get("seed", "") or "#insp" not in sn_.get("seed", "") or sn_.get("seed") == ins_.get("seed"):
                err("scenario.crackdown.inspection.sneak.seed: {day}·#insp 포함, 점검 시드와 별개(결정론)")
        if ins_.get("actor", {}).get("bossId") not in {b_["id"] for b_ in T["bosses"]["bosses"]}:
            err("scenario.crackdown.inspection.actor.bossId: bosses에 없음")
        if "{day}" not in ins_.get("seed", ""):
            err("scenario.crackdown.inspection.seed: {day} 포함(결정론)")
        lb_ = ins_.get("looksByRank", {})
        mf_ = ins_.get("maxOnFloorSecByLooks", {})
        for rk_ in ("manager", "deputy_general_manager", "general_manager", "executive"):
            if lb_.get(rk_) not in (1, 2) or str(lb_.get(rk_)) not in mf_:
                err(f"scenario.crackdown.inspection.looksByRank.{rk_}: 1|2 + maxOnFloorSecByLooks 항목")
        for d_ in _days_:
            D_ = _t402_D(d_)
            lk_ = lb_.get(_rank_of(d_), 1)
            mx_ = mf_.get(str(lk_), 10.0)
            tl_ = ins_.get("tell", {}).get("sec", 1.5)
            lo_ = _clk(D_, ins_["window"][0])
            hi_ = min(_clk(D_, ins_["window"][1]), _clk(D_, ins_["mustLeaveBy"]) - tl_ - mx_)
            ms_ = _mood_start(D_, _mood_of(d_)) if md_ else None
            if ms_ is not None:
                hi_ = min(hi_, ms_ - ins_.get("gapBeforeMoodSec", 1.0) - tl_ - mx_)
            if lo_ < D_ * (fi_.get("windowFrac", cr_.get("windowFrac"))[0] if fi_ else cr_["windowFrac"][0]):
                err(f"scenario.crackdown.inspection: {d_}일 시작 하한 {lo_:.1f}초가 워밍업 안")
            if hi_ - lo_ < 1.0:
                err(f"scenario.crackdown.inspection: {d_}일 시작 창 [{lo_:.1f}, {hi_:.1f}]초 < 1.0초(17:20·분위기 사건과 겹침)")
            ins_rows_.append(f"{d_}:{lo_:.1f}~{hi_:.1f}")
    # C 분위기·업무 스타일
    if md_:
        bd_ = md_.get("byDay", {})
        lst_ = md_.get("list", {})
        if sorted(int(k_) for k_ in bd_ if not k_.startswith("_")) != SCN_CRACK_DAYS:
            err("scenario.crackdown.mood.byDay: 마감 챙기는 날 13일 전부 정확히(사양 §4-1 표)")
        seq_ = [bd_[str(d_)] for d_ in SCN_CRACK_DAYS if str(d_) in bd_]
        if any(v_ not in lst_ for v_ in seq_) or any(v_ not in lst_ for v_ in md_.get("endlessCycle", [])):
            err("scenario.crackdown.mood: byDay·endlessCycle 값이 list에 없음")
        if any(a_ == b_ for a_, b_ in zip(seq_, seq_[1:])):
            err("scenario.crackdown.mood.byDay: 같은 분위기 연속 금지")
        if seq_ and min(seq_.count(k_) for k_ in lst_) < 2:
            err("scenario.crackdown.mood.byDay: 분위기마다 2회 이상")
        if set(md_.get("endlessCycle", [])) != set(lst_):
            err("scenario.crackdown.mood.endlessCycle: list 4종 모두 한 번씩")
        for mid_, m_ in lst_.items():
            if any(k_ in m_ for k_ in ("catch", "fake", "acts", "window_", "reactSecRange")):
                err(f"scenario.crackdown.mood.list.{mid_}: 공정성 블록 덮어쓰기 금지")
            ev_ = m_.get("event")
            if ev_ and ev_.get("tellSec", 0) < 0.4:
                err(f"scenario.crackdown.mood.list.{mid_}.event: 전조 ≥ 0.4초")
            if ev_ and not (_hm2("10:00") <= _hm2(ev_["atClock"]) < _hm2(fi_.get("startClock", "17:30") if fi_ else "17:30")):
                err(f"scenario.crackdown.mood.list.{mid_}.event.atClock: 10:00~막판 전")
            pu_ = m_.get("pull")
            if pu_ and (not (1 <= pu_.get("n", 0) <= 2) or pu_.get("distinctMembers") is not True or any(b_ - a_ < 0.8 - 1e-9 for a_, b_ in zip(pu_.get("offsetsSec", []), pu_.get("offsetsSec", [])[1:])) or len(pu_.get("offsetsSec", [])) != pu_.get("n")):
                err(f"scenario.crackdown.mood.list.{mid_}.pull: n 1~2·서로 다른 팀원·간격 ≥ 0.8초·offsets 개수 = n")
            if "act" in (pu_ or {}) and pu_["act"] not in act_ids_ or m_.get("forceAct", "phone") not in act_ids_:
                err(f"scenario.crackdown.mood.list.{mid_}: 행동 id 없음")
            if "catchGainMul" in m_ and not (0.7 <= m_["catchGainMul"] <= 1.0):
                err(f"scenario.crackdown.mood.list.{mid_}.catchGainMul: 0.7~1.0")
            cg_ = m_.get("cough")
            if cg_ and (not (cr_["cough"]["radiusTiles"] <= cg_.get("radiusTiles", 0) <= 6) or cg_.get("cooldownSec", 0) < cr_["cough"]["freezeSec"] or cg_.get("cooldownSec", 0) < cr_["cough"]["cooldownSec"]):
                err(f"scenario.crackdown.mood.list.{mid_}.cough: 반경 기본~6칸·쿨다운 ≥ 기본(더 넓으면 더 드물게)")
            if mid_ == "buddy" and (m_.get("neverFake") is not True or m_.get("event", {}).get("pair") != "nearestSeats"):
                err("scenario.crackdown.mood.list.buddy: neverFake true·pair 'nearestSeats'(성별·세대 무관 배정)")
        bu_ = lst_.get("buddy")
        if bu_ is not None and not (3.0 <= bu_.get("deferMaxSec", 3.0) <= 6.0):
            err("scenario.crackdown.mood.list.buddy.deferMaxSec: 3~6초(T-410, 짝꿍 장면이 너무 늦게 밀리지 않게)")
        tr_ = md_.get("traits", {})
        if "nameMinSec" in tr_ and not (0.5 <= tr_["nameMinSec"] <= 1.0):
            err("scenario.crackdown.mood.traits.nameMinSec: 0.5~1.0초(T-410, 이름 말풍선 1명당 최소 표시)")
        tl_all_ = tr_.get("list", {})
        if not (3 <= len(tl_all_) <= 4) or len(tl_all_) < max(cr_.get("teamSizeByRank", {}).values()):
            err("scenario.crackdown.mood.traits.list: 3~4종·가장 큰 팀 인원 이상(팀 안 서로 다르게)")
        if not {"gender", "generation"} <= set(tr_.get("assignIgnore", [])) or tr_.get("assign") != "shuffleDistinct" or "{day}" not in tr_.get("seed", "") or tr_.get("seed") == cr_.get("seed"):
            err("scenario.crackdown.mood.traits: assignIgnore gender·generation·shuffleDistinct·별도 시드({day} 포함, 주 시드와 다름)")
        rr0_ = cr_.get("reactSecRange", [0.25, 0.55])
        for tid_, t_ in tl_all_.items():
            if "reactSecRange" in t_ and not (rr0_[0] <= t_["reactSecRange"][0] < t_["reactSecRange"][1] <= rr0_[1]):
                err(f"scenario.crackdown.mood.traits.{tid_}.reactSecRange: 기본 범위 안")
            if "fakeChance" in t_ and not (0 <= t_["fakeChance"] <= cr_["fake"]["capChance"] <= 0.35):
                err(f"scenario.crackdown.mood.traits.{tid_}.fakeChance: ≤ capChance ≤ 0.35")
            if "speedTilesPerSec" in t_ and not (1.5 <= t_["speedTilesPerSec"] <= 2.5):
                err(f"scenario.crackdown.mood.traits.{tid_}.speedTilesPerSec: 1.5~2.5")
            if set(t_) - {"nameKey", "icon", "reactSecRange", "fakeChance", "speedTilesPerSec"} - {k_ for k_ in t_ if k_.startswith("_")}:
                err(f"scenario.crackdown.mood.traits.{tid_}: 허용 필드 밖(전조·판정 가드 덮어쓰기 금지)")
    # 새 문구: 금칙어(낙인·압박) + 글자 수
    _lim_ = {"crack.trait.": 4, "crack.mood.label": 22, ".name": 9, ".desc": 16, "crack.finale.banner": 18}
    for k_ in [k_ for k_ in S if k_.startswith(("crack.finale.", "crack.fb.", "crack.insp.", "crack.mood.", "crack.trait."))]:
        for t_ in (S[k_] if isinstance(S[k_], list) else [S[k_]]):
            for w_ in _T402_BANNED:
                if w_ in t_:
                    err(f"strings.{k_}: T-402 금칙어 '{w_}'(낙인·압박·평가 표현)")
            if not font_ok(t_):
                err(f"strings.{k_}: 비트맵 글꼴(EUC-KR) 밖 글자")
            lim_ = 22
            for p_, n_ in _lim_.items():
                if (k_.startswith(p_) and k_ not in ("crack.trait.label", "crack.trait.hint")) or k_.endswith(p_) or k_ == p_:
                    lim_ = n_
            if k_ in ("crack.trait.label",):
                lim_ = 8
            if len(t_.replace("{mood}", max((S.get(m_.get("nameKey", ""), "") for m_ in (md_.get("list") or {}).values()), key=len, default=""))) > lim_:
                err(f"strings.{k_}: {lim_}자 초과({len(t_)}자)")
    on_ = [n_ for n_, b_ in (("A", fi_), ("B", ins_), ("C", md_)) if b_.get("enabled")]
    T402_REPORT = f"T-402 마감 개선 A·B·C {'켬 ' + ','.join(on_) if on_ else '모두 끔'} · 막판 F {F_(32.5) if fi_ else '-'}~{F_(36) if fi_ else '-'}초 · 점검 시작 창(초) " + " ".join(ins_rows_)

# ── T-415(REQ-051·D-269) 재미 4종: P1 관찰 일지·P2 탕비실 소문·P3 불금·P4 출근부 도전 도장 ──
FUN_ = T.get("fun", {})
T415_REPORT = None
_T415_BLOCKS = ("journal", "rumor", "fridayLead", "challenge")
if any(k_ in FUN_ for k_ in _T415_BLOCKS):
    _T415_FORBID = ("point", "score", "reward", "prob", "chance", "random", "gacha", "loot", "gender", "generation", "salary", "coin", "rank_up", "leaderboard")
    # 성별·나이·외모 지칭, 낙인·압박, 감시 미화, 고자질 인물 금지(fun 금칙어 + T-402·T-311 금칙어 합집합 + 추가)
    _T415_BANNED = sorted(set(_FUN_BANNED + _T402_BANNED + _T311_BANNED + ["그녀", "형님", "누나", "아가씨", "총각", "처녀", "미모", "뚱뚱", "날씬", "키 작", "대머리", "고자질", "정의로운", "일러", "찍혔", "몰래 찍", "훔쳐보"]))
    def _t415_txt(key_, lim_):
        v_ = S.get(key_)
        if v_ is None:
            err(f"strings.{key_}: 키 없음(T-415)")
            return
        for t_ in (v_ if isinstance(v_, list) else [v_]):
            if not isinstance(t_, str) or not t_:
                err(f"strings.{key_}: 빈 문구(T-415)"); continue
            for w_ in _T415_BANNED:
                if w_ in t_:
                    err(f"strings.{key_}: T-415 금칙어 '{w_}'(낙인·압박·고정관념·감시 미화)")
            if _FUN_SUL.search(t_):
                err(f"strings.{key_}: 금칙어 '술'(T-203)")
            if not font_ok(t_):
                err(f"strings.{key_}: 비트맵 글꼴(EUC-KR) 밖 글자")
            if len(re.sub(r"\{[a-z]+\}", "", t_)) > lim_:
                err(f"strings.{key_}: {lim_}자 초과({len(t_)}자, T-415)")
    def _t415_tokens(o_, path_):
        if isinstance(o_, dict):
            for k_, v_ in o_.items():
                if not k_.startswith("_") and any(tk_ in k_.lower() for tk_ in _T415_FORBID):
                    err(f"fun.{path_}.{k_}: 보상·점수·확률·성별 필드 이름 금지(T-415)")
                _t415_tokens(v_, f"{path_}.{k_}")
        elif isinstance(o_, list):
            for x_ in o_:
                _t415_tokens(x_, path_)
    for k_ in _T415_BLOCKS:
        b_ = FUN_.get(k_)
        if b_ is None:
            err(f"fun.{k_}: 블록 없음(T-415, 4종 함께)"); continue
        if not isinstance(b_.get("enabled"), bool):
            err(f"fun.{k_}.enabled: bool 필수(T-415)")
        _t415_tokens(b_, k_)
    _all_days = range(1, 65)
    _mode415 = lambda d_: _t311_mode(d_)
    rep_ = []
    # P1 관찰 일지
    jr_ = FUN_.get("journal", {})
    if jr_:
        n_ = jr_.get("entryCount", 0)
        if n_ != 32:
            err("fun.journal.entryCount: 32(사양 §2-1)")
        fmt_ = jr_.get("lineKeyFormat", "")
        for i_ in range(1, n_ + 1):
            _t415_txt(fmt_.replace("{nn}", f"{i_:02d}"), 20)
        texts_ = [S.get(fmt_.replace("{nn}", f"{i_:02d}")) for i_ in range(1, n_ + 1)]
        if len(set(map(str, texts_))) != n_:
            err("fun.journal: 32칸 문구 중복")
        for kk_ in ("jr.card", "jr.hint", "codex.journal"):
            _t415_txt(kk_, 22)
        if (jr_.get("seed") or "").find("{day}") < 0 or jr_.get("seed") == T["craft"].get("seed"):
            err("fun.journal.seed: {day} 포함·주섬주섬 시드와 다름(별도 스트림)")
        pl_ = jr_.get("place", {})
        if pl_.get("cls") != "B" or pl_.get("detour") != [2, 4] or pl_.get("useCraftPlace") is not True:
            err("fun.journal.place: cls B·우회 [2,4]·craft.place 금지 규칙 재사용(사양 §2-2)")
        if not (pl_.get("avoidMatsTiles", 0) >= 2):
            err("fun.journal.place.avoidMatsTiles ≥ 2(재료와 시각 구분)")
        tg_ = jr_.get("trigger", {})
        if tg_.get("stopsPlayer") is not False or tg_.get("radiusTiles") != 1:
            err("fun.journal.trigger: 1칸·플레이어 정지 없음(판정 영향 0)")
        if not (0.8 <= jr_.get("bubble", {}).get("sec", 0) <= 1.5):
            err("fun.journal.bubble.sec 0.8~1.5")
        if jr_.get("marker", {}).get("frame", "").startswith("craft/"):
            err("fun.journal.marker: 주섬주섬 재료 그림 금지(시각 구분)")
        elig_ = [d_ for d_ in _all_days if d_ >= jr_.get("fromDay", 3) and _mode415(d_) not in jr_.get("offModes", [])]
        cov_ = {i_ % 32 for i_ in range(len(elig_))}
        if len(cov_) < 32:
            err(f"fun.journal: 1~64일 대상 {len(elig_)}일로 32칸을 다 못 채움")
        rep_.append(f"P1 일지 {'켬' if jr_.get('enabled') else '끔'} 대상 {len(elig_)}일·32칸 전부·45~52일 {sum(1 for d_ in elig_ if 45 <= d_ <= 52)}일")
    # P2 탕비실 소문
    ru_ = FUN_.get("rumor", {})
    if ru_:
        st_ = ru_.get("stories", {})
        if len(st_) != 4:
            err("fun.rumor.stories: 4편(사양 §3-1)")
        used_ = {}
        for sid_, s_ in st_.items():
            ds_ = s_.get("days", [])
            if len(ds_) != 6 or ds_ != sorted(ds_) or len(set(ds_)) != 6 or not all(1 <= d_ <= 64 for d_ in ds_):
                err(f"fun.rumor.stories.{sid_}.days: 6개·1~64·오름차순")
            for d_ in ds_:
                if d_ in used_:
                    err(f"fun.rumor: {d_}일 소문 2개({used_[d_]}·{sid_}) — 하루 최대 1화")
                used_[d_] = sid_
            if s_.get("sprite") == "snitch":
                err(f"fun.rumor.stories.{sid_}: 고자질 동료 이야기 금지(감시 미화)")
            if s_.get("sprite") == "ceo" and ds_ and ds_[0] <= _CEO_FROM:
                err(f"fun.rumor.stories.{sid_}: 대표님 이야기는 대표님 데뷔({_CEO_FROM}일) 뒤부터")
            _t415_txt(s_.get("nameKey", ""), 9)
            for n_ in range(1, 7):
                _t415_txt(ru_.get("lineKeyFormat", "").replace("{story}", sid_).replace("{n}", str(n_)), 20)
        mid_ = sum(1 for d_ in used_ if 45 <= d_ <= 52)
        if mid_ < 3:
            err(f"fun.rumor: 45~52일 소문 {mid_}화 < 3(이탈 위험 구간)")
        if ru_.get("show", {}).get("addSec", 1) != 0:
            err("fun.rumor.show.addSec: 0(인트로 길이 불변)")
        gaps_ = [b_ - a_ for a_, b_ in zip(sorted(used_), sorted(used_)[1:])]
        for kk_ in ("rumor.label", "rumor.card", "codex.rumor"):
            _t415_txt(kk_, 22)
        rep_.append(f"P2 소문 {'켬' if ru_.get('enabled') else '끔'} {len(used_)}화·45~52일 {mid_}화·최대 간격 {max(gaps_) if gaps_ else 0}일")
    # P3 불금
    fr_ = FUN_.get("fridayLead", {})
    if fr_:
        lo_, hi_ = fr_.get("dayRange", [0, 0])
        if (lo_, hi_) != (6, 27):
            err("fun.fridayLead.dayRange: [6, 27](직책자 아닌 구간, D-269)")
        fdays_ = [d_ for d_ in range(lo_, hi_ + 1) if (d_ - 1) % 5 == fr_.get("weekday") and _mode415(d_) in fr_.get("modes", [])]
        if fr_.get("weekday") != 4 or fdays_ != [10, 15, 20, 25]:
            err(f"fun.fridayLead: 금요일(weekday 4) 10·15·20·25일이어야 함(지금 {fdays_})")
        if fr_.get("suspicionGain") != 0 or fr_.get("walk", {}).get("cone") != "none":
            err("fun.fridayLead: 마주침·걷기 의심 0, 판정 콘 없음(공정성)")
        if not (fr_.get("tell", {}).get("sec", 0) >= 0.4):
            err("fun.fridayLead.tell.sec ≥ 0.4(전조 규칙)")
        if not (2.0 <= fr_.get("startAfterSec", 0) <= 8.0):
            err("fun.fridayLead.startAfterSec 2~8(★ 상승 손잡이)")
        if not (0 < fr_.get("deferMaxSec", 0) <= 8):
            err("fun.fridayLead.deferMaxSec 0~8")
        mt_ = fr_.get("meet", {})
        if mt_.get("stopsPlayer") is not False or mt_.get("lineSec", 9) > 0.8 or mt_.get("oncePerDay") is not True:
            err("fun.fridayLead.meet: 플레이어 정지 없음·말풍선 ≤ 0.8초·하루 1회")
        if fr_.get("walk", {}).get("blocksPlayer") is not False:
            err("fun.fridayLead.walk.blocksPlayer: false(길막 금지)")
        for kk_ in [fr_.get("tell", {}).get("lineKey"), fr_.get("hint", {}).get("key"), fr_.get("elevator", {}).get("leadLineKey"), fr_.get("elevator", {}).get("playerLineKey")] + mt_.get("leadLineKeys", []) + mt_.get("playerLineKeys", []):
            _t415_txt(kk_ or "", 16)
        rep_.append(f"P3 불금 {'켬' if fr_.get('enabled') else '끔'} {'·'.join(map(str, fdays_))}일·시작 +{fr_.get('startAfterSec')}초")
    # P4 도전 도장
    ch_ = FUN_.get("challenge", {})
    if ch_:
        tl_ = ch_.get("templates", [])
        _ok_stats = {"stars", "talked", "endured", "closeCalls", "missionsDone", "missionsFailed", "backPasses", "comboMax", "talkDodged"}
        _ok_req = {"mission", "block", "minMissions"}
        ids_ = set()
        for t_ in tl_:
            tid_ = t_.get("id")
            if tid_ in ids_:
                err(f"fun.challenge.templates: id 중복 {tid_}")
            ids_.add(tid_)
            if t_.get("mode") not in ("sneak", "crackdown"):
                err(f"fun.challenge.{tid_}.mode: sneak|crackdown")
            for c_ in t_.get("when", []):
                st0_ = c_.get("stat", "")
                if st0_.split(".")[0] not in _ok_stats and not st0_.startswith("missionDoneBy."):
                    err(f"fun.challenge.{tid_}: 통계 {st0_} 금지(시간·속도·의심 등 아이템으로 쉬워지는 조건 제외)")
                if st0_ == "missionDoneBy.restroom":
                    err(f"fun.challenge.{tid_}: 화장실 피신 조건 금지(S-04)")
            if not t_.get("when"):
                err(f"fun.challenge.{tid_}: when 필수")
            if set(t_.get("requires", {})) - _ok_req:
                err(f"fun.challenge.{tid_}.requires: mission·block·minMissions만")
            if t_.get("requires", {}).get("block") and t_["requires"]["block"] not in FUN_:
                err(f"fun.challenge.{tid_}.requires.block: fun.{t_['requires']['block']} 없음")
            _t415_txt(t_.get("textKey", ""), 12)
        for md0_ in ("sneak", "crackdown"):
            if not any(t_.get("mode") == md0_ and not t_.get("requires") for t_ in tl_):
                err(f"fun.challenge: {md0_} 모드에 requires 없는 템플릿 필요(모든 날 도전 1개 보장)")
        if ch_.get("pick") != "rotate":
            err("fun.challenge.pick: rotate(확률 없음)")
        if "continued" not in ch_.get("noRecordIf", []) or "trial" not in ch_.get("noRecordIf", []):
            err("fun.challenge.noRecordIf: continued·trial 포함(광고·체험 판 도장 없음)")
        for kk_ in ("chal.label", "chal.detail", "chal.done"):
            _t415_txt(kk_, 22)
        # 수작업 날(1~15)은 미션을 알 수 있어 실제 고른 도전을 계산, 생성 날은 런타임
        AUTH_ = {a_["day"]: [m_["eventId"] for m_ in a_.get("missions", [])] for a_ in T["days"]["authoredDays"]}
        def _pick415(d_):
            md0_ = "crackdown" if _mode415(d_) == "crackdown" else "sneak"
            L_ = [t_ for t_ in tl_ if t_.get("mode") == md0_]
            ms_ = AUTH_.get(d_)
            for j_ in range(len(L_)):
                t_ = L_[((d_ - 1) + j_) % len(L_)]
                rq_ = t_.get("requires", {})
                if ms_ is None and rq_:
                    return "런타임"
                if "mission" in rq_ and rq_["mission"] not in (ms_ or []):
                    continue
                if "minMissions" in rq_ and len(ms_ or []) < rq_["minMissions"]:
                    continue
                if "block" in rq_:
                    fb_ = FUN_.get(rq_["block"], {})
                    if not (_fun_on(fb_) and d_ >= fb_.get("fromDay", 1)):
                        continue
                return t_["id"]
            return None
        picks_ = {d_: _pick415(d_) for d_ in range(ch_.get("fromDay", 1), ch_.get("toDay", 64) + 1)}
        if any(v_ is None for v_ in picks_.values()):
            err(f"fun.challenge: 도전 없는 날 {[d_ for d_, v_ in picks_.items() if v_ is None]}")
        rep_.append(f"P4 도전 {'켬' if ch_.get('enabled') else '끔'} 템플릿 {len(tl_)}종 · 1~15일 " + " ".join(f"{d_}:{picks_[d_]}" for d_ in range(1, 16)))
    T415_REPORT = "T-415 재미 4종 · " + " · ".join(rep_)

# ── T-425(REQ-053) ① 캐릭터 진화 ② 주섬주섬 사전 안내 ③ 위치 탭 자동 이동 (design/req053-spec.md) ──
T425_REPORT = []
_T425_BAN = ("아이템", "뽑기", "확률", "랜덤", "대성공", "포인트", "보상", "늙", "아줌마", "아저씨", "남자답", "여자답", "꼰대", "흰머리", "대머리")
_EVO_ = rules.get("characters", {}).get("evolution")
if _EVO_ is not None:
    if not isinstance(_EVO_.get("enabled"), bool):
        err("rules.characters.evolution.enabled: bool 필수(T-425)")
    if _EVO_.get("perkBasis") != "played_day_rank":
        err("rules.characters.evolution.perkBasis: played_day_rank 고정(능력은 그날 직급, 랭킹 공정성 D-180)")
    if "{v}" not in _EVO_.get("hairFrame", ""):
        err("rules.characters.evolution.hairFrame: {v} 필요(남녀 같은 단계 규칙, 성별별 그림만 다름)")
    rks_ = sorted(T["ranks"]["ranks"], key=lambda r_: r_.get("order", 0))
    prev_h_, bad_col_ = -1, ("#ff", "#e5", "#d9")
    for r_ in rks_:
        ev_ = (r_.get("look") or {}).get("evo")
        if not isinstance(ev_, dict):
            err(f"ranks.{r_['id']}.look.evo 없음(T-425)")
            continue
        h_ = ev_.get("hair")
        if not isinstance(h_, int) or not 0 <= h_ < _EVO_.get("hairStages", 3) or h_ < prev_h_:
            err(f"ranks.{r_['id']}.look.evo.hair: 0~{_EVO_.get('hairStages', 3) - 1} 정수, 직급 순서대로 줄지 않음")
        prev_h_ = h_ if isinstance(h_, int) else prev_h_
        if any(k_ in ev_ for k_ in ("m", "f", "male", "female", "gender", "variant")):
            err(f"ranks.{r_['id']}.look.evo: 성별별 필드 금지(남녀 같은 옷·소품·머리 단계, D-087)")
        for role_, hx_ in (ev_.get("palette") or {}).items():
            if role_ not in ("shirt", "shirt_sh") or not re.fullmatch(r"#[0-9a-fA-F]{6}", str(hx_)):
                err(f"ranks.{r_['id']}.look.evo.palette.{role_}: shirt·shirt_sh와 #rrggbb만")
                continue
            rr_, gg_, bb_ = (int(str(hx_)[i_:i_ + 2], 16) for i_ in (1, 3, 5))
            if rr_ > gg_ + 60 and rr_ > bb_ + 60 or gg_ > rr_ + 60 and gg_ > bb_ + 40 or rr_ > gg_ + 40 and bb_ > gg_ + 40:
                err(f"ranks.{r_['id']}.look.evo.palette.{role_}: 빨강·초록·보라 계열 금지(역할 색, D-037)")
        for sl_ in ("neck", "hand"):
            if ev_.get(sl_) is not None and not isinstance(ev_.get(sl_), str):
                err(f"ranks.{r_['id']}.look.evo.{sl_}: 소품 id 문자열 또는 null")
        pk_ = ev_.get("promoKey")
        if pk_ is not None and pk_ not in S:
            err(f"ranks.{r_['id']}.look.evo.promoKey: 문구 없음 {pk_}")
    for k_ in (_EVO_.get("catchUpKey"), (_EVO_.get("charSelect") or {}).get("noteKey"), (_EVO_.get("promo") or {}).get("lineKey")):
        if k_ and k_ not in S:
            err(f"rules.characters.evolution: 문구 없음 {k_}")
    T425_REPORT.append(f"①진화 {'켬' if _EVO_.get('enabled') else '끔'} 머리 " + "/".join(str((r_.get('look') or {}).get('evo', {}).get('hair')) for r_ in rks_))
_CG_ = T["craft"].get("guide")
if _CG_ is not None:
    if not isinstance(_CG_.get("enabled"), bool):
        err("craft.guide.enabled: bool 필수(T-425)")
    if (_CG_.get("inPlay") or {}).get("pause") is not False:
        err("craft.guide.inPlay.pause: false 고정(판 중 안내로 콘 읽기 방지, craft.pause와 같음)")
    rec_g_ = T["craft"].get("recipes", [])
    mx_ = max(sum(1 for r_ in rec_g_ if set(r_["in"]) <= set(k_)) for k_ in T["craft"].get("kits4", []) + T["craft"].get("kits5", []))
    if (_CG_.get("prep") or {}).get("maxRecipes", 0) < mx_:
        err(f"craft.guide.prep.maxRecipes < 키트 최대 레시피 {mx_}")
    for k_, v_ in S.items():
        if k_.startswith("craft.guide.") and (not font_ok(v_) or len(v_) > 24):
            err(f"strings.{k_}: 글꼴 밖 글자 또는 24자 초과")
    T425_REPORT.append(f"②조합 안내 {'켬' if _CG_.get('enabled') else '끔'} 레시피 최대 {mx_}")
_TM_ = INP_.get("tapMove")
if _TM_ is not None:
    if not isinstance(_TM_.get("enabled"), bool):
        err("rules.input.tapMove.enabled: bool 필수(T-425)")
    if _TM_.get("tapWhileMoving") != "stop_and_disguise":
        err("rules.input.tapMove.tapWhileMoving: stop_and_disguise 고정(정지 = 탭 1번, 반응 예산 0.52초 보호)")
    if _TM_.get("releaseSnapMaxSec", 1) > rules["suspicion"].get("disguiseSettleSec", 0.15) + 1e-9:
        err("rules.input.tapMove.releaseSnapMaxSec ≤ suspicion.disguiseSettleSec")
    if not 0 <= (_TM_.get("blocked") or {}).get("autoRerouteExtraTiles", -1) <= 12:
        err("rules.input.tapMove.blocked.autoRerouteExtraTiles: 0~12")
    fz_ = _TM_.get("freezeMove") or {}
    if fz_.get("confirmTaps", 0) < 2 or not 0.3 <= fz_.get("withinSec", 0) <= 1.0:
        err("rules.input.tapMove.freezeMove: 두 번 톡(0.3~1.0초 안), 얼음 중 오조작 방지")
    ds_ = _TM_.get("dash") or {}
    if ds_ and (ds_.get("movingPerSecMul", 1) < 1 or ds_.get("stopSlideSec", 0) > 0.25):
        err("rules.input.tapMove.dash: 시선 상승 배율 ≥ 1, 미끄러짐 ≤ 0.25초(전조 0.4 + 유예 0.12 안에서 멈출 수 있게)")
    for a_, b_ in (_TM_.get("stringSwap") or {}).items():
        if a_ not in S or b_ not in S:
            err(f"rules.input.tapMove.stringSwap: 문구 없음 {a_ if a_ not in S else b_}")
    for k_, v_ in S.items():
        if (k_.startswith("tap.") or k_.startswith("evo.")) and (not font_ok(v_) or len(v_) > 40):
            err(f"strings.{k_}: 글꼴 밖 글자 또는 40자 초과")
        if (k_.startswith("tap.") or k_.startswith("evo.") or k_.startswith("craft.guide.")) and any(w_ in v_ for w_ in _T425_BAN):
            err(f"strings.{k_}: 금지 단어(확률·보상·나이·성별 고정관념)")
        if k_.startswith("tap.") and ("패드" in v_ or "손을 떼" in v_):
            err(f"strings.{k_}: 패드 전제 표현")
    T425_REPORT.append(f"③탭 이동 {'켬' if _TM_.get('enabled') else '끔'} 우회 +{(_TM_.get('blocked') or {}).get('autoRerouteExtraTiles')} 종종걸음 {'켬' if ds_.get('enabled') else '끔'}")
if T425_REPORT:
    print("T-425 REQ-053 · " + " · ".join(T425_REPORT))

print("출시 플래그(T-259): " + " · ".join(LAUNCH_REPORT) + f" · 서버 {'켬' if SRV_.get('enabled') else '끔'} · 결제 끔")
for line_ in SOC_REPORT:
    print("소셜(T-240): " + line_)
for line_ in LIVE_REPORT:
    print("라이브(T-269): " + line_)
for line_ in FUN_REPORT:
    print("재미(T-198): " + line_)
for line_ in TEN_REPORT:
    print("로컬 긴장(T-286): " + line_)

if ROT_REPORT:
    print(ROT_REPORT)
for line_ in V4_REPORT:
    print("v4(T-177): " + line_)
print("출연 여성 비율(직급별, 회전 = 0.5): " + ", ".join(share_report) + f" / 전체 {ov:.2f}" + (f" / 동료 집합 {cw_share:.2f}" if cw_share is not None else ""))

print(f"tables: {', '.join(T)}")
print("화면 안 최악 인원(직급별, 플레이어 포함): " + ", ".join(f"{k} {v[0]}" for k, v in RANK_SCREEN.items()))
if TOUR_SHORT_REPORT:
    print("팀 모듈 짧은 순회 목적지(T-165): " + " · ".join(TOUR_SHORT_REPORT))
for w in warns:
    print("WARN", w)
for e in errors:
    print("ERROR", e)
for r_ in (globals().get("CIN_REPORT"), globals().get("SCN_REPORT")):
    if r_:
        print("T-311 " + r_)
if globals().get("MOM_REPORT"):
    print("T-337 " + MOM_REPORT)
if globals().get("T402_REPORT"):
    print(T402_REPORT)
if globals().get("T415_REPORT"):
    print(T415_REPORT)
if globals().get("PACE_REPORT"):
    print("T-352 " + " · ".join(PACE_REPORT))
print("OK" if not errors else f"{len(errors)} error(s)")
sys.exit(1 if errors else 0)
