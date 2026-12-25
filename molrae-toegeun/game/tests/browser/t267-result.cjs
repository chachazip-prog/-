/** T-267 프로덕션 결과 화면: node t267-result.cjs <url> <qs> <label> [vp=180|360] [noBot]. 스크린샷 qa/screenshots/t267-<label>-<vp>.png */
const { chromium } = require('playwright');
const FAKE_RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
const [url, qs, label, vps = '180', mode = 'bot'] = process.argv.slice(2);
(async () => {
  const w = Number(vps), vp = { width: w, height: w * 16 / 9 };
  const br = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch());
  const ctx = await br.newContext({ viewport: vp, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const logs = [], errs = [];
  p.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(FAKE_RAF); await p.addInitScript(() => { try { if (!localStorage.getItem('mt-mock:mt.player.variant')) localStorage.setItem('mt-mock:mt.player.variant', 'm'); } catch {} });
  await p.goto(`${url}?platform=mock&sound=off&${mode === 'bot' ? 'qaBot=1&' : ''}${qs}`, { waitUntil: 'load' });
  const step = (n) => p.evaluate((k) => window.__step(k), n);
  const z = vp.width / 180;
  const tap = async (x, y) => { await p.mouse.click(x * z, y * z); await p.waitForTimeout(30); await step(3); };
  for (let i = 0; i < 80; i++) { await step(3); await p.waitForTimeout(25); if (logs.some((l) => /\[boot\]/.test(l)) && i > 20) break; }
  await step(30);
  const shot = (n) => p.screenshot({ path: `../../qa/screenshots/t267-${label}-${w}${n}.png` });
  await shot('-title');
  await tap(90, 205); await step(90); await p.waitForTimeout(300); await step(60); await shot('-prep'); if (process.env.T2) await tap(90, Number(process.env.T2)); await step(1);
  for (let i = 0; i < 500; i++) { await step(30); await p.waitForTimeout(5); if (logs.some((l) => /\[qa\] result/.test(l)) || (mode !== 'bot' && i > 250)) break; }
  await step(150); await p.waitForTimeout(900); await step(90); await p.waitForTimeout(300); await step(30);
  await shot('-result');
  const st = () => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  await step(120); await p.waitForTimeout(1200); await step(60); const S0 = await st(); const sh = process.env.SHARE ? process.env.SHARE.split(',').map(Number) : null; let diff = null, shareLog = null;
  if (sh) { await tap(sh[0], sh[1]); await p.waitForTimeout(500); await step(30); await p.waitForTimeout(300); await shot('-after-share'); const S1 = await st(); diff = Object.keys({ ...S0, ...S1 }).filter((k) => S0[k] !== S1[k]); shareLog = logs.filter((l) => /mock share/.test(l)).length; }
  const AD = process.env.AD ? process.env.AD.split(',').map(Number) : null; let adDiff = null;
  if (AD) { const A0 = await st(); await tap(AD[0], AD[1]); await p.waitForTimeout(500); await step(60); await p.waitForTimeout(300); await shot('-after-ad'); const A1 = await st(); adDiff = Object.keys({ ...A0, ...A1 }).filter((k) => A0[k] !== A1[k]).map((k) => [k, A0[k], A1[k]]); }
  console.log(JSON.stringify({ shareDiffKeys: diff, shareLogs: shareLog, adDiff, adLogs: logs.filter((l) => /ads|광고/.test(l)), result: logs.filter((l) => /\[qa\] result/.test(l)), errs: errs.length, errsample: errs.slice(0, 2), keys: Object.keys(await st()) }));
  await br.close();
})();
