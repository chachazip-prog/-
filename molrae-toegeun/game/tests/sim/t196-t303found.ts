/// <reference types="node" />
/** T-303: ④ 들킴 경로 검증(표 전부 끔 + hide만 켬). 위장 봇이 숨은 뒤 경고를 무시하고 계속 숨어 있는 변형(진입 후 hideBot 끔, 나오면 다시 켬). 인자: 시드 수 */
import { BOTS, Bot, VIEW, loadTables } from '../lib/t303';
import { DaySim } from '../../src/core';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const TD = loadTables('data') as any; const T: any = { ...TD, tension: Object.fromEntries(Object.entries(TD['tension']).map(([k, v]: [string, any]) => [k, v && typeof v === 'object' && 'enabled' in v ? { ...v, enabled: false } : v])) }; T['tension'].enabled = false; const nS = Number(process.argv[2] ?? 10);
const res: Record<string, number> = {}; const sus: [number, number][] = []; const tot = { ft: 0, rft: 0, c3: 0 }; let rise = 0, off = 0, tv = 0, ev = 0, n = 0, caughtAfterFound = 0, marked = 0, pv = 0;
for (let d = 6; d <= 30; d++) for (let i = 0; i < nS; i++) {
  const seed = `qa168-${d}-${i}`;
  const c = buildDayContent(T, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', localTension: ['hide'] });
  const sim = new DaySim(c, { view: VIEW, hideBot: 'disguise' } as any, seed); const bot = new Bot({ ...BOTS['disguise']!, waitReact: 'stop' }, sim, seed);
  const s = sim as any; const hb = s.hideBot; let foundAt = -1;
  for (let k = 0; k < 260 * 60 && sim.phase !== 'ended'; k++) {
    const f0 = sim.localTensionStats?.hide?.found ?? 0; const r0 = sim.localTensionStats?.hide?.riseWhileHidden ?? 0; const sv0 = sim.floor.suspicion.value; const hs0 = sim.localTension?.hideView?.state ?? null; bot.act(); sim.step();
    if ((sim.localTensionStats?.hide?.riseWhileHidden ?? 0) > r0) { const fl = sim.floor; const evs = (sim as any).events?.slice?.(-6) ?? []; console.log('숨은중상승', d, seed, 't', fl.time.toFixed(2), sv0.toFixed(4), '->', fl.suspicion.value.toFixed(4), 'hide', hs0, '->', sim.localTension?.hideView?.state ?? null, 'chk', sim.localTension?.checkView?.stage ?? '-', 'seeing', fl.npcs.filter((n, j) => fl.seeing[j]).map((n) => n.def.id).join(','), 'phase', sim.phase, (sim as any).leaveStage, 'excuse', !!(sim as any).excuseRun, 'qte', (sim as any).qteActive, 'frozen', (sim as any).frozenAll, 'mode', fl.player.mode); }
    if ((sim.localTensionStats?.hide?.found ?? 0) > f0) foundAt = sim.floor.time;
    if (foundAt >= 0 && sim.floor.time - foundAt < 1.5 && (k % 6 === 0)) { const fl = sim.floor; const cv = sim.localTension?.checkView; if (process.env['QA_TRACE']) console.log('  t', fl.time.toFixed(2), 'sus', fl.suspicion.value.toFixed(3), 'mode', fl.player.mode, 'posture', sim.posture, 'chk', cv?.stage ?? '-', 'seeing', fl.npcs.filter((n, j) => fl.seeing[j]).map((n) => n.def.id + ':' + n.mode).join(','), 'excuse', !!s.excuseRun); }
    const hv = sim.localTension?.hideView?.state ?? null;
    s.hideBot = hv === 'in' || hv === 'enter' ? null : hb;
    const DE = sim.drainEvents() as any[]; if ((sim.localTensionStats?.hide?.riseWhileHidden ?? 0) > r0) console.log('   이벤트', DE.map((e) => e.type + ':' + (e.stage ?? e.id ?? e.reason ?? e.key ?? '')).join(','));
    for (const e of DE) { if (e.type === 'hideCheck' && e.stage === 'peek' && e.result === 'found') foundAt = sim.floor.time; if (e.type === 'marked') marked++; }
    sim.drainFloorEvents();
  }
  const h = sim.localTensionStats?.hide; if (!h) continue; n++;
  for (const x of h.checks) res[x.result ?? 'null'] = (res[x.result ?? 'null'] ?? 0) + 1;
  sus.push(...h.foundSus); rise += h.riseWhileHidden; off += h.offscreenPeekJudged; tv += h.tellViolations; ev += h.escapeViolations;
  if (h.found > 0) console.log('들킴판', d, seed, 'found', h.found, 'checks', JSON.stringify(h.checks.map((x) => [x.at.toFixed(1), x.npc, x.result])), 'foundAt', foundAt.toFixed(2), '결과', sim.result?.outcome, 'caughtBy', sim.result?.caughtBy, 't', sim.floor.time.toFixed(2), 'sus', JSON.stringify(h.foundSus));
  if (h.found > 0 && sim.result?.outcome === 'caught') caughtAfterFound++;
  tot.ft += (h as any).foundTalks ?? 0; tot.rft += (h as any).riseDuringFoundTalk ?? 0; if (foundAt >= 0 && sim.result?.outcome === 'caught' && sim.floor.time - foundAt <= 3) tot.c3++;
  for (const [a, b] of h.foundSus) if (b > Math.max(a, 0.9 * sim.floor.rules.suspicion.max) + 1e-9) pv++;
}
console.log(JSON.stringify({ 판: n, 확인결과: res, 들킴: sus.length, 들킴전후: sus.slice(0, 8).map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]), 들킴후최대: Math.max(...sus.map((x) => x[1])), 상한초과: pv, 즉시적발0: sus.every(([, b]) => b < 1), 들킴판중최종적발: caughtAfterFound, 들킴판수: sus.length, 핑계대화: tot.ft, 핑계중상승: tot.rft, 들킴후3초내적발: tot.c3, riseWhileHidden: rise, 화면밖판정: off, 전조위반: tv, 여유위반: ev }));
