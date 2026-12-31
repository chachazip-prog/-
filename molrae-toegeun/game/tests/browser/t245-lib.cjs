/** T-245 공용: 개발 서버(5179)+서버 대역(8787)에서 qaBot으로 판을 끝까지 돌리고 결과 화면 소셜 버튼을 누르는 도우미 */
const { chromium } = require('playwright');
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
exports.DEV = process.env.QA_DEV || 'http://localhost:5179/';
exports.SRV = process.env.QA_SRV || 'http://localhost:8787';
exports.launch = () => chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch());
/** opts: {q: 쿼리문자열, storage: {키:값}, anon: 익명키} */
exports.open = async (browser, opts) => {
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 360, height: 640 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const logs = [], errs = [];
  page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  await page.addInitScript(FAKE_RAF);
  await page.addInitScript((st) => { try { for (const [k, v] of Object.entries(st)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v); } catch {} }, { 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 30 }), ...(opts.storage || {}) });
  await page.goto(exports.DEV + '?platform=mock&sound=off&v3=1&gender=1&' + opts.q, { waitUntil: 'load' });
  const step = (n) => page.evaluate((k) => window.__step(k), n);
  const bx = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const tap = async (lx, ly) => { const r = await bx(); const z = r.w / 180; await page.mouse.click(r.x + lx * z, r.y + ly * z); await page.waitForTimeout(30); await step(3); };
  const api = { ctx, page, logs, errs, step, bx, tap, wait: (ms) => page.waitForTimeout(ms) };
  api.shot = async (path) => { const b = await bx(); await page.screenshot({ path, clip: { x: b.x, y: b.y, width: b.w, height: b.h } }); };
  api.boot = async () => { for (let i = 0; i < 80; i++) { await step(3); await page.waitForTimeout(25); if (logs.some((l) => /\[boot\]/.test(l)) && i > 20) break; } await page.waitForTimeout(150); await step(30); };
  return api;
};
