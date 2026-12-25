/** T-245 결과 화면 소셜 버튼 겹침 스크린샷(180x320, dsf 1) */
const L = require('./t245-lib.cjs');
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: `social=1&cloud=1&cloudUrl=${L.SRV}&qaBot=1&day=2&seed=11&anonKey=mock-userShot1`, vp: { width: 180, height: 320 } });
  await a.boot(); await a.tap(90, 200); await a.step(40); await a.tap(90, 265); await a.step(1);
  for (let i = 0; i < 400; i++) { await a.step(30); await a.wait(5); if (a.logs.some((l) => /\[qa\] result/.test(l))) break; }
  await a.step(150); await a.wait(900); await a.step(90); await a.wait(300); await a.step(30);
  console.log(JSON.stringify(await a.page.evaluate(() => { const s = window.__mtScene; return { btn: s.buttons.filter((b) => b.b.bg.visible).map((b) => [b.b.label.text, b.b.x, b.b.y, b.b.w, b.b.h]), panel: s.ovObjects.filter((o) => o.type === 'Rectangle').map((o) => [o.x, o.y, o.width, o.height]).slice(0, 4) }; })));
  await a.shot(process.argv[2]); await br.close();
})();
