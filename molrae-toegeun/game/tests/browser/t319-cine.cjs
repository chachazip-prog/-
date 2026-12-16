/** T-319 연출(프로덕션, 쿼리 없음): 처음 전체 길이, 다시 진입 시 짧게, 탭 건너뛰기(0.2초 안 무시). 인자: 모드 full|skip|again, 일차 */
const L = require('./t319-lib.cjs');
const mode = process.argv[2] || 'full'; const day = Number(process.argv[3] || 29); const setting = process.env.QA_SET || '';
(async () => {
  const br = await L.launch();
  const st = { 'mt-mock:mt.player.variant': 'm', 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) };
  if (setting) st['mt-mock:mt.cine.setting.v1'] = setting;
  const a = await L.open(br, st);
  const out = { mode, day, setting, frames: [] };
  const enter = async () => { await a.boot(); await a.tap(90, 218); await a.step(60); await a.tap(90, 298); };
  const frames = async (tag, sec, dt) => { for (let t = 0; t <= sec + 1e-9; t += dt) { const p = await a.shot(`cine-${tag}-${t.toFixed(2)}`); out.frames.push(p.split('/').pop()); await a.step(Math.round(dt * 60)); } };
  await enter();
  if (mode === 'full') await frames(`${setting || 'full'}-d${day}`, setting ? 2 : 6, setting ? 0.2 : 0.5);
  if (mode === 'again') { await frames(`first-d${day}`, 6, 1); await a.page.reload({ waitUntil: 'load' }); await enter(); await frames(`again-d${day}`, 2, 0.2); }
  if (mode === 'skip') {
    await a.step(6); await a.tap(90, 150); await a.shot(`cine-skip-d${day}-tap0.1`); await a.step(18); await a.shot(`cine-skip-d${day}-0.5`); // 0.1초 탭(무시 기대)
    await a.tap(90, 150); await a.step(3); await a.shot(`cine-skip-d${day}-tap2`); // 0.5초 탭 → card 기대
    await a.step(6); await a.tap(90, 150); await a.step(6); await a.shot(`cine-skip-d${day}-tap3`); // card에서 탭 → 끝 기대
    await a.step(30); await a.shot(`cine-skip-d${day}-after`);
  }
  out.errs = a.errs; out.cineLogs = a.logs.filter((l) => /cine|error/i.test(l)).slice(0, 10);
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
