/** T-306 저사양 fps: 실제 rAF(가짜 rAF 없음) + CDP CPU 4배 감속. 개발 서버 5179, ?lt=8&qaBot=1&day=N. 인자: 일차들 */
const { chromium } = require('playwright');
const days = (process.argv[2] || '29').split(',').map(Number); const RATE = Number(process.env.QA_CPU || 4);
(async () => {
  const br = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch()); const out = [];
  for (const day of days) {
    const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 }); const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.addInitScript(() => { try { localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: 64 })); } catch {} });
    await page.goto(`http://localhost:5179/?platform=mock&sound=off&v3=1&gender=1&day=${day}&lt=8&qaBot=1`, { waitUntil: 'load' });
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    const scn = () => page.evaluate(() => window.__mtGame ? window.__mtGame.scene.getScenes(true).map((s) => s.scene.key) : []);
    const tap = async (x, y) => { const r = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left, y: c.top, w: c.width }; }); const z = r.w / 180; await page.mouse.click(r.x + x * z, r.y + y * z); };
    for (let i = 0; i < 60 && !(await scn()).includes('Title'); i++) await page.waitForTimeout(500);
    await page.waitForTimeout(1500); await tap(90, 218);
    for (let k = 0; k < 30 && !(await scn()).includes('Game'); k++) { await page.waitForTimeout(800); await tap(90, 296); }
    // 1초 창마다 rAF 수·화면 안 콘 수 기록(판 끝까지, 최대 120초)
    const samples = await page.evaluate(async () => {
      const res = []; const t0 = performance.now();
      while (performance.now() - t0 < 120000) {
        let n = 0; const s0 = performance.now();
        await new Promise((ok) => { const f = () => { n++; if (performance.now() - s0 < 1000) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); });
        const d = window.__mtDay; const fl = d && d.floor;
        const cones = fl ? fl.npcs.filter((q) => q.coneActive && fl.isOnScreen(q)).length : 0;
        res.push({ fps: n / ((performance.now() - s0) / 1000), cones, phase: d ? d.phase : null, t: fl ? +fl.time.toFixed(1) : null });
        if (d && d.phase === 'ended') break;
      }
      return res;
    });
    const play = samples.filter((x) => x.phase === 'day' || x.phase === 'leave');
    const sorted = play.map((x) => x.fps).sort((a, b) => a - b);
    const many = play.filter((x) => x.cones >= Math.max(...play.map((y) => y.cones)) - 1);
    out.push({ day, cpu: RATE, 표본: play.length, 평균fps: +(sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(1), 하위5퍼fps: +sorted[Math.floor(sorted.length * 0.05)].toFixed(1), 최저fps: +sorted[0].toFixed(1),
      화면콘최대: Math.max(...play.map((x) => x.cones)), 콘많은구간평균fps: +(many.reduce((a, b) => a + b.fps, 0) / many.length).toFixed(1), 콘많은구간표본: many.length, 오류: errs.length, 오류예: errs.slice(0, 2) });
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
