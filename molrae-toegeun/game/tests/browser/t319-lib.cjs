/** T-319 프로덕션 빌드(프리뷰 5191, 쿼리 없음) 공용: 가짜 rAF, 탭, 스크린샷. DEV 훅 없음 → 화면·콘솔만으로 판단 */
const { chromium } = require('playwright');
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
exports.URL = process.env.QA_PROD || 'http://localhost:5191/';
exports.SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots';
exports.launch = () => chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch());
exports.open = async (br, storage = {}, fake = true) => {
  const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const logs = [], errs = [];
  page.on('console', (m) => { logs.push(m.type() + ' ' + m.text()); if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  if (fake) await page.addInitScript(FAKE_RAF);
  await page.addInitScript((st) => { try { if (!sessionStorage.getItem('qa-init')) { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); sessionStorage.setItem('qa-init', '1'); } } catch {} }, storage);
  await page.goto(exports.URL, { waitUntil: 'load' });
  const step = fake ? (n) => page.evaluate((k) => window.__step(k), n) : (n) => page.waitForTimeout(n * 1000 / 60);
  const bx = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const tap = async (lx, ly) => { const r = await bx(); const z = r.w / 180; await page.mouse.click(r.x + lx * z, r.y + ly * z); await page.waitForTimeout(30); await step(1); };
  const api = { ctx, page, logs, errs, step, bx, tap, wait: (ms) => page.waitForTimeout(ms) };
  api.shot = async (name) => { const p = `${exports.SHOTS}/t319-${name}.png`; await page.screenshot({ path: p }); return p; };
  api.boot = async () => { for (let i = 0; i < 60; i++) { await step(5); await page.waitForTimeout(40); if (await page.evaluate(() => !!document.querySelector('canvas'))) { if (i > 25) break; } } await step(60); };
  return api;
};
