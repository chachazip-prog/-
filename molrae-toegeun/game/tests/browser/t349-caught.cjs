const { L } = require('./t248-lib.cjs'); const { scenes, btns, tapLabel } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch(); const day = +process.argv[2] || 6, setting = process.argv[3] || 'short', tagx = process.argv[4] || 'x';
  const a = await L.open(br, { q: `day=${day}&seed=${tagx}&qaBot=1&qaEnd=caught&qaEndSec=5`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': setting } });
  await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
  let log = [];
  for (let i = 0; i < 60; i++) { await a.step(30); await a.wait(5); const s = await a.page.evaluate(() => ({ ov: window.__mtScene.overlay, c: window.__mtScene.cine === null ? 'n' : 'c', ph: window.__mtDay.phase, now: window.__qa.now })); const b = (await btns(a)).map((x) => x.t); log.push([s.now / 1000 | 0, s.ov, s.c, s.ph, b.join('|')]); if (s.ov === 'result' ) break; if (b.length && /offer|continue/.test(s.ov)) { const nb = (await btns(a)); await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-caught-${s.ov}.png`); const t = nb[nb.length - 1]; await a.tap(t.x + t.w / 2, t.y + t.h / 2); } }
  console.log(JSON.stringify(log.filter((x, i, ar) => i === 0 || x.slice(1).join() !== ar[i - 1].slice(1).join())), a.logs.filter((l) => /\[cine\]/.test(l)));
  await br.close();
})();
