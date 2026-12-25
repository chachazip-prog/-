/** T-341 프로덕션(5191): ?moments=0 무시(연출 그대로 = 시작 연출 도장이 뜨는지는 fatigue 저장으로 확인), 콘솔 오류, 첫 화면 시간 */
const L = require('./t319-lib.cjs');
(async () => {
  const br = await L.launch(); const t0 = Date.now();
  const out = {};
  for (const qs of ['', '?moments=0&platform=mock']) {
    L.URL = 'http://localhost:5191/' + qs;
    const a = await L.open(br, { 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 12 }) }, false);
    await a.wait(5000); await a.tap(90, 218); await a.wait(2500); await a.tap(90, 298); await a.wait(5000);
    out[qs || 'plain'] = { fatigue: await a.page.evaluate(() => Object.entries(localStorage).filter(([k]) => /moments/.test(k)).map(([k, v]) => v)), errs: a.errs.filter((e) => !/favicon/i.test(e)) };
    await a.ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
