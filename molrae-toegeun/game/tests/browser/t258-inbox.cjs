/** T-258 BUG-052: 서버 초기화 후 회신 6건 상태에서 결과 화면 [도전장 답장] 버튼 유무. 사용: QA_SRV 서버(8787)는 외부에서 매번 재시작 + vite 5179. 인자: 회차 */
const { L, Q, btns, tapLabel, playToResult, startDay } = require('./t248-lib.cjs');
const SRV = L.SRV;
const get = async (p) => (await fetch(SRV + p)).json();
const post = async (p, b, t) => (await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) })).json().catch(() => ({}));
const tok = async (k) => (await post('/v1/session', { anonKey: k })).token;
const RX = ['respect', 'again', 'close', 'how', 'won', 'see_you'];
const vp = { width: 180, height: 320 };
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { vp, q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a); await playToResult(a); await tapLabel(a, /도전장/); await a.wait(700); await a.step(30); await a.ctx.close();
  const g = (await get('/__dump?t=ghosts'))[0];
  for (let i = 0; i < 6; i++) await post('/v1/ghost/react', { ghostId: g.id, react: RX[i], success: i % 2 }, await tok('reactor-user-' + i + '-key'));
  const x = await L.open(br, { vp, q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await x.boot(); await x.tap(90, 200); await x.step(40); await x.tap(90, 265); await x.step(1); await playToResult(x);
  const b = (await btns(x)).map((q) => q.t);
  console.log(JSON.stringify({ btns: b, reply: b.some((t) => /답장/.test(t)), errs: x.errs.length }));
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
