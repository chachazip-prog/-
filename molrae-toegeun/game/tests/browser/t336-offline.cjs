/** T-336 오프라인 토스(VITE_PLATFORM=toss 개발 서버 5180 + SDK 모듈 요청 차단 = SDK 로드 실패) */
const { chromium } = require('playwright');
const FAKE = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
const SH = '/home/user/-/molrae-toegeun/qa/screenshots/t336-off-';
(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
  await ctx.route(/toss|apps-in-toss|\/platform\/toss/, (r) => /web-framework|platform\/toss/.test(r.request().url()) ? r.abort() : r.continue());
  const page = await ctx.newPage(); const logs = [];
  page.on('console', (m) => logs.push(m.type() + ' ' + m.text().slice(0, 140)));
  await page.addInitScript(FAKE);
  await page.addInitScript((st) => { if (!sessionStorage.getItem('i')) { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); sessionStorage.setItem('i', '1'); } }, { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 30 }), 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.cine.setting.v1': 'off' });
  await page.goto('http://localhost:5180/?sound=off&qaBot=1&day=5', { waitUntil: 'load' });
  const step = (n) => page.evaluate((k) => window.__step(k), n);
  const tap = async (x, y) => { const r = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; }); await page.mouse.click(r.x + x * r.w / 180, r.y + y * r.w / 180); await page.waitForTimeout(30); await step(3); };
  const shot = (n) => page.screenshot({ path: SH + n + '.png' });
  for (let i = 0; i < 80; i++) { await step(5); await page.waitForTimeout(40); }
  await step(60); await shot('title');
  await tap(90, 218); await step(60); await page.waitForTimeout(200); await step(30); await shot('prep');
  await tap(90, 298); await step(1);
  for (let i = 0; i < 400; i++) { await step(30); await page.waitForTimeout(5); if (logs.some((l) => /\[qa\] result/.test(l))) break; }
  await step(150); await page.waitForTimeout(900); await step(90); await page.waitForTimeout(300); await step(30); await shot('result');
  console.log(logs.filter((l) => /platform|오프라인/.test(l)).slice(0, 4), logs.filter((l) => l.startsWith('error')).length);
  await br.close();
})();
