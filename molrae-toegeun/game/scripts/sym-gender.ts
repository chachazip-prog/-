/// <reference types="node" />
/**
 * T-151 성별 대칭 검사(개발자용 자동 검사, QA 정식 테스트는 tests/). `npm run sym-gender [시작일] [끝일]`
 * genderFacilities·생성 층·missions v3를 켜고, 같은 일차·같은 시드를 남/여 플레이어로 각각 조립·플레이해
 *  ① DayContent가 그림(skins)을 빼면 완전히 같음  ② 판정 이벤트 로그(DayEvent + FloorEvent)가 완전히 같음
 *  ③ 그림은 실제로 다름(변형이 렌더 쪽에만 들어감)  ④ 로그·판정 재료에 절대 성별 값이 없음
 *  ⑤ 공유 카드 가드(restroom 트리거 제외, 성별 변수·라벨 거부)
 * 를 확인한다. 하나라도 어긋나면 종료 코드 1.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { TapBot } from '../src/dev/tapBot';
import { DaySim, DIR_VEC } from '../src/core';
import { buildGridMap } from '../src/core/grid';
import { PatrolNpc } from '../src/core/patrol';
import { createRng } from '../src/core/rng';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { createLevelProvider } from '../src/content/levelProvider';
import { castRelation, firstSameOf, firstSameRuleOf, fnv1a32, sanitizeShareText, shareExcludedEventIds, type PlayerVariant } from '../src/content/gender';
import type { DayContent } from '../src/core/day/types';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) {
    try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); }
  }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));

// T-170: 조작대 72px = 4.5칸(config/display.ts)
const VIEW = CAMERA_VIEW;
const from = Number(process.argv[2] ?? 1), to = Number(process.argv[3] ?? 60);
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) { failures++; console.log(`FAIL  ${name}${detail ? `  — ${detail}` : ''}`); } };

const provider = createLevelProvider({ generate: true });
const build = (day: number, pv: PlayerVariant): DayContent => buildDayContent(tables as Tables, day, [], { levelProvider: provider, missionsV3: true, genderFacilities: true, playerVariant: pv });
const noSkins = (c: DayContent): string => JSON.stringify(c, (k, v) => (k === 'skins' ? undefined : v));

/** 결정적 봇(smoke-day와 같은 규칙 + 화장실 피신을 먼저 고름) */
function play(c: DayContent): string[] {
  const sim = new DaySim(c, { view: VIEW });
  const f = sim.floor;
  const log: string[] = [];
  const bot = new TapBot(sim, { workBeforeMission: 0.3, preferFacility: true });
  for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
    bot.beforeStep();
    sim.step();
    for (const e of sim.drainEvents()) log.push(JSON.stringify(e));
    for (const e of sim.drainFloorEvents()) log.push(JSON.stringify(e));
    if (i % 30 === 0) log.push(`fp ${f.fingerprint()}`);
    bot.afterStep(i);
  }
  log.push(`result ${JSON.stringify(sim.result)}`);
  return log;
}

const ABS = /"(male|female)"|player_[mf]\b|_m\/|_f\//;
const stat = { days: 0, pair: 0, same: 0, other: 0, enter: 0, seen: 0, cleaning: 0, doorCancel: 0, locker: 0, events: 0, hashVectors: 0, hashRule: '' as string, directorVsRestroomSideAgree: 0 };
for (let day = from; day <= to; day++) {
  const cm = build(day, 'm'), cf = build(day, 'f');
  stat.days++;
  check(`${day}일차 판정 재료 동일(그림 제외)`, noSkins(cm) === noSkins(cf));
  check(`${day}일차 그림은 다름(플레이어 스킨)`, cm.skins?.player !== cf.skins?.player, `${cm.skins?.player} / ${cf.skins?.player}`);
  check(`${day}일차 판정 재료에 절대 성별 값 없음`, !ABS.test(noSkins(cm)));
  const lm = play(cm), lf = play(cf);
  const diff = lm.findIndex((x, i) => x !== lf[i]);
  check(`${day}일차 이벤트 로그 동일`, diff < 0 && lm.length === lf.length, diff >= 0 ? `#${diff}: ${lm[diff]} ≠ ${lf[diff]}` : '');
  check(`${day}일차 로그에 절대 성별 값 없음`, !lm.some((x) => ABS.test(x)));
  stat.events += lm.length;
  if (cm.facility?.kind === 'pair') stat.pair++;
  if (cm.facility?.locker) stat.locker++;
  if (cm.facility?.stop) stat[cm.facility.stop.relation]++;
  for (const x of lm) {
    if (x.includes('"type":"facility"') && x.includes('"stage":"enter"')) stat.enter++;
    if (x.includes('"stage":"seen"')) stat.seen++;
    if (x.includes('"stage":"cleaning"')) stat.cleaning++;
    if (x.includes('"reason":"door"')) stat.doorCancel++;
  }
}
// 접근 규칙(봇이 거치지 않는 경우를 직접 확인)
{
  const day = [...Array(to - from + 1).keys()].map((k) => k + from).find((d) => build(d, 'm').facility?.kind === 'pair');
  if (day !== undefined) {
    for (const pv of ['m', 'f'] as const) {
      const c = build(day, pv), fac = c.facility!;
      const sim = new DaySim(c, { view: VIEW });
      const od = fac.restroom.other!.door, md = fac.restroom.mine.door;
      check(`${day}일차(${pv}) 다른 쪽 문은 플레이어 경로에서 벽`, sim.floor.pathTo(od) === null && sim.floor.pathTo(fac.restroom.other!.stall) === null);
      check(`${day}일차(${pv}) 내 쪽 문·칸은 갈 수 있음`, sim.floor.pathTo(md) !== null && sim.floor.pathTo(fac.restroom.mine.stall) !== null);
      for (let i = 0; i < 200; i++) sim.step();
      // T-428: 다른 쪽 시설 문 옆 칸에서 그 문을 톡해도 못 들어감 + 안내 토스트
      sim.drainEvents();
      const side = (['up', 'down', 'left', 'right'] as const).map((d) => ({ d, t: { x: od.x - DIR_VEC[d][0], y: od.y - DIR_VEC[d][1] } }))
        .find((q) => sim.floor.playerCanEnter(q.t.x, q.t.y) && sim.floor.pathTo(q.t) !== null);
      if (side) {
        sim.floor.player.teleport(side.t);
        sim.tapWorld(od.x, od.y);
        for (let i = 0; i < 60; i++) sim.step();
        const ev = sim.drainEvents();
        const pt = sim.floor.player.tile;
        check(`${day}일차(${pv}) 다른 쪽 문 톡 = 못 들어감 + 안내`, !(pt.x === od.x && pt.y === od.y) && !(pt.x === fac.restroom.other!.stall.x && pt.y === fac.restroom.other!.stall.y) && ev.some((e) => e.type === 'toast' && e.key === fac.otherDoorHintKey), `${pt.x},${pt.y}`);
      } else check(`${day}일차(${pv}) 다른 쪽 문 옆 칸 있음`, false);
    }
  }
  const cday = [...Array(to - from + 1).keys()].map((k) => k + from).find((d) => !!build(d, 'm').facility?.cleaning);
  if (cday !== undefined) {
    const c = build(cday, 'f'), cl = c.facility!.cleaning!;
    const sim = new DaySim(c, { view: VIEW });
    const unlock = c.missions.find((m) => m.id === cl.missionId)!.unlockAtSec;
    while (sim.phase !== 'ended' && (sim.phase !== 'day' || sim.dayTime < unlock + 0.1)) sim.step();
    check(`${cday}일차 청소 중 내 화장실 문 막힘(C4)`, sim.cleaningActive && sim.floor.pathTo(c.facility!.restroom.mine.stall) === null);
    while (sim.phase === 'day' && sim.cleaningActive) sim.step();
    check(`${cday}일차 청소 끝나면 다시 열림`, sim.phase !== 'day' || sim.floor.pathTo(c.facility!.restroom.mine.stall) !== null);
  }
}
// 말걸기 문 취소(S-05): 제자리 정지 → 원래 경로, 플레이어(문) 쪽으로 돌아보거나 다가가지 않음
{
  const rows = ['#########', '#.......#', '#########'];
  const legend = { '#': { kind: 'wall', walkable: false, blocksSight: true }, '.': { kind: 'floor', walkable: true, blocksSight: false } } as never;
  const map = buildGridMap(rows, legend);
  const rng = createRng('door-cancel');
  const npc = new PatrolNpc({
    id: 'n', name: '', role: 'npc', cone: { range: 3, halfAngleDeg: 30 }, speedTilesPerSec: 1.5, gazeMultiplier: 1, tellSec: 0.5, lookSec: 1, lookChance: 0,
    glanceBackChancePerTile: 0, waypoints: [{ x: 1, y: 1, waitSec: 0 }, { x: 7, y: 1, waitSec: 0 }], loop: false,
    talk: { radius: 1.5, durationSec: 1.5, cooldownSec: 10, tellSec: 0.8 },
  }, map, rng);
  for (let i = 0; i < 30; i++) npc.step(1 / 60, rng);
  const x0 = npc.x, f0 = npc.facing;
  npc.startTalk(Math.PI); // 플레이어(문)가 뒤쪽
  npc.step(1 / 60, rng);
  const ok = npc.cancelTalkInPlace();
  check('문 취소: 취소됨·사유 door', ok && npc.lastTalkCancel === 'door' && npc.pendingFacing === null);
  check('문 취소: 플레이어 쪽으로 돌아보지 않음', Math.abs(npc.facing - f0) < 1e-9);
  let minX = npc.x, holdSteps = 0;
  for (let i = 0; i < 200; i++) { npc.step(1 / 60, rng); minX = Math.min(minX, npc.x); if (npc.mode === 'wait') holdSteps++; }
  check('문 취소: 제자리 정지 후 원래 방향으로 계속(문 쪽 이동 0)', holdSteps > 0 && minX >= x0 - 1e-6 && npc.x > x0 + 0.5, `x ${x0.toFixed(2)} → ${npc.x.toFixed(2)}, 정지 ${holdSteps}스텝`);
}
// T-157 access.talkCancelNpcHold: 남은 전조가 거의 0이어도 최소 0.6초 제자리 정지
{
  const rows = ['#########', '#.......#', '#########'];
  const legend = { '#': { kind: 'wall', walkable: false, blocksSight: true }, '.': { kind: 'floor', walkable: true, blocksSight: false } } as never;
  const map = buildGridMap(rows, legend);
  const rng = createRng('door-cancel-min');
  const npc = new PatrolNpc({
    id: 'n', name: '', role: 'npc', cone: { range: 3, halfAngleDeg: 30 }, speedTilesPerSec: 1.5, gazeMultiplier: 1, tellSec: 0.5, lookSec: 1, lookChance: 0,
    glanceBackChancePerTile: 0, waypoints: [{ x: 1, y: 1, waitSec: 0 }, { x: 7, y: 1, waitSec: 0 }], loop: false,
    talk: { radius: 1.5, durationSec: 1.5, cooldownSec: 10, tellSec: 0.8 },
  }, map, rng);
  for (let i = 0; i < 30; i++) npc.step(1 / 60, rng);
  npc.startTalk(Math.PI);
  for (let i = 0; i < 46; i++) npc.step(1 / 60, rng); // 전조 0.8초 중 약 0.77초 경과
  const minHold = num0(((((tables['layout'] as Record<string, any>)['genderFacilities'] ?? {})['access'] ?? {})['talkCancelNpcHold'] ?? {})['minSec']);
  const ok = npc.cancelTalkInPlace(minHold);
  let hold = 0;
  for (let i = 0; i < 200 && npc.mode === 'wait'; i++) { npc.step(1 / 60, rng); hold += 1 / 60; }
  check('문 취소 최소 정지(talkCancelNpcHold.minSec)', ok && minHold > 0 && hold >= minHold - 1 / 60 - 1e-9 && hold <= minHold + 2 / 60, `minSec ${minHold}, 정지 ${hold.toFixed(2)}초`);
}
function num0(v: unknown): number { return typeof v === 'number' ? v : 0; }
// 회전 해시 기준값(rules.characters.casting.rotation.hash.testVectors, T-157)
{
  const hv = (((((tables['rules'] as Record<string, any>)['characters'] ?? {})['casting'] ?? {})['rotation'] ?? {})['hash'] ?? {}) as { testVectors?: { seed: string; hash: number; firstSame: boolean }[] };
  const tv = hv.testVectors ?? [];
  check('회전 해시 testVectors 있음', tv.length > 0);
  const fr = firstSameRuleOf(tables as Tables);
  for (const v of tv) check(`회전 해시 ${v.seed}`, fnv1a32(v.seed) === v.hash && firstSameOf(fr, fnv1a32(v.seed)) === v.firstSame, `${fnv1a32(v.seed)} vs ${v.hash} (firstDaySameIf ${fr})`);
  stat['hashVectors'] = tv.length;
  // BUG-022(T-182): 본부장 관계와 내 화장실 쪽 슬롯의 날짜 일치 수(3~200일). 기존 식('hash')은 0 또는 198로 완전 결합, fmix32는 약 절반
  let agree = 0;
  for (let d = 3; d <= 200; d++) if (castRelation(tables as Tables, d, 'director') === castRelation(tables as Tables, d, 'restroom_side')) agree++;
  stat['hashRule'] = fr;
  stat['directorVsRestroomSideAgree'] = agree;
}
// 공유 카드 가드
const ex = shareExcludedEventIds(tables as Tables);
check('공유 카드: 화장실 피신 트리거 제외', ex.has('restroom'));
check('공유 카드: 성별 변수 거부', sanitizeShareText(tables as Tables, '오늘의 {gender} 칼퇴') === null);
check('공유 카드: 성별 라벨 거부', sanitizeShareText(tables as Tables, '남자 사원의 칼퇴') === null);
check('공유 카드: 시설 대사 인용 거부', sanitizeShareText(tables as Tables, '칼퇴 성공', ['react.restroom.exposed']) === null);
check('공유 카드: 일반 문구 통과', sanitizeShareText(tables as Tables, '오늘도 칼퇴 성공!') !== null);
console.log(`성별 대칭 ${from}~${to}일차: ${JSON.stringify(stat)}`);
console.log(failures === 0 ? 'sym-gender OK' : `sym-gender FAIL ${failures}건`);
process.exit(failures === 0 ? 0 : 1);
