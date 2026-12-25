/** T-328 ★0 공유 문구(개발 서버 5179, qaBot=idle + 끝나기 직전 __mtCrack.work를 0.3으로 강제: 봇으로는 ★0이 나오지 않음) */
const { L } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: 'day=45&qaBot=idle', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'off' } });
  await a.boot(); await a.tap(90, 218); await a.step(60); await a.tap(90, 298);
  let res = null;
  for (let i = 0; i < 400 && !res; i++) { await a.step(15); res = await a.page.evaluate(() => { const c = window.__mtCrack; if (!c) return null; if (c.phase !== 'ended') { c.work = Math.min(c.work, 0.3); return null; } return { stars: c.result.stars, work: c.result.work }; }); }
  await a.step(240); await a.wait(200); await a.step(60);
  await a.shot('/home/user/-/molrae-toegeun/qa/screenshots/t328-s0-res.png');
  await a.tap(128, 228); await a.step(30); await a.wait(200);
  console.log(JSON.stringify({ res, share: a.logs.filter((l) => /mock share/.test(l)).map((l) => l.split('\n')[0]), errs: a.errs })); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
