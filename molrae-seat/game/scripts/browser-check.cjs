/**
 * 브라우저 점검(개발자·QA용): 콘솔 오류 0, 한 판 끝까지 진행, 스크린샷.
 * 사용: npm run build && npx vite preview --port 5175 & → node scripts/browser-check.cjs [http://localhost:5175/] [출력폴더]
 * 사전 설치 Playwright + Chromium 사용(재설치 없음). 가짜 rAF로 프레임 단위 진행(1프레임 = 1/60초).
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const path = require('node:path');
const fs = require('node:fs');

const BASE = process.argv[2] || 'http://localhost:5175/';
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '../node_modules/.cache/shots'));
fs.mkdirSync(OUT, { recursive: true });
const FAKE_RAF = `
  window.__qa = { raf: [], now: 0 };
  window.requestAnimationFrame = (cb) => { window.__qa.raf.push(cb); return window.__qa.raf.length; };
  window.cancelAnimationFrame = () => {};
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__qa.now += 1000 / 60; const q = window.__qa.raf; window.__qa.raf = []; for (const cb of q) cb(window.__qa.now); } };
`;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  // 헤드리스 GPU의 'GL Driver Message'(스크린샷 ReadPixels 성능 경고)는 앱 문제가 아니라 따로 센다
  let glDriver = 0;
  page.on('console', (m) => { if (m.text().includes('GL Driver Message')) { glDriver++; return; } if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  await page.addInitScript(FAKE_RAF);
  const t0 = Date.now();
  await page.goto(BASE + '?qa=1&seed=7');
  const step = (n) => page.evaluate((k) => window.__step(k), n);
  const scene = () => page.evaluate(() => window.__seat && window.__seat.scene());
  for (let i = 0; i < 300 && (await scene()) !== 'title'; i++) { await step(2); await page.waitForTimeout(10); }
  const loadMs = Date.now() - t0;
  await page.screenshot({ path: path.join(OUT, '0-title.png') });
  const box = await page.locator('canvas').boundingBox();
  const tap = async (gx, gy) => { await page.mouse.move(box.x + gx * 2, box.y + gy * 2); await page.mouse.down(); await page.mouse.up(); };
  await tap(90, 200);
  await step(10);
  // 근무: 정면 위주, 잠깐씩 왼쪽·오른쪽 확인(촬영), 34초 + 인트로
  const peek = { 240: 30, 270: 90, 600: 150, 640: 90 }; // 프레임 → 탭 x(30 왼쪽, 90 정면, 150 오른쪽)
  let f = 0, shot = 1;
  while ((await page.evaluate(() => window.__seat.phase())) === 'desk' && f < 60 * 45) {
    if (peek[f] !== undefined) await tap(peek[f], 300);
    if (f === 250 || f === 620) await page.screenshot({ path: path.join(OUT, `${shot++}-desk.png`) });
    await step(10); f += 10;
    if (f % 600 === 0 && shot < 8) await page.screenshot({ path: path.join(OUT, `${shot++}-desk.png`) });
  }
  // 질주: 2초 누르고 1초 떼기 반복
  let r = 0;
  while ((await page.evaluate(() => window.__seat.phase())) !== 'done' && r < 60 * 30) {
    if (r % 180 === 0) { await page.mouse.move(box.x + 180, box.y + 400); await page.mouse.down(); }
    if (r % 180 === 60) await page.mouse.up();
    await step(20); r += 20;
    if (r === 120 || r === 400) await page.screenshot({ path: path.join(OUT, `run-${r}.png`) });
  }
  await page.mouse.up();
  for (let i = 0; i < 20 && (await scene()) !== 'result'; i++) await step(30);
  await page.screenshot({ path: path.join(OUT, '9-result.png') });
  const final = await scene();
  console.log(JSON.stringify({ loadMs, finalScene: final, consoleErrors: errors, glDriverWarnings: glDriver }, null, 1));
  await browser.close();
  process.exit(errors.length === 0 && final === 'result' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
