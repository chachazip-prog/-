/** T-248 (1) 진행·랭킹 반영: 도전 판과 도전 없는 판 모두 결과에서 '다음 날 출근'까지 눌러 저장소·리더보드 로그 비교. 인자: 도전장 id */
const { L, Q, playToResult, startDay, snap, resultOf, tapLabel, scenes } = require('./t248-lib.cjs');
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !/social\.|cloud|anonKey|adCounters/.test(k)));
(async () => {
  const br = await L.launch(); const gid = process.argv[2]; const out = {};
  const fin = async (a, name) => { await tapLabel(a, /다음 날 출근/); await a.wait(1500); await a.step(120); await a.wait(500); await a.step(60);
    out[name] = { result: await resultOf(a), scenes: await scenes(a), lb: a.logs.filter((l) => /mock leaderboard/.test(l)), store: strip(await snap(a.page)), errs: a.errs.length }; await a.ctx.close(); };
  const c = await L.open(br, { q: Q(L.SRV, 'day=2&seed=11&anonKey=mock-prgC') }); await startDay(c); await playToResult(c); await fin(c, 'noghost');
  const b = await L.open(br, { q: Q(L.SRV, `gc=${gid}&seed=11&anonKey=mock-prgB`) }); await b.boot(); await b.step(120); await b.wait(800); await b.step(60); await b.tap(90, 170); await b.step(60); await b.wait(500); await b.step(60);
  await b.tap(90, 265); await b.step(60); await b.wait(400); await b.step(30); await playToResult(b); await fin(b, 'ghost');
  out.sameStore = JSON.stringify(out.noghost.store) === JSON.stringify(out.ghost.store); out.sameLb = JSON.stringify(out.noghost.lb) === JSON.stringify(out.ghost.lb);
  console.log(JSON.stringify(out, null, 1)); await br.close();
})();
