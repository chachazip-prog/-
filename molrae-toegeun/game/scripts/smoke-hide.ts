/**
 * T-448 '숨어서 가기' 본편 점검: 몰래 퇴근하는 날(1~64일 + 엔드리스 80일까지) 전부를 실제로 조립해 봄.
 * 층 크기·초록 칸·할 일 장소·출구에 닿는지, 순찰 길이 이어지는지, 줍기 재료가 놓이는지, 대표님 순시가 도는지, 할 일이 막히지 않는지(의심 0 고정 봇 1판씩).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDayContent, dayPlan, type Tables } from '../src/content/buildDay';
import { hidePlanOf } from '../src/content/hideDay';
import { scenarioModeOf } from '../src/content/scenarioRules';
import { CAMERA_VIEW } from '../src/config/display';
import { DaySim } from '../src/core';
import { findPath } from '../src/core/pathfinding';
import { TapBot } from '../src/dev/tapBot';

const ROOT = resolve(process.cwd());
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
const T = tables as Tables, bad: string[] = [], seen: Record<string, number> = {};
let days = 0, crack = 0, prev = '';
const no = (d: number, m: string) => bad.push(`${d}일 ${m}`);
for (let day = 1; day <= 80; day++) {
  const warns: string[] = [], c = buildDayContent(T, day, { push: (w: string) => warns.push(w) } as never) as ReturnType<typeof buildDayContent>;
  if (scenarioModeOf(T, day) === 'crackdown') { crack++; if (c.hideRule) no(day, '마감 챙기는 날에 새 규칙이 들어감'); continue; }
  days++;
  if (!c.hideRule) { no(day, '새 규칙이 빠짐'); continue; }
  const ceo = (dayPlan(T, day)['ceo'] ?? 'none') !== 'none', p = hidePlanOf(T, day, ceo)!, sim = new DaySim(c, { view: CAMERA_VIEW }, `h${day}`), map = sim.floor.map, seat = c.playerSeat;
  const reach = (t: { x: number; y: number }) => (t.x === seat.x && t.y === seat.y) || (findPath(map, seat, t)?.length ?? 0) > 0;
  for (const k of ['lobby', 'rooms', 'team', 'pantry'] as const) seen[p.parts[k].s.id] = (seen[p.parts[k].s.id] ?? 0) + 1;
  if (map.height !== 32) no(day, `층 높이 ${map.height}`);
  if (c.missions.length !== p.missions.length || c.missionsRequired !== c.missions.length) no(day, `할 일 ${c.missions.length}/${p.missions.length}개`);
  if (new Set(p.missions).size !== p.missions.length) no(day, '같은 할 일이 두 번');
  if (day > 5 && p.missions.join() === prev) no(day, '어제와 할 일이 같음');
  prev = p.missions.join();
  for (const m of c.missions) if (!reach(m.spot)) no(day, `${m.id} 장소에 못 감`);
  for (const q of c.coverSpots) if (!reach(q)) no(day, `초록 칸 ${q.x},${q.y}에 못 감`);
  if (!reach(c.leave.gate.spot)) no(day, '출구에 못 감');
  for (const n of sim.floor.npcs) for (let i = 1; i < n.def.waypoints.length; i++) { const a = n.def.waypoints[i - 1]!, b = n.def.waypoints[i]!; if ((a.x !== b.x || a.y !== b.y) && !findPath(map, a, b)?.length) no(day, `${n.def.patrolId} 순찰이 끊김 ${a.x},${a.y}→${b.x},${b.y}`); }
  if ((p.twist === 'craft') !== !!c.craft) no(day, `줍기 ${p.twist}/${!!c.craft}`);
  for (const f of sim.craft?.placement.fallbacks ?? []) if (f.got === 'none') no(day, `재료 ${f.id} 못 놓음`);
  if (p.twist === 'craft' && !sim.craft?.placement.mats.length) no(day, '재료 없음');
  for (const w of warns) no(day, `경고 ${w}`);
  const bot = new TapBot(sim, { workBeforeMission: 0.5 }), stage = new Set<string>();
  for (let k = 0; k < 60 * 260 && sim.phase !== 'ended'; k++) {
    bot.beforeStep(); sim.step(); sim.drainFloorEvents(); (sim.floor.suspicion as { value: number }).value = 0;
    for (const e of sim.drainEvents() as { type: string; stage?: string; id?: string; reason?: string }[]) { if (/ceo/i.test(e.type)) stage.add(e.stage ?? e.type); if (e.type === 'interrupt') stage.add(e.id!); if (e.type === 'missionFail') no(day, `${e.id} 실패(${e.reason})`); }
    bot.afterStep(k);
  }
  if (sim.result?.outcome !== 'leave') no(day, `끝까지 했는데 결과 ${sim.result?.outcome}`);
  if (c.ceoVisit && !stage.has('done')) no(day, `대표님 순시 미완 ${[...stage].join('>')}`);
  const want = { gossip: 'INT-04', director: 'INT-10' }[p.twist as 'gossip']; // 팀장 말걸기(talk)는 가까이 스칠 때만이라 안 나올 수 있음
  if (want && !stage.has(want)) no(day, `오늘의 변수 ${want} 안 나옴`);
}
console.log(`${bad.length ? 'FAIL' : 'PASS'}  숨어서 가기 ${days}일(마감 챙기는 날 ${crack}일은 그대로) · 구역 사용 ${Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(' ')}`);
for (const b of bad.slice(0, 60)) console.log('  -', b);
process.exit(bad.length ? 1 : 0);
