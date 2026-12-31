/** T-273: 서버 기록 삭제 뒤 live.daily 기기 값 삭제. 개발서버 5179 + t248-server 번들(8787) 필요 */
const L = require('./t245-lib.cjs');
(async () => {
  const br = await L.launch(); const R = {};
  const a = await L.open(br, { q: `social=1&cloud=1&cloudUrl=${L.SRV}&live=1&anonKey=mock-t273del3` });
  await a.boot();
  R.errsBefore = a.errs.length;
  R.res = await a.page.evaluate(async () => {
    const res = performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname + new URL(e.name).search); const pick = (re) => res.filter((u) => re.test(u)).pop(); const live = await import(pick(/^\/src\/live\/index\.ts/)); const sync = await import(pick(/^\/src\/cloud\/sync\.ts/));
    const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const o = { on: live.liveDaily().on };
    await live.acceptDaily({ date: kst, audit: 'audit_week', bossMood: 'stretching' });
    o.stored = localStorage.getItem('mt-mock:live.daily');
    o.variantBefore = live.todayVariant()?.key ?? null;
    o.deleted = await sync.deleteServerRecords();
    o.storedAfter = localStorage.getItem('mt-mock:live.daily');
    o.variantAfter = live.todayVariant()?.key ?? null;
    return o;
  });
  R.errs = a.errs.slice(0, 5);
  console.log(JSON.stringify(R)); await br.close();
})();
