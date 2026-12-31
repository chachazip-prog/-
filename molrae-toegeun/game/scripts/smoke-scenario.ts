/// <reference types="node" />
/**
 * T-312 연출·직책자 시나리오 스모크(개발자용, QA 정식 테스트 아님). `npm run smoke:scenario`
 * 기존 smoke·smoke:live·smoke:tension 출력에는 영향 없음(따로 실행).
 * ① 일정 = 사양 표(28~64일 단속 13일, 데이터 enabled와 무관하게 강제 켬으로 확인)
 * ② 마감 챙기는 날: 마감 봇·자리 고정 봇 별·점수, 공정성 불변식(전조 ≥ 0.4초·화면 밖/멈춤 상승 0·페이크 ≤ 0.3·연속 0·그린 콘 = 판정), 결정론, 남녀 동일
 * ③ 몰래 퇴근하는 날 콘텐츠(팀장 그림 = 본부장, 팀원 수), 28일 미만·꺼짐 불변
 * ④ 연출 데이터 검사(길이·볼륨·확대·마지막 card·문구 키) + 변형 결정론·같은 그룹 연속 0
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { crackdownDays, scenarioModeOf } from '../src/content/scenarioRules';
import { ceoScheduledDay } from '../src/content/tensionRules';
import { cinematicsOf, forceCinematics, introFacts, pickVariant, type CineFacts } from '../src/content/cinematics';
import { runCrackdown } from '../src/dev/crackdownRun';
import { crackShareKey } from '../src/meta/resultShare';
import { DaySim } from '../src/core';
import { TapBot } from '../src/dev/tapBot';
import { CAMERA_VIEW } from '../src/config/display';
import { buildCrackdown, crackClock, crackdownDefOf, crackdownRawFor, crackTitlesEarned } from '../src/content/scenarioRules';
import { buildFun } from '../src/content/funRules';
import { canSee, conePolygon } from '../src/core/vision';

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
const T = tables as Tables;
const SEEDS = Math.max(1, Number(process.argv[2] ?? 4));
/** 마감 날 A·B·C 구성 명시: onKeys만 켜고 나머지는 끔(데이터 enabled 기본값에 기대지 않음) */
const FUN_KEYS = ['finale', 'inspection', 'mood'] as const;
function withFlags(onKeys: readonly string[], patch?: (cd: any) => void): Tables {
  const sc = JSON.parse(JSON.stringify(T['scenario']));
  for (const k of FUN_KEYS) sc.crackdown[k].enabled = onKeys.includes(k);
  patch?.(sc.crackdown);
  return { ...T, scenario: sc } as Tables;
}
/** ②와 ⑥ 비교 기준: 세 기능 모두 끔 */
const OFF = withFlags([]);

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

function pointInPoly(p: { x: number; y: number }, poly: readonly { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// ① 일정
const SPEC = [29, 31, 35, 37, 39, 45, 47, 49, 51, 55, 57, 59, 61];
const cd = crackdownDays(T, 28, 64, true);
check('① 마감 챙기는 날 일정 = 사양 표(28~64일, 강제 켬)', cd.join(',') === SPEC.join(','), cd.join(','));
check('① 대표님 정기 순시·41일은 몰래 퇴근', [28, 33, 38, 41, 43, 48, 53, 58, 63].every((d) => scenarioModeOf(T, d, true) === 'leadSneak'));
check('① 27일 이하 normal(강제 켬)', Array.from({ length: 27 }, (_, i) => i + 1).every((d) => scenarioModeOf(T, d, true) === 'normal'));
check('① 데이터 enabled 그대로면 일정 영향 없음', (T['scenario'] as { enabled?: boolean } | undefined)?.enabled === true || crackdownDays(T, 28, 64, false).length === 0);

// ② 마감 챙기는 날
const agg = { active: { n: 0, s2: 0, s3: 0, score: 0, work: 0 }, idle: { n: 0, s2: 0, s3: 0, score: 0, work: 0 } };
let mismatch = 0, samples = 0;
for (const d of [...SPEC, 65, 67]) {
  const line: string[] = [];
  for (let k = 0; k < SEEDS; k++) {
    const seed = k === 0 ? undefined : `day-${d}-crackdown#${k}`;
    for (const policy of ['active', 'idle'] as const) {
      const r = runCrackdown(OFF, d, {
        policy, ...(seed ? { seed } : {}),
        ...(policy === 'active' && k === 0 ? { onStep: (sim: import('../src/core/scenario/crackdown').CrackdownSim) => {
          // 그린 콘(conePolygon) ⊇ 판정(canSee): 판정으로 보이는 팀원 위치가 그림 밖이면 불일치
          const poly = conePolygon(sim.map, sim.eye, sim.facing, sim.cone, 14);
          for (const m of sim.members) {
            if (m.state === 'gone') continue;
            samples++;
            if (canSee(sim.map, sim.eye, sim.facing, sim.cone, { x: m.x, y: m.y }) && !pointInPoly({ x: m.x, y: m.y }, poly)) mismatch++;
          }
        } } : {}),
      });
      const res = r.sim.result!, f = r.sim.fairness;
      const a = agg[policy];
      a.n++; a.score += res.score; a.work += res.work; if (res.stars >= 2) a.s2++; if (res.stars >= 3) a.s3++;
      if (k === 0) {
        line.push(`${policy === 'active' ? '마감봇' : '고정봇'} ★${res.stars} ${res.score}점 업무 ${res.work.toFixed(2)} 함께 ${res.allTogether ? 'O' : 'X'} 기침 ${res.coughs} 들킴 ${res.caught} 막음 ${res.blockReturns} 비움 ${res.aways} 페이크무시 ${res.ignoredFakes}`);
        const ok = (f.tellMinSec === null || f.tellMinSec >= 0.4 - 1e-6) && f.tellViolations === 0 && f.offscreenGainTicks === 0 && f.stoppedGainTicks === 0 && f.startedWhileSeen === 0
          && f.fakeConsecutiveSameMember === 0 && f.fakesPlanned <= Math.floor(0.3 * f.actsPlanned + 1e-9);
        check(`② ${d}일차 ${policy} 공정성 불변식`, ok, `전조최소 ${f.tellMinSec?.toFixed(2) ?? '-'} 화면밖 ${f.offscreenGainTicks} 멈춤 ${f.stoppedGainTicks} 페이크 ${f.fakesPlanned}/${f.actsPlanned} 연속 ${f.fakeConsecutiveSameMember} 화면밖전조 ${f.offscreenTells}`);
        const again = runCrackdown(OFF, d, { policy });
        check(`② ${d}일차 ${policy} 결정론`, again.sim.fingerprint() === r.sim.fingerprint());
        if (policy === 'active') {
          const fv = runCrackdown(OFF, d, { policy, playerVariant: 'f' }), mv = runCrackdown(OFF, d, { policy, playerVariant: 'm' });
          check(`② ${d}일차 남/여 같은 시드 결과 동일`, fv.sim.fingerprint() === mv.sim.fingerprint());
          const w = (OFF['scenario'] as { crackdown?: { window?: { endClock?: string } } }).crackdown?.window?.endClock ?? '17:48';
          const [hh, mm] = w.split(':').map(Number);
          check(`② ${d}일차 17:48 팀 마감(정시 전 종료)`, Math.round(res.clockMin) === hh! * 60 + mm! && res.clockMin < 18 * 60);
        }
      }
    }
  }
  console.log(`   ${d}일차 ${line.join(' | ')}`);
}
check('② 그린 콘 = 판정(판정 보임·그림 밖 0)', mismatch === 0, `${mismatch}/${samples}`);
{
  // D-222: 플레이어 콘 = crackdown.playerCone.copyFrom 경로의 콘(그리기·판정 같은 값)
  const path = String(((OFF['scenario'] as Record<string, any>)['crackdown']?.['playerCone']?.['copyFrom']) ?? '');
  let src: any = OFF; for (const k of path.split('.')) src = src?.[k];
  const c = runCrackdown(OFF, 29, { policy: 'idle' }).sim.cone;
  check('② 플레이어 콘 = playerCone.copyFrom', !!src && c.range === src.range && Math.abs(c.halfAngleDeg - src.halfAngleDeg) < 1e-9, `${path} → ${c.range}칸·${c.halfAngleDeg}°`);
}
for (const p of ['active', 'idle'] as const) {
  const a = agg[p];
  console.log(`   ${p === 'active' ? '마감 봇' : '자리 고정 봇'} ${a.n}판: ★2+ ${(100 * a.s2 / a.n).toFixed(1)}% ★3 ${(100 * a.s3 / a.n).toFixed(1)}% 평균 ${Math.round(a.score / a.n)}점 업무 ${(a.work / a.n).toFixed(2)} [밸런스 판단은 QA]`);
}

// ③ 몰래 퇴근하는 날
const c28 = buildDayContent(T, 28, [], { scenario: true });
const off28 = buildDayContent(T, 28, [], { scenario: false });
check('③ 28일 몰래 퇴근: 팀장 그림 = 본부장', !!c28.scenario && c28.skins?.byActor['team_lead'] === off28.skins?.byActor['director'], `${c28.skins?.byActor['team_lead']} / 팀원 ${c28.scenario?.subordinates.join(',')}`);
check('③ 28일 몰래 퇴근: 팀원 2명 이하·걷는 동료', (c28.scenario?.subordinates.length ?? 0) <= 2 && (c28.scenario?.subordinates ?? []).every((id) => c28.background.some((b) => b.npc.id === id && b.npc.role === 'walker')));
check('③ 27일 이하 강제 켬 = 끔(콘텐츠 동일)', [1, 6, 16, 27].every((d) => JSON.stringify(buildDayContent(T, d, [], { scenario: true })) === JSON.stringify(buildDayContent(T, d))));
check('③ 데이터 그대로(끔) 28일 콘텐츠에 scenario 없음', (T['scenario'] as { enabled?: boolean }).enabled === true || !buildDayContent(T, 28).scenario);

// ③-2 T-323(D-225) 배웅 힐끔(farewellGlance): 헤드리스 DaySim 판정, 하루 한 번·전조 ≥ 0.4초·결정론
{
  const days: number[] = [];
  for (let d = 28; d <= 64 && days.length < 6; d++) if (scenarioModeOf(T, d) === 'leadSneak') days.push(d);
  let trig = 0, tellMin = Infinity, overOnce = 0, detBad = 0, games = 0, afterSaid = 0;
  for (const d of days) {
    for (let k = 0; k < Math.min(2, SEEDS); k++) {
      const seed = k === 0 ? undefined : `fg-${d}#${k}`;
      const run = () => {
        const sim = new DaySim(buildDayContent(T, d, []), { view: CAMERA_VIEW }, seed);
        const bot = new TapBot(sim, { workBeforeMission: 0.5 });
        const log: string[] = [];
        for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
          bot.beforeStep(); sim.step();
          for (const e of sim.drainEvents()) log.push(JSON.stringify(e));
          sim.drainFloorEvents(); bot.afterStep(i);
        }
        return { sim, log };
      };
      const a = run(), b = run();
      games++;
      if (a.log.join('\n') !== b.log.join('\n')) detBad++;
      const fs = a.sim.farewellStats;
      trig += fs.triggered; tellMin = Math.min(tellMin, fs.tellMinSec);
      const subs = a.sim.content.scenario?.subordinates.length ?? 0;
      if (fs.triggered > subs) overOnce++;
      const ak = a.sim.content.scenario?.farewell?.afterLineKey;
      afterSaid += a.log.filter((l) => ak && l.includes(`"key":"${ak}"`)).length;
    }
  }
  check('③ 배웅 힐끔: 전조 ≥ 0.4초·팀원마다 하루 한 번', tellMin >= 0.4 - 1e-9 && overOnce === 0, `${games}판(${days.join(',')}) 발동 ${trig} 뒤 대사 ${afterSaid} 전조 최소 ${Number.isFinite(tellMin) ? tellMin : '-'}`);
  check('③ 배웅 힐끔: 같은 시드 = 같은 하루', detBad === 0, `${detBad}/${games}`);
  check('③ 배웅 힐끔: 27일 이하 콘텐츠에 없음', [1, 16, 27].every((d) => !buildDayContent(T, d).scenario));
}

// ②-2 T-323(D-225) byRank·startRule
{
  const raw = (OFF['scenario'] as Record<string, any>)['crackdown'] ?? {};
  const br = raw['byRank'] ?? {};
  const rankIds = Object.keys(br).filter((k) => !k.startsWith('_'));
  const okRank = rankIds.every((r) => {
    const want = br[r]?.['stars'] ?? {};
    const def = crackdownDefOf(OFF, r)!;
    return Object.entries(want).filter(([k]) => !k.startsWith('_')).every(([k, v]) => def.stars[k] === v);
  });
  const baseDef = crackdownDefOf(OFF)!;
  check('② byRank: 직급별 블록 얕은 병합', okRank && rankIds.length > 0, rankIds.map((r) => `${r} s2 ${crackdownDefOf(OFF, r)!.stars['s2NeedWork']}`).join(' · ') + ` (기본 ${baseDef.stars['s2NeedWork']})`);
  // 가드: 가짜 byRank로 화면 밖 무판정·멈춤=위장·페이크 상한을 덮어쓰려 해도 그대로
  const evil = JSON.parse(JSON.stringify(OFF['scenario']));
  evil.crackdown.byRank = { manager: { catch: { offscreenNoGain: false, stoppedIsDisguised: false, gainPerSecInCone: 9 }, fake: { capChance: 0.9, noConsecutiveSameMember: false } } };
  const T2 = { ...OFF, scenario: evil } as Tables;
  const w: string[] = [];
  const g = crackdownDefOf(T2, 'manager', { push: (m) => w.push(m) })!;
  check('② byRank: 공정성 가드 값 덮어쓰기 막음', g.catch.offscreenNoGain && g.catch.stoppedIsDisguised && g.fake.capChance <= 0.3 + 1e-9 && g.fake.noConsecutiveSameMember && g.catch.gainPerSecInCone === 9 && w.length === 4, `경고 ${w.length}`);
  void crackdownRawFor;
  // T-327(D-227) byDay: byRank 다음에 같은 얕은 병합(그날 실제 판 def = buildCrackdown), 가드 값은 무시
  const bd = raw['byDay'] ?? {};
  const dayKeys = Object.keys(bd).filter((k) => !k.startsWith('_'));
  const dLines: string[] = [];
  const okDay = dayKeys.every((k) => {
    const d = Number(k);
    const dc = buildDayContent(OFF, d, []);
    const def = buildCrackdown(OFF, dc)!.def;
    const rankDef = crackdownDefOf(OFF, dc.rankId)!;
    const want = bd[k]?.['stars'] ?? {};
    dLines.push(`${d}:${dc.rankId} s2 ${def.stars['s2NeedWork']}`);
    // byDay 키는 byDay 값, 나머지 별 키는 byRank 반영값 그대로
    return Object.entries(rankDef.stars).every(([sk, v]) => def.stars[sk] === (sk in want ? want[sk] : v));
  });
  const nonDay = [...SPEC, 65, 67].filter((d) => !dayKeys.includes(String(d))).every((d) => { const dc = buildDayContent(OFF, d, []); return JSON.stringify(buildCrackdown(OFF, dc)!.def.stars) === JSON.stringify(crackdownDefOf(OFF, dc.rankId)!.stars); });
  check('② byDay: byRank 다음 얕은 병합(없는 날 그대로)', dayKeys.length > 0 && okDay && nonDay, dLines.join(' · '));
  const evilD = JSON.parse(JSON.stringify(OFF['scenario']));
  evilD.crackdown.byDay = { '29': { catch: { offscreenNoGain: false, gainPerSecInCone: 7 }, fake: { capChance: 0.9 }, stars: { s2NeedWork: 1.2 } } };
  const wd: string[] = [];
  const gd = crackdownDefOf({ ...OFF, scenario: evilD } as Tables, 'manager', { push: (m) => wd.push(m) }, 29)!;
  check('② byDay: 공정성 가드 값 덮어쓰기 막음', gd.catch.offscreenNoGain && gd.fake.capChance <= 0.3 + 1e-9 && gd.catch.gainPerSecInCone === 7 && gd.stars['s2NeedWork'] === 1.2 && wd.length === 2, `경고 ${wd.length}`);
  // startRule teamExit: 시작 칸이 모든 팀원 자리와 exitGapTiles 이상(체비셰프), 아니면 tl_seat
  const gap = Number(raw['exitGapTiles'] ?? 3);
  let bad = 0, fallback = 0;
  const lines: string[] = [];
  for (const d of [...SPEC, 65, 67]) {
    const c = buildCrackdown(OFF, buildDayContent(OFF, d, []))!;
    const tl = buildDayContent(OFF, d, []).spots['tl_seat']?.tile;
    const isTl = !!tl && tl.x === c.playerStart.x && tl.y === c.playerStart.y;
    const far = c.members.every((m) => Math.max(Math.abs(m.seat.x - c.playerStart.x), Math.abs(m.seat.y - c.playerStart.y)) >= gap);
    if (raw['startRule'] === 'teamExit' && !far && !isTl) bad++;
    if (isTl) fallback++;
    lines.push(`${d}:${c.playerStart.x},${c.playerStart.y}${c.playerFacing[0]}`);
  }
  check('② startRule teamExit: 시작 칸 = 팀원 자리와 간격 이상(없으면 tl_seat)', bad === 0, `대체 ${fallback} · ${lines.join(' ')}`);
}

// ④ 연출
forceCinematics(true);
const def = cinematicsOf(T);
{
  // BUG-070: 공유 문구 키 = shareKeys[별](끝 넘으면 마지막), strings에 없으면 shareKey
  const has = new Set(['s.base', 's.0', 's.1', 's.2']);
  const fs = { has: (k: string) => has.has(k), t: (k: string) => k };
  const ui3 = { shareKey: 's.base', shareKeys: ['s.0', 's.1', 's.2'] };
  const okIdx = [0, 1, 2, 3].map((n) => crackShareKey(fs, ui3, n)).join(',') === 's.0,s.1,s.2,s.2';
  const okFb = crackShareKey(fs, { shareKey: 's.base', shareKeys: ['x.0', 'x.1'] }, 1) === 's.base' && crackShareKey(fs, { shareKey: 's.base' }, 3) === 's.base' && crackShareKey(fs, {}, 0) === null;
  const ui = (T['scenario'] as Record<string, any>)['crackdown']?.['ui'] ?? {};
  const strs0 = ((T['strings.ko'] as { strings?: Record<string, string> } | undefined)?.strings ?? {}) as Record<string, string>;
  const str = { has: (k: string) => k in strs0, t: (k: string) => k };
  const real = [0, 1, 2, 3].map((n) => crackShareKey(str, ui, n));
  check('④ 마감 날 공유 키 = 별별 키(없으면 shareKey)', okIdx && okFb && real.every((k) => k !== null), real.join(','));
}
check('④ cinematics.json 읽힘', !!def);
if (def) {
  const strs = ((T['strings.ko'] as { strings?: Record<string, string> } | undefined)?.strings ?? {}) as Record<string, string>;
  const all = [...def.intro, ...def.outro];
  const bad: string[] = [];
  for (const v of all) {
    const end = Math.max(...v.cuts.map((c) => c.atSec + c.durSec));
    if (v.fullSec < 3 - 1e-9 || v.fullSec > 4.5 + 1e-9) bad.push(`${v.id} 길이 ${v.fullSec}`);
    if (Math.abs(end - v.fullSec) > 0.05) bad.push(`${v.id} 컷 끝 ${end} ≠ ${v.fullSec}`);
    if (v.cuts[v.cuts.length - 1]?.scene !== 'card') bad.push(`${v.id} 마지막 card 아님`);
    for (const c of v.cuts) {
      if (c.lineKey && !strs[c.lineKey]) bad.push(`${v.id} 문구 키 없음 ${c.lineKey}`);
      if ((c.volume ?? 0) > 0.6 + 1e-9 || (c.camera?.zoom ?? 1) > 1.1 + 1e-9) bad.push(`${v.id} 볼륨·확대 상한`);
    }
  }
  check('④ 변형 데이터 검사(길이 3.0~4.5·마지막 card·문구 키·볼륨 ≤ 0.6·확대 ≤ 1.1)', bad.length === 0, bad.slice(0, 6).join(' / '));
  const cineKeys = Object.keys(strs).filter((k) => k.startsWith('cine.'));
  check('④ cine.* 문구 24개 이내', cineKeys.length <= 24, String(cineKeys.length));
  for (const mode of [false, true]) {
    const modeOf = (d: number) => scenarioModeOf(T, d, mode);
    const facts = (d: number): CineFacts => introFacts(T, d, modeOf, (x) => ceoScheduledDay(T, x));
    const picks: string[] = [];
    let repeat = 0, none = 0;
    const lastByGroup = new Map<string, string>();
    for (let d = 1; d <= 70; d++) {
      const v = pickVariant(def, 'intro', d, facts);
      const v2 = pickVariant(def, 'intro', d, facts);
      if (!v || v.id !== v2?.id) { none++; continue; }
      if (lastByGroup.get(v.group) === v.id && def.intro.filter((x) => x.group === v.group).length > 1) repeat++;
      lastByGroup.set(v.group, v.id);
      picks.push(`${d}:${v.id.replace('in_', '')}`);
    }
    check(`④ 인트로 변형 1~70일(시나리오 ${mode ? '켬' : '끔'}) 결정론·누락 0·같은 그룹 연속 0`, none === 0 && repeat === 0, `누락 ${none} 연속 ${repeat}`);
    if (mode) console.log(`   ${picks.slice(26, 42).join(' ')}`);
  }
  let orep = 0;
  for (const oc of [{ outcome: 'leave', stars: 2 }, { outcome: 'overtime', stars: 0 }, { outcome: 'caught', stars: 0 }]) {
    let prev = '';
    for (let d = 2; d <= 40; d++) {
      const f = (x: number): CineFacts => ({ ...introFacts(T, x, () => 'normal', () => false), ...oc, caughtBy: 'team_lead' });
      const v = pickVariant(def, 'outro', d, f)!;
      if (v.id === prev && def.outro.filter((x) => x.group === v.group).length > 1) orep++;
      prev = v.id;
    }
  }
  check('④ 결과 변형 연속한 날 같은 변형 0(같은 결과 가정)', orep === 0, String(orep));
}

{
  // T-335 칭호 연결: fun.titles source 'scenario.crackdown.titles.<id>' ↔ crackdown.titles 기준(★3 횟수·함께 마감 횟수)
  const fl = buildFun(T, 29)?.titles?.list ?? [];
  const rules = crackdownDefOf(T)?.titles ?? {};
  const linked = fl.filter((t) => t.source?.startsWith('scenario.crackdown.titles.'));
  check('⑤ 칭호 연결: source 달린 칭호가 crackdown.titles에 모두 있음', linked.length > 0 && linked.every((t) => t.id in rules), linked.map((t) => t.id).join(','));
  const at = (s3: number, together: number) => crackTitlesEarned(fl, rules, { s3, together }).sort().join(',');
  const lines = [at(0, 0), at(2, 4), at(3, 0), at(0, 5), at(3, 5)];
  check('⑤ 칭호 기준: 0/0·2/4 없음, ★3 3회·함께 5회에 해금', lines[0] === '' && lines[1] === '' && lines[2] !== '' && lines[3] !== '' && (lines[4] ?? '').split(',').length === 2, lines.join(' | '));
}

// ⑥ T-406(REQ-050) 마감 날 A 막판·B 본부장 점검·C 팀 분위기: 각각/전부 켠 판(구성 플래그는 여기서 명시). 판정 완화 없음
{
  const sig = (sim: import('../src/core/scenario/crackdown').CrackdownSim) => sim.plan.filter((p) => !p.tag).map((p) => `${p.member}@${p.atSec}:${p.act.id}`).join(',');
  const offPlan = new Map<string, string>();
  for (const d of [...SPEC, 65, 67]) offPlan.set(`${d}`, sig(runCrackdown(OFF, d, { policy: 'idle' }).sim));
  const CFG: [string, string[]][] = [['A', ['finale']], ['B', ['inspection']], ['C', ['mood']], ['ABC', ['finale', 'inspection', 'mood']]];
  for (const [name, keys] of CFG) {
    const TT = withFlags(keys);
    const A = keys.includes('finale'), B = keys.includes('inspection'), C = keys.includes('mood');
    let games = 0, bad = 0, det = 0, s2 = 0, finA = 0, acts = 0, talks = 0, gap = 0, moodBad = 0, planBad = 0, endBad = 0, sym = 0;
    const why: string[] = [];
    const f0 = { tell: 1e9, stop: 0, off: 0, judge: 0, floor: 0, talkLate: 0, noTell: 0, cut: 0, cnt: 0, act: 0 };
    const sk = { n: 0, bad: 0, tell: 1e9, lobby: 0, offFloor: 0 };
    for (const d of [...SPEC, 65, 67]) for (let k = 0; k < SEEDS; k++) for (const policy of ['active', 'idle'] as const) {
      const seed = k === 0 ? undefined : `day-${d}-crackdown#${k}`;
      const r = runCrackdown(TT, d, { policy, ...(seed ? { seed } : {}) });
      const sim = r.sim, res = sim.result!, f = sim.fairness, u = f.fun!;
      games++;
      const ok = (f.tellMinSec === null || f.tellMinSec >= 0.4 - 1e-6) && f.tellViolations === 0 && f.offscreenGainTicks === 0 && f.stoppedGainTicks === 0 && f.startedWhileSeen === 0
        && f.fakeConsecutiveSameMember === 0 && f.fakesPlanned <= Math.floor(0.3 * f.actsPlanned + 1e-9) && u.maxActive <= (A ? 3 : 2);
      if (!ok) { bad++; if (why.length < 3) why.push(`${d}/${k}/${policy} ${JSON.stringify(f)}`); }
      if (u.inspTellMinSec !== null) f0.tell = Math.min(f0.tell, u.inspTellMinSec);
      f0.stop += u.inspGainWhileStoppedTicks; f0.off += u.inspGainOffscreenTicks; f0.judge += u.inspJudgeAfterLeaveByTicks; f0.floor += u.inspOnFloorAfterLeaveByTicks;
      f0.talkLate += u.inspTalkAfterLeaveBy; f0.noTell += u.inspTalkNoTell; f0.cut += u.inspCutoffs; if (B && u.inspCount !== 1) f0.cnt++;
      if (B) {
        // T-411 몰래 행동: 판당 ≤ 1·가드 위반 0·전조 ≥ 0.4초·자리 딴짓만·본부장 층 위(등장 ~ 퇴장)에서 시작
        sk.n += u.sneakStarts ?? 0; sk.bad += u.sneakBad ?? 0; if ((u.sneakStarts ?? 0) > 1) sk.bad++;
        if (u.sneakTellMinSec != null) sk.tell = Math.min(sk.tell, u.sneakTellMinSec);
        const sp = sim.plan.filter((p) => p.tag === 'sneak');
        if (sp.some((p) => p.act.speedTilesPerSec !== null)) sk.lobby++;
        const ent = r.events.find((e) => e.type === 'insp' && e.stage === 'enter')?.t, ext = r.events.find((e) => e.type === 'insp' && e.stage === 'exit')?.t ?? Infinity;
        for (const p of sp) {
          const te = r.events.find((e) => e.type === 'tell' && e.member === sim.members[p.member]!.id && e.act === p.act.id && ent !== undefined && e.t >= ent && e.t <= ext);
          if (!te) sk.offFloor++;
        }
      }
      gap += u.tellStartGapViolations; finA += u.finaleActs; acts += r.events.filter((e) => e.type === 'tell').length; talks += res.stats?.inspTalks ?? 0;
      if (res.stars >= 2) s2++;
      // 17:48 이후 장면 0: 모든 이벤트가 판 끝(인트로 + 근무) 이전, 끝 시각 = 17:48
      const endT = sim.content.introSec + sim.content.dayPhaseSec + 1e-6;
      if (r.events.some((e) => e.t > endT) || Math.round(res.clockMin) !== 17 * 60 + 48) endBad++;
      if (k === 0) {
        if (r.sim.fingerprint() !== runCrackdown(TT, d, { policy }).sim.fingerprint()) det++;
        // 주 시드 소비 불변: 분위기로 옮기지 않은 행동은 끔과 같은 계획(A는 시각 재배치라 제외)
        if (!A && sig(sim).split(',').some((x) => x && !offPlan.get(`${d}`)!.split(',').includes(x))) planBad++;
        if (C) {
          const tr = res.stats!.traits;
          if (new Set(tr).size !== tr.length || tr.some((x) => !x) || !res.stats!.moodId) moodBad++;
        }
        if (policy === 'active' && d % 4 === 1) {
          const fv = runCrackdown(TT, d, { policy, playerVariant: 'f' }), mv = runCrackdown(TT, d, { policy, playerVariant: 'm' });
          if (fv.sim.fingerprint() !== mv.sim.fingerprint()) sym++;
        }
      }
    }
    check(`⑥ ${name} 공정성 불변식(전조·화면 밖·멈춤·페이크·동시 ≤ ${A ? 3 : 2})`, bad === 0, `${games}판 위반 ${bad} ${why.join(' / ')}`);
    check(`⑥ ${name} 결정론·남녀 동일·주 시드 계획 불변`, det === 0 && sym === 0 && planBad === 0, `결정론 ${det} 남녀 ${sym} 계획 ${planBad}`);
    check(`⑥ ${name} 17:48 이후 장면 0·전조 간격 위반 0`, endBad === 0 && gap === 0, `장면 ${endBad} 간격 ${gap}`);
    if (A) check(`⑥ ${name} 막판 행동 시작 비율(참고 25~35%)`, acts > 0 && finA > 0, `${finA}/${acts} = ${(100 * finA / Math.max(1, acts)).toFixed(1)}%`);
    if (B) check(`⑥ ${name} 본부장 점검 공정성(전조 ≥ 1.0·멈춤/화면 밖 상승 0·17:20 이후 등장·판정·말걸기 0·전조 없는 말걸기 0·cutoff 0·판당 1회)`,
      f0.tell >= 1 - 1e-6 && f0.stop === 0 && f0.off === 0 && f0.judge === 0 && f0.floor === 0 && f0.talkLate === 0 && f0.noTell === 0 && f0.cut === 0 && f0.cnt === 0,
      `전조 최소 ${f0.tell.toFixed(2)} 멈춤 ${f0.stop} 화면밖 ${f0.off} 17:20후 판정 ${f0.judge}·층위 ${f0.floor}·말걸기 ${f0.talkLate} 전조없음 ${f0.noTell} cutoff ${f0.cut} 횟수위반 ${f0.cnt} 말걸기 ${talks}/${games}판`);
    if (B) check(`⑥ ${name} 점검 중 몰래 행동(발생·판당 ≤ 1·본부장 층 위·콘 밖·시선 밖·동시 상한·17:20 전·전조 ≥ 0.4·자리 딴짓만)`,
      sk.n > 0 && sk.bad === 0 && sk.lobby === 0 && sk.offFloor === 0 && sk.tell >= 0.4 - 1e-6,
      `발생 ${sk.n}/${games}판 위반 ${sk.bad} 로비 ${sk.lobby} 층밖 ${sk.offFloor} 전조 최소 ${sk.tell.toFixed(2)}`);
    if (C) check(`⑥ ${name} 분위기·업무 스타일(팀 안 중복 0)`, moodBad === 0, `위반 ${moodBad}`);
    console.log(`   ${name} ${games}판 ★2+ ${(100 * s2 / games).toFixed(1)}% [밸런스 판단은 QA]`);
  }
  // T-411 funStars: A·B·C 중 하나라도 켜면 byRank → byDay → funStars.byRank → funStars.byDay, 모두 끄면 기존 그대로
  {
    const raw = (T['scenario'] as any).crackdown, fs = raw.funStars ?? {};
    let bad = 0, n = 0;
    for (const d of [...SPEC, 65, 67]) {
      const dc = buildDayContent(T, d, []), rk = dc.rankId;
      const exp = (fun: boolean) => ({ ...raw.stars, ...raw.byRank?.[rk]?.stars, ...raw.byDay?.[String(d)]?.stars, ...(fun ? { ...fs.byRank?.[rk]?.stars, ...fs.byDay?.[String(d)]?.stars } : {}) });
      const strip = (o: any) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k, v]) => !k.startsWith('_') && (typeof v === 'number' || typeof v === 'boolean'))));
      for (const keys of [[], ['finale'], ['inspection'], ['mood']] as string[][]) {
        n++;
        if (strip(buildCrackdown(withFlags(keys), dc)!.def.stars) !== strip(exp(keys.length > 0))) bad++;
      }
    }
    check('⑥ funStars: 하나라도 켜면 덮어씀·모두 끄면 그대로', bad === 0, `${n}건 불일치 ${bad}`);
  }
  // A: 모두 끝까지 자리면 최종 업무 = 끔과 같음(±0.001), 막판 시작 = 17:30
  const still = (cd: any) => { cd.acts = []; };
  const w0 = runCrackdown(withFlags([], still), 45, { policy: 'idle' }).sim.result!.work, w1 = runCrackdown(withFlags(['finale'], still), 45, { policy: 'idle' }).sim;
  const F = w1.content.fin!.F, D = w1.content.dayPhaseSec;
  const cl = crackClock(D, w1.content.def.window, w1.content.fin);
  check('⑥ A 모두 자리 업무 = 끔과 같음·막판 시계 17:30→17:48', Math.abs(w1.result!.work - w0) <= 1e-3 && Math.round(cl.min(D - F)) === 1050 && Math.round(cl.min(D)) === 1068 && F >= 6 && F <= 8,
    `업무 ${w0.toFixed(4)} / ${w1.result!.work.toFixed(4)} F ${F}`);
  // C: 같은 일차 = 같은 분위기·업무 스타일(시드 바꿔도 같음)
  const ca = runCrackdown(withFlags(['mood']), 57, { policy: 'idle' }).sim, cb = runCrackdown(withFlags(['mood']), 57, { policy: 'idle', seed: 'x' }).sim;
  check('⑥ C 같은 일차 = 같은 분위기·업무 스타일', ca.content.mood!.id === 'buddy' && ca.content.mood!.traits.join() === cb.content.mood!.traits.join(), `${ca.content.mood!.id} ${ca.content.mood!.traits.join(',')}`);
}

console.log(failures === 0 ? '\nsmoke:scenario 모두 통과' : `\nsmoke:scenario 실패 ${failures}건`);
process.exit(failures === 0 ? 0 : 1);
