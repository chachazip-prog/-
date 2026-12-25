/** T-277 4번: 동의 상태별 uploadRace가 서버 /v1/race/put을 부르는 횟수. dev(5179) + t245-server(8787) 필요 */
const L = require('./t245-lib.cjs');
(async () => {
  const br = await L.launch(); const R = {};
  const a = await L.open(br, { q: `social=1&cloud=1&cloudUrl=${L.SRV}&live=1&liveRace=1&anonKey=mock-t277up1` });
  await a.boot();
  R.res = await a.page.evaluate(async () => {
    const res = performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname + new URL(e.name).search); const pick = (re) => res.filter((u) => re.test(u)).pop();
    const net = await import('/src/live/raceNet.ts');
    const ymd = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
    const key = `r${ymd}-g1-0123abcd`;
    const b = [1, 0, 0x88, 10, 10]; for (let i = 1; i < 200; i++) b.push(0);
    const path = btoa(String.fromCharCode(...b));
    const out = {};
    const run = async (name, c) => { if (c) localStorage.setItem('mt-mock:live.raceConsent', JSON.stringify(c)); else localStorage.removeItem('mt-mock:live.raceConsent'); localStorage.removeItem('mt-mock:live.raceBest'); out[name] = await net.uploadRace(ymd, key, 400, path); };
    await run('unseen_default', null);
    await run('seen_uploadOff', { seen: true, upload: false });
    await run('unseen_uploadOn', { seen: false, upload: true });
    await run('seen_uploadOn', { seen: true, upload: true });
    return out;
  });
  const log = await (await fetch(L.SRV + '/__log')).json();
  R.puts = log.filter((e) => e.path.startsWith('/v1/race/put')).map((e) => e.status);
  R.errs = a.errs.slice(0, 5);
  console.log(JSON.stringify(R)); await br.close();
})();
