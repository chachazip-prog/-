/** T-267 등급 화면(프로덕션 빌드): node t267-rating.cjs <url> <label> . 실시간 클럭, 건너뛰기 탭, 표시 시간 측정 */
const { chromium } = require('playwright'); const crypto = require('crypto');
const [url, label] = [process.argv[2], process.argv[3]];
(async () => {
  const br = await chromium.launch({ args: ['--trace', 'off'] }).catch(() => chromium.launch());
  const out = {};
  for (const vp of [{ width: 180, height: 320 }, { width: 360, height: 640 }]) {
    const ctx = await br.newContext({ viewport: vp, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const errs = [];
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
    const t0 = Date.now(); await p.goto(url + '?platform=mock&sound=off', { waitUntil: 'commit' });
    const seq = []; let tapped = false;
    for (let i = 0; i < 40; i++) {
      const buf = await p.screenshot({ path: i === 12 ? `../../qa/screenshots/t267-${label}-${vp.width}-mid.png` : undefined }).catch(() => null);
      if (buf) seq.push({ ms: Date.now() - t0, h: crypto.createHash('md5').update(buf).digest('hex').slice(0, 6) });
      if (!tapped && Date.now() - t0 > 1200) { tapped = true; await p.mouse.click(vp.width / 2, vp.height / 2); await p.mouse.click(vp.width / 2, vp.height * 0.8); }
      await p.waitForTimeout(150);
    }
    // 변화 구간 요약
    const runs = []; for (const s of seq) { const l = runs[runs.length - 1]; if (l && l.h === s.h) l.to = s.ms; else runs.push({ h: s.h, from: s.ms, to: s.ms }); }
    await p.screenshot({ path: `../../qa/screenshots/t267-${label}-${vp.width}-end.png` });
    out[vp.width] = { runs, errs: errs.length };
    await ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})();
