/// <reference types="node" />
/**
 * T-168 성별 시설 G-항목 전용 하니스(gender-design.md §6, T-141 미실행분). 패드 봇(t168 위장 봇) 사용.
 *   bash tests/run-t168.sh gender [3~60일 시드=4] [G9 시드=6]
 *  G7  시설 출입 위반: 플레이어가 다른 쪽 시설 칸에 들어감 0, 고정 인물(본부장 들름 제외)·인사팀·경비가 시설 칸에 있음 0
 *  G8  화면 노출 시간 가중 여성 비율(플레이어 남/여 각각, 0.45~0.55)
 *  G9  1판 길이 genderFacilities on vs off(같은 시드, 평균 차 ≤ 1.5초)
 *  G11 시설 안 본부장: 판정 콘 꺼짐(suppressed → 콘 그래픽 없음) 틱 비율 100%, 마주침(seen) 때 머리 위 '!'(cue) 100%
 *  G12 말걸기 문 취소 뒤 그 NPC가 내 시설 문에 더 가까워진 경우 0(발생 수 함께)
 *  G14 동기(buddy) 변형 same/other 7일 창 차 ≤ 1일(19~200일)
 *  G16 같은 성별 날 '화장실 체류 봇': 전조 뒤 칸으로 들어가면 마주침 0, 바닥에 그대로면 마주침 100%
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DaySim, PadPilot, type DayContent, type PatrolNpc, type Tile } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { BOTS, Bot, runDay } from '../lib/t168';
import { contentV3, loadTables, type Pv } from '../lib/t141content';

const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t168';
const nS = Number(process.argv[2] ?? 4), nG9 = Number(process.argv[3] ?? 6);
const H = 1 / 60;
const res: Record<string, unknown> = {};
const key = (t: Tile) => `${t.x},${t.y}`;

function skinOf(c: DayContent, n: PatrolNpc): string {
  const s = c.skins as unknown as { byActor: Record<string, string>; byPatrol: Record<string, string>; background: Record<string, string>; buddy?: string } | undefined;
  if (!s) return '';
  const a = n.def.actorId ?? '';
  if (a.startsWith('background:')) return s.background[a.slice(11)] ?? '';
  if (a === 'buddy') return s.buddy ?? '';
  return (n.def.patrolId && s.byPatrol[n.def.patrolId]) || s.byActor[a] || '';
}
const genderOf = (k: string): 'm' | 'f' | null => { const m = k.match(/_(m|f)(?:\/|$)/); return m ? (m[1] as 'm' | 'f') : null; };

// ── G7·G8·G11·G12: 위장 봇 3~60일 × 시드 × 플레이어 남/여 ──
const g7 = { playerOther: 0, fixedInside: 0, hrGuardInside: 0, samples: [] as string[], ticks: 0 };
const g8: Record<Pv, { f: number; m: number; unk: number }> = { m: { f: 0, m: 0, unk: 0 }, f: { f: 0, m: 0, unk: 0 } };
const g11 = { insideTicks: 0, insideConeOn: 0, seen: 0, seenCue: 0 };
const g12 = { cancels: 0, closer: 0, samples: [] as string[] };
for (let day = 3; day <= 60; day++) {
  for (const pv of ['m', 'f'] as Pv[]) {
    const c = contentV3(T, day, pv);
    const F = c.facility;
    const other = new Set<string>(), mine = new Set<string>();
    if (F) {
      for (const sd of [F.restroom.other, F.locker?.other]) if (sd) for (const t of sd.tiles) other.add(key(t));
      for (const sd of [F.restroom.mine, F.locker?.mine]) if (sd) for (const t of sd.tiles) mine.add(key(t));
    }
    for (let s = 0; s < nS; s++) {
      const seed = `qa168g-${day}-${s}`;
      const sim = new DaySim(c, { view: CAMERA_VIEW }, seed);
      const bot = new Bot({ ...BOTS['disguise']!, preferFacility: true } as typeof BOTS['disguise'], sim, seed);
      const pend = new Map<string, { npc: PatrolNpc; d0: number }>();
      for (let i = 0; i < Math.round(200 / H) && sim.phase !== 'ended'; i++) {
        bot.act(); sim.step();
        const f = sim.floor;
        g7.ticks++;
        const pt = key(f.player.tile);
        if (other.has(pt)) { g7.playerOther++; if (g7.samples.length < 5) g7.samples.push(`${day}일 ${pv} ${seed} 플레이어 다른 쪽 ${pt}`); }
        for (const n of f.npcs) {
          const a = n.def.actorId ?? '';
          const nk = key({ x: Math.floor(n.x), y: Math.floor(n.y) });
          if (!(other.has(nk) || mine.has(nk))) continue;
          if (a === 'director') continue; // 본부장 들름(C2·C3)은 규칙상 허용
          if (a === 'hr' || a === 'guard') { g7.hrGuardInside++; if (g7.samples.length < 8) g7.samples.push(`${day}일 ${pv} ${a} 시설 칸 ${nk}`); }
          else if (!a.startsWith('background:') && a !== 'buddy') { g7.fixedInside++; if (g7.samples.length < 8) g7.samples.push(`${day}일 ${pv} ${a} 시설 칸 ${nk} mode=${n.mode}`); }
        }
        // G8: 화면 안 인물(플레이어 제외) 성별 × 틱
        for (const n of f.npcs) { if (!f.isOnScreen(n)) continue; const g = genderOf(skinOf(c, n)); if (g) g8[pv][g]++; else g8[pv].unk++; }
        // G11
        const fv = sim.facilityStopView();
        if (fv && fv.stage === 'inside') { g11.insideTicks++; if (fv.npc.coneActive && !fv.npc.suppressed) g11.insideConeOn++; }
        for (const e of sim.drainEvents()) if (e.type === 'facility' && e.stage === 'seen') { g11.seen++; if (sim.facilityStopView()?.cue) g11.seenCue++; }
        for (const e of sim.drainFloorEvents()) if (e.type === 'talkCancel' && e.reason === 'door' && F) {
          const n = f.npcs.find((x) => x.def.id === e.npc);
          if (n) { const dr = F.restroom.mine.door; pend.set(`${e.npc}@${e.t}`, { npc: n, d0: Math.hypot(n.x - dr.x - 0.5, n.y - dr.y - 0.5) }); g12.cancels++; }
        }
        // G12: 취소 뒤 1.5초 동안 문에 더 가까워졌나
        for (const [k, v] of pend) {
          const t0 = Number(k.split('@')[1]);
          const dr = F!.restroom.mine.door;
          const d = Math.hypot(v.npc.x - dr.x - 0.5, v.npc.y - dr.y - 0.5);
          if (d < v.d0 - 0.05) { g12.closer++; if (g12.samples.length < 5) g12.samples.push(`${day}일 ${seed} ${v.npc.def.actorId} ${v.d0.toFixed(2)}→${d.toFixed(2)}`); pend.delete(k); }
          else if (f.time - t0 > 1.5) pend.delete(k);
        }
      }
    }
  }
}
res['G7'] = g7; res['G8'] = g8; res['G11'] = g11; res['G12'] = g12;
const ratio = (x: { f: number; m: number }) => x.f / Math.max(1, x.f + x.m);
console.log(`G7 시설 출입: 플레이어 다른 쪽 ${g7.playerOther}틱, 고정 인물 시설 칸 ${g7.fixedInside}틱, 인사팀·경비 ${g7.hrGuardInside}틱 (검사 ${g7.ticks}틱) ${g7.samples.join(' | ')}`);
console.log(`G8 화면 노출 가중 여성 비율: 플레이어 남 ${ratio(g8.m).toFixed(3)} / 여 ${ratio(g8.f).toFixed(3)} (성별 모름 틱 ${g8.m.unk}/${g8.f.unk})`);
console.log(`G11 시설 안 콘: inside 틱 ${g11.insideTicks}, 콘 켜짐 ${g11.insideConeOn} · 마주침 ${g11.seen}, '!' 표시 ${g11.seenCue}`);
console.log(`G12 문 취소 ${g12.cancels}건, 취소 뒤 문에 더 가까워짐 ${g12.closer} ${g12.samples.join(' | ')}`);

// ── G9: 성별 시설 on vs off 판 길이(위장 봇, 같은 시드) ──
{
  const on: number[] = [], off: number[] = [];
  for (let day = 3; day <= 60; day++) {
    const cOn = contentV3(T, day, 'm');
    const cOff = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: false, playerVariant: 'm', tours: 'auto' });
    for (let s = 0; s < nG9; s++) {
      const seed = `qa168g9-${day}-${s}`;
      on.push(runDay(cOn, BOTS['disguise']!, seed, { maxSec: 260 }).timeSec);
      off.push(runDay(cOff, BOTS['disguise']!, seed, { maxSec: 260 }).timeSec);
    }
  }
  const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
  res['G9'] = { on: avg(on), off: avg(off), n: on.length };
  console.log(`G9 판 길이: 켬 ${avg(on).toFixed(2)}초 / 끔 ${avg(off).toFixed(2)}초 (차 ${(avg(on) - avg(off)).toFixed(2)}초, n=${on.length}×2)`);
}

// ── G14: 동기 변형 same/other 7일 창(19~200일, 플레이어 남·여) ──
{
  for (const pv of ['m', 'f'] as Pv[]) {
    const rel: { day: number; r: 'same' | 'other' }[] = [];
    for (let d = 19; d <= 200; d++) {
      const c = contentV3(T, d, pv);
      const b = (c.skins as unknown as { buddy?: string } | undefined)?.buddy;
      const g = b ? genderOf(b) : null;
      if (g) rel.push({ day: d, r: g === pv ? 'same' : 'other' });
    }
    let mx = 0;
    for (let d = 19; d <= 194; d++) { const w = rel.filter((x) => x.day >= d && x.day < d + 7); const a = w.filter((x) => x.r === 'same').length, o = w.filter((x) => x.r === 'other').length; mx = Math.max(mx, Math.abs(a - o)); }
    res[`G14_${pv}`] = { days: rel.length, same: rel.filter((x) => x.r === 'same').length, maxWindowDiff: mx };
    console.log(`G14 동기 변형(플레이어 ${pv}): ${rel.length}일 same ${rel.filter((x) => x.r === 'same').length} other ${rel.filter((x) => x.r === 'other').length}, 7일 창 최대 차 ${mx}`);
  }
}

// ── G16: 같은 성별 날 화장실 체류 봇 ──
{
  const out = { stayDays: 0, staySeen: 0, stallDays: 0, stallSeen: 0, skipped: [] as string[] };
  for (let day = 16; day <= 200; day++) {
    const c = contentV3(T, day, 'm');
    const st = c.facility?.stop;
    if (!st || st.relation !== 'same') continue;
    for (const mode of ['stay', 'stall'] as const) {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, 'qa168-g16');
      const pp = new PadPilot(sim);
      const tgt = st.target;
      // 세면대 쪽 바닥 칸(칸·문 제외, 세면대 있으면 세면대 옆)
      const floorT = tgt.tiles.filter((t) => !(t.x === tgt.stall.x && t.y === tgt.stall.y) && !(t.x === tgt.door.x && t.y === tgt.door.y));
      const sink = tgt.sink ?? floorT[0];
      const stay = floorT.sort((a, b) => Math.hypot(a.x - (sink?.x ?? 0), a.y - (sink?.y ?? 0)) - Math.hypot(b.x - (sink?.x ?? 0), b.y - (sink?.y ?? 0)))[0];
      if (!stay) { out.skipped.push(`${day}일 바닥 칸 없음`); break; }
      let told = -1, seen = false, entered = false, reached = false;
      for (let i = 0; i < Math.round(160 / H) && sim.phase !== 'ended'; i++) {
        if (sim.qteActive && sim.qte!.phase === 'window') sim.tapAction(0.1);
        if (sim.phase === 'day' && sim.dayTime > 1) {
          if (told < 0) { pp.goTo(stay); }
          else if (mode === 'stall' && sim.time - told > 0.3) pp.goTo(tgt.stall);
          pp.drive();
        }
        sim.step();
        if (pp.arrived && pp.goal && pp.goal.x === stay.x && pp.goal.y === stay.y) reached = true;
        for (const e of sim.drainEvents()) {
          if (e.type === 'facility' && e.stage === 'tell') told = sim.time;
          if (e.type === 'facility' && e.stage === 'enter') entered = true;
          if (e.type === 'facility' && e.stage === 'seen') seen = true;
          if (e.type === 'facility' && e.stage === 'exit') i = Infinity;
        }
        sim.drainFloorEvents();
        if (sim.activity) { /* 화장실 칸 자동 시작: 그대로 */ }
      }
      if (!entered || !reached) { out.skipped.push(`${day}일 ${mode}: 들름 ${entered} 위치 ${reached}`); continue; }
      if (mode === 'stay') { out.stayDays++; if (seen) out.staySeen++; } else { out.stallDays++; if (seen) out.stallSeen++; }
    }
  }
  res['G16'] = out;
  console.log(`G16 체류 봇: 바닥에 그대로 ${out.staySeen}/${out.stayDays} 마주침(기대 100%), 칸으로 들어감 ${out.stallSeen}/${out.stallDays} 마주침(기대 0) · 제외 ${out.skipped.length} ${out.skipped.slice(0, 6).join(', ')}`);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/gender.json`, JSON.stringify(res, null, 1));
