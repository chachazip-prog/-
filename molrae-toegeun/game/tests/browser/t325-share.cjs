/** T-325 결과별 공유 문구(개발 서버 5179, ?qaBot=crack|idle: 프로덕션에는 마감 봇이 없어 ★2·★3을 자동으로 만들 수 없음). 인자: 일차, 봇, 시드들 */
const { L } = require('./t248-lib.cjs');
const day = Number(process.argv[2] || 35); const bot = process.argv[3] || 'crack'; const seeds = (process.argv[4] || 'x').split(',');
(async () => {
  const br = await L.launch(); const R = [];
  for (const seed of seeds) {
    const a = await L.open(br, { q: `day=${day}&qaBot=${bot}&seed=${seed}`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'off' } });
    await a.boot(); await a.tap(90, 218); await a.step(60); await a.tap(90, 298);
    let res = null;
    for (let i = 0; i < 400 && !res; i++) { await a.step(15); res = await a.page.evaluate(() => { const c = window.__mtCrack; return c && c.result ? { stars: c.result.stars, work: +c.result.work.toFixed(3), score: c.result.score } : null; }); }
    await a.step(240); await a.wait(200); await a.step(60);
    await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t325-share-d${day}-${seed}-res.png`);
    await a.tap(135, 230); await a.step(30); await a.wait(200);
    R.push({ seed, res, share: a.logs.filter((l) => /mock share/.test(l)).map((l) => l.split('\n')[0]), errs: a.errs.length }); await a.ctx.close();
  }
  console.log(JSON.stringify(R)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
