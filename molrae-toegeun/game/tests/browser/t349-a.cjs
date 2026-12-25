const { L, run } = require('./t349-run.cjs');
(async () => {
  const br = await L.launch(); const cfgs = JSON.parse(process.argv[2]);
  for (const c of cfgs) { const o = await run(br, c); const a = o.a; delete o.a; await a.ctx.close(); console.log(JSON.stringify({ day: c.day, set: c.setting, intro: o.introSec, outro: o.outroSec, res: o.res, cine: o.cine.map((s) => s.replace('[cine] ', '')), errs: o.errs.length })); }
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
