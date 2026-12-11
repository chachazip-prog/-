/// <reference types="node" />
/**
 * T-271 오늘의 변형(②감사 + ⑤상사 성격) 스모크(개발자용, QA 정식 테스트 아님). `npm run smoke:live`
 * `npm run smoke`에는 넣지 않았다(플래그 꺼짐 회귀 비교용 smoke 출력이 그대로 유지되도록).
 * ① 플래그 꺼짐 = 변형 없음 ② 각 변형·최악 조합에서 공정성 클램프(전조 ≥ 0.4초·원래 이상, 페이크 ≤ min(cap, 0.35), 연속 보기 ≤ cap, 보기 시간 범위)
 * ③ 맵·미션 불변(같은 일차 = 같은 층) ④ 1~5일·대표님 날 미적용 ⑤ 사원 순회 불변 ⑥ 결정성
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { PadBot } from '../src/dev/padBot';
import { DaySim } from '../src/core';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { createLevelProvider } from '../src/content/levelProvider';
import { clampTellRange, liveDailyConfig, lookEnvelope, parseDailyIds, resolveDaily, type DailyVariant } from '../src/live/daily';
import type { DayContent } from '../src/core/day/types';
import { RACE_KEY_RE, checkRaceEntry, compareRace, parseRaceBest, parseRaceConsent, pickRaceGhosts, raceConfig, raceEscaped, raceFloorOf, raceSec, raceKeyOf, raceSeed, raceVirtualDay, raceYmd, shouldUpload, type RaceEntry } from '../src/live/race';
import { addRunStars, bracketOf, dayScore, leagueConfig, leaguePayloadScore, leaguePrevWeek, leagueWeek, leagueYmd, parseLeagueRows, rollLeagueState, standings, titleFor, visibleRows, type LeagueRow } from '../src/live/league';
import { dwellsOf, filterStops, snitchConfig, snitchFloorOf, snitchRouteFor, withSnitchRoute } from '../src/live/snitch';
import { SNITCH_FRIEND_PATROL } from '../src/core/day/daySim';
import { distanceField } from '../src/core/pathfinding';
import { socialConfig } from '../src/social/config';
import { GhostRecorder, decodeTrack, toBase64 } from '../src/social/ghostPath';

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

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

type O = Record<string, unknown>;
const live = tables['live'] as O;
const dvRaw = live['dailyVariants'] as O;
const onTables: Tables = {
  ...tables, social: { ...(tables['social'] as O), enabled: true },
  live: { ...live, enabled: true, dailyVariants: { ...dvRaw, enabled: true, audit: { ...(dvRaw['audit'] as O), enabled: true }, bossMood: { ...(dvRaw['bossMood'] as O), enabled: true } } },
};
const today = '2027-01-15';

// ── ① 플래그 꺼짐
{
  const off = liveDailyConfig(tables, true);
  check('데이터 기본(live.enabled false) → 꺼짐', !off.on && resolveDaily(off, { date: today, audit: 'audit_week', bossMood: 'suspicious' }) === null);
  check('서버 꺼짐(cloudOn false) → 꺼짐', !liveDailyConfig(onTables, false).on);
  const on = liveDailyConfig(onTables, true);
  check('모든 플래그 켬 → 켜짐', on.on && on.auditOn && on.moodOn && on.auditVariants.length === 3 && on.moodPool.length === 7);
  check('모르는 id = none(둘 다 모르면 null)', resolveDaily(on, { date: today, audit: 'zzz', bossMood: 'yyy' }) === null);
  check('평소 날 + 평소 팀장님 = 수치 영향 없음', resolveDaily(on, { date: today, audit: 'none', bossMood: 'plain' })?.neutral === true);
  check('daily 모양 검사', parseDailyIds({ date: today, audit: 'none', bossMood: 'plain' }) !== null && parseDailyIds({ date: '2027/1/1', audit: 'none', bossMood: 'plain' }) === null && parseDailyIds({ date: today, audit: 'DROP;', bossMood: 'x' }) === null);
  const killed = liveDailyConfig({ ...onTables, live: { ...(onTables['live'] as O), dailyVariants: { ...((onTables['live'] as O)['dailyVariants'] as O), enabled: false } } }, true);
  check('킬 스위치 live.dailyVariants.enabled false → 꺼짐', !killed.on);
  // 합산 자름: idle 0.95 × 1.1 = 1.045, 길게 보기 +1+1 → 1, 순회 +1+1 → 1
  const combo = resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'stretching' })!;
  check('합산 자름(길게 보기 ±1, idle 0.9~1.15)', combo.ops.longLookExtra === 1 && combo.ops.idleMul === 1.045, JSON.stringify(combo.ops));
  const both = resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'meetings' })!;
  check('합산 자름(순회 ≤ 1)', both.ops.roamingExtra === 1);
  check('전조 클램프 함수: 줄이기 불가·최소 0.4', JSON.stringify(clampTellRange([0.3, 0.5], -0.2, 0.4)) === '[0.4,0.5]' && JSON.stringify(clampTellRange([0.6, 0.8], 0.1, 0.4)) === '[0.7,0.9]');
}

// ── ②~⑥ 콘텐츠
const on = liveDailyConfig(onTables, true);
const variants: { name: string; dv: DailyVariant }[] = [];
for (const a of on.auditVariants) if (a.id !== 'none') variants.push({ name: a.id, dv: resolveDaily(on, { date: today, audit: a.id, bossMood: 'none' })! });
for (const m of on.moodPool) variants.push({ name: m.id, dv: resolveDaily(on, { date: today, audit: 'none', bossMood: m.id })! });
variants.push({ name: 'audit_week+stretching', dv: resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'stretching' })! });
variants.push({ name: 'audit_week+meetings', dv: resolveDaily(on, { date: today, audit: 'audit_week', bossMood: 'meetings' })! });
variants.push({ name: 'on_time_campaign+coughing', dv: resolveDaily(on, { date: today, audit: 'on_time_campaign', bossMood: 'coughing' })! });

const rules = tables['rules'] as O;
const tellMin = ((rules['tell'] as O)['minSec'] as number) ?? 0.4;
const fakeAbs = ((rules['fake'] as O)['absoluteCapProb'] as number) ?? 1;
const tlRaw = ((tables['bosses'] as O)['bosses'] as O[]).find((b) => b['id'] === 'team_lead')!;
const env = lookEnvelope(tlRaw)!;
const provider = createLevelProvider({ generate: true });
const build = (day: number, dv: DailyVariant | null): DayContent => buildDayContent(onTables, day, [], { levelProvider: provider, missionsV3: true, ...(dv ? { dailyVariant: dv } : {}) });
const tl = (c: DayContent) => Object.values(c.patrols).filter((p) => p.actorId === 'team_lead' && p.seated);
/** 맵(행·범례·시작·출구)·미션·시드. floor.level.npcs(인물 수치)는 변형 대상이라 뺌 */
const mapSig = (c: DayContent) => JSON.stringify([c.layout?.mapId, c.floor.level.rows, c.floor.level.legend, c.floor.level.playerStart, c.floor.level.exitZone, c.missions, c.seed, c.dayPhaseSec]);

const days = [1, 3, 5, 6, 8, 10, 12, 15, 16, 20, 24, 28, 30, 35, 40];
let tellBad = 0, fakeBad = 0, dlBad = 0, lookBad = 0, mapBad = 0, earlyBad = 0, ceoBad = 0, staffRoamBad = 0, applied = 0, minTell = Infinity;
const detail: string[] = [];
for (const day of days) {
  const base = build(day, null);
  const baseTl = tl(base);
  for (const { name, dv } of variants) {
    const c = build(day, dv);
    const same = JSON.stringify(c) === JSON.stringify(base);
    if (mapSig(c) !== mapSig(base)) {
      mapBad++;
      detail.push(`맵/미션 ${day} ${name}`);
    }
    if (day < dv.appliesFromDay) { if (!same) { earlyBad++; detail.push(`초반 ${day} ${name}`); } continue; }
    if (base.ceoVisit) { if (!same) { ceoBad++; detail.push(`대표님 날 ${day} ${name}`); } continue; }
    if (!same) applied++;
    if (c.rankId === 'staff' && (c.bossTours?.[0]?.atSec.length ?? 0) !== (base.bossTours?.[0]?.atSec.length ?? 0)) { staffRoamBad++; detail.push(`사원 순회 ${day} ${name}`); }
    for (const [i, p] of tl(c).entries()) {
      const b = baseTl[i]!;
      const tr = p.tellSecRange, btr = b.tellSecRange;
      if (tr) {
        minTell = Math.min(minTell, tr[0]);
        if (tr[0] < tellMin || (btr && (tr[0] < btr[0] || tr[1] < btr[1]))) { tellBad++; detail.push(`전조 ${day} ${name} ${JSON.stringify(tr)}`); }
      }
      if (p.fake && p.fake.chance > Math.min(p.fake.capChance, fakeAbs) + 1e-9) { fakeBad++; detail.push(`페이크 ${day} ${name} ${p.fake.chance}`); }
      if (p.doubleLook && p.doubleLook.chance > p.doubleLook.capChance + 1e-9) { dlBad++; detail.push(`연속 ${day} ${name}`); }
      const lr = p.lookSecRange;
      if (lr && (lr[0] < env[0] - 1e-9 || lr[1] > env[1] + 1e-9)) { lookBad++; detail.push(`보기 ${day} ${name} ${JSON.stringify(lr)}`); }
    }
  }
}
check('전조 ≥ 0.4초이고 원래보다 짧지 않음(전 변형·전 일차)', tellBad === 0 && minTell >= tellMin, `최소 ${minTell}`);
check('페이크 ≤ min(capChance, 0.35)', fakeBad === 0);
check('연속 보기 ≤ capChance', dlBad === 0);
check(`보기 시간 직급 범위 안 [${env.join(', ')}]`, lookBad === 0);
check('맵·미션·시드 불변(floorKey 같음)', mapBad === 0);
check('1~5일 미적용', earlyBad === 0);
check('대표님 날 미적용', ceoBad === 0);
check('사원 순회 +1 없음(roamingExtra excludeRanks)', staffRoamBad === 0);
check('6일차 이상에서 실제로 적용됨', applied > 0, `${applied}건`);
if (detail.length) console.log(detail.slice(0, 20).join('\n'));

// 순회 +1: 대리 이후에 실제로 회차가 늘어나는지(가능한 날), 길게 보기 횟수
{
  const meet = variants.find((v) => v.name === 'meetings')!.dv;
  let more = 0, checked = 0;
  for (const day of [16, 20, 24, 35, 40]) {
    const b = build(day, null), c = build(day, meet);
    if (b.ceoVisit || b.rankId === 'staff') continue;
    checked++;
    if ((c.bossTours?.[0]?.atSec.length ?? 0) >= (b.bossTours?.[0]?.atSec.length ?? 0)) more++;
  }
  check('회의 많은 팀장님: 대리 이후 순회 회차 줄지 않음', checked > 0 && more === checked, `${more}/${checked}`);
  const sw = variants.find((v) => v.name === 'stretching')!.dv, cp = variants.find((v) => v.name === 'on_time_campaign')!.dv;
  // T-276(데이터): 사원은 길게 보기 변형 제외(excludeRanks staff) → 사원 날은 그대로, 대리 이후 날에서 ±1
  const ll = (day: number, dv: DailyVariant | null) => build(day, dv).v5?.longLook?.atSec.length ?? 0;
  const staffDay = [10, 8, 12, 14].find((x) => build(x, null).rankId === 'staff' && !build(x, null).ceoVisit);
  const upDay = [20, 22, 18, 24].find((x) => build(x, null).rankId !== 'staff' && !build(x, null).ceoVisit && ll(x, null) > 0)!;
  const n0 = ll(upDay, null);
  const staffEx = ((onTables['live'] as O)['dailyVariants'] as O)['knobs'] as O;
  const staffExcluded = ((staffEx['longLookExtra'] as O)['excludeRanks'] as string[] | undefined)?.includes('staff') === true;
  check('길게 보기 +1 / −1(대리 이후)', ll(upDay, sw) === n0 + 1 && ll(upDay, cp) === Math.max(0, n0 - 1), `${upDay}일 기본 ${n0}`);
  if (staffDay !== undefined) check(staffExcluded ? '길게 보기: 사원 날 불변(excludeRanks)' : '길게 보기: 사원 날 +1', staffExcluded ? ll(staffDay, sw) === ll(staffDay, null) : ll(staffDay, sw) === ll(staffDay, null) + 1, `${staffDay}일`);
}

// 결정성: 같은 변형·같은 시드 = 같은 결과
{
  const dv = variants.find((v) => v.name === 'audit_week+stretching')!.dv;
  const run = () => {
    const c = build(12, dv);
    const sim = new DaySim(c, { view: CAMERA_VIEW }, '12-live');
    const bot = new PadBot(sim, { workBeforeMission: 0.5 });
    for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) { bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(i); }
    return JSON.stringify(sim.result);
  };
  const a = run();
  check('변형 판 결정성(12일차)', a === run() && a !== 'null', a.slice(0, 80));
}

// ── T-274 ①고스트 레이스: 플래그·전국 공통 층·경로 기록 → 받는 기기 검사(위조 경로 걸러내기)·결과 비교
{
  const R = (t: Tables) => raceConfig(t, true);
  check('레이스: 데이터 기본(ghostRace.enabled false) → 꺼짐', !R(tables).on && !raceConfig(tables, false).on);
  const lv = tables['live'] as O;
  const raceOn: Tables = { ...tables, social: { ...(tables['social'] as O), enabled: true }, live: { ...lv, enabled: true, ghostRace: { ...(lv['ghostRace'] as O), enabled: true } } };
  const cfg = R(raceOn);
  check('레이스: 모든 플래그 켬 → 켜짐, 서버 꺼짐 → 꺼짐', cfg.on && !raceConfig(raceOn, false).on);
  // 봇이 칼퇴하는 날을 고름(오늘 날짜 고정값부터 차례로)
  let ymd = '', vd = 0, c1: DayContent | null = null, sim: DaySim | null = null, recd: GhostRecorder | null = null;
  const rec = socialConfig(raceOn, true).ghost.rec;
  const gen = ((tables['layout'] as O)['generatorVersion'] as number) ?? 0;
  const mk = (y: string, d: number) => buildDayContent(tables as Tables, d, [], { levelProvider: createLevelProvider({ generate: true, seedOverride: raceSeed(cfg, y) }), missionsV3: true });
  for (let k = 0; k < 12; k++) {
    const y = raceYmd(Date.parse('2027-01-15T03:00:00Z') + k * 86400_000), d = raceVirtualDay(cfg, y);
    const c = mk(y, d);
    const s1 = new DaySim(c, { view: CAMERA_VIEW }, raceSeed(cfg, y));
    const bot = new PadBot(s1, { workBeforeMission: 1.5 });
    const r1 = new GhostRecorder(rec);
    for (let i = 0; i < 60 * 260 && s1.phase !== 'ended'; i++) {
      bot.beforeStep(); s1.step(); s1.drainEvents(); s1.drainFloorEvents(); bot.afterStep(i);
      if (s1.phase === 'day' || s1.phase === 'leave') r1.feed(s1.time, s1.floor.player.x, s1.floor.player.y, 'walk');
    }
    if (!ymd) { ymd = y; vd = d; c1 = c; sim = s1; recd = r1; }
    if (s1.result && raceEscaped(s1.result)) { ymd = y; vd = d; c1 = c; sim = s1; recd = r1; break; }
  }
  const days = new Set<number>();
  for (let i = 0; i < 60; i++) days.add(raceVirtualDay(cfg, raceYmd(Date.parse('2027-01-01T00:00:00Z') + i * 86400_000)));
  check('레이스: 가상 일차 16~25 안·고르게', vd >= 16 && vd <= 25 && [...days].every((d) => d >= 16 && d <= 25) && days.size >= 8, `${ymd} → ${vd}, 60일 ${days.size}종`);
  check('레이스: KST 날짜(UTC 15시 = 다음 날)', raceYmd(Date.parse('2027-01-14T15:00:00Z')) === '20270115' && raceYmd(Date.parse('2027-01-14T14:59:59Z')) === '20270114');
  const c2 = mk(ymd, vd);
  const key = raceKeyOf(ymd, gen, c1!.floor.level.rows);
  const plain = buildDayContent(tables as Tables, vd, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true });
  check('레이스: 같은 날 = 같은 층 키(전국 공통)', key === raceKeyOf(ymd, gen, c2.floor.level.rows) && RACE_KEY_RE.test(key), key);
  check('레이스: 레이스 층 ≠ 그 일차 평소 층(시드만 바뀜)·직급 같음', plain.floor.level.rows.join('') !== c1!.floor.level.rows.join('') && plain.rankId === c1!.rankId, `${c1!.layout?.source ?? ''} ${c1!.layout?.mapId ?? ''}`);
  const res = sim!.result!;
  const floor = raceFloorOf(c1!);
  // 레이스 시간 = 판 시간(인트로 제외, 경로 표본과 같은 기준)
  const timeDs = Math.round(raceSec(res, c1!.introSec) * 10);
  const real: RaceEntry = { timeDs, look: 1, nick: 1, path: toBase64(recd!.encode()) };
  const ok = checkRaceEntry(cfg, rec, floor, real);
  check('레이스: 봇 칼퇴 경로 = 검사 통과', raceEscaped(res) && ok.ok, `${res.outcome} ${res.timeSec.toFixed(1)}초 최단 ${floor.minSec.toFixed(1)}초 ${ok.ok ? '' : ok.reason}`);
  // 위조: 벽 통과(벽 칸 좌표로 이동), 너무 빠름, 출구 미도달, 순간이동
  const tr = decodeTrack(rec, recd!.encode())!;
  const reenc = (xs: number[], ys: number[], t = timeDs): RaceEntry => {
    const r2 = new GhostRecorder(rec);
    for (let i = 0; i < xs.length; i++) r2.feed(i * rec.sampleSec, xs[i]!, ys[i]!, 'walk');
    return { timeDs: t, look: 1, nick: 1, path: toBase64(r2.encode()) };
  };
  const xs = Array.from(tr.xs), ys = Array.from(tr.ys);
  let wallX = -1, wallY = -1;
  for (let y = 0; y < floor.height && wallX < 0; y++) for (let x = 0; x < floor.width; x++) if (floor.walkable[y * floor.width + x] === 0 && x > 0 && x < floor.width - 1 && floor.walkable[y * floor.width + x - 1] === 1 && floor.walkable[y * floor.width + x + 1] === 1) { wallX = x; wallY = y; break; }
  const mid = Math.floor(xs.length / 2);
  const wx = [...xs], wy = [...ys]; wx[mid] = wallX + 0.5; wy[mid] = wallY + 0.5;
  const rWall = checkRaceEntry(cfg, rec, floor, reenc(wx, wy));
  check('레이스 위조: 벽 칸 통과 → 걸러냄', !rWall.ok && (rWall.reason === 'wall' || rWall.reason === 'jump'), rWall.ok ? '통과됨' : rWall.reason);
  const fastN = Math.max(2, Math.round(floor.minSec * 0.5 / rec.sampleSec));
  const fx = xs.filter((_, i) => i % Math.ceil(xs.length / fastN) === 0), fy = ys.filter((_, i) => i % Math.ceil(ys.length / fastN) === 0);
  const rFast = checkRaceEntry(cfg, rec, floor, { ...reenc(fx, fy, Math.max(200, Math.round(floor.minSec * 5))) });
  check('레이스 위조: 이론 최단 미만·표본 부족 → 걸러냄', !rFast.ok, rFast.ok ? '통과됨' : rFast.reason);
  const rNoExit = checkRaceEntry(cfg, rec, floor, reenc(xs.slice(0, mid), ys.slice(0, mid), Math.round(mid * rec.sampleSec * 10)));
  check('레이스 위조: 출구 미도달 → 걸러냄', !rNoExit.ok, rNoExit.ok ? '통과됨' : rNoExit.reason);
  const jx = [...xs], jy = [...ys];
  for (let i = mid; i < jx.length; i++) { jx[i] = xs[xs.length - 1]!; jy[i] = ys[ys.length - 1]!; }
  const rJump = checkRaceEntry(cfg, rec, floor, reenc(jx, jy));
  check('레이스 위조: 순간이동 → 걸러냄', !rJump.ok, rJump.ok ? '통과됨' : rJump.reason);
  // 고르기: 위조 섞인 상위 10 → 통과한 것만 상위 3, 친구 중복 제외
  const fakes = [reenc(wx, wy, 210), { ...real, path: 'AAAA' }];
  // 경로가 다른 진짜 기록 3개: 마지막 표본을 k번 더 붙임(시간 +0.2초 × k)
  const extend = (k: number): RaceEntry => ({ ...reenc([...xs, ...Array<number>(k).fill(xs[xs.length - 1]!)], [...ys, ...Array<number>(k).fill(ys[ys.length - 1]!)], timeDs + 2 * k), nick: 1 + k });
  const realB = extend(1), realC = extend(2), realD = extend(3);
  const pick = pickRaceGhosts(cfg, rec, floor, [...fakes, real, realB, realC, realD], [real, realD]);
  check('레이스 고르기: 위조 2개 버리고 상위 3 + 친구(상위와 같은 경로 제외)', pick.ghosts.length === 3 + 1 && pick.ghosts[3]?.kind === 'friend' && pick.validTop.length === 4 && Object.values(pick.rejected).reduce((a, b) => a + (b ?? 0), 0) === 2, JSON.stringify(pick.rejected));
  check('레이스: 고스트 수 ≤ 화면 상한 8', pick.ghosts.length <= cfg.maxOnScreen);
  const cmp = compareRace(cfg, true, (timeDs + 3) / 10, pick.validTop, null);
  check('레이스 결과: 순위·3등과 차이(표시 전용)', cmp.rank === 3 && cmp.gapDs === 1, JSON.stringify(cmp));
  check('레이스 결과: 상위 3 밖이면 순위 없음, 적발이면 기록 없음', compareRace(cfg, true, (timeDs + 50) / 10, pick.validTop, null).rank === null && compareRace(cfg, false, 30, pick.validTop, null).myDs === null);
  check('레이스 결과: 내 지난 기록은 순위 계산에서 뺌', compareRace(cfg, true, (timeDs + 3) / 10, pick.validTop, real.path).rank === 2);
  // 올리기 판단
  const best0 = parseRaceBest(null, ymd);
  const seen = { seen: true, upload: true };
  check('올리기: 고지 전·토글 끔이면 안 올림', !shouldUpload(cfg, best0, 400, { seen: false, upload: true }) && !shouldUpload(cfg, best0, 400, { seen: true, upload: false }));
  check('올리기: 첫 기록·더 빠를 때만·하루 3번·서버 멈춤이면 안 올림', shouldUpload(cfg, best0, 400, seen) && !shouldUpload(cfg, { ...best0, ds: 390, n: 1 }, 400, seen) && shouldUpload(cfg, { ...best0, ds: 410, n: 2 }, 400, seen) && !shouldUpload(cfg, { ...best0, ds: 410, n: 3 }, 400, seen) && !shouldUpload(cfg, { ...best0, paused: true }, 400, seen));
  check('올리기: 다른 날 기록은 새 날로 초기화', parseRaceBest({ ymd: '20270114', ds: 300, n: 3 }, ymd).n === 0);
  check('고지 기본값(D-208): 안 봄·올리기 끔, 올리고 출근만 켬', JSON.stringify(parseRaceConsent(null, cfg)) === JSON.stringify({ seen: false, upload: false }) && parseRaceConsent({ seen: true, upload: true }, cfg).upload && !parseRaceConsent({ seen: true }, cfg).upload);
}

// ── T-278 ④주간 리그(순수 규칙)
{
  const L = live['league'] as O;
  check('리그 데이터 기본 꺼짐(live.league.enabled false)', L['enabled'] === false && live['enabled'] === false);
  const cfg = leagueConfig(tables, { on: true, unlockAfterDay: 5 });
  check('리그 설정: 30명·하루 5판·15·주 105·칭호 3종', cfg.groupSize === 30 && cfg.bestRunsPerDay === 5 && cfg.dailyMax === 15 && cfg.weeklyMax === 105 && cfg.titles.map((t) => t.id).join() === 'top1,top3,steady', JSON.stringify(cfg.titles));
  check('리그 칭호 조건 파싱(rank_1·rank_2_3·active_days_ge_5)', JSON.stringify(cfg.titles.map((t) => [t.rank, t.minDays])) === '[[[1,1],null],[[2,3],null],[null,5]]');
  // 주 경계: KST 월요일 0시(= 일요일 15:00 UTC)
  const ms = (iso: string) => Date.parse(iso);
  check('리그 주 id: KST 월 0시 경계·연말 ISO 주', leagueWeek(ms('2026-12-13T14:59:00Z')) === 'w202650' && leagueWeek(ms('2026-12-13T15:00:00Z')) === 'w202651' && leagueWeek(ms('2027-01-01T03:00:00Z')) === 'w202653' && leagueWeek(ms('2027-01-04T03:00:00Z')) === 'w202701' && leaguePrevWeek(ms('2027-01-04T03:00:00Z')) === 'w202653');
  // 하루 점수: 상위 5판 합, 15로 자름, 0별 무시
  let st: number[] = [];
  for (const x of [1, 3, 0, 2, 3, 3, 3, 1]) st = addRunStars(cfg, st, x);
  check('하루 점수: 상위 5판(3,3,3,3,2)=14·0별(적발) 제외', st.join() === '3,3,3,3,2' && dayScore(cfg, st) === 14);
  check('하루 점수: 최대 15', dayScore(cfg, addRunStars(cfg, st, 3)) === 15);
  check('직급대: 인턴·사원 0 / 대리·과장 1 / 차장 이상 2 / 모름 0', bracketOf(cfg, 'staff') === 0 && bracketOf(cfg, 'manager') === 1 && bracketOf(cfg, 'executive') === 2 && bracketOf(cfg, 'zzz') === 0);
  // 기기 보관: 날·주가 바뀌면 지난날 소급 없음, 자리는 지난주로
  const now = ms('2027-01-15T03:00:00Z');
  const wk = leagueWeek(now);
  const s0 = rollLeagueState({ ymd: leagueYmd(now), stars: [3, 2], sent: 5, cur: { w: wk, b: 1, g: 0, s: 4 } }, now);
  check('리그 동기화: 보낸 값보다 늘었을 때만 실음', leaguePayloadScore(cfg, s0) === null && leaguePayloadScore(cfg, { ...s0, stars: [3, 3] }) === 6 && leaguePayloadScore(cfg, { ...s0, stars: [3, 3], cap: true }) === null);
  const nextDay = rollLeagueState(s0, now + 86400_000);
  check('리그 기기 값: 다음 날은 별·보낸 값 초기화(소급 없음)', nextDay.stars.length === 0 && nextDay.sent === 0 && nextDay.cur?.s === 4);
  check('리그 기기 값: 다음 주는 이번 주 자리 비움', rollLeagueState(s0, now + 7 * 86400_000).cur === undefined);
  check('리그 기기 값: 깨진 값은 기본값', rollLeagueState('x', now).stars.length === 0 && rollLeagueState({ stars: [9, 'a'], ymd: leagueYmd(now) }, now).stars.length === 0);
  // 등수: 동점 같은 등수, 0점 등수 없음
  const mk = (scores: number[]): LeagueRow[] => scores.map((sc, i) => ({ s: i, look: 1, nick: 1 + (i % 20), score: sc }));
  const rows = mk([10, 30, 30, 20, 0, ...Array<number>(15).fill(5)]);
  const sd = standings(cfg, rows);
  check('등수: 동점 같은 등수(1,1,3,4)·0점 등수 없음', sd.slice(0, 4).map((r) => r.rank).join() === '1,1,3,4' && sd.find((r) => r.s === 4)?.rank === null);
  check('칭호: 공동 1등 = 칼퇴왕, 3등 = 3인방, 4등 + 출근 5일·20명 = 꾸준, 0점 = 없음',
    titleFor(cfg, rows, 1, 0)?.id === 'top1' && titleFor(cfg, rows, 2, 0)?.id === 'top1' && titleFor(cfg, rows, 3, 0)?.id === 'top3' && titleFor(cfg, rows, 0, 5)?.id === 'steady'
    && titleFor(cfg, rows, 0, 4) === null && titleFor(cfg, rows, 4, 7) === null);
  const small = mk([10, 5, 3, 1, 1, 1, 1, 1, 1]);
  check('칭호: 10명 미만은 등수 칭호 없음, 20명 미만은 꾸준 없음', titleFor(cfg, small, 0, 7) === null && titleFor(cfg, mk([10, 9, 8, 7, ...Array<number>(7).fill(1)]), 4, 6) === null);
  check('리그 칭호 이름에 꼴찌·하위·패배 등 없음(보상 단어 없음)', cfg.titles.every((t) => !/꼴찌|하위|패배|최하|포인트|보상/.test(String((tables['strings.ko'] as { strings: O }).strings[t.nameKey] ?? ''))));
  const vis = visibleRows(sd, 19, 12);
  check('리그 표: 내 줄이 12위 밖이면 위 11줄 + 내 줄', vis.rows.length === 12 && vis.gapBeforeLast && vis.rows[11]!.s === 19 && !visibleRows(sd, 1, 12).gapBeforeLast);
  check('그룹 응답 모양 검사(틀린 줄 버림·인원 상한)', parseLeagueRows({ rows: [{ s: 0, l: 1, n: 2, sc: 3 }, { s: 'x' }, { s: 1, l: 1, n: 1, sc: -1 }] }, 30).length === 1 && parseLeagueRows({ rows: Array(40).fill({ s: 0, l: 1, n: 1, sc: 1 }) }, 30).length === 30);
}

// ── T-282 ③친구 고자질 동료(순찰 만들기·공정성 필터·결정성)
{
  const F = live['friendSnitch'] as O;
  check('고자질 동료 데이터 기본 꺼짐(live.friendSnitch.enabled false)', F['enabled'] === false);
  const cfg = snitchConfig(tables);
  check('고자질 동료 설정: 8일·1초·6곳·2~6초·5초/4초·자기 속도 1.5', cfg.minDay === 8 && cfg.dwellMinSec === 1 && cfg.maxStops === 6 && cfg.stopSec.join() === '2,6' && cfg.noStopFirstSec === 5 && cfg.returnBeforeLeaveSec === 4 && cfg.speed === 1.5, JSON.stringify(cfg).slice(0, 120));
  const rec = socialConfig(tables, true).ghost.rec;
  /** 친구 기록 흉내: 자리에서 출발해 칸 목록을 차례로 sec초씩 머묾(표본 = 칸 중심) */
  const fakePath = (seat: { x: number; y: number }, stops: { x: number; y: number; sec: number }[]): string => {
    const r = new GhostRecorder(rec);
    let t = 0;
    const at = (x: number, y: number, sec: number) => { for (const e = t + sec; t <= e + 1e-9; t += rec.sampleSec / 2) r.feed(t, x + 0.5, y + 0.5, 'walk'); };
    at(seat.x, seat.y, 5.5);
    for (const q of stops) at(q.x, q.y, q.sec);
    return toBase64(r.encode());
  };
  let built = 0, fallback = 0, nearSeat = 0, nearLead = 0, banned = 0, chokeBad = 0, earlyMove = 0, lateHome = 0, coneBad = 0, visitMiss = 0, crash = 0;
  const trace: string[] = [];
  const tattle = { base: 0, friend: 0, caughtBase: 0, caughtFriend: 0, n: 0 };
  for (const day of [8, 10, 12, 14, 16, 20, 24, 28]) {
    const c = build(day, null);
    const f = snitchFloorOf(c);
    if (!f.snitchSeat) continue;
    // 후보: 자리에서 걸어서 4~16칸, 결정적 순서로 고름(필터에 걸리는 칸도 섞임)
    const df = distanceField(f.map, f.seat), sdf = distanceField(f.map, f.snitchSeat);
    const cand: { x: number; y: number; sec: number }[] = [];
    for (let i = 0; i < df.length; i += 3) if (df[i]! >= 2 && sdf[i]! >= 0 && sdf[i]! <= 7) cand.push({ x: i % f.map.width, y: Math.floor(i / f.map.width), sec: 1 + (i % 5) });
    const pick = cand.filter((_, k) => k % Math.max(1, Math.floor(cand.length / 9)) === 0).slice(0, 9);
    const path = fakePath(f.seat, pick);
    const fl = filterStops(cfg, f, dwellsOf(rec, path, cfg.dwellMinSec));
    // 남은 곳 검사(필터 자체)
    const leadDf = f.leadSeats.map((q) => distanceField(f.map, q));
    for (const d of fl.ok) {
      const i = d.y * f.map.width + d.x;
      if (df[i]! <= cfg.minFromPlayerSeat) nearSeat++;
      if (leadDf.some((q) => q[i]! >= 0 && q[i]! <= cfg.minFromLeadSeat)) nearLead++;
      if (f.zoneOf(d.x, d.y).some((z) => cfg.forbiddenZones.some((b) => z === b || z.startsWith(`${b}_`)))) banned++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = d.x + dx, y = d.y + dy;
        if (f.map.walkable[y * f.map.width + x] !== 1) continue;
        const cut = distanceField(f.map, f.seat, (bx, by) => bx === x && by === y);
        if (!f.exitIdx.some((e) => cut[e]! >= 0)) chokeBad++;
      }
    }
    const r = snitchRouteFor(cfg, rec, c, path);
    if (process.env['SNITCH_DEBUG']) console.log(day, pick.length, JSON.stringify(fl.rejected), fl.ok.length, JSON.stringify(fl.ok.map((d) => [d.x, d.y, d.t.toFixed(1), d.sec.toFixed(1)])), r.def ? 'ok' : 'none');
    if (!r.def) { fallback++; continue; }
    built++;
    // 판 돌리기: 플레이어 그대로(입력 없음) — 동료 위치·콘 상태 기록
    const c2 = withSnitchRoute(c, r.def);
    const runOnce = () => {
      const sim = new DaySim(c2, { view: CAMERA_VIEW }, `${day}-snitch`);
      const seen = new Set<string>();
      const sig: string[] = [];
      try {
        for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) {
          sim.step(); sim.drainEvents(); sim.drainFloorEvents();
          if (sim.phase === 'intro') continue;
          const n = sim.floor.findNpc((q) => q.def.actorId === 'snitch');
          if (!n) continue;
          const tx = Math.floor(n.x), ty = Math.floor(n.y), t = sim.floor.time;
          if (i % 30 === 0) sig.push(`${tx},${ty},${n.mode}`);
          if (n.mode !== 'walk') seen.add(`${tx},${ty}`);
          const home = tx === f.snitchSeat!.x && ty === f.snitchSeat!.y;
          if (t < cfg.noStopFirstSec - 1e-6 && !home) earlyMove++;
          if (sim.phase === 'day' && t > c.dayPhaseSec - cfg.returnBeforeLeaveSec + 0.5 && t < c.dayPhaseSec && n.def.patrolId === SNITCH_FRIEND_PATROL && !home) lateHome++;
          if (n.def.patrolId === SNITCH_FRIEND_PATROL && n.coneActive && n.mode !== 'look') coneBad++;
        }
      } catch (e) { crash++; trace.push(`${day}: ${(e as Error).message}`); }
      for (const d of r.stops) if (!seen.has(`${d.x},${d.y}`)) visitMiss++;
      return sig.join(';');
    };
    const a = runOnce();
    if (a !== runOnce()) trace.push(`${day}: 결정성 실패`);
    // 위장 봇으로 기본 동료 vs 친구 동료 고자질·적발(축소: 일차당 시드 3개, 참고값)
    for (const seed of ['a', 'b', 'c']) {
      for (const [k, content] of [['base', c], ['friend', c2]] as const) {
        const sim = new DaySim(content, { view: CAMERA_VIEW }, `${day}-${seed}`);
        const bot = new PadBot(sim, { workBeforeMission: 0.5 });
        let tt = 0;
        for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) { bot.beforeStep(); sim.step(); for (const e of sim.drainEvents()) if (e.type === 'tattle' && e.stage === 'run') tt++; sim.drainFloorEvents(); bot.afterStep(i); }
        tattle[k] += tt;
        if (sim.result?.outcome === 'caught') { if (k === 'base') tattle.caughtBase++; else tattle.caughtFriend++; }
      }
      tattle.n++;
    }
  }
  check('고자질 동료: 순찰 생성(일차 8개 중)·실패 시 기본 동료', built >= 4, `생성 ${built} · 기본 동료 ${fallback}`);
  check('필터: 자리 3칸 안 0·팀장 자리 2칸 안 0·시설/로비/게이트/출구 0', nearSeat === 0 && nearLead === 0 && banned === 0, `${nearSeat}/${nearLead}/${banned}`);
  check('필터: 출구 단절점·이웃 1칸 들름 0', chokeBad === 0, `${chokeBad}`);
  check('순찰: 처음 5초 자리·퇴근 4초 전 자리 복귀', earlyMove === 0 && lateHome === 0, `${earlyMove}/${lateHome}`);
  check('순찰: 콘은 둘러보기(look)에서만', coneBad === 0, `${coneBad}`);
  check('순찰: 고른 곳을 모두 들름·예외 없음·같은 시드 같은 움직임', visitMiss === 0 && crash === 0 && trace.length === 0, trace.slice(0, 3).join(' | ') || `${visitMiss}`);
  console.log(`  참고(위장 봇 ${tattle.n}판씩): 고자질 출발 기본 ${tattle.base} · 친구 ${tattle.friend}, 적발 기본 ${tattle.caughtBase} · 친구 ${tattle.caughtFriend}`);
  const c8 = build(8, null), f8 = snitchFloorOf(c8);
  check('들를 곳이 2곳 미만이면 기본 동료(fallback)', snitchRouteFor(cfg, rec, c8, fakePath(f8.seat, [{ x: f8.seat.x, y: f8.seat.y, sec: 20 }])).def === null);
}

console.log(failures === 0 ? '\n[smoke-live] 전부 통과' : `\n[smoke-live] 실패 ${failures}건`);
if (failures) process.exit(1);
