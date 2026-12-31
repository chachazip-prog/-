/** T-319 레이스 화면 촬영(개발 서버 5179, ?liveRace=mock: 프로덕션 쿼리 없음에서는 클라우드가 꺼져 레이스 버튼 자체가 없음) */
const L = require('./t319-lib.cjs');
(async () => {
  const br = await L.launch(); const out = {};
  const a = await L.open(br, { 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 29 }) });
  await a.page.goto('http://localhost:5179/?platform=mock&sound=off&liveRace=mock', { waitUntil: 'load' });
  await a.boot(); await a.tap(47, 254); await a.step(30); await a.shot('race-0select');
  const btn = await a.page.evaluate(() => { const s = window.__mtScene; const b = s && s.raceBtn; return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null; });
  out.btn = btn;
  { await a.tap(115, 309); for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(100); } await a.shot('race-1notice'); await a.tap(90, 243); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(100); } await a.shot('race-2'); for (let i = 0; i < 20; i++) { await a.step(30); await a.wait(50); } await a.shot('race-3'); }
  out.scenes = await a.page.evaluate(() => (window.__mtGame.scene.getScenes(true)).map((s) => s.scene.key));
  out.errs = a.errs; console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
