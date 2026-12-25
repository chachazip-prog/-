/** T-256 (1): 답장 창 6건 / 10행(8건+more+helped) 180x320 스크린샷. 서버 대역 t248-server + vite 5179 필요 */
const { L, Q, btns, tapLabel, playToResult, startDay } = require('./t248-lib.cjs');
const SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots'; const SRV = L.SRV; const R = {};
const get = async (p) => (await fetch(SRV + p)).json();
const post = async (p, b, t) => (await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) })).json().catch(() => ({}));
const tok = async (k) => (await post('/v1/session', { anonKey: k })).token;
const texts = (a) => a.page.evaluate(() => { const out = []; const walk = (l) => { for (const o of l) { if (o.visible !== false && typeof o.text === 'string' && o.text) out.push(o.text); if (o.list) walk(o.list); } }; walk(window.__mtScene.children.list); return out; });
const RX = ['respect', 'again', 'close', 'how', 'won', 'see_you'];
const vp = { width: 180, height: 320 };
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { vp, q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a); await playToResult(a); await tapLabel(a, /도전장/); await a.wait(700); await a.step(30); await a.ctx.close();
  const g = (await get('/__dump?t=ghosts'))[0]; R.gid = g.id; R.floor = g.floor_key;
  const react = async (n, off) => { for (let i = 0; i < n; i++) await post('/v1/ghost/react', { ghostId: g.id, react: RX[(i + off) % 6], success: RX[(i + off) % 6] === 'won' ? 1 : RX[(i + off) % 6] === 'how' ? 0 : (i + off) % 2 }, await tok('reactor-user-' + (i + off) + '-key')); };
  const view = async (name) => {
    const x = await L.open(br, { vp, q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
    await x.boot(); await x.tap(90, 200); await x.step(40); await x.tap(90, 265); await x.step(1); await playToResult(x);
    R[name + 'Btns'] = (await btns(x)).map((b) => b.t);
    const ok = await tapLabel(x, /답장/); await x.wait(600); await x.step(10);
    R[name] = ok ? (await texts(x)).slice(-14) : null;
    await x.shot(`${SHOTS}/t256-inbox-${name}.png`);
    if (name === 'r10') { await x.tap(150, 274); await x.wait(400); await x.step(10); R.r10p2 = (await texts(x)).slice(-9); await x.shot(`${SHOTS}/t256-inbox-r10-p2.png`); } R[name + 'Errs'] = x.errs.length; await x.ctx.close();
  };
  await react(6, 0); await view('r6');
  await react(4, 6); // 합계 10건 -> 8건 + more
  const note = await post('/v1/notes/put', { floorKey: g.floor_key, x: 3, y: 3, phrase: 'almost' }, await tok('mock-userAAAA1'));
  const notes = await (await fetch(SRV + '/v1/notes?floor=' + g.floor_key)).json();
  await post('/v1/social/sync', { add: 0, votes: notes.notes.map((n) => n.id), since: 0 }, await tok('voter-user-key-1'));
  R.reacts = (await get('/__dump?t=ghost_reacts')).length; R.notes = notes.notes.length;
  await view('r10');
  console.log(JSON.stringify(R, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
