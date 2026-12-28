/// <reference types="node" />
/**
 * T-438(REQ-055) 지도 프롤로그 스모크. `npm run smoke:prologue`(smoke 끝에서도 돎)
 * ① 1~64일(보통 날) × 재료 배치 k 전부(다시 하기 포함): 보여 준 위치 = 판이 실제로 쓰는 위치
 *    - 할 일: 판을 돌려 열린 뒤 칩을 톡했을 때 실제로 걸어가는 목적지와 비교 · 재료: 근무가 시작된 뒤 바닥에 있는 목록과 비교
 *    - 출구·내 자리·팀장 자리: 층에 놓인 사람과 게이트 규칙 값과 비교
 * ② 배치: 1칸 3~6px, 아이콘끼리 안 겹침, 화면 안, 자물쇠 = 5초 뒤에 열리는 할 일
 * ③ 길이: 천천히 ≤ 4.4 · 보통 ≤ 2.8 · 다시 하기 ≤ 1.0 · 마감 날 ≤ 2.0초, 팀장 순회·선물·본부장·대표님 표시 없음, 문구 폭
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_VIEW, LOGICAL_WIDTH } from '../src/config/display';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { crackdownMarks, exitPath, prologueBeats, prologueLayout, prologueMarks, prologueOf, prologuePages, prologuePlay, type ProLayout } from '../src/content/prologue';
import { buildCrackdown, scenarioModeOf } from '../src/content/scenarioRules';
import { DaySim } from '../src/core';
import { CrackdownSim } from '../src/core/scenario/crackdown';
import { textMeasurer } from './lib/headlessText';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) { try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); } }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
const T = tables as Tables;
let failures = 0;
function check(name: string, bad: readonly string[], detail = ''): void { const ok = bad.length === 0; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  — ${detail}` : '') : `  — ${bad.length}건 ${bad.slice(0, 8).join(' | ')}`}`); if (!ok) failures++; }

const def = prologueOf(T);
if (!def) { console.log('FAIL  rules.prologue 꺼짐'); process.exit(1); }
const at = (t: { x: number; y: number }) => `${t.x},${t.y}`;
const wrong: string[] = [], lay: string[] = [], len: string[] = [], lock: string[] = [], leak: string[] = [], path: string[] = [];
let runs = 0, moved = 0, still = 0, mats = 0, kMin = 9, kMax = 0, colMax = 0;
const secs: Record<string, [number, number]> = {};

function layoutCheck(tag: string, l: ProLayout, map: { width: number; height: number }): void {
  const [x0, y0, x1, y1] = def!.map.box;
  kMin = Math.min(kMin, l.k); kMax = Math.max(kMax, l.k);
  if (l.k < 3 || l.k > 6) lay.push(`${tag} 1칸 ${l.k}px`);
  if (l.overflow) lay.push(`${tag} 기둥 넘침`);
  if (l.x0 < x0 || l.y0 < y0 || l.x0 + map.width * l.k > x1 || l.y0 + map.height * l.k > y1) lay.push(`${tag} 지도 영역 밖`);
  for (const side of [0, 1]) colMax = Math.max(colMax, l.spots.filter((s) => s.side === side).length);
  l.spots.forEach((a, i) => {
    if (a.x - 6 < 0 || a.x + 6 > LOGICAL_WIDTH || a.y - 6 < y0 || a.y + 6 > y1) lay.push(`${tag} ${a.mark.id} 화면 밖`);
    if (a.side === 0 ? a.x + 6 > l.x0 - 1 : a.x - 6 < l.x0 + map.width * l.k + 1) lay.push(`${tag} ${a.mark.id} 지도와 겹침`);
    for (const b of l.spots.slice(i + 1)) if (Math.abs(a.x - b.x) < 12 && Math.abs(a.y - b.y) < 12) lay.push(`${tag} ${a.mark.id}·${b.mark.id} 겹침`);
  });
}
const LIMIT = { slow: 4.4, normal: 2.8, retry: 1.0, crackdown: 2.0 } as const;

for (let day = 1; day <= 64; day++) {
  const c = { ...buildDayContent(T, day), introSec: def.introAfterSec };
  if (scenarioModeOf(T, day) === 'crackdown') {
    const cc = buildCrackdown(T, c, []);
    if (!cc) { wrong.push(`${day}일 마감 날 내용 없음`); continue; }
    const marks = crackdownMarks(c, cc.members.map((m) => m.seat), 'player_m');
    runs++;
    if (marks.filter((m) => m.kind === 'team').map((m) => at(m.tile)).join() !== cc.members.map((m) => at(m.seat)).join()) wrong.push(`${day}일 팀원 자리`);
    if (at(marks[0]!.tile) !== `${Math.floor(cc.playerStart.x)},${Math.floor(cc.playerStart.y)}` && at(marks[0]!.tile) !== at(c.playerSeat)) wrong.push(`${day}일 내 자리`);
    const cmap = new CrackdownSim(cc, { view: CAMERA_VIEW }, cc.seed).map;
    layoutCheck(`${day}일`, prologueLayout(def, cmap, marks, [def.map.box[0], def.map.box[1] + 10, def.map.box[2], def.map.box[3]]), cmap);
    const s = prologueBeats(def, 'crackdown', marks).sec;
    if (s > LIMIT.crackdown + 1e-6) len.push(`${day}일 마감 ${s}`);
    continue;
  }
  const N = c.craft && c.craft.mode !== 'tut' ? c.craft.cycle : 1;
  for (let k = 0; k < N; k++) {
    const tag = `${day}일 k${k}`, sim = new DaySim(c, { view: CAMERA_VIEW, ...(c.craft ? { craftK: k } : {}) });
    const marks = prologueMarks(sim, def, 'player_m');
    runs++;
    layoutCheck(tag, prologueLayout(def, sim.floor.map, marks), sim.floor.map);
    if (k === 0) for (const p of [prologuePlay(def, day, { retry: false, cut: false }), 'normal', 'retry'] as const) {
      const s = prologueBeats(def, p, marks).sec, r = (secs[p] ??= [9, 0]);
      r[0] = Math.min(r[0], s); r[1] = Math.max(r[1], s);
      if (s > LIMIT[p] + 1e-6) len.push(`${day}일 ${p} ${s}초`);
    }
    if (exitPath(sim, c.playerSeat, c.leave.gate.spot).length === 0) path.push(tag);
    for (const m of marks) {
      if (!['me', 'lead', 'exit', 'need', 'extra', 'mat', 'unknown'].includes(m.kind)) leak.push(`${tag} ${m.kind}`);
      const d = c.missions.find((x) => x.id === m.id);
      if (d && m.lock !== d.unlockAtSec > def.map.lockBadgeFromSec) lock.push(`${tag} ${m.id}`);
      if (d?.zoneEntry && (m.icon[0] !== 'icon_unknown' || at(m.tile) === at(d.spot))) leak.push(`${tag} ${d.id} 숨긴 장소 노출`);
    }
    if (marks.filter((m) => m.kind === 'need').length !== Math.min(c.missionsRequired, c.missions.length)) wrong.push(`${tag} 필수 수`);
    // 팀장 자리 = 층에 앉아 있는 팀장이 시작할 때 있는 칸
    const lead = marks.find((m) => m.kind === 'lead'), tl = sim.floor.findNpc((n) => n.def.actorId === 'team_lead' && n.def.seated === true);
    if (lead && tl && at(lead.tile) !== at({ x: Math.floor(tl.x), y: Math.floor(tl.y) })) wrong.push(`${tag} 팀장 자리 ${at(lead.tile)}≠${Math.floor(tl.x)},${Math.floor(tl.y)}`);
    if (at(marks.find((m) => m.kind === 'me')!.tile) !== at(sim.floor.player.tile)) wrong.push(`${tag} 내 자리`);
    // 판을 돌려서 실제 값과 비교: 근무 시작 직후 재료, 다 열린 뒤 칩 톡 목적지
    while (sim.phase === 'intro') sim.step();
    const shown = marks.filter((m) => m.kind === 'mat').map((m) => `${m.id}@${at(m.tile)}`).sort().join(), real = (sim.craft?.floorMats ?? []).map((m) => `${m.id}@${at(m)}`).sort().join();
    if (shown !== real) wrong.push(`${tag} 재료 ${shown} ≠ ${real}`);
    mats += marks.filter((m) => m.kind === 'mat').length;
    if (k !== 0) continue; // 할 일 위치는 k와 무관(같은 날 같은 층)
    for (const m of sim.missions) {
      const mk = marks.find((x) => x.id === m.def.id && (x.kind === 'need' || x.kind === 'extra'))!;
      let guard = 0;
      while ((m.state !== 'open' || m.blocked) && sim.phase === 'day' && guard++ < 60 * 60) { sim.step(); sim.drainEvents(); sim.drainFloorEvents(); }
      if (mk.atSeat) { if (m.def.awayFromDesk && m.def.startsAt !== 'chip_tap_at_seat' && m.def.mechanic !== 'remote_start_fetch') wrong.push(`${tag} ${m.def.id} 자리 할 일이 아님`); still++; continue; }
      const f = sim.floor as unknown as { destination: { x: number; y: number } | null };
      const ok = m.state === 'open' && !m.blocked && sim.tapChip(m.def.id) && f.destination;
      const dest = ok ? f.destination! : sim.missionTarget(m);
      if (ok) moved++; else still++;
      if (at(dest) !== at(mk.tile)) wrong.push(`${tag} ${m.def.id} 보여 준 ${at(mk.tile)} ≠ 실제 ${at(dest)}`);
      if (mk.tile2 && at(mk.tile2) !== at(m.def.spot)) wrong.push(`${tag} ${m.def.id} 두 번째 칸`);
    }
  }
}
check(`보여 준 위치 = 실제 위치(1~64일, ${runs}판, 다시 하기 배치 포함)`, wrong, `칩 톡 목적지 ${moved}건, 자리·대기 할 일 ${still}건, 재료 ${mats}개`);
check('배치: 아이콘 안 겹침·화면 안·1칸 3~6px', lay, `1칸 ${kMin}~${kMax}px, 한쪽 기둥 최대 ${colMax}개`);
check('자물쇠 = 5초 뒤에 열리는 할 일', lock);
check('팀장 순회·선물·나중에 오는 사람·숨긴 장소 표시 없음', leak);
check('출구까지 점선 길 있음', path);
check('길이 상한(4.4 / 2.8 / 1.0 / 2.0초)', len, Object.entries(secs).map(([k, v]) => `${k} ${v[0]}~${v[1]}초`).join(' · '));
const S = (T['strings.ko'] as { strings: Record<string, string> }).strings, body = textMeasurer(ROOT, 'mt-pixel-12'), label = textMeasurer(ROOT, 'mt-pixel-10');
const wide = Object.keys(S).filter((k) => k.startsWith('prol.')).filter((k) => (/recall/.test(k) ? label : body)(S[k]!.replace('{n}', '64').replace('{weekday}', '화요일') + (k === 'prol.title' ? ' · 64/64' : ''), 0).w > LOGICAL_WIDTH - 12);
// T-444: 톡으로만 넘어가는 쪽 — 닫힘 직전까지 빠짐없이 덮고 3쪽 이하(팀장 버릇 소개가 있는 날은 4쪽, D-295)
const pg: string[] = [];
for (let day = 1; day <= 64; day++) for (const p of ['slow', 'normal', 'retry', 'crackdown'] as const) {
  const c = buildDayContent(T, day), { beats } = prologueBeats(def, p, prologueMarks(new DaySim(c, { view: CAMERA_VIEW }), def, 'player_m')), pages = prologuePages(beats), most = beats.some((b) => b.step === 'habit') ? 4 : 3;
  const mp = prologuePages(beats, true); if (!mp.length || mp.length > 2 || mp[mp.length - 1] !== beats.length - 2) pg.push(`${day}일 ${p} 짧은 안내 ${mp.join()}`);
  if (!pages.length || pages.length > most || pages[pages.length - 1] !== beats.length - 2 || beats[beats.length - 1]!.step !== 'close') pg.push(`${day}일 ${p} ${pages.join()}`);
}
check('쪽마다 톡을 기다림(1~3쪽·버릇 날 4쪽, 마지막 쪽 다음이 닫힘)', pg);
for (const k of ['call', 'grudge', 'cup', 'quiet']) for (const w of ['senior', 'team_lead']) if (body(S[`habit.${k}`]!.replace('{who}', S[`habit.who.${w}`]!), 0).w > LOGICAL_WIDTH - 12) wide.push(`habit.${k}/${w}`);
check('문구가 한 줄에 들어감', wide);
if (failures) { console.error(`실패 ${failures}건`); process.exit(1); }
console.log('프롤로그 스모크 통과');
