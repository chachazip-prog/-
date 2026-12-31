/** T-336 콘솔 스크린샷 3~5번(개발 서버 5179, 가짜 rAF 결정론). 인자: mode(crack|sneak|outro) dsf outdir [stepsCSV] */
const { chromium } = require('playwright');
const FAKE = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
const [mode, dsf, out, pick] = [process.argv[2], +process.argv[3], process.argv[4], process.argv[5]];
const picks = pick ? pick.split(',').map(Number) : null;
const cfg = { crack: { day: 29, v: 'f', bot: 'crack' }, sneak: { day: 30, v: 'm', bot: '' }, outro: { day: 29, v: 'f', bot: 'crack' } }[mode];
(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: dsf });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(FAKE);
  await page.addInitScript((st) => { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); }, { 'mt-mock:mt.player.variant': cfg.v, 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }) });
  await page.goto(`${process.env.BASE||'http://localhost:5179/'}?platform=mock&sound=off&gender=1&day=${cfg.day}&seed=${process.env.SEED||'a'}${cfg.bot ? '&qaBot=' + cfg.bot : ''}`, { waitUntil: 'load' });
  const step = (n) => page.evaluate((k) => window.__step(k), n);
  const tap = async (x, y) => { const r = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; }); await page.mouse.click(r.x + x * r.w / 180, r.y + y * r.w / 180); await page.waitForTimeout(30); await step(3); };
  for (let i = 0; i < 80; i++) { await step(3); await page.waitForTimeout(25); }
  await step(30); await tap(90, 218); await step(60); await tap(90, 298);
  let n = 0;
  const snap = async (tag) => { await page.screenshot({ path: `${out}/${mode}-${String(n).padStart(3, '0')}${tag}.png` }); };
  for (let i = 0; i < 400; i++) {
    await step(10); await page.waitForTimeout(8);
    if (mode === 'outro') await page.evaluate(() => { const c = window.__mtCrack; if (c && c.phase !== 'ended') c.work = Math.max(c.work, 1.3); });
    n++;
    const info = await page.evaluate(() => { const c = window.__mtCrack; return c ? { ph: c.phase, tell: c.members.filter((m) => m.state === 'tell').length } : null; });
    if (picks ? picks.includes(n) : mode === 'crack' ? !!(info && info.tell && n >= 206) : mode === 'outro' ? (info && info.ph === 'ended') : (n < 60)) await snap(info && info.tell ? 'T' : '');
  }
  console.log('errs', errs.length, JSON.stringify(await page.evaluate(() => { const c = window.__mtCrack; return c && c.result ? { s: c.result.stars, t: c.result.allTogether } : null; }))); await br.close();
})();
