/// <reference types="node" />
/**
 * T-189 사본: BUG-033(D-158) 기대값 = 막힌 방향은 토스트 0·상태 active·휴식 유지, 막혔다가 길이 열리면(누른 채) 그때 이탈. 아래는 T-184 설명.
 * T-184 사본: §3 화장실 패드 나가기를 BUG-027(D-155) 재검증으로 교체(휴식 0.5·1.0·2.9초 × 패드 4방향, 칸 밖 성공 0, 재입장 성공, 시간 초과, left_early 토스트 1회),
 * §8 화장실 거리 보정 식을 restroomTimeParity(D-155·T-185) 기준으로, 출력 폴더 기본 tests/.out/t189.
 * T-168 패드 조작 규칙 점검(결정적 시나리오, control-dpad §3·§4·§7-5) + 미션 메타 추출.
 *   bash tests/run-t168.sh rules
 * 입력은 사람과 같은 API(DaySim.setPad·pressAction/tapAction·tapChip)만 쓴다. 길 찾기는 PadPilot(제품 헤드리스 어댑터).
 * 결과: 콘솔 요약 + $QA_OUT/rules.json, $QA_OUT/missionmeta.json(일차별 미션 제한·변형·편도, 택배 교체 날)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DaySim, PadPilot, findPath, isWalkable, type Tile } from '../../src/core';
import type { Dir } from '../../src/core/vision';
import { CAMERA_VIEW } from '../../src/config/display';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { contentV3, isCeoDay, loadTables } from '../lib/t141content';

const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t189';
const H = 1 / 60;
const DIRS: Dir[] = ['up', 'down', 'left', 'right'];
const VEC: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const res: Record<string, unknown> = {};
const checks: { id: string; ok: boolean; detail: string }[] = [];
const check = (id: string, ok: boolean, detail: string) => { checks.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };

type Ev = { t: number; type: string; [k: string]: unknown };
function mk(day: number, seed?: string): DaySim { return new DaySim(contentV3(T, day), { view: CAMERA_VIEW }, seed); }
function step(sim: DaySim, log?: Ev[]): void {
  if (sim.qteActive && sim.qte!.phase === 'window') sim.tapAction(0.1);
  sim.step();
  const ev = sim.drainEvents() as unknown as Ev[]; const fe = sim.drainFloorEvents() as unknown as Ev[];
  if (log) log.push(...ev, ...fe.map((e) => ({ ...e, floor: true })));
}
function run(sim: DaySim, sec: number, log?: Ev[], until?: () => boolean): boolean {
  for (let i = 0; i < Math.round(sec / H); i++) { if (sim.phase === 'ended') return false; step(sim, log); if (until?.()) return true; }
  return !!until?.();
}
function walk(sim: DaySim, goal: Tile, maxSec = 40, log?: Ev[]): boolean {
  const pp = new PadPilot(sim);
  pp.goTo(goal);
  for (let i = 0; i < Math.round(maxSec / H); i++) {
    if (sim.phase === 'ended') return false;
    pp.drive(); step(sim, log);
    if (pp.arrived) return true;
  }
  return false;
}
const tl = (t: Tile) => `(${t.x},${t.y})`;

// ── 1. 칩 길 안내(8초·다시 톡·도착 시 꺼짐) + 2. 사용 칸 1칸 보정 ──
{
  let done = false;
  for (let day = 6; day <= 15 && !done; day++) {
    const sim = mk(day, 'qa168-rules');
    const log: Ev[] = [];
    // 원정 미션(버튼 시작)이 열릴 때까지 자리에서 일
    const target = () => sim.missions.find((m) => m.state === 'open' && !m.blocked && m.def.awayFromDesk && (m.def.startBy ?? (m.def.mechanic === 'trip_safe_zone' ? 'auto_on_stop' : 'action')) === 'action' && !m.def.zoneEntry);
    if (!run(sim, 40, log, () => sim.phase === 'day' && !!target())) continue;
    const m = target()!;
    const id = m.def.id;
    const guideSec = sim.controls.guideSec;
    // 1-a 8초 뒤 꺼짐
    const t0 = sim.time;
    sim.tapChip(id);
    const on = sim.guide !== null;
    let offAt = -1, offReason = '';
    for (let i = 0; i < Math.round((guideSec + 2) / H); i++) {
      step(sim, log);
      const e = log.find((x) => x.type === 'guide' && x['on'] === false && x.t > t0);
      if (e) { offAt = e.t - t0; offReason = String(e['reason']); break; }
    }
    check('칩 안내 시간 종료', on && Math.abs(offAt - guideSec) < 0.05 && offReason === 'timeout', `${day}일 ${id}: 켜짐 ${on}, ${offAt.toFixed(2)}초 뒤 꺼짐(${offReason}), 기준 ${guideSec}초`);
    // 1-b 다시 톡 = 끔
    sim.tapChip(id); const on2 = sim.guide !== null; sim.tapChip(id); const off2 = sim.guide === null;
    step(sim, log);
    const tog = log.filter((x) => x.type === 'guide' && x['reason'] === 'toggle').length;
    check('칩 다시 톡 = 끔', on2 && off2 && tog === 1, `켜짐 ${on2} → 다시 톡 후 꺼짐 ${off2}, toggle 이벤트 ${tog}`);
    // 1-c 도착 시 꺼짐 + 길 안내 발자국 수
    sim.tapChip(id);
    const trail = sim.guide?.trail.length ?? 0;
    const start = sim.missionStartTile(m);
    // 2. 사용 칸 1칸 보정: 시작 칸 한 칸 앞(경로상 마지막 앞 칸)에 멈춤
    const path = sim.floor.pathTo(start) ?? [];
    const before = path.length >= 2 ? path[path.length - 2]! : sim.floor.player.tile;
    const arrivedBefore = walk(sim, before, 40, log);
    const g1 = sim.guide;
    const st = sim.actionState();
    const offArrive = log.some((x) => x.type === 'guide' && x['reason'] === 'arrive');
    res['guide'] = { day, id, trail, guideOnBeforeStart: !!g1 };
    const t1 = sim.time;
    const k = st.kind === 'use' && st.missionId === id ? sim.tapAction(0.1) : 'none';
    const onPath = sim.floor.player.onPath;
    run(sim, 2, log, () => log.some((x) => x.type === 'missionStart' && x['id'] === id && x.t >= t1));
    const started = log.find((x) => x.type === 'missionStart' && x['id'] === id && x.t >= t1);
    const here = sim.floor.player.tile;
    check('사용 칸 1칸 보정 → 미션 시작', arrivedBefore && k === 'use' && onPath && !!started && here.x === start.x && here.y === start.y,
      `${day}일 ${id}: 한 칸 앞 ${tl(before)} 도착 ${arrivedBefore}, 버튼 '${st.kind}'(${st.missionId}), 누름 → 자동 1칸 ${onPath}, ${started ? (started.t - t1).toFixed(2) + '초 뒤 시작' : '시작 안 함'}, 시작 칸 ${tl(start)} 현재 ${tl(here)}`);
    const offA = log.some((x) => x.type === 'guide' && x['on'] === false && (x['reason'] === 'arrive') && x.t >= t1 - 40);
    check('칩 안내 도착·시작 시 꺼짐', offA || offArrive, `길 안내 trail ${trail}칸, 미션 시작 뒤 꺼짐(arrive) ${offA || offArrive}`);
    // 2-b 두 칸 앞에서는 '사용'이 아님
    done = true;
  }
  if (!done) check('칩 안내', false, '6~15일에서 원정 버튼 미션을 못 찾음');
}

// ── 3. 화장실 패드 나가기(BUG-027 재검증, D-155) ──
{
  const rows: string[] = [];
  let blockedBad = 0, blockedN = 0; const blockedRows: string[] = [];
  let nScen = 0, outsideSuccess = 0, earlyNotCancelled = 0, toastBad = 0, reentryOk = 0, reentryN = 0, timeoutOk = 0, timeoutN = 0, overlap = 0, blockedStay = 0;
  const days: number[] = [];
  for (let day = 2; day <= 40 && days.length < 2; day++) {
    const c = contentV3(T, day);
    if (c.missions.some((m) => m.mechanic === 'trip_safe_zone')) { if (days.length === 0 || day >= 16) days.push(day); }
  }
  for (const day of days) for (const restAt of [0.5, 1.0, 2.9]) for (const d of DIRS) {
    const sim = mk(day, `qa184-rest-${day}`);
    const log: Ev[] = [];
    const rm = () => sim.missions.find((m) => m.def.mechanic === 'trip_safe_zone' && m.state === 'open' && !m.blocked);
    if (!run(sim, 45, log, () => sim.phase === 'day' && !!rm())) { rows.push(`${day}일 화장실 안 열림`); continue; }
    const m = rm()!;
    const st = sim.missionStartTile(m);
    if (!walk(sim, st, 40, log)) { rows.push(`${day}일 시작 칸 못 감`); continue; }
    run(sim, 0.5, log, () => !!sim.activity);
    if (!sim.activity) { rows.push(`${day}일 자동 시작 안 함`); continue; }
    const v0 = sim.activityView() as { restSec?: number; restLeft: number };
    const t0 = sim.time;
    run(sim, restAt, log);
    nScen++;
    const p = sim.floor.player.tile;
    const [vx, vy] = VEC[d];
    const open = isWalkable(sim.floor.map, p.x + vx, p.y + vy) && !sim.floor.blockedForPlayer(p.x + vx, p.y + vy);
    const t1 = sim.time;
    sim.setPad(d); run(sim, 0.6, log); sim.setPad(null); run(sim, 0.4, log);
    const after = log.filter((x) => x.t >= t1 - 1e-9);
    const succ = after.filter((x) => x.type === 'missionSuccess' || x.type === 'missionDone');
    const toasts = after.filter((x) => x.type === 'toast' && x['key'] === 'event.restroom.left_early');
    const otherToast = after.filter((x) => x.type === 'toast' && x['key'] !== 'event.restroom.left_early' && Math.abs(x.t - (toasts[0]?.t ?? -99)) < 2.0);
    const here = sim.floor.player.tile; const onStall = here.x === st.x && here.y === st.y;
    const early = restAt < (v0.restSec ?? 3) - 1e-6;
    const restNow = (sim.activityView() as { restLeft?: number } | null)?.restLeft;
    if (!open) {
      blockedN++;
      // D-158: 막힌 방향 = 무시(토스트 0, 상태 active, 행동 유지, 휴식이 처음부터 다시 시작되지 않음)
      const restExpect = (v0.restSec ?? 3) - restAt - 1.0;
      const ok = toasts.length === 0 && m.state === 'active' && !!sim.activity && onStall && (restNow === undefined || restNow <= Math.max(0, restExpect) + 0.05);
      if (!ok) { blockedBad++; blockedRows.push(`${day}일 휴식${restAt} ${d}: 토스트 ${toasts.length} 상태 ${m.state} 행동 ${!!sim.activity} 남은 휴식 ${restNow?.toFixed(2)}(기대 ≤ ${Math.max(0, restExpect).toFixed(2)})`); }
    } else if (early) {
      if (succ.length) { outsideSuccess++; }
      if (m.state !== 'open') earlyNotCancelled++;
      if (toasts.length !== 1) toastBad++;
      if (otherToast.length) overlap++;
    }
    if (early && succ.length) outsideSuccess += 0;
    void blockedStay;
    rows.push(`${day}일 휴식${restAt}초 ${d}${open ? '' : '(막힘)'}: 성공 이벤트 ${succ.length}, 상태 ${m.state}, 토스트 ${toasts.length}(+다른 토스트 2초 안 ${otherToast.length}), 칸 위 ${onStall}, 행동 ${!!sim.activity}`);
    // 재입장: 다시 칸으로 → 휴식 → 버튼 나가기 = 성공
    if (open && early && m.state === 'open' && !sim.activity) {
      reentryN++;
      const t2 = sim.time;
      walk(sim, st, 20, log); run(sim, 0.5, log, () => !!sim.activity);
      run(sim, 6, log, () => { const v = sim.activityView() as { restLeft?: number } | null; return !!v && (v.restLeft ?? 1) <= 0; });
      sim.tapAction(0.1); run(sim, 0.3, log);
      const ok = log.some((x) => x.t >= t2 && (x.type === 'missionSuccess' || x.type === 'missionDone')) && m.state !== 'open';
      if (ok) reentryOk++;
    }
    // 시간 초과: 조기 이탈 뒤 밖에서 기다리면 제한 시간 지나 실패(첫 방향만)
    if (open && early && timeoutN < 6) {
      const sim2 = mk(day, `qa184-rest-${day}`); const lg: Ev[] = [];
      run(sim2, 45, lg, () => sim2.phase === 'day' && !!sim2.missions.find((x) => x.def.id === m.def.id && x.state === 'open' && !x.blocked));
      const m2 = sim2.missions.find((x) => x.def.id === m.def.id)!;
      walk(sim2, st, 40, lg); run(sim2, 0.5, lg, () => !!sim2.activity); run(sim2, restAt, lg);
      const pt = sim2.floor.player.tile;
      const dd = DIRS.find((x) => { const [ax, ay] = VEC[x]; return isWalkable(sim2.floor.map, pt.x + ax, pt.y + ay) && !sim2.floor.blockedForPlayer(pt.x + ax, pt.y + ay); })!;
      sim2.setPad(dd); run(sim2, 0.4, lg); sim2.setPad(null);
      const lim = m2.def.timeLimitSec, s0 = m2.startedAt ?? 0;
      timeoutN++;
      run(sim2, lim + 3, lg, () => m2.state === 'failed' || sim2.phase !== 'day');
      const fl = lg.find((x) => x.type === 'missionFail' && x['id'] === m2.def.id);
      if (fl && fl['reason'] === 'timeout') timeoutOk++;
      rows.push(`  시간 초과 확인(${day}일 휴식${restAt}초): 실패 ${fl ? fl['reason'] : '없음'} @${fl ? (fl.t - s0).toFixed(1) : '-'}초(제한 ${lim}초), 단계 ${sim2.phase}`);
    }
    void t0;
  }
  console.log(rows.join('\n'));
  res['bug027'] = { rows, nScen, outsideSuccess, earlyNotCancelled, toastBad, overlap, reentryOk, reentryN, timeoutOk, timeoutN, blockedStay };
  check('BUG-027 휴식 전 패드 이탈(열린 방향) = 취소(칸 밖 성공 0)', outsideSuccess === 0 && earlyNotCancelled === 0, `${days.join('·')}일 × 휴식 0.5·1.0·2.9초 × 4방향 = ${nScen}건(열린 방향 ${nScen - blockedN}), 성공 이벤트 ${outsideSuccess}, 취소 안 됨 ${earlyNotCancelled}`);
  check('BUG-033 막힌 방향 = 무시(토스트 0·상태 active·휴식 유지)', blockedN > 0 && blockedBad === 0, `막힌 방향 ${blockedN}건, 기대와 다름 ${blockedBad} ${blockedRows.slice(0, 4).join(' | ')}`);
  // 막혔다가 길이 열리면(누른 채) 이탈: 누르는 순간만 playerCanEnter를 거짓으로 만들어 '막힘'을 흉내 낸 뒤 원래대로(다음 틱부터 실제 길은 열려 있음)
  {
    let ok = 0, n = 0; const rr: string[] = [];
    for (const day of days) {
      const sim = mk(day, `qa189-open-${day}`); const log: Ev[] = [];
      const rm = () => sim.missions.find((m) => m.def.mechanic === 'trip_safe_zone' && m.state === 'open' && !m.blocked);
      if (!run(sim, 45, log, () => sim.phase === 'day' && !!rm())) continue;
      const m = rm()!; const st = sim.missionStartTile(m);
      if (!walk(sim, st, 40, log)) continue;
      run(sim, 0.5, log, () => !!sim.activity); run(sim, 1.0, log);
      const p = sim.floor.player.tile;
      const d = DIRS.find((x) => { const [vx, vy] = VEC[x]; return isWalkable(sim.floor.map, p.x + vx, p.y + vy) && !sim.floor.blockedForPlayer(p.x + vx, p.y + vy); });
      if (!d) continue;
      n++;
      const fl = sim.floor as unknown as { playerCanEnter: (x: number, y: number) => boolean };
      const orig = fl.playerCanEnter.bind(fl); fl.playerCanEnter = () => false;
      const t1 = sim.time; sim.setPad(d);
      const actAfterPress = !!sim.activity; const toastAtPress = (sim.drainEvents() as unknown as Ev[]).filter((x) => x.type === 'toast').length;
      fl.playerCanEnter = orig;
      run(sim, 0.6, log); sim.setPad(null); run(sim, 0.3, log);
      const after = log.filter((x) => x.t >= t1 - 1e-9);
      const toasts = after.filter((x) => x.type === 'toast' && x['key'] === 'event.restroom.left_early').length;
      const moved = sim.floor.player.tile.x !== p.x || sim.floor.player.tile.y !== p.y;
      const good = actAfterPress && toastAtPress === 0 && moved && !sim.activity && m.state === 'open' && toasts === 1 && !after.some((x) => x.type === 'missionSuccess');
      if (good) ok++;
      rr.push(`${day}일 ${d}: 누른 순간 행동 유지 ${actAfterPress}, 길 열린 뒤 이동 ${moved}, 행동 ${!!sim.activity}, 상태 ${m.state}, 토스트 ${toasts}`);
    }
    console.log(rr.join('\n'));
    check('BUG-033 막혔다가 길이 열리면(누른 채) 이탈 = 취소·토스트 1회', n > 0 && ok === n, `${ok}/${n} (누르는 순간만 playerCanEnter 거짓으로 막힘 흉내)`);
  }
  check('BUG-027 재입장 → 휴식 → 성공', reentryN > 0 && reentryOk === reentryN, `${reentryOk}/${reentryN}`);
  check('BUG-027 조기 이탈 뒤 제한 시간 초과 = 실패(timeout)', timeoutN > 0 && timeoutOk === timeoutN, `${timeoutOk}/${timeoutN}`);
  check('left_early 토스트 1회·2초 안 다른 토스트 없음', toastBad === 0 && overlap === 0, `토스트 횟수 틀림 ${toastBad}, 겹침 ${overlap}`);
}
// ── 3-b. 다른 행동 중 패드 잠김 ──
{
  for (let day = 1; day <= 15; day++) {
    const sim = mk(day, 'qa168-rules');
    const log: Ev[] = [];
    const cm = () => sim.missions.find((m) => m.def.mechanic === 'pour_tap_stop' && m.state === 'open' && !m.blocked);
    if (!run(sim, 40, log, () => sim.phase === 'day' && !!cm())) continue;
    const m = cm()!;
    if (!walk(sim, sim.missionStartTile(m), 40, log)) continue;
    run(sim, sim.controls ? 0.3 : 0, log);
    sim.tapAction(0.1);
    if (!sim.activity) continue;
    const p = sim.floor.player.tile;
    sim.setPad('down'); run(sim, 0.5, log); sim.setPad('up'); run(sim, 0.5, log); sim.setPad(null);
    const q = sim.floor.player.tile;
    check('미션 행동 중 패드 잠김(커피)', p.x === q.x && p.y === q.y && !!sim.activity, `${day}일 커피 중 위·아래 0.5초씩 → 위치 변화 없음 ${p.x === q.x && p.y === q.y}, 행동 유지 ${!!sim.activity}, 1~3일차 안내 토스트 ${log.filter((x) => x['key'] === 'hud.pad_locked_hint').length}`);
    break;
  }
}

// ── 4. 게이트: 밀기 = 게이트 단계, 다른 방향 = 취소(시도 소모 없음) ──
{
  for (const day of [8, 30]) {
    const sim = mk(day, 'qa168-rules');
    const log: Ev[] = [];
    // 앉아서 근무만 → 퇴근
    if (!run(sim, 120, log, () => sim.phase === 'leave' && sim.leaveStage === 'walk')) { check(`게이트(${day}일)`, false, '퇴근 걷기 단계에 못 감'); continue; }
    const g = sim.content.leave.gate.spot;
    // 게이트 방향: 걸을 수 있는 지도 칸인데 플레이어 차단(게이트)인 이웃
    const gd = DIRS.find((d) => { const [vx, vy] = VEC[d]; return isWalkable(sim.floor.map, g.x + vx, g.y + vy) && sim.floor.blockedForPlayer(g.x + vx, g.y + vy); })
      ?? DIRS.find((d) => { const [vx, vy] = VEC[d]; return !isWalkable(sim.floor.map, g.x + vx, g.y + vy); })!;
    const back = OPP[gd];
    const [bx, by] = VEC[back];
    const pre = { x: g.x + bx, y: g.y + by };
    const preOk = isWalkable(sim.floor.map, pre.x, pre.y);
    if (!preOk || !walk(sim, pre, 40, log)) { check(`게이트(${day}일)`, false, `게이트 앞 칸 ${tl(pre)}에 못 감`); continue; }
    run(sim, 0.2, log);
    // (a) 게이트 쪽으로 계속 밀기
    sim.setPad(gd);
    const pushed = run(sim, 2, log, () => sim.leaveStage === 'gate');
    const attempts0 = sim.gateAttempts;
    const bumps = log.filter((x) => x.type === 'bump').length;
    run(sim, 0.5, log);
    const stillGate = sim.leaveStage === 'gate';
    check(`게이트 밀기 = 게이트 단계(${day}일)`, pushed && stillGate && attempts0 === 0, `${gd} 누른 채 ${tl(pre)} → ${tl(g)} 도착 후 계속 밀기: 게이트 단계 ${pushed}, 0.5초 더 밀어도 유지 ${stillGate}, 시도 ${attempts0}, 범프 이벤트 ${bumps}`);
    // (b) 다른 방향 = 취소
    sim.setPad(back);
    const cancelled = run(sim, 1, log, () => sim.leaveStage === 'walk');
    sim.setPad(null);
    run(sim, 0.3, log);
    check(`게이트 다른 방향 = 취소, 시도 소모 없음(${day}일)`, cancelled && sim.gateAttempts === 0, `${back} → 걷기 단계 ${cancelled}, 시도 ${sim.gateAttempts}`);
    // (c) 옆 방향
    const side = DIRS.find((d) => d !== gd && d !== back && isWalkable(sim.floor.map, g.x + VEC[d][0], g.y + VEC[d][1]) && !sim.floor.blockedForPlayer(g.x + VEC[d][0], g.y + VEC[d][1]));
    walk(sim, g, 10, log);
    run(sim, 0.3, log);
    const inGate = sim.leaveStage === 'gate';
    if (side) {
      sim.setPad(side);
      const c2 = run(sim, 1, log, () => sim.leaveStage === 'walk');
      sim.setPad(null);
      check(`게이트 옆 방향 = 취소(${day}일)`, inGate && c2 && sim.gateAttempts === 0, `멈춤으로 게이트 단계 ${inGate}, ${side} → 취소 ${c2}, 시도 ${sim.gateAttempts}`);
    }
    // (d) 실제 태그 = 시도 1
    walk(sim, g, 10, log); run(sim, 0.4, log);
    sim.tapAction(0.1);
    check(`게이트 태그 = 시도 1(${day}일)`, sim.gateAttempts === 1, `행동 버튼 → 시도 ${sim.gateAttempts}`);
  }
}

// ── 5. 대표님 얼음: 0.3초 꾹 미만은 출발 안 함 ──
{
  let n = 0;
  for (let day = 16; day <= 200 && n < 3; day++) {
    const c = contentV3(T, day);
    if (!isCeoDay(c)) continue;
    const sim = new DaySim(c, { view: CAMERA_VIEW }, 'qa168-rules');
    const log: Ev[] = [];
    if (!run(sim, 120, log, () => sim.padFreezeGuard && sim.ceoState === 'freeze')) continue;
    const p = sim.floor.player.tile;
    const d = DIRS.find((x) => { const [vx, vy] = VEC[x]; return isWalkable(sim.floor.map, p.x + vx, p.y + vy) && !sim.floor.blockedForPlayer(p.x + vx, p.y + vy); })!;
    const hold = sim.controls.freezeStartHoldSec;
    // 0.15초 스침
    sim.setPad(d);
    let movedShort = false;
    for (let i = 0; i < Math.round(0.15 / H); i++) { step(sim, log); if (sim.floor.player.mode === 'moving') movedShort = true; }
    sim.setPad(null); run(sim, 0.1, log);
    const stillGuard = sim.padFreezeGuard;
    // 꾹
    sim.setPad(d);
    let movedAt = -1; const t0 = sim.time;
    for (let i = 0; i < Math.round(0.8 / H); i++) { step(sim, log); if (sim.floor.player.mode === 'moving') { movedAt = sim.time - t0; break; } if (!sim.padFreezeGuard) break; }
    sim.setPad(null);
    check(`얼음 오출발 차단(${day}일)`, !movedShort && stillGuard && movedAt >= hold - 1e-6, `${sim.ceoState} 중 ${d} 0.15초 → 움직임 ${movedShort}; 꾹 누르면 ${movedAt.toFixed(3)}초 뒤 출발(기준 ${hold}초)`);
    n++;
  }
  if (n === 0) check('얼음 오출발 차단', false, '얼음 상태를 재현하지 못함');
}

// ── 6. 정지 좌표 칸 중심 불변식(무작위 패드 퍼징) ──
{
  let viol = 0, checksN = 0, releases = 0, samples: string[] = [];
  for (let k = 0; k < 40; k++) {
    const day = 1 + ((k * 37) % 120);
    const sim = mk(day, `qa168-fuzz-${k}`);
    const rr = (() => { let s = 1234567 + k * 7919; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
    let next = 0, stillFor = 0;
    for (let i = 0; i < Math.round(90 / H) && sim.phase !== 'ended'; i++) {
      if (sim.time >= next) {
        const x = rr();
        const d: Dir | null = x < 0.35 ? null : DIRS[Math.floor(rr() * 4)]!;
        if (d === null && sim.padInput) releases++;
        sim.setPad(d);
        next = sim.time + 0.03 + rr() * (x < 0.35 ? 0.6 : 0.5);
      }
      step(sim);
      const p = sim.floor.player;
      if ((p.mode === 'idle' || p.mode === 'disguised') && !p.onPath) {
        stillFor += H;
        if (stillFor > 0.15 + 2 * H) { checksN++; if (!p.centered && p.remainingPath().length === 0) { viol++; if (samples.length < 5) samples.push(`${day}일 t=${sim.time.toFixed(2)} (${p.x.toFixed(3)},${p.y.toFixed(3)})`); } }
      } else stillFor = 0;
    }
  }
  check('정지 좌표 칸 중심 불변식(퍼징 40판)', viol === 0, `정지 틱 검사 ${checksN}, 위반 ${viol}, 손 떼기 ${releases}회 ${samples.join(' ')}`);
}

// ── 7. 공범 제안 시점(7·10·12·14일 강제, 그 밖 6~15일) ──
{
  const rows: string[] = [];
  for (let day = 6; day <= 15; day++) {
    const sim = mk(day);
    const log: Ev[] = [];
    run(sim, 100, log, () => sim.phase === 'leave');
    const offers = log.filter((x) => x.type === 'offer');
    const unl = log.filter((x) => x.type === 'missionUnlocked');
    rows.push(`${day}일 ${offers.map((o) => `${o['missionId']}${o['forced'] ? '(강제)' : ''}@${o.t.toFixed(1)}s/해금@${(unl.find((u) => u['id'] === o['missionId'])?.t ?? NaN).toFixed(1)}s`).join(',') || '제안 없음'}`);
    res[`offer${day}`] = offers;
  }
  // days.json 기준: 7일만 forced(해금 순간), 10·12·14일은 시드 고정 제안(forced false, 커피 = 자리에서 일어날 때·간식 = 시작할 때)이라 앉은 봇에는 안 나옴 → 밸런스 봇 원자료로 확인
  const o7 = (res['offer7'] as Ev[]).find((o) => o['forced']);
  check('공범 강제 제안 7일 = 해금 순간(앉은 채)', !!o7, `${rows.join(' / ')}`);
  check('10·12·14일 제안은 앉은 채로는 안 나옴(새 시점: 일어날 때·시작할 때)', [10, 12, 14].every((d) => (res[`offer${d}`] as Ev[]).length === 0), '밸런스 원자료에서 실제 시점 확인');
}

// ── 8. 미션 메타(제한·변형·편도), 택배 교체 날, 화장실 거리 보정, 급해 ──
{
  const keep = JSON.parse(JSON.stringify(T)) as Tables;
  const lay = keep['layout'] as { v3?: { validators?: Record<string, Record<string, unknown>> } } & Record<string, unknown>;
  // V03_distance 위치를 찾아 parcelOverCap를 끔(교체 전 계획 비교용)
  const walkObj = (o: unknown): void => { if (o && typeof o === 'object') { const r = o as Record<string, unknown>; if ('parcelOverCap' in r) r['parcelOverCap'] = 'keep'; for (const v of Object.values(r)) walkObj(v); } };
  walkObj(lay);
  const meta: Record<string, unknown>[] = [];
  const swaps: string[] = [];
  for (let day = 1; day <= 200; day++) {
    const c = contentV3(T, day);
    const c0 = buildDayContent(keep, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
    const ids = c.missions.map((m) => m.id), ids0 = c0.missions.map((m) => m.id);
    if (ids0.includes('parcel') && !ids.includes('parcel')) {
      const sim0 = new DaySim(c0, { view: CAMERA_VIEW });
      const pm = c0.missions.find((m) => m.id === 'parcel')!;
      const ow = (findPath(sim0.floor.map, c0.playerSeat, pm.spot)?.length ?? 0) - 1;
      swaps.push(`${day}일(편도 ${ow}칸 → ${ids.filter((x) => !ids0.includes(x)).join(',')})`);
    }
    const sim = new DaySim(c, { view: CAMERA_VIEW });
    for (const m of c.missions) {
      const ow = m.awayFromDesk ? (findPath(sim.floor.map, c.playerSeat, m.spot)?.length ?? 0) - 1 : 0;
      meta.push({ day, id: m.id, limit: m.timeLimitSec, mods: m.modifierTypes ?? [], oneWay: ow, rank: c.rankId, dayPhaseSec: c.dayPhaseSec, required: c.missionsRequired });
    }
  }
  writeFileSync(`${OUT}/missionmeta.json`, JSON.stringify(meta));
  res['parcelSwaps'] = swaps;
  const parcels = meta.filter((x) => x['id'] === 'parcel');
  const maxP = Math.max(0, ...parcels.map((x) => x['oneWay'] as number));
  check('택배 편도 상한 38칸(교체 규칙)', maxP <= 38, `택배 날 ${parcels.length}일, 최대 편도 ${maxP}칸, 교체 날 ${swaps.length}: ${swaps.join(' ')}`);
  const day21 = meta.filter((x) => x['day'] === 21).map((x) => `${x['id']}(${x['limit']}초,${(x['mods'] as string[]).join('+') || '-'},편도${x['oneWay']})`);
  console.log(`21일 미션: ${day21.join(' ')}`);
  res['day21'] = day21;
  const rr = meta.filter((x) => x['id'] === 'restroom' && (x['day'] as number) >= 3);
  // restroomTimeParity(D-155·T-185): 기준 = min(17, 내 쪽 편도, 다른 쪽 편도). 다른 쪽 편도 ≈ 내 쪽 + (다른 쪽 문 거리 − 내 쪽 문 거리)(facility.json)
  const facJ = (() => { try { return JSON.parse(readFileSync(`${OUT}/facility.json`, 'utf8')) as { day: number; distMine: number; distOther: number; mineSide: string }[]; } catch { return []; } })();
  const fd = new Map(facJ.map((x) => [x.day, x]));
  const want = (x: Record<string, unknown>) => {
    const ow = x['oneWay'] as number; const fx = fd.get(x['day'] as number);
    const owO = fx && Number.isFinite(fx.distMine) && Number.isFinite(fx.distOther) ? ow + (fx.distOther - fx.distMine) : 17;
    const ref = Math.min(17, ow, owO);
    return (26 + Math.ceil(Math.max(0, 0.67 * (ow - ref)) * 10 - 1e-9) / 10) * ((x['mods'] as string[]).includes('rush') ? 0.8 : 1);
  };
  const bad = rr.filter((x) => (x['limit'] as number) < want(x) - 0.21);
  const eta = rr.map((x) => ({ d: x['day'], ow: x['oneWay'] as number, lim: x['limit'] as number, need: 3.3 + 2 * (x['oneWay'] as number) / 3 / 0.85 + 4, side: fd.get(x['day'] as number)?.mineSide }));
  res['restroomEta'] = eta;
  const rush = rr.filter((x) => (x['mods'] as string[]).includes('rush'));
  const sideA = eta.filter((e) => e.side === 'a'), sideB = eta.filter((e) => e.side === 'b');
  const marg = (xs: typeof eta) => xs.length ? (xs.reduce((s2, e) => s2 + e.lim - e.need, 0) / xs.length).toFixed(2) : '-';
  check('화장실 거리 보정(parity: 기준 min(17,내 쪽,다른 쪽), 급해 ×0.8)', bad.length === 0, `3~200일 화장실 ${rr.length}일, 식보다 덜 보정된 날 ${bad.length}, 편도 최대 ${Math.max(...rr.map((x) => x['oneWay'] as number))}칸 · 제한 − (η 0.85 왕복 + 휴식 3.3 + 여유 4) 최소 ${Math.min(...eta.map((e) => e.lim - e.need)).toFixed(1)}초, 평균 여유 a ${marg(sideA)}초(n=${sideA.length}) / b ${marg(sideB)}초(n=${sideB.length}) ${bad.slice(0, 5).map((x) => `${x['day']}일 편도${x['oneWay']} 제한${x['limit']}`).join(' ')} · 급해 ${rush.length}일`);
  const bankL = meta.filter((x) => x['id'] === 'bank').map((x) => x['limit'] as number);
  const mods = meta.filter((x) => x['id'] === 'bank' && ((x['mods'] as string[]).some((y) => /avoid/.test(y))));
  console.log(`공과금 제한 ${[...new Set(bankL)].join('/')}초, avoid 변형 붙은 공과금 날 ${mods.length}`);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/rules.json`, JSON.stringify({ checks, res }, null, 1));
console.log(`\n합계 ${checks.filter((c) => c.ok).length}/${checks.length} 통과`);
