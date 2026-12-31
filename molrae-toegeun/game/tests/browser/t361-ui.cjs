/** T-361: 진행 막대 UI 1회 확인(개발 서버 5179, 393x852). 타이틀 막대·1일차 결과 '출근 도장'·상단 잘림 캡처 */
const { L, scenes, btns } = require('./t248-lib.cjs');
const S = '/home/user/-/molrae-toegeun/qa/screenshots/t361-';
(async () => {
  const br = await L.launch(); const out = { errs: [] };
  const a = await L.open(br, { vp: { width: 393, height: 852 }, q: 'day=1&seed=a&qaBot=1', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 1 }) } });
  await a.boot(); await a.step(30); await a.wait(50);
  out.scenes0 = await scenes(a); await a.shot(S + 'title.png');
  await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
  let shotIntro = false, shotHud = false, stamps = 0, st = 0;
  for (let i = 0; i < 3000; i++) {
    await a.step(i < 200 ? 3 : 6); if (i % 10 === 0) await a.wait(3);
    const s = await a.page.evaluate(() => ({ ov: window.__mtScene.overlay, ph: window.__mtDay.phase, now: window.__qa.now }));
    if (!shotIntro && s.now > 600) { await a.shot(S + 'intro.png'); shotIntro = true; }
    if (!shotHud && s.now > 6000 && s.ph === 'day') { await a.shot(S + 'hud.png'); shotHud = true; }
    if (s.ov === 'offer') { const nb = await btns(a); const t = nb[nb.length - 1]; await a.tap(t.x + t.w / 2, t.y + t.h / 2); }
    if (s.ph === 'ended' && s.ov === 'cine' && i % 8 === 0 && st < 6) await a.shot(S + `outro-${st++}.png`);
    if (s.ov === 'result') { await a.step(40); await a.wait(100); await a.shot(S + 'result-a.png'); await a.step(60); await a.wait(100); await a.shot(S + 'result-b.png'); out.resBtns = (await btns(a)).map((b) => b.t); break; }
  }
  out.errs = a.errs; out.logs = a.logs.filter((l) => /stamp|progress|stage/i.test(l)).slice(0, 8);
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
