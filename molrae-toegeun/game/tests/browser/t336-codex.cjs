/** T-336 칭호 도감 쪽 넘김(개발 서버 5179): 타이틀 -> 출근부 -> 도감 */
const { L } = require('./t248-lib.cjs');
const S = '/home/user/-/molrae-toegeun/qa/screenshots/t336-';
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: '', storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': 'off', 'mt-mock:mt.titles.v1': JSON.stringify({ v: 1, ids: ['quiet_leader', 'team_first'] }) } });
  await a.boot(); await a.shot(S + 'title.png');
  await a.tap(50, 255); await a.step(40); await a.wait(200); await a.step(30); await a.shot(S + 'stage.png');
  await a.tap(90, 310); await a.step(30); await a.wait(300); await a.step(10); await a.shot(S + 'codex1.png');
  await a.tap(145, 270); await a.step(10); await a.shot(S + 'codex2.png');
  await a.tap(45, 122); await a.step(10); await a.shot(S + 'codex2-desc.png');
  await a.tap(35, 270); await a.step(10); await a.shot(S + 'codex1-after.png');
  console.log(JSON.stringify(a.errs)); await br.close();
})();
