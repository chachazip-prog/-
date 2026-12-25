/** T-248 (1) 대조: 같은 일차·시드 판정 시간이 시작 프레임 오프셋에 따라 1프레임 흔들리는지(하니스 변동) 확인. 도전 판 2회 + 도전 없는 판(시작 오프셋 0/1/2프레임) */
const { L, Q, playToResult, startDay, resultOf } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch(); const gid = process.argv[2]; const out = {};
  for (const [name, off] of [['noghost_off0', 0], ['noghost_off1', 1], ['noghost_off2', 2], ['noghost_off5', 5]]) {
    const a = await L.open(br, { q: Q(L.SRV, `day=2&seed=11&anonKey=mock-ctl${name}`) });
    await a.boot(); await a.tap(90, 200); await a.step(40 + off); await a.tap(90, 265); await a.step(1); await playToResult(a);
    out[name] = (await resultOf(a)).timeSec; await a.ctx.close();
  }
  for (const n of ['ghost_1', 'ghost_2']) {
    const b = await L.open(br, { q: Q(L.SRV, `gc=${gid}&seed=11&anonKey=mock-ctl${n}`) });
    await b.boot(); await b.step(120); await b.wait(800); await b.step(60); await b.tap(90, 170); await b.step(60); await b.wait(500); await b.step(60);
    await b.tap(90, 265); await b.step(60); await b.wait(400); await b.step(30); await playToResult(b);
    out[n] = (await resultOf(b)).timeSec; await b.ctx.close();
  }
  console.log(JSON.stringify(out)); await br.close();
})();
