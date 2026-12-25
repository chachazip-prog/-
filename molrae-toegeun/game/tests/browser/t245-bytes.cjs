/** T-245 프로덕션 빌드 초기 로드 바이트(브라우저 실측, 압축 전 본문). 사용: node t245-bytes.cjs <url> */
const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch(); const p = await (await br.newContext({ viewport: { width: 360, height: 640 } })).newPage();
  let total = 0; const list = []; const errs = [];
  p.on('response', async (r) => { try { const b = await r.body(); total += b.length; list.push([r.url().split('/').pop().slice(0, 40), b.length]); } catch {} });
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(e.message));
  const t0 = Date.now(); await p.goto(process.argv[2] + '?platform=mock&sound=off', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  const ms = Date.now() - t0; console.log(JSON.stringify({ total, ms, errs: errs.length, top: list.sort((a, b) => b[1] - a[1]).slice(0, 5), social: list.filter((x) => /social|fx|resultUi|net/i.test(x[0])) }));
  await br.close();
})();
