/** T-319 저사양 fps(프로덕션 5191, 쿼리 없음): 실제 rAF + CDP CPU 감속(QA_CPU, 기본 4). 인자: 일차들. 판 진입 후 1초 창 rAF 수를 N초 기록(DEV 훅 없음) */
const { chromium } = require('playwright');
const days = (process.argv[2] || '29,27').split(',').map(Number); const RATE = Number(process.env.QA_CPU || 4); const SEC = Number(process.env.QA_SEC || 40);
(async () => {
  const br = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch()); const out = [];
  for (const day of days) {
    const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }); const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.addInitScript((d) => { try { if (!localStorage.getItem('qa')) { localStorage.setItem('qa', '1'); localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: d })); } } catch {} }, day);
    const t0 = Date.now(); await page.goto('http://localhost:5191/', { waitUntil: 'load' });
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    const tap = async (x, y) => { const r = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left, y: c.top, w: c.width }; }); const z = r.w / 180; await page.mouse.click(r.x + x * z, r.y + y * z); };
    await page.waitForTimeout(6000); await tap(90, 218); await page.waitForTimeout(2500); await tap(90, 298); await page.waitForTimeout(1500);
    const samples = await page.evaluate(async (sec) => { const res = []; for (let k = 0; k < sec; k++) { let n = 0; const s0 = performance.now(); await new Promise((ok) => { const f = () => { n++; if (performance.now() - s0 < 1000) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); }); res.push(n / ((performance.now() - s0) / 1000)); } return res; }, SEC);
    await page.screenshot({ path: `/home/user/-/molrae-toegeun/qa/screenshots/t319-fps-d${day}.png` });
    const s = [...samples].sort((a, b) => a - b);
    out.push({ day, cpu: RATE, 표본: s.length, 평균fps: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), 하위5퍼: +s[Math.floor(s.length * 0.05)].toFixed(1), 최저: +s[0].toFixed(1), 오류: errs.length, 오류예: errs.slice(0, 2) });
    await ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
