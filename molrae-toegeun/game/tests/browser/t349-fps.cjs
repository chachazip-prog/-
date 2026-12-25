const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch()); const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }); const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript(() => { localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: 64 })); localStorage.setItem('mt-mock:mt.cine.setting.v1', 'full'); });
  await page.goto('http://localhost:5192/?platform=mock&day=12&seed=a&qaBot=1&qaEnd=overtime&qaEndSec=2', { waitUntil: 'load' });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const tap = async (x, y) => { const r = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left, y: c.top, w: c.width }; }); const z = r.w / 180; await page.mouse.click(r.x + x * z, r.y + y * z); };
  await page.waitForTimeout(6000); await tap(90, 218); await page.waitForTimeout(2500); await tap(90, 298);
  const t0 = Date.now(); const res = [];
  const samp = await page.evaluate(async () => { const out = []; const s0 = performance.now(); let n = 0, w0 = s0; await new Promise((ok) => { const f = (t) => { n++; if (t - w0 >= 500) { out.push([+((t - s0) / 1000).toFixed(1), +(n / ((t - w0) / 1000)).toFixed(1)]); n = 0; w0 = t; } if (t - s0 < 30000) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); }); return out; });
  await page.screenshot({ path: '/home/user/-/molrae-toegeun/qa/screenshots/t349-fps-end.png' });
  console.log(JSON.stringify({ samp, errs })); await br.close();
})();
