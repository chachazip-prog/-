/// <reference types="node" />
/**
 * 하루 시뮬레이션 스모크 (개발자용, QA 정식 테스트 아님). `npm run smoke`의 두 번째 단계.
 * game/data/*.json v2 → buildDayContent → DaySim을 간단한 봇으로 1~N일차 끝까지 돌려
 * ① 예외 없음 ② 결과 도달 ③ 같은 시드 = 같은 결과(결정성)를 확인한다. 밸런스 판정은 QA 몫.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { TapBot } from '../src/dev/tapBot';
import { DaySim, type DayEvent } from '../src/core';
import { buildDayContent, type BuildOptions, type Tables } from '../src/content/buildDay';
import { coWalkDays, elevBossDays, waitCallDays } from '../src/content/tensionRules';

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
delete tables['hide']; // T-448: 이 점검은 '숨어서 가기' 이전 규칙(마감 챙기는 날·끔 상태의 바탕)을 봄. 새 규칙은 smoke-hide.ts

// T-170: 조작대 72px = 4.5칸(config/display.ts)
const VIEW = CAMERA_VIEW;
/** T-288: --tension = tension.json ①②③④ 강제 켬 + ④ 위장 봇 숨기 정책(기본 실행은 데이터 그대로 = 꺼짐, 출력 불변) */
const TENSION = process.argv.includes('--tension');
/** T-353: --pacing = days.pacing(판 길이 곡선) 강제 켬. 기본 실행은 데이터 그대로(꺼짐, 출력 불변) */
const PACING = process.argv.includes('--pacing');
const BUILD: BuildOptions = { ...(TENSION ? { localTension: ['all'] } : {}), ...(PACING ? { pacing: true } : {}) };
let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

/** 단순 봇: 미션을 순서대로 하고, 전조·시선이 보이면 멈추고, 끝나면 자리로, 퇴근은 게이트까지 */
function play(day: number, seed?: string, opts: { continueOnce?: boolean; skipCeo?: boolean; workBeforeMission?: number; build?: BuildOptions; coWalkBot?: boolean } = {}): { sim: DaySim; log: string[] } {
  const warnings: string[] = [];
  const content = buildDayContent(tables as Tables, day, warnings, opts.build ?? BUILD);
  const sim = new DaySim(content, { view: VIEW, ...(opts.skipCeo ? { skipCeoVisit: true } : {}), ...(TENSION ? { hideBot: 'disguise' as const } : {}), ...(opts.coWalkBot ? { coWalkBot: true } : {}) }, seed);
  const log: string[] = [...warnings.map((w) => `warn ${w}`)];
  const bot = new TapBot(sim, { workBeforeMission: opts.workBeforeMission ?? 0.5 });
  for (let i = 0; i < 60 * 260; i++) {
    if (sim.phase === 'ended') {
      if (opts.continueOnce && sim.canContinue) { sim.continueFromCheckpoint(); bot.pilot.stop(); continue; }
      break;
    }
    bot.beforeStep();
    sim.step();
    for (const e of sim.drainEvents()) log.push(fmt(e));
    sim.drainFloorEvents();
    bot.afterStep(i);
  }
  return { sim, log };
}

function fmt(e: DayEvent): string {
  const { t, type, ...rest } = e as DayEvent & Record<string, unknown>;
  return `${t.toFixed(2)} ${type} ${JSON.stringify(rest)}`;
}

/** T-133 기능 점검: 대표님 순시(28·31일차 등), 엘리베이터 대표님(30), 공범(7), 이어하기, CEO 패스 */
function featureChecks(): void {
  const ceoDays: number[] = [];
  for (let d = 28; d <= 60 && ceoDays.length < 4; d++) if (buildDayContent(tables as Tables, d).ceoVisit) ceoDays.push(d);
  check('대표님 순시 날 생성(28~60일차)', ceoDays.length > 0 && ceoDays[0] === 28, ceoDays.join(','));
  for (const d of ceoDays) {
    // T-265: 출시 맵에서 자리 = 미션 시작 칸인 날, 봇이 자리 'shop' 미션을 중단·추궁 응답 못 해 순시 전 적발됨(테스트 봇 한계, 공정성 위반 아님) → 순시 점검은 자리 미션 착수를 막고 실행
    const r = play(d, undefined, { workBeforeMission: 1 });
    const stages = r.log.filter((l) => l.includes(' ceo ')).map((l) => JSON.parse(l.slice(l.indexOf('{'))).stage as string);
    const qte = r.log.find((l) => l.includes(' qte ') && l.includes('result'));
    // T-213: 봇이 순시 시간대에 한 번도 앉지 않으면 순시가 취소되는 것은 정상 규칙(첫 착석 시 시작)
    check(`${d}일차 순시 진행`, stages.includes('cancelled') || (stages.includes('tell') && stages.includes('freeze') && (stages.includes('done') || r.sim.result?.outcome === 'caught')),
      `${stages.join('>')} ${qte ? qte.slice(qte.indexOf('{')) : 'QTE 없음'} 눈도장=${r.sim.eyeContact} 결과=${r.sim.result?.outcome}`);
    const again = play(d, undefined, { workBeforeMission: 1 });
    check(`${d}일차 순시 결정성`, JSON.stringify(again.sim.result) === JSON.stringify(r.sim.result));
    const skip = play(d, undefined, { skipCeo: true });
    check(`${d}일차 CEO 패스`, !skip.log.some((l) => l.includes(' ceo ')) && skip.sim.result?.ceoVisit === 'skipped');
  }
  const c30 = buildDayContent(tables as Tables, 30);
  check('30일차 엘리베이터 대표님 확정(데뷔)', !!c30.ceoElevator && !c30.ceoVisit);
  const r30 = play(30);
  const elev = r30.log.filter((l) => l.includes('INT-11') || (l.includes(' qte ') && l.includes('elevator')));
  check('30일차 엘리베이터 QTE 발생', r30.sim.result?.outcome !== 'leave' || elev.some((l) => l.includes('result')), elev.map((l) => l.slice(l.indexOf('{'))).join(' '));
  const r7 = play(7);
  const join = r7.log.some((l) => l.includes('"action":"join"'));
  check('7일차 공범 제안·합류', r7.log.some((l) => l.includes(' offer ')) && join, `결과 ${r7.sim.result?.outcome} 점수 ${r7.sim.result?.slackPoints}`);
  // 이어하기: 적발로 끝나는 날을 찾아 이어 감
  for (let d = 1; d <= 40; d++) {
    const base = play(d);
    if (base.sim.result?.outcome !== 'caught') continue;
    const c = play(d, undefined, { continueOnce: true });
    check(`${d}일차 이어하기`, c.log.some((l) => l.includes(' continued ')) && c.sim.result?.continued === true, `재개 후 결과 ${c.sim.result?.outcome}`);
    break;
  }
  // 위계 연쇄 H1: 본부장이 우리 팀 구역에 오면 팀장 인사(say boss.team_lead.greeting)
  let greetSeen = false;
  for (let d = 16; d <= 27 && !greetSeen; d++) greetSeen = play(d).log.some((l) => l.includes('boss.team_lead.greeting'));
  check('위계 연쇄 H1 팀장 인사(16~27일차 중)', greetSeen);
}

/** T-288 켬 상태 점검: 일차별 ①② 측정값 한 줄 + 공정성 불변식 */
function tensionChecks(maxDay: number): void {
  const days = waitCallDays(tables as Tables, 6, 64);
  // T-291 검사기 표(design/local-tension-spec.md §2-1, 정기 대표님 날은 일정에서 빠짐)
  const SPEC = [7, 9, 11, 15, 17, 19, 24, 26, 29, 31, 34, 36, 40, 42, 45, 49, 51, 55, 62];
  check('② 해시 일정 = 검사기 표(6~64일)', days.join(',') === SPEC.join(','), days.join(','));
  // 6~64일 실제 발생·생략 사유(봇 1판씩)
  const why: Record<string, number> = {};
  const live: number[] = [];
  let viol = 0, again = 0;
  for (const d of days) {
    const st = play(d).sim.localTensionStats?.waitCall;
    const k = st?.outcome ?? 'none';
    why[k] = (why[k] ?? 0) + 1;
    if (k === 'called') live.push(d);
    viol += st?.int01Violations ?? 0;
    if (st?.callAgain) again++;
  }
  console.log(`   ② 6~64일 실제 발생 ${live.length}일(${live.join(',')}) / 사유 ${JSON.stringify(why)} / 재호출 문구 ${again}일`);
  check('② 잠깐만 중·해소 3초 안 INT-01 시작 0건', viol === 0, String(viol));
  let calls = 0;
  for (let d = 1; d <= maxDay; d++) {
    const c = buildDayContent(tables as Tables, d, [], BUILD);
    const lt = c.localTension;
    if (!lt) { console.log(`   ${d}일차 긴장 없음`); continue; }
    const r = play(d);
    const st = r.sim.localTensionStats!;
    const o = st.overtime, w = st.waitCall;
    if (w?.triggered) calls++;
    console.log(`   ${d}일차 ${c.rankId} ①${o ? ` 계획 ${o.planned} 예고 ${o.announced} 생성 ${o.spawned} 생략(층${o.skipCapFloor}/화면${o.skipCapScreen}/화면안${o.skipOnscreen}/도착지${o.skipNoDest}/게이트${o.skipGate}) 선행 ${o.leads.map((x) => x.toFixed(2)).join(',') || '-'} 시선 ${o.gazeSec.toFixed(2)}초` : ' 없음'}`
      + ` ③${st.graze ? ` 스침 ${st.graze.count}(쿨${st.graze.skipCooldown}/상한${st.graze.skipCap}/연출중${st.graze.skipBlocked}) +${st.graze.extraRealSec.toFixed(2)}초` : ' 없음'}`
      + ` ②${w ? ` ${w.outcome ?? '-'} 호출 ${w.triggered ? 'O' : 'X'} 선택 ${w.choice ?? '-'} 예고→선택 ${w.tellToDecideSec?.toFixed(2) ?? '-'} 취소 ${w.cancel ?? '-'} 화면밖 ${w.callerOffscreen ?? '-'} 돌파후게이트 ${w.gateFirstAfterDash ?? '-'}` : ' 없음'} 결과 ${r.sim.result?.outcome}`);
    if (o) {
      check(`${d}일차 ① 화면 안 생성 0·상한 위반 0`, o.spawnInsideMargin === 0 && o.capViolations === 0);
      check(`${d}일차 ① 화살표 선행 ≥ 0.6초`, o.leads.every((x) => x >= 0.6 - 1e-9), o.leads.map((x) => x.toFixed(2)).join(','));
    }
    if (w?.tellToDecideSec !== null && w?.tellToDecideSec !== undefined) check(`${d}일차 ② 예고→선택 ≥ 0.6초`, w.tellToDecideSec >= 0.6 - 1e-9);
    const hd = st.hide;
    if (hd) {
      const ch = hd.checks;
      console.log(`     ④ 숨는 곳 ${hd.spots}(${hd.spotTiles.join(' ')}${hd.placementShort ? ` 부족 ${hd.placementShort}` : ''}) 숨기 ${hd.entries}회(봇 ${hd.botEnters}) ${hd.totalSec.toFixed(2)}초 최장 ${hd.maxSessionSec.toFixed(2)} 추가감소 ${hd.extraDecay.toFixed(3)}`
        + ` 확인 ${ch.map((x) => `${x.reason}/${x.result ?? '-'}${x.fake ? '(페이크)' : ''} 여유${x.escapeSec.toFixed(2)}`).join(',') || '-'} 생략 ${JSON.stringify(hd.checkSkip)} 들킴 ${hd.found}`);
      check(`${d}일차 ④ 하루 ≤ 15초·4회, 1회 ≤ 6초`, hd.totalSec <= 15 + 1e-6 && hd.entries <= 4 && hd.maxSessionSec <= 6 + 1e-6, `${hd.totalSec.toFixed(2)}초 ${hd.entries}회`);
      check(`${d}일차 ④ 전조·여유·화면 밖·숨은 동안 상승 위반 0`, hd.tellViolations === 0 && hd.escapeViolations === 0 && hd.offscreenPeekJudged === 0 && hd.riseWhileHidden === 0
        && ch.every((x) => x.tellSec >= 0.6 - 1e-9 && (x.fake || x.escapeSec >= 1.6 - 1e-9)), `${hd.tellViolations}/${hd.escapeViolations}/${hd.offscreenPeekJudged}/${hd.riseWhileHidden}`);
      // T-302(D-214): 들킴 상한 0.75(데이터), 핑계 대화 중 의심 상승 0, 페이크 = (3 × 일차 + i) % 5 == 0(같은 날 연속 없음)
      const cmax = lt.hide?.check.suspicionClampMax ?? 0.75;
      check(`${d}일차 ④ 들킴 의심 ≤ ${cmax}·하루 확인 ≤ 3·핑계 대화 상승 0`, hd.foundSus.every(([a, b]) => b <= Math.max(a, cmax) + 1e-9) && ch.length <= 3 && hd.extraDecay <= 0.45 + 1e-9 && hd.riseDuringFoundTalk === 0
        && hd.found === ch.filter((x) => x.result === 'found').length, `들킴 ${hd.found}/기록 ${ch.filter((x) => x.result === 'found').length} 핑계 ${hd.foundTalks}`);
      const fp = lt.hide?.check.fakePattern;
      if (fp) check(`${d}일차 ④ 페이크 패턴`, ch.every((x, i) => x.fake === (fp.mod > 0 && (fp.dayMul * d + i + fp.offset) % fp.mod === 0 && !(i > 0 && ch[i - 1]!.fake))), ch.map((x) => (x.fake ? 'F' : '-')).join(''));
      // D-087: 같은 시드 남/여 지표 동일
      const fv = play(d, undefined, { build: { ...BUILD, playerVariant: 'f' } });
      check(`${d}일차 ④ 남/여 같은 시드 차이 0`, JSON.stringify(fv.sim.localTensionStats?.hide) === JSON.stringify(hd) && JSON.stringify(fv.sim.result) === JSON.stringify(r.sim.result));
    }
    if (st.graze) {
      const gz = st.graze;
      check(`${d}일차 ③ 쿨다운·하루 상한`, gz.count <= 5 && gz.at.every((x, i) => i === 0 || x - gz.at[i - 1]! >= 5 - 1e-9));
      // ③ 판정 불변: ③만 켠 판 = 끈 판(결과·지문 동일)
      const g = play(d, undefined, { build: { localTension: ['graze'] } }), off = play(d, undefined, { build: {} });
      check(`${d}일차 ③만 켬 = 끔(판정·결과·점수 불변)`, g.sim.floor.fingerprint() === off.sim.floor.fingerprint() && JSON.stringify(g.sim.result) === JSON.stringify(off.sim.result),
        `스침 ${g.sim.localTensionStats?.graze?.count ?? 0}`);
    }
    const again = play(d);
    check(`${d}일차 켬 결정성`, again.sim.floor.fingerprint() === r.sim.floor.fingerprint() && JSON.stringify(again.sim.result) === JSON.stringify(r.sim.result)
      && JSON.stringify(again.sim.localTensionStats) === JSON.stringify(st));
  }
  console.log(`   ② 호출 발생 ${calls}일`);
  tension2Checks(maxDay);
}

/** T-302 2차 4종(REQ-042) 강제 켬 점검: 일정 = 검사기 표, 공정성 불변식, 결정론, 남/여 동일, ⑥ 탑승 불변. 2차 4종만 켬 + ⑦ 따라가기 봇 */
function tension2Checks(maxDay: number): void {
  const B2: BuildOptions = { localTension: ['all2'] };
  const eb = elevBossDays(tables as Tables, 6, 64), cw = coWalkDays(tables as Tables, 6, 64);
  check('⑥ 엘리베이터 상사 해시 일정 = 사양 §9 표(6~64일)', eb.join(',') === [8, 18, 20, 30, 32, 35, 44, 47, 54, 56, 59].join(','), eb.join(','));
  check('⑦ 같이 퇴근 일정 15일(6~64일, 사양 §10)', cw.length === 15, cw.join(','));
  let trig = 0, elev = 0, follow = 0;
  for (let d = 6; d <= Math.max(maxDay, 6); d++) {
    const c = buildDayContent(tables as Tables, d, [], B2);
    const lt = c.localTension;
    if (!lt) { console.log(`   ${d}일차 2차 없음`); continue; }
    const r = play(d, undefined, { build: B2, coWalkBot: true });
    const st = r.sim.localTensionStats!;
    const n = st.noise, e = st.elevBoss, w = st.coWalk, p = st.powerSave;
    trig += n?.triggers ?? 0;
    if (e?.outcome) elev++;
    if ((w?.followSec ?? 0) > 0) follow++;
    console.log(`   ${d}일차 ${c.rankId} ⑤${n ? ` 발동 ${n.triggers}(듣는사람없음 ${n.noListener}/미룸 ${n.deferred}) 경고 ${n.warns} 걸음 ${n.tiles.toFixed(1)}칸` : ' 없음'}`
      + ` ⑥${e ? ` ${e.outcome ?? e.skip ?? '-'} +${e.extraSec?.toFixed(2) ?? '-'}초` : ' 없음'}`
      + ` ⑦${w ? ` ${w.started ? '출발' : (w.skip ?? '-')} 초대 ${w.invited ? 'O' : 'X'} 따라감 ${w.followSec.toFixed(2)}초 가림틱 ${w.blockedTicks} 수다 ${w.chats}${w.over ? ' 앞지름' : ''}` : ' 없음'}`
      + ` ⑧${p ? ` ${p.zones.join('+')}(${p.tiles}칸) 센서 ${p.sensorOns} 어둠틱 ${p.savedTicks}` : ' 없음'} 결과 ${r.sim.result?.outcome} 탑승 ${r.sim.elevatorBoarding ?? '-'}`);
    if (n) {
      check(`${d}일차 ⑤ 전조·평소 보기 2초 간격 위반 0·하루 ≤ ${lt.noiseGauge!.maxPerDay}·쿨다운`, n.tellViolations === 0 && n.ownLookViolations === 0 && n.triggers <= lt.noiseGauge!.maxPerDay
        && n.at.every((x, i) => i === 0 || x - n.at[i - 1]! >= lt.noiseGauge!.cooldownSec - 1e-9) && n.hears.every((h) => h.tellSec >= 0.4 - 1e-9));
    }
    if (e) {
      check(`${d}일차 ⑥ 의심 0·최장 +1.7초`, e.susRise <= 1e-9 && (e.extraSec ?? 0) <= 1.7 + 1e-9, `${e.susRise}/${e.extraSec}`);
      // 탑승(놓침 판정)은 ⑥이 바꾸지 않음: ⑥만 뺀 같은 판과 비교
      const no6 = play(d, undefined, { build: { localTension: ['noiseGauge', 'coWalk', 'powerSave'] }, coWalkBot: true });
      check(`${d}일차 ⑥ 탑승 불변`, no6.sim.elevatorBoarding === r.sim.elevatorBoarding, `${no6.sim.elevatorBoarding}/${r.sim.elevatorBoarding}`);
    }
    if (p) {
      const excl = ['gate_hall', 'lobby', 'team', 'exec_wing', 'restroom', 'restroom_a', 'restroom_b', 'locker_room', 'locker_a', 'locker_b', 'fitness'];
      check(`${d}일차 ⑧ 제외 구역 없음`, p.zones.every((z) => !excl.includes(z)), p.zones.join(','));
    }
    const fv = play(d, undefined, { build: { ...B2, playerVariant: 'f' }, coWalkBot: true });
    check(`${d}일차 2차 남/여 같은 시드 차이 0`, JSON.stringify(fv.sim.localTensionStats) === JSON.stringify(st) && JSON.stringify(fv.sim.result) === JSON.stringify(r.sim.result));
    const again = play(d, undefined, { build: B2, coWalkBot: true });
    check(`${d}일차 2차 켬 결정성`, again.sim.floor.fingerprint() === r.sim.floor.fingerprint() && JSON.stringify(again.sim.result) === JSON.stringify(r.sim.result)
      && JSON.stringify(again.sim.localTensionStats) === JSON.stringify(st));
  }
  console.log(`   2차 합계: ⑤ 발동 ${trig}회 · ⑥ 결과 ${elev}일 · ⑦ 따라간 날 ${follow}일`);
}

const maxDay = Number(process.argv[2] ?? 20);
const verbose = process.argv.includes('-v');
for (let d = 1; d <= maxDay; d++) {
  let res: ReturnType<typeof play> | null = null;
  try { res = play(d); } catch (e) { check(`${d}일차 실행`, false, String((e as Error).stack ?? e)); continue; }
  const r = res.sim.result;
  check(`${d}일차 결과 도달`, !!r, r ? `${r.outcome} ★${r.stars} ${r.timeSec.toFixed(1)}초 최고의심 ${(r.peakSuspicion * 100).toFixed(0)}% 업무 ${(r.work * 100).toFixed(0)}% 미션 ${r.missionsDone}/${r.missionsTotal} 점수 ${r.slackPoints}` : `phase=${res.sim.phase}`);
  if (verbose) for (const l of res.log) console.log('   ', l);
  else for (const l of res.log.filter((x) => x.startsWith('warn'))) console.log('   ', l);
  const again = play(d);
  check(`${d}일차 결정성(같은 시드 같은 결과)`, again.sim.floor.fingerprint() === res.sim.floor.fingerprint() && JSON.stringify(again.sim.result) === JSON.stringify(r));
}
if (TENSION) tensionChecks(maxDay); else if (!PACING) featureChecks();
if (failures > 0) { console.error(`실패 ${failures}건`); process.exit(1); }
console.log('smoke-day OK');
