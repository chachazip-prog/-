const { L, scenes, btns } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: 'day=12&seed=a&qaBot=1', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'full' } });
  await a.boot();
  await a.page.evaluate(async () => { const m = await import('/src/social/index.ts'); m.armGhostRun({ day: 12, practice: true, seed: 'a', ymd: '20261218', path: null, name: 'x', stars: 2, id: 'abcdefgh' }); });
  await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
  await a.step(20); const info = await a.page.evaluate(() => ({ practice: window.__mtScene.practice, race: window.__mtScene.raceRun, cine: window.__mtScene.cine, ph: window.__mtDay.phase }));
  await a.step(30); await a.shot('/home/user/-/molrae-toegeun/qa/screenshots/t349-practice-intro.png');
  let ov; for (let i = 0; i < 3000; i++) { await a.step(6); if (i % 10 === 0) await a.wait(3); ov = await a.page.evaluate(() => window.__mtScene.overlay); if (ov === 'cine') info.outroCine = true; if (ov === 'offer') { const nb = await btns(a); const t = nb[nb.length - 1]; await a.tap(t.x + t.w / 2, t.y + t.h / 2); } if (ov === 'result') break; }
  await a.step(90); await a.shot('/home/user/-/molrae-toegeun/qa/screenshots/t349-practice-result.png');
  console.log(JSON.stringify({ info, ov, cineLogs: a.logs.filter((l) => /\[cine\]|\[goals\]/.test(l)), errs: a.errs.slice(0, 3) })); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
