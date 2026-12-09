const { L, Q, scenes, btns, tapLabel, playToResult, startDay } = require('./t248-lib.cjs');
const SHOTS = '/tmp/claude-0/-home-user--/0b8cc973-5a33-519d-9a7a-0baf1b9a159e/scratchpad';
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { q: Q(L.SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a); await playToResult(a);
  console.log(await scenes(a), await btns(a), await require('./t248-lib.cjs').resultOf(a));
  await tapLabel(a, /도전장/); await a.wait(700); await a.step(30);
  console.log(await (await fetch(L.SRV + '/__dump?t=ghosts')).json());
  const b = await L.open(br, { q: Q(L.SRV, 'gc=' + (await (await fetch(L.SRV + '/__dump?t=ghosts')).json())[0].id + '&seed=11&anonKey=mock-userBBBB2') });
  await b.boot(); await b.step(120); await b.wait(800); await b.step(60);
  console.log(await scenes(b));
  await b.tap(90, 170); await b.step(60); await b.wait(500); await b.step(60);
  console.log(await scenes(b)); await b.shot(SHOTS + '/prep.png');
  console.log(b.errs);
  await br.close();
})();
