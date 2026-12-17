/** T-336 마감 날 칭호(개발 서버 5179). 인자: s3 together */
const { L } = require('./t248-lib.cjs');
const [s3, tg, name] = [process.argv[2], process.argv[3], process.argv[4]];
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: 'day=45&qaBot=' + (process.env.BOT||'idle') + '&seed=' + (process.env.SEED||'x'), storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'off', 'mt-mock:mt.crack.v1': JSON.stringify({ v: 1, s3: +s3, together: +tg }) } });
  await a.boot(); await a.tap(90, 218); await a.step(60); await a.tap(90, 298);
  let res = null;
  for (let i = 0; i < 400 && !res; i++) { await a.step(15); res = await a.page.evaluate(() => { const c = window.__mtCrack; if (!c) return null; if (c.phase !== 'ended') { c.work = Math.max(c.work, 1.3); return null; } return { stars: c.result.stars, together: c.result.allTogether }; }); }
  await a.step(240); await a.wait(300); await a.step(60);
  await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t336-${name}.png`);
  const st = await a.page.evaluate(() => ({ titles: localStorage.getItem('mt-mock:mt.titles.v1'), crack: localStorage.getItem('mt-mock:mt.crack.v1') }));
  console.log(JSON.stringify({ res, st, errs: a.errs })); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
