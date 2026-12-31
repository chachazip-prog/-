/// <reference types="node" />
/** T-355 2): 마감 챙기는 날(crackdown) pacing 켬/끔 x 30시드 x 마감봇(active)·고정봇(idle). 판 길이 = introSec + timeSec(result.timeSec 확인) */
import { loadTables } from '../lib/t303';
import { buildDayContent } from '../../src/content/buildDay';
import { buildCrackdown, crackdownDays } from '../../src/content/scenarioRules';
import { CrackdownSim } from '../../src/core/scenario/crackdown';
import { CrackdownBot } from '../../src/dev/crackdownBot';
import { CAMERA_VIEW } from '../../src/config/display';
const T = loadTables('data'); const N = Number(process.argv[2] ?? 30);
const days = crackdownDays(T, 28, 64, true);
const out: any[] = [];
for (const d of days) for (const pac of (process.env["QA_PAC"] === "on" ? [true] : [true, false])) for (const policy of ['active', 'idle'] as const) {
  const rs: any[] = []; let detBad = 0, fairBad = 0;
  for (let k = 0; k < N; k++) {
    const seed = k === 0 ? undefined : `day-${d}-crackdown#${k}`;
    const run = () => {
      const c = buildDayContent(T, d, [], { playerVariant: null, pacing: pac });
      const cc = buildCrackdown(T, c, [], seed)!; const sim = new CrackdownSim(cc, { view: CAMERA_VIEW }); const bot = new CrackdownBot(sim, policy);
      for (let i = 0; i < 60 * 200 && sim.phase !== 'ended'; i++) { bot.beforeStep(); sim.step(); }
      return { sim, c };
    };
    const { sim, c } = run(); const r = sim.result!, f = sim.fairness;
    if (k < 6 && run().sim.fingerprint() !== sim.fingerprint()) detBad++;
    const ok = (f.tellMinSec === null || f.tellMinSec >= 0.4 - 1e-6) && f.tellViolations === 0 && f.offscreenGainTicks === 0 && f.stoppedGainTicks === 0 && f.startedWhileSeen === 0 && f.fakeConsecutiveSameMember === 0 && f.fakesPlanned <= Math.floor(0.3 * f.actsPlanned + 1e-9);
    if (!ok) fairBad++;
    rs.push({ stars: r.stars, t: r.timeSec, intro: c.introSec, dps: c.dayPhaseSec, caught: r.caught, clock: r.clockMin });
  }
  const n = rs.length, m = (f: (x: any) => number) => rs.reduce((a, x) => a + f(x), 0) / n;
  out.push({ day: d, pac, policy, n, dps: rs[0].dps, len: m((x) => x.t + x.intro), lenMax: Math.max(...rs.map((x) => x.t + x.intro)), tOnly: m((x) => x.t), s2: 100 * m((x) => +(x.stars >= 2)), s3: 100 * m((x) => +(x.stars >= 3)), s1: 100 * m((x) => +(x.stars <= 1)), caught: m((x) => x.caught), clock: m((x) => x.clock), detBad, fairBad });
}
console.log(JSON.stringify(out));
