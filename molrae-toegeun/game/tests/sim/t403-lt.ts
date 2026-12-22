/// <reference types="node" />
/**
 * T-403 회귀: 숨기 확인 횟수·건너뜀 사유(localTension stats.hide), INT-10 팀장 인사 시작·생략·끝(남은 근무 초) 수집. 안 줍는 봇.
 * game/에서: npx esbuild tests/sim/t403-lt.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t403-lt.mjs
 *   node tests/.out/t403-lt.mjs 9,12,63,20,55,60,62 30 > out.jsonl   (판마다 JSON 한 줄)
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
type Priv = { greetState: string; greetSkipUntilLeave: boolean; dayTime: number; phase: string; content: { dayPhaseSec: number } };
let gl: { k: string; left: number }[] = [];
let prevState = 'idle', prevSkip = false, gStart = 0;
const P = DaySim.prototype as unknown as { step: (dt: number) => unknown };
const os = P.step;
P.step = function (this: DaySim, dt: number) {
  const r = os.call(this, dt);
  const s = this as unknown as Priv;
  const st = s.greetState, sk = s.greetSkipUntilLeave, left = +(s.content.dayPhaseSec - s.dayTime).toFixed(2);
  if (s.phase === 'day' || s.phase === 'leave') {
    if (prevState === 'idle' && st === 'greeting') { gl.push({ k: 'start', left }); gStart = s.dayTime; }
    if (prevState === 'greeting' && st === 'returning') gl.push({ k: `end(${(s.dayTime - gStart).toFixed(1)}s)`, left });
    if (prevState === 'idle' && st === 'idle' && !prevSkip && sk) gl.push({ k: 'skip', left });
  }
  prevState = st; prevSkip = sk;
  return r;
};
for (const day of days) for (let i = 0; i < nS; i++) for (const bn of Object.keys(ALL)) {
  gl = []; prevState = 'idle'; prevSkip = false;
  let hide: { checks?: unknown[]; checkSkip?: Record<string, number> } = {};
  const c = buildDayContent(TD, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto', craft: true });
  const r = runDay(c, ALL[bn] as never, `qa383-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', craftK: i % 12, craftPolicy: 'ignore',
    onSim: (sim) => { hide = ((sim.localTension as unknown as { stats: { hide?: typeof hide } } | null)?.stats.hide) ?? {}; } });
  console.log(JSON.stringify({ day, i, bot: bn, outcome: r.outcome, stars: r.stars, checks: hide.checks?.length ?? 0, skip: hide.checkSkip ?? null, greet: gl, must: c.bossTours?.[0]?.mustBeSeatedBeforeLeaveSec ?? null }));
}
