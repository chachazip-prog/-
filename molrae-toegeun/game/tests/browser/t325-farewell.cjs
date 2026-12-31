/** T-325 36일 몰래 퇴근하는 날 작별 힐끔 촬영(개발 서버 5179 + qaBot=1: 프로덕션에는 봇·훅이 없어 퇴근길을 자동으로 걸을 수 없음). 인자: 일차, 시드들 */
const { L, scenes } = require('./t248-lib.cjs');
const SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots';
const day = Number(process.argv[2] || 36); const seeds = (process.argv[3] || '').split(',').filter(Boolean);
(async () => {
  const br = await L.launch(); const R = [];
  for (const seed of seeds.length ? seeds : ['']) {
    const a = await L.open(br, { q: `day=${day}&qaBot=1${seed ? '&seed=' + seed : ''}`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'off' } });
    await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(20); }
    for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(20); } await a.tap(90, 298); }
    const run = { seed, shots: [] }; let got = 0;
    for (let i = 0; i < 3000; i++) {
      await a.step(3);
      const s = await a.page.evaluate(() => { const d = window.__mtDay; if (!d) return null; return { fw: d.farewellStats ? d.farewellStats.triggered : null, phase: d.phase, t: d.floor.time, sc: d.content.scenario ? d.content.scenario.subordinates : null, modes: d.content.scenario ? d.content.scenario.subordinates.map((id) => { const n = d.floor.npcs.find((q) => q.def.id === id); return n ? n.mode : null; }) : null }; });
      if (!s) continue;
      if (!run.sc) run.sc = s.sc;
      if (s.fw > got) { got = s.fw; run.trig = (run.trig || []).concat([{ t: +s.t.toFixed(2), modes: s.modes }]);
        const p = `${SHOTS}/t325-d${day}-farewell${seed ? '-' + seed : ''}-${got}`; await a.shot(p + 'a.png'); await a.step(24); await a.shot(p + 'b.png'); await a.step(36); await a.shot(p + 'c.png'); run.shots.push(p.split('/').pop()); }
      if (s.phase === 'ended') { run.result = await a.page.evaluate(() => window.__mtDay.result.outcome); break; }
    }
    run.errs = a.errs.length; run.errSamples = a.errs.slice(0, 2); R.push(run); await a.ctx.close();
  }
  console.log(JSON.stringify(R)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
