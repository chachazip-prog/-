const { L, scenes } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch(); const out = {};
  for (const [name, setting, taps] of [['full-0.1', 'full', [0.1]], ['full-0.1,0.4,+', 'full', [0.1, 0.4]], ['short-0.1,0.3', 'short', [0.1, 0.3]]]) {
    const a = await L.open(br, { q: 'day=12&seed=a&qaBot=1', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': setting } });
    await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
    for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
    const st = () => a.page.evaluate(() => { const c = window.__mtScene.cine; return { c: c === null ? 'n' : c === 'wait' ? 'w' : 'p', t: c && c.t !== undefined ? +c.t.toFixed(2) : null, idx: c && c.idx, card: c && c.cardIdx, ph: window.__mtDay.phase }; });
    let s; for (let i = 0; i < 100; i++) { await a.step(1); s = await st(); if (s.c === 'p') break; }
    const rec = []; let now0 = s.t;
    for (const tt of taps) { while (true) { s = await st(); if (s.t >= tt - 0.01) break; await a.step(1); } const b = await st(); await a.page.mouse.click(180, 320); await a.step(1); rec.push({ tapAt: b.t, before: b.idx, after: await st() }); }
    for (let i = 0; i < 400; i++) { await a.step(3); s = await st(); if (s.c === 'n') break; }
    rec.push({ end: s }); out[name] = rec; await a.ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
