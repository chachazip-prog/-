/// <reference types="node" />
/**
 * T-418 재미 4종 스모크(개발자용, QA 정식 측정 아님). `npm run smoke:craft` 끝에서 돎. 데이터는 그대로 두고 메모리에서만 블록을 켬
 * P1 관찰 일지: 켬 + 무시 봇 = 끔과 결과·이벤트 열 바이트 동일(★·판정 불변), 대상 날 칸 없음 0, 재료 2칸 안 0, 같은 날 같은 칸, 마감 날 없음
 * P2 탕비실 소문: 24일·하루 1화 이하, 판 콘텐츠 불변(판정 영향 0)
 * P3 불금: 10·15·20·25일만, tell 이후 팀장 시선·말걸기 0, tell은 17:48 이후(D1), 퇴근 시작 때 팀장 착석, 마주침 ≤ 1, 다른 날 결과 불변,
 *          tell 뒤에도 플레이어가 같은 동안 다른 인물 위치 = 끔(BUG-088류)
 * P4 도전 도장: 1~64일 모두 1개·결정적(두 번 계산 같음)·requires 위반 0, 1~15일 기획 표와 같음
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW } from '../src/config/display';
import { TapBot } from '../src/dev/tapBot';
import { DaySim } from '../src/core';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { chalFor, rumorDay } from '../src/content/funX';
import { scenarioModeOf } from '../src/content/scenarioRules';
import { findPath } from '../src/core/pathfinding';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) { try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); } }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const base: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) base[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
delete base['hide']; // T-448: 이 점검은 '숨어서 가기' 이전 규칙(마감 챙기는 날·끔 상태의 바탕)을 봄. 새 규칙은 smoke-hide.ts
/** fun 블록만 켠 표(나머지는 같은 객체 공유) */
const withFun = (on: boolean, ...ks: string[]): Tables => {
  const fun = JSON.parse(JSON.stringify(base['fun'])) as Record<string, Record<string, unknown>>;
  for (const k of ['journal', 'rumor', 'fridayLead', 'challenge']) fun[k]!['enabled'] = on && ks.includes(k);
  return { ...base, fun } as Tables;
};
const OFF = withFun(false), JR = withFun(true, 'journal'), RU = withFun(true, 'rumor'), FR = withFun(true, 'fridayLead'), CH = withFun(true, 'challenge');
let failures = 0;
let detCache = 0;
function check(name: string, ok: boolean, detail = ''): void { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); if (!ok) failures++; }

type Hook = (sim: DaySim, i: number) => void;
function play(T: Tables, day: number, seed?: string, hook?: Hook, wbm = 0.5): { sim: DaySim; log: string } {
  const c = buildDayContent(T, day);
  const sim = new DaySim(c, { view: CAMERA_VIEW }, seed ?? c.seed);
  const bot = new TapBot(sim, { workBeforeMission: wbm });
  let log = '';
  for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
    bot.beforeStep(); sim.step();
    for (const e of sim.drainEvents()) if (e.type !== 'fri') log += JSON.stringify(e);
    sim.drainFloorEvents(); bot.afterStep(i);
    hook?.(sim, i);
  }
  return { sim, log: log + JSON.stringify(sim.result) };
}

// ── P1 ──
{
  let n = 0, same = 0, skip = 0, near = 0, nondet = 0, crack = 0;
  const ids = new Set<string>();
  for (let day = 3; day <= 64; day++) {
    const c = buildDayContent(JR, day);
    if (scenarioModeOf(JR, day) === 'crackdown') { if (c.jr) crack++; continue; }
    if (!c.jr) { skip++; continue; }
    ids.add(c.jr.id);
    const a = new DaySim(c, { view: CAMERA_VIEW }), b = new DaySim(c, { view: CAMERA_VIEW });
    if (!a.jr) { skip++; continue; }
    if (JSON.stringify(a.jr) !== JSON.stringify(b.jr)) nondet++;
    if ((a.craft?.placement.mats ?? []).some((m) => Math.max(Math.abs(m.x - a.jr!.x), Math.abs(m.y - a.jr!.y)) < 2)) near++;
    for (const seed of [c.seed, `${c.seed}|s2`]) {
      n++;
      if (play(OFF, day, seed).log === play(JR, day, seed).log) same++;
    }
  }
  check('P1 켬 = 끔 결과·이벤트 열 동일(3~64일 × 시드 2, ★·판정 불변)', same === n, `${same}/${n}`);
  check('P1 대상 날 칸 없음(journalSkip) 0', skip === 0, String(skip));
  check('P1 재료 2칸 안 0', near === 0, String(near));
  check('P1 같은 일차 같은 칸·좌표', nondet === 0, String(nondet));
  check('P1 마감 챙기는 날 일지 없음', crack === 0, String(crack));
  check('P1 32칸 모두 1번 이상', ids.size === 32, String(ids.size));
  // T-420(BUG-100·101): 주섬주섬 시도 번호 k 0~11 × 대상 날 — 같은 날 같은 좌표, 그 k 재료 2칸 안 0, 금지 칸 0,
  // 우회(독립 계산: 자리↔각 미션 시작 칸·자리↔게이트 경로마다 d(s,t)+d(t,e)−d(s,e) 최소) 2~4칸 ≥ 95%
  let kn = 0, moved = 0, kNear = 0, kForbid = 0, detOk = 0;
  for (let day = 3; day <= 64; day++) {
    const c = buildDayContent(JR, day);
    if (!c.jr) continue;
    let pos0 = '';
    for (let k = 0; k < 12; k++) {
      const sim = new DaySim(c, { view: CAMERA_VIEW, craftK: k }), J = sim.jr;
      if (!J) continue;
      kn++;
      const pos = `${J.x},${J.y}`;
      if (k === 0) pos0 = pos; else if (pos !== pos0) moved++;
      if ((sim.craft?.placement.mats ?? []).some((m) => Math.max(Math.abs(m.x - J.x), Math.abs(m.y - J.y)) < 2)) kNear++;
      const me = sim as unknown as { craftInput(d: unknown): { forbidTiles: Uint8Array; blocked: (x: number, y: number) => boolean }; missionStartTile(m: unknown): { x: number; y: number } };
      const inp = me.craftInput(c.jr.def), W = sim.floor.map.width;
      if (inp.forbidTiles[J.y * W + J.x] === 1 || inp.blocked(J.x, J.y)) kForbid++;
      if (k > 0) { detOk += detCache; continue; }
      const seat = c.playerSeat, d = (a: { x: number; y: number }, b: { x: number; y: number }) => { const q = findPath(sim.floor.map, a, b, inp.blocked); return q ? q.length : Infinity; };
      const ends = [...sim.missions.map((m) => me.missionStartTile(m)), c.leave.gate.spot].filter((t) => t && !(t.x === seat.x && t.y === seat.y));
      let det = Infinity;
      for (const e of ends) det = Math.min(det, d(seat, J) + d(J, e) - d(seat, e));
      detCache = det >= 2 && det <= 4 ? 1 : 0;
      detOk += detCache;
    }
  }
  check('P1 같은 날 = 같은 좌표(주섬주섬 시도 k 0~11)', moved === 0 && kn > 0, `바뀜 ${moved} / ${kn}판`);
  check('P1 k 0~11 재료 2칸 안 0', kNear === 0, String(kNear));
  check('P1 k 0~11 금지 칸 0', kForbid === 0, String(kForbid));
  check('P1 우회 2~4칸(자리↔미션·자리↔게이트 기준) ≥ 95%', detOk >= kn * 0.95, `${detOk}/${kn} = ${(detOk / Math.max(1, kn) * 100).toFixed(1)}%`);
}

// ── P2 ──
{
  const days = Array.from({ length: 64 }, (_, i) => i + 1).filter((d) => rumorDay(RU, d));
  check('P2 소문 24일(1~64), 엔드리스 없음', days.length === 24 && !rumorDay(RU, 65), days.join(','));
  let diff = 0;
  for (const d of [3, 9, 45, 64]) if (JSON.stringify(buildDayContent(RU, d)) !== JSON.stringify(buildDayContent(OFF, d))) diff++;
  check('P2 판 콘텐츠 불변(판정 영향 0)', diff === 0, String(diff));
}

// ── P3 ──
{
  const on = Array.from({ length: 64 }, (_, i) => i + 1).filter((d) => buildDayContent(FR, d).fri);
  check('P3 대상 날 = 10·15·20·25', on.join(',') === '10,15,20,25', on.join(','));
  let same = 0;
  for (const d of [6, 9, 11, 26]) if (play(OFF, d).log === play(FR, d).log) same++;
  check('P3 다른 날 결과 불변', same === 4, `${same}/4`);
  // T-420: 불금 비교가 0스텝(봇이 퇴근 단계 전에 들킴 등)이면 PASS가 아님. 기본 시드에서 퇴근 단계·tell까지 못 가면 '|friN' 시드로 바꿔 실제로 비교
  const lead = (s: DaySim) => s.floor.findNpc((x) => x.def.actorId === 'team_lead');
  const pos = (s: DaySim, skipLead: boolean) => s.floor.npcs.filter((x) => !(skipLead && x.def.actorId === 'team_lead')).map((x) => `${x.def.id}:${x.x.toFixed(3)},${x.y.toFixed(3)}:${x.mode}`).join('|') + `#${s.floor.player.x.toFixed(3)},${s.floor.player.y.toFixed(3)},${s.floor.player.mode}`;
  const runP3 = (day: number, seed: string | undefined, wbm = 0.5) => {
    // 끔 판의 인물·플레이어 위치 기록(BUG-088류 비교)
    const offPos: string[] = [];
    play(OFF, day, seed, (s) => { offPos.push(pos(s, true)); }, wbm);
    let split = false, seated = true, sees = 0, talk = 0, tellClock = -1, tellAt = -1, divergeOk = true, compared = 0, leaveSeen = false;
    const r = play(FR, day, seed, (s, i) => {
      const L = lead(s), F = s.fri!;
      if (s.phase === 'leave' && !leaveSeen) { leaveSeen = true; seated = !!L?.def.seated && L.mode !== 'walk'; }
      if (F.st !== 'wait' && F.st !== 'off') {
        if (tellAt < 0) { tellAt = i; tellClock = s.clockMin; }
        if (L && s.floor.npcSees(L)) sees++;
        if (L && (s.floor.talkingNpc === L || L.mode === 'talk')) talk++;
        // 플레이어 위치가 끔과 같은 동안 다른 인물 위치도 같아야 함
        const a = pos(s, true), b = offPos[i];
        if (!split && b && a.split('#')[1] === b.split('#')[1]) { compared++; if (a !== b) divergeOk = false; } else split = true;
      }
    }, wbm);
    return { r, seated, sees, talk, tellClock, tellAt, divergeOk, compared, leaveSeen };
  };
  for (const day of on) {
    const c0 = buildDayContent(FR, day);
    let x = runP3(day, undefined), used = 'base', wbm = 0.5;
    for (let n = 1; n <= 8 && (x.tellAt < 0 || x.compared === 0); n++) { if (n > 4) wbm = 1; used = `${c0.seed}|fri${n}`; x = runP3(day, used, wbm); } // T-440: 5번째부터 업무를 다 하고 나가는 봇(같은 순간에 나가 늘 들키는 날)
    const { r, seated, sees, talk, tellClock, tellAt, divergeOk, compared } = x;
    const F = r.sim.fri!;
    check(`P3 ${day}일 퇴근 시작 때 팀장 착석(4초 전 착석 규칙과 충돌 없음)`, seated && x.leaveSeen, `시드 ${used}`);
    check(`P3 ${day}일 tell 이후 팀장 시선·말걸기 0(의심 0)`, tellAt >= 0 && sees === 0 && talk === 0, `시선 ${sees} 말걸기 ${talk} 상태 ${F.st}`);
    check(`P3 ${day}일 tell은 17:48 이후(D1)`, tellAt >= 0 && tellClock >= r.sim.content.clock.leaveStartMin, `tell 시각 ${tellClock} 단계 ${F.st}`);
    check(`P3 ${day}일 마주침 ≤ 1, 전조 ≥ 0.4초`, (r.sim.stats.friMeet ?? 0) <= 1 && (r.sim.content.fri!['tell']['sec'] as number) >= 0.4, `friMeet ${r.sim.stats.friMeet} skip ${F.skip}`);
    check(`P3 ${day}일 다른 인물 위치 = 끔(플레이어가 같은 동안, 0스텝 = 실패)`, divergeOk && compared > 0, `비교 ${compared}스텝`);
    // T-420(BUG-097): tell 뒤 의심이 문턱에 닿으면 추궁자는 불금 팀장이 아님(다른 인물이 묻거나 추궁 없이 적발). 기록 actor = 묻는 인물
    {
      const sim = new DaySim(c0, { view: CAMERA_VIEW, excuseAuto: 'wrong' }, used === 'base' ? c0.seed : used), bot = new TapBot(sim, { workBeforeMission: wbm });
      let forced = false, ask: { npc: string | null; actor: string } | null = null;
      for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
        bot.beforeStep();
        if (!forced && sim.fri && (sim.fri.st === 'sneak' || sim.fri.st === 'elev' || sim.fri.st === 'meet')) { forced = true; sim.floor.suspicion.value = sim.content.floor.rules.suspicion.max; }
        sim.step();
        for (const e of sim.drainEvents()) if (forced && !ask && e.type === 'excuse' && e.stage === 'ask') ask = { npc: e.npc, actor: e.actor };
        sim.drainFloorEvents(); bot.afterStep(i);
      }
      const L = sim.fri?.n, askNpc = ask ? sim.floor.npcs.find((n) => n.def.id === ask!.npc) : undefined;
      const okAsk = !ask || (ask.npc !== L?.def.id && (!askNpc || askNpc.def.actorId === undefined || askNpc.def.actorId === ask.actor));
      const by = sim.result?.caughtBy ?? null;
      check(`P3 ${day}일 불금 팀장은 추궁 안 함·기록 = 묻는 인물(BUG-097)`, forced && okAsk && !(by === 'team_lead' && ask?.npc === L?.def.id), `강제 ${forced} 질문 ${ask ? `${ask.npc}/${ask.actor}` : '없음'} 결과 ${sim.result?.outcome}/${by}`);
    }
  }
  // D1: 퇴근 단계가 17:48 전에 시작돼도(슬쩍 퇴근 16:30 등) 불금은 leaveStartMin 전에 시작하지 않음 — 기준 시각을 뒤로 민 판으로 확인
  {
    const c0 = buildDayContent(FR, 10), late = c0.clock.leaveStartMin + 6, c = { ...c0, clock: { ...c0.clock, leaveStartMin: late } };
    const sim = new DaySim(c, { view: CAMERA_VIEW }), bot = new TapBot(sim, { workBeforeMission: 0.5 });
    let early = 0, told = -1;
    for (let i = 0; i < 60 * 260 && sim.phase !== 'ended'; i++) {
      bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(i);
      if (sim.fri!.st !== 'wait' && told < 0) { told = sim.clockMin; if (told < late) early++; }
    }
    check('P3 D1 기준 시각 전 불금 시작 0', early === 0, `기준 ${late} tell ${told}`);
  }
}

// ── P4 ──
{
  const pick = (d: number) => { const m = scenarioModeOf(CH, d); const c = buildDayContent(CH, d); return chalFor(CH, d, m, m === 'crackdown' ? { missions: [] } : c); };
  let none = 0, nondet = 0, bad = 0;
  const first: string[] = [];
  for (let d = 1; d <= 64; d++) {
    const a = pick(d), b = pick(d);
    if (!a) { none++; continue; }
    if (JSON.stringify(a) !== JSON.stringify(b)) nondet++;
    const c = buildDayContent(CH, d), t = ((CH['fun'] as Record<string, Record<string, unknown>>)['challenge']!['templates'] as { id: string; requires?: { mission?: string; minMissions?: number } }[]).find((x) => x.id === a.id)!;
    if (scenarioModeOf(CH, d) !== 'crackdown' && ((t.requires?.mission && !c.missions.some((m) => m.id === t.requires!.mission)) || c.missions.length < (t.requires?.minMissions ?? 0))) bad++;
    if (d <= 15) first.push(a.id);
  }
  check('P4 1~64일 모두 도전 1개', none === 0, String(none));
  check('P4 결정적(확률 없음, 두 번 계산 같음)', nondet === 0, String(nondet));
  check('P4 requires 위반 0', bad === 0, String(bad));
  const want = 'coffee,no_talk,snack,back2,poker4,poker4,combo3,combo3,all3,safe1,coffee,no_talk,back2,back2,poker4';
  check('P4 1~15일 = 기획 표', first.join(',') === want, first.join(','));
  check('P4 판 콘텐츠 불변', JSON.stringify(buildDayContent(CH, 12)) === JSON.stringify(buildDayContent(OFF, 12)));
}

console.log(failures === 0 ? '\n[smoke-funx] 전부 통과' : `\n[smoke-funx] 실패 ${failures}건`);
if (failures) process.exit(1);
