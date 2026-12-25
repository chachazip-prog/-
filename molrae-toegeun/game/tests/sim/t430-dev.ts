/// <reference types="node" />
/** T-430: 개발 측정(적발 11 → 16/45)의 원인 분리. 개발용 TapBot 그대로, 반응 시간만 바꿈. + 마감 날 봇(CrackdownBot) 같은 비교.
 *   node dev.mjs <시드 수> <출력 jsonl>
 * 팔: pad0 패드(반응 0, 개발의 이전 값) / padR 패드 + 멈춤 입력을 N(0.38,0.10)초 늦춤 / tap0 탭(반응·손가락·다음 톡 0) / tapR 탭(데이터 bot 값, 개발의 이후 값) */
import { appendFileSync, writeFileSync } from 'node:fs';
import { DaySim } from '../../src/core';
import { createRng } from '../../src/core/rng';
import { normal } from '../../src/core/day/tapPilot';
import { TapBot } from '../../src/dev/tapBot';
import { CrackdownBot } from '../../src/dev/crackdownBot';
import { CrackdownSim } from '../../src/core/scenario/crackdown';
import { buildCrackdown, scenarioModeOf } from '../../src/content/scenarioRules';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { CAMERA_VIEW } from '../../src/config/display';
import { loadTables } from '../lib/t430';
const N = Number(process.argv[2] ?? 5), out = process.argv[3]!;
const mk = (on: boolean, zero: boolean): Tables => { const t = loadTables('data') as Record<string, any>; const r = JSON.parse(JSON.stringify(t['rules'])); r.input.tapMove.enabled = on; if (zero) r.input.tapMove.bot = { reactSec: [0, 0], fingerSec: 0, nextTapSec: [0, 0] }; return { ...t, rules: r } as Tables; };
const ARM = { pad0: { T: mk(false, false), d: false }, padR: { T: mk(false, false), d: true }, tap0: { T: mk(true, true), d: false }, tapR: { T: mk(true, false), d: false } };
/** 패드 입력 지연: 방향이 바뀌는 순간마다 반응 시간 뒤에 적용(손 떼기 포함, moves=false면 손 떼기만) */
function lag(sim: { setPad(d: any): void }, now: () => number, seed: string, all: boolean): () => void {
  const o = sim.setPad.bind(sim), r = createRng(`lag|${seed}`); let want: any = null, cur: any = null, at = 0;
  sim.setPad = (d: any) => { if (d === want) return; want = d; at = d === null || all ? now() + normal(r, [0.38, 0.1]) : now(); };
  return () => { if (want !== cur && now() >= at - 1e-9) { cur = want; o(cur); } };
}
writeFileSync(out, '');
for (let day = 1; day <= 64; day++) for (const [an, A] of Object.entries(ARM)) {
  const c = buildDayContent(A.T, day, [], { playerVariant: 'm' });
  const crack = scenarioModeOf(A.T as never, day) === 'crackdown';
  for (let i = 0; i < N; i++) {
    const seed = `qa430-${day}-${i}`;
    if (crack) {
      const cc = buildCrackdown(A.T, c, [], seed)!; const sim = new CrackdownSim(cc, { view: CAMERA_VIEW });
      const bot = new CrackdownBot(sim, 'active'); const tick = A.d ? lag(sim, () => sim.t, seed, true) : null;
      let inp = 0; { const s = sim as any; for (const n of ['tapWorld', 'pressAction']) { const o = s[n].bind(s); s[n] = (...x: any[]) => { inp++; return o(...x); }; } }
      for (let k = 0; k < 12000 && sim.phase !== 'ended'; k++) { bot.beforeStep(); tick?.(); sim.step(); sim.drainEvents(); }
      const r = sim.result!, f = sim.fairness;
      appendFileSync(out, JSON.stringify({ kind: 'crack', day, i, arm: an, s: r.stars, caught: r.caught, coughs: r.coughs, work: r.work, inp, off: f.offscreenGainTicks, tellV: f.tellViolations, stopGain: f.stoppedGainTicks }) + '\n');
    } else {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, seed); const bot = new TapBot(sim, { workBeforeMission: 0.5 });
      const tick = A.d ? lag(sim, () => sim.time, seed, false) : null;
      for (let k = 0; k < 15600 && sim.phase !== 'ended'; k++) { bot.beforeStep(); tick?.(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(k); }
      appendFileSync(out, JSON.stringify({ kind: 'day', day, i, arm: an, o: sim.result?.outcome ?? 'timeout', s: sim.result?.stars ?? -1, sec: sim.result?.timeSec, by: sim.result?.caughtBy }) + '\n');
    }
  }
}
