/** T-223 프로덕션 브라우저: 안내도(층 안내도)·미니맵·형태 날(L/U) 화면 스크린샷 + 콘솔 오류. 사용: node tests/browser/t223-browser.cjs http://localhost:5180/ */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs');
const URL0 = process.argv[2] || 'http://localhost:5180/';
const SHOTS = path.resolve(__dirname, '../../../qa/screenshots'); fs.mkdirSync(SHOTS, { recursive: true });
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
(async () => {
  const browser = await chromium.launch(); let fail = 0;
  for (const [day, tag] of [[10, 'L-day10'], [37, 'U-day37'], [7, 'tall-day7']]) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); const errors = [], logs = [];
    page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(FAKE_RAF);
    await page.addInitScript((d) => { if (!sessionStorage.getItem('qa')) { localStorage.clear(); localStorage.setItem('mt-mock:mt.player.variant', 'm'); localStorage.setItem('mt-mock:mt.progress.v1', JSON.stringify({ unlockedDay: d })); sessionStorage.setItem('qa', '1'); } }, day);
    await page.goto(`${URL0}?platform=mock&sound=off&v3=1&gender=1&day=${day}`, { waitUntil: 'load' });
    const step = (n) => page.evaluate((k) => window.__step(k), n);
    for (let i = 0; i < 200; i++) { await step(3); await page.waitForTimeout(25); if (logs.some((l) => /\[boot\]/.test(l)) && i > 20) break; }
    await page.waitForTimeout(150); await step(30);
    const b = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const tap = async (lx, ly) => { const z = b.w / 180; await page.mouse.click(b.x + lx * z, b.y + ly * z); await page.waitForTimeout(30); };
    await tap(90, 200); await step(40); await tap(90, 265); await step(1);
    for (const [n, f] of [[1, 20], [2, 60], [3, 240]]) { await step(f); await page.screenshot({ path: path.join(SHOTS, `t223-prod-${tag}-${n}.png`), clip: { x: b.x, y: b.y, width: b.w, height: b.h } }); }
    console.log(`${errors.length === 0 ? 'PASS' : 'FAIL'} ${tag} 콘솔 오류 ${errors.length} ${errors.join(' | ').slice(0, 200)}`); if (errors.length) fail++;
    await ctx.close();
  }
  await browser.close(); process.exit(fail ? 1 : 0);
})();
