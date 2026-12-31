/** T-208: 프로덕션 추궁 패널 스크린샷·콘솔 오류. node tests/browser/t208-browser.cjs <url> <일> <시드…>  (?qaBot=1 봇이 판을 돌려 추궁이 뜨면 촬영) */
const { chromium } = require('playwright');
const path = require('node:path');
const URL0 = process.argv[2] || 'http://localhost:5180/';
const day = process.argv[3] || '10';
const seeds = process.argv.slice(4);
const SHOTS = path.resolve(__dirname, '../../../qa/screenshots');
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now);}};`;
(async () => {
  const browser = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch());
  let total = 0;
  for (const seed of seeds) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); const errs = [], logs = [];
    page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
    await page.addInitScript(FAKE_RAF);
    await page.addInitScript(() => { try { localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: 12 })); } catch {} });
    const t0 = Date.now();
    await page.goto(`${URL0}?platform=mock&sound=off&v3=1&gender=1&day=${day}&seed=${seed}&qaBot=1`, { waitUntil: 'load' });
    const bx = async () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
    const tap = async (lx, ly) => { const r = await bx(); const z = r.w / 180; await page.mouse.click(r.x + lx * z, r.y + ly * z); await page.waitForTimeout(30); };
    for (let i = 0; i < 80; i++) { await page.evaluate(() => window.__step(3)); await page.waitForTimeout(25); if (logs.some((l) => /\[boot\]/.test(l)) && i > 20) break; }
    await page.waitForTimeout(150); await page.evaluate(() => window.__step(30));
    await tap(90, 200); await page.evaluate(() => window.__step(40)); await tap(90, 265); await page.evaluate(() => window.__step(1));
    let shot = false, f = 0;
    for (let i = 0; i < 400 && !shot; i++) {
      if (i === 10) await page.screenshot({ path: '/tmp/claude-0/-home-user--/0b8cc973-5a33-519d-9a7a-0baf1b9a159e/scratchpad/dbg.png' });
      await page.evaluate(() => window.__step(30)); f += 30; await page.waitForTimeout(8);
      if (logs.some((l) => /\[qa\] excuse/.test(l))) {
        await page.evaluate(() => window.__step(20)); await page.waitForTimeout(100);
        const b = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
        await page.screenshot({ path: path.join(SHOTS, 't208-prod-excuse.png'), clip: b }); shot = true;
      }
      if (logs.some((l) => /\[qa\] result/.test(l))) break;
    }
    console.log(JSON.stringify({ day, seed, frames: f, shot, errors: errs.length, errs: errs.slice(0, 3), ex: logs.filter((l) => /\[qa\]/.test(l)).slice(0, 12), ms: Date.now() - t0 }));
    total += errs.length; await ctx.close();
    if (shot) break;
  }
  console.log('콘솔 오류 합계', total); await browser.close();
})();
