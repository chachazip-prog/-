/// <reference types="node" />
/**
 * T-408(BUG-089) 진단: t403-lt와 같은 설정(안 줍는 봇 3종)으로 결과·적발자·퇴근 단계 시각을 판마다 JSON 한 줄.
 * game/에서: npx esbuild tests/sim/t408-diag.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t408-diag.mjs
 *   node tests/.out/t408-diag.mjs 60,62,20,55 30 > out.jsonl
 */
import { BOTS, loadTables, runDay } from '../lib/t383';
import { DaySim } from '../../src/core/day';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
const days = process.argv[2]!.split(',').map(Number), nS = Number(process.argv[3] ?? 30);
const TD = loadTables('data');
const ALL: Record<string, object> = {
  novice: { ...BOTS['novice']!, waitReact: 'stop' },
  casual: { ...BOTS['disguise']!, waitReact: 'stop' },
  skilled: { ...BOTS['disguise']!, name: '숙련', waitReact: 'stop', reactMu: 0.28, reactSd: 0.07, missRate: 0.01, timingSd: 0.06, qteMu: 0.3, qteSd: 0.07, qteEarly: 0.01, resumeDelay: 0.1 },
};
// 팀장이 '앉아서 지켜보는'(seated·콘 억제 아님) 시간: 퇴근 단계 처음 10초 동안 / 근무 마지막 10초 동안
type NP = { def: { actorId?: string; seated?: boolean }; suppressed: boolean };
let watchLeave = 0, watchEnd = 0, leaveT = 0;
const P = DaySim.prototype as unknown as { step: (dt: number) => unknown };
const os = P.step;
P.step = function (this: DaySim) {
  const r = os.call(this, 0);
  const s = this as unknown as { phase: string; dayTime: number; content: { dayPhaseSec: number; floor: { rules: { fixedStepSec: number } } }; floor: { npcs: NP[] } };
  const dt = s.content.floor.rules.fixedStepSec;
  const tl = s.floor.npcs.find((n) => n.def.actorId === 'team_lead');
  const w = !!tl && !!tl.def.seated && !tl.suppressed;
  if (s.phase === 'leave') { if (leaveT < 10 && w) watchLeave += dt; leaveT += dt; }
  else if (s.phase === 'day' && s.content.dayPhaseSec - s.dayTime <= 10 && w) watchEnd += dt;
  return r;
};
for (const day of days) for (let i = 0; i < nS; i++) for (const bn of Object.keys(ALL)) {
  watchLeave = 0; watchEnd = 0; leaveT = 0;
  const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const r = runDay(c, ALL[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', craftK: i % 12, craftPolicy: 'ignore' });
  console.log(JSON.stringify({ day, i, bot: bn, outcome: r.outcome, stars: r.stars, caughtBy: r.caughtBy, cause: r.caughtCause, leaveStart: r.leaveStart, leaveSec: r.leaveSec, timeSec: +r.timeSec.toFixed(2), work: +r.work.toFixed(1), peak: +r.peak.toFixed(1), md: r.missionsDone, slack: r.slack, watchEnd: +watchEnd.toFixed(2), watchLeave: +watchLeave.toFixed(2) }));
}
