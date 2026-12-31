/** T-341 설정 화면 쪽 넘김(개발 서버 5179): 1쪽·2쪽 스크린샷, 진동·화면 효과 줄이기 토글 저장 */
const { L } = require('./t248-lib.cjs');
const SH = '/home/user/-/molrae-toegeun/qa/screenshots';
let out0; (async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: 'v4=1&iap=1', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }) } });
  await a.boot(); await a.step(60);
  await a.page.evaluate(() => { const g = window.__mtGame; g.scene.start('Settings'); });
  for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(30); } out0 = await a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((s) => s.scene.key));
  const info = () => a.page.evaluate(() => { const s = window.__mtGame.scene.getScene('Settings'); const out = []; s.children.list.forEach((o) => { if (o.text !== undefined && o.visible) out.push([Math.round(o.x), Math.round(o.y), String(o.text).slice(0, 24)]); }); return out; });
  console.log('before', JSON.stringify(out0), JSON.stringify(await a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((s) => s.scene.key)))); const out = { act: out0, p1: await info() }; await a.shot(`${SH}/t341-settings-p1.png`);
  // 다음쪽 버튼: 쪽 표시 줄 근처(글자 '>')
  const nav = out.p1.filter((t) => /\//.test(t[2]) || t[2] === '>' || t[2] === '<'); out.nav = nav;
  const nx = nav.find((t) => t[2] === '>'); if (nx) { await a.tap(nx[0], nx[1]); await a.step(20); out.p2 = await info(); await a.shot(`${SH}/t341-settings-p2.png`); }
  await a.tap(90, 20); out.errs = a.errs; console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
