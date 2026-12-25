/** T-380 성능: 프로덕션(QA) 빌드 미리보기, CPU 4배 저하, 실제 rAF. 사용: node t380-perf.cjs <url> <라벨> */
const { chromium } = require('playwright');
(async () => {
  const [url, label] = process.argv.slice(2);
  const br = await chromium.launch();
  const out = { label, load: [], frames: [], errs: [] };
  for (let r = 0; r < 3; r++) {
    const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') out.errs.push(m.text()); }); page.on('pageerror', (e) => out.errs.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: 42 })); } catch {} });
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const boot = page.waitForEvent('console', { predicate: (m) => /\[boot\]/.test(m.text()), timeout: 60000 });
    const t0 = Date.now(); await page.goto(url + '?platform=mock&sound=off&v3=1&gender=1&day=42&seed=a'); await boot;
    const res = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.png/.test(e.name)).map((e) => ({ n: e.name.split('/').pop().slice(0, 30), ms: Math.round(e.duration), end: Math.round(e.responseEnd) })));
    out.load.push({ bootMs: Date.now() - t0, png: res });
    await page.waitForTimeout(1500);
    const bx = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
    const tap = async (x, y) => { const z = bx.w / 180; await page.mouse.click(bx.x + x * z, bx.y + y * z); await page.waitForTimeout(1500); };
    await tap(90, 218); await tap(90, 296); await tap(90, 296);
    await page.waitForTimeout(6000);
    const f = await page.evaluate(() => new Promise((ok) => { const d = []; let p = performance.now(); const s = p; const g = (t) => { d.push(t - p); p = t; if (t - s < 10000) requestAnimationFrame(g); else { d.shift(); d.sort((a, b) => a - b); ok({ n: d.length, avg: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1), p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), max: +d[d.length - 1].toFixed(1), over50: d.filter((x) => x > 50).length }); } }; requestAnimationFrame(g); }));
    out.frames.push(f);
    if (r === 0) await page.screenshot({ path: `${__dirname}/../../../qa/shots-t380/perf-${label}.png` });
    await ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
