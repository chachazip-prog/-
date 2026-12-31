/** T-419 탐색: 타이틀→출근 준비→판 흐름 스크린샷. QA_DEV=<url> node t419-explore.cjs <출력> <일차> */
const L = require('./t245-lib.cjs');
(async () => {
  const br = await L.launch(); const OUT = process.argv[2], day = Number(process.argv[3] || 9);
  const a = await L.open(br, { q: `day=${day}&seed=a&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
  await a.boot(); await a.wait(300); await a.step(30);
  const scenes = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
  for (let k = 0; k < 6; k++) { console.log(k, await scenes()); await a.shot(`${OUT}/e${k}.png`); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); } }
  console.log('errs', a.errs);
  await a.ctx.close(); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
