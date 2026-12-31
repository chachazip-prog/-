/** T-232 프로덕션 브라우저: qaBot으로 긴장 요소(찍힘 배지·추격 점선) 장면을 찾아 스크린샷 + 콘솔 오류. 사용: node tests/browser/t232-browser.cjs <url> <일> <시드…>
 *  프레임을 SCRATCH 폴더에 저장(QA_FRAMES=폴더). 후보 선별은 python(t232-pick.py). */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs');
const URL0 = process.argv[2] || 'http://localhost:5232/', day = process.argv[3] || '12', seeds = process.argv.slice(4);
const FR = process.env.QA_FRAMES || '/tmp/frames'; fs.mkdirSync(FR, { recursive: true });
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
(async () => {
  const browser = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch()); let total = 0;
  for (const seed of seeds) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); const errs = [], logs = [];
    page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
    await page.addInitScript(FAKE_RAF);
    await page.addInitScript(() => { try { localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: 30 })); } catch {} });
    const t0 = Date.now();
    await page.goto(`${URL0}?platform=mock&sound=off&v3=1&gender=1&day=${day}&seed=${seed}&qaBot=1`, { waitUntil: 'load' });
    const bx = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const tap = async (lx, ly) => { const r = await bx(); const z = r.w / 180; await page.mouse.click(r.x + lx * z, r.y + ly * z); await page.waitForTimeout(30); };
    for (let i = 0; i < 80; i++) { await page.evaluate(() => window.__step(3)); await page.waitForTimeout(25); if (logs.some((l) => /\[boot\]/.test(l)) && i > 20) break; }
    await page.waitForTimeout(150); await page.evaluate(() => window.__step(30));
    await tap(90, 200); await page.evaluate(() => window.__step(40)); await tap(90, 265); await page.evaluate(() => window.__step(1));
    let f = 0, n = 0;
    for (let i = 0; i < 400; i++) {
      await page.evaluate(() => window.__step(20)); f += 20; await page.waitForTimeout(5);
      const b = await bx(); await page.screenshot({ path: path.join(FR, `d${day}-s${seed}-${String(n++).padStart(3, '0')}.png`), clip: { x: b.x, y: b.y, width: b.w, height: b.h } });
      if (logs.some((l) => /\[qa\] result/.test(l))) break;
    }
    console.log(JSON.stringify({ day, seed, frames: f, shots: n, errors: errs.length, errs: errs.slice(0, 3), result: logs.filter((l) => /\[qa\] result/.test(l)), ms: Date.now() - t0 }));
    total += errs.length; await ctx.close();
  }
  await browser.close(); process.exit(total ? 1 : 0);
})();
