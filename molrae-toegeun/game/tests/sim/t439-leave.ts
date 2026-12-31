/// <reference types="node" />
/** T-439 퇴근 구간 진단: node leave.mjs <일차,…> <시드 수> <데이터 폴더> — 자리→게이트 칸 수, 단계별 초, 야근 비율 */
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
const [ds, n, dir] = process.argv.slice(2) as [string, string, string];
for (const d of ds.split(',').map(Number)) {
  const c = buildDayContent(loadTables(dir) as Tables, d, [], { playerVariant: 'm' });
  const st: Record<string, number> = {}; let ot = 0, path = 0, startMin = 0, stop = 0; const by: Record<string, number> = {};
  for (let i = 0; i < Number(n); i++) {
    let first = true;
    const r = runDay(c, { ...BOTS['disguise']!, waitReact: 'stop', extraMissionProb: 1, maxMissions: 2, planner: true } as never, `qa439-${d}-${i}`, { maxSec: 400, hideBot: 'disguise', coWalkBot: true, departHold: true, excuseAuto: 'correct', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 }, onStep: (s) => {
      if (s.phase !== 'leave') return;
      if (first) { first = false; path = s.floor.pathTo(c.leave.gate.spot)?.length ?? -1; startMin = s.clockMin; }
      st[s.leaveStage] = (st[s.leaveStage] ?? 0) + 1 / 60;
      if (s.leaveStage === 'walk' && s.floor.player.mode !== 'moving') { stop += 1 / 60; for (const x of s.floor.npcs) { const h = s.floor.threatOfNpc(x); if (h === 'seeing' || h === 'turning') by[x.def.actorId ?? x.def.id] = (by[x.def.actorId ?? x.def.id] ?? 0) + 1 / 60; } if (s.floor.player.mode === 'talked') by['말걸림'] = (by['말걸림'] ?? 0) + 1 / 60; }
    } });
    if (r.outcome === 'overtime') ot++;
  }
  const k = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, +(b / Number(n)).toFixed(1)]).filter(([, b]) => (b as number) >= 0.3));
  console.log(d, '칸', path, '시작', startMin.toFixed(0), '야근', ot, '/', n, k(st), '걷다 멈춘 초', (stop / Number(n)).toFixed(1), k(by), JSON.stringify((c.clock as unknown as object)).slice(0, 200));
}
