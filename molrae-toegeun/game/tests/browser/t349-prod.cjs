const L = require('./t319-lib.cjs');
(async () => {
  const br = await L.launch(); const out = [];
  for (const day of [1, 6, 29, 30]) {
    const t0 = Date.now();
    const a = await L.open(br, { 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) });
    await a.boot(); const boot = Date.now() - t0;
    await a.tap(90, 218); await a.step(60); await a.tap(90, 298); await a.step(30);
    await a.shot(`t349-prod-d${day}-intro`); await a.step(240); await a.shot(`t349-prod-d${day}-board`);
    for (let i = 0; i < 160; i++) { await a.step(60); if (i % 20 == 0) await a.wait(5); }
    await a.shot(`t349-prod-d${day}-end1`);
    await a.step(120); await a.tap(90, 150); await a.step(240);
    await a.shot(`t349-prod-d${day}-end2`);
    out.push({ day, bootMs: boot, errs: a.errs.filter((e) => !/favicon/i.test(e)) }); await a.ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
