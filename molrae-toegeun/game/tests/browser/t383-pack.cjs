/** T-383 주섬주섬 화면. QA_DEV=<dev url> node t383-ui.cjs <출력폴더> (393×852, safeTop47/bottom34, ?craft=1) */
const { L } = require('./t248-lib.cjs');
const OUT = process.argv[2];
const VP = { width: 393, height: 852 };
const fails = []; let pass = 0;
const check = (n, ok, d = '') => { if (ok) pass++; else fails.push(n); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); };
async function game(br, day, hand) {
  const progress = { unlockedDay: 64, ...(hand ? { controlHand: hand } : {}) };
  const a = await L.open(br, { vp: VP, q: `day=${day}&seed=a&craft=1&craftk=1&safeTop=47&safeBottom=34`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify(progress) } });
  await a.boot(); await a.wait(300); await a.step(30);
  const inGame = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Game'));
  await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 14 && !(await inGame()); k++) { await a.tap(90, 296); for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } }
  return a;
}
const run = async (a, n) => { for (let i = 0; i < n; i += 10) { await a.step(Math.min(10, n - i)); await a.wait(5); } };
/** 판을 진행 상태(day, 오버레이 없음)까지 */
async function toDay(a) {
  for (let i = 0; i < 100; i++) {
    const s = await a.page.evaluate(() => ({ ph: window.__mtDay?.phase, ov: window.__mtScene?.overlay, cine: !!window.__mtScene?.cine, g: !!window.__mtScene?.v5fx?.guideBottom }));
    if (s.ph === 'day' && s.ov === 'none' && !s.cine) return true;
    if (s.cine || s.g || s.ov !== 'none') await a.tap(90, 150);
    await run(a, 20);
  }
  return false;
}
const give = (a, items) => a.page.evaluate((it) => { const c = window.__mtDay.craft; for (let i = 0; i < 4; i++) c.bag[i] = it[i] ? (it[i][0] === 'm' ? { k: 'mat', id: it[i].slice(2) } : { k: 'item', id: it[i].slice(2), left: 0, total: 0, active: false }) : null; }, items);
const geo = (a) => a.page.evaluate(() => { const s = window.__mtScene, f = s.craftFx; return { bx: f.bagX, by: f.bagY, deckTop: s.deck.layout.top, hand: s.deck.layout.hand, toast: s.toast.visible ? (() => { const b = s.toastBg.getBounds(); const c = s.cameras.main; return { t: s.toast.text, x: b.x - c.scrollX, y: b.y - c.scrollY, w: b.width, h: b.height, lines: s.toast.getBounds().height }; })() : null }; });
const overlap = (a) => a.page.evaluate(() => { const s = window.__mtScene, f = s.craftFx; const r = { pad: 0, act: 0, hud: {}, deck: 0, chips: [] };
  for (let y = f.bagY - 2; y < f.bagY + 19; y++) for (let x = f.bagX; x < f.bagX + 66; x++) { if (s.deck.hitPad(x, y)) r.pad++; if (s.deck.hitAction(x, y)) r.act++; if (s.deck.inDeck(x, y)) r.deck++; const h = s.hud.hitTest(x, y); if (h) r.hud[h] = (r.hud[h] || 0) + 1; }
  return r; });
(async () => {
  const br = await L.launch();
  for (const hand of ['left', 'right']) {
    const a = await game(br, 12, hand); await toDay(a);
    await give(a, ['m:mug', 'i:coffee', null, null]);
    for (let i = 0; i < 400; i++) { await run(a, 30); const s = await a.page.evaluate(() => [window.__mtDay.phase, window.__mtDay.leaveStage, window.__mtDay.playerAtSeat]); await a.page.evaluate(() => { window.__mtDay.floor.suspicion.value = 0; }); if (s[0] === 'leave' && s[1] === 'pack' && s[2]) break; }
    await run(a, 30);
    console.log(hand, JSON.stringify(await a.page.evaluate(() => [window.__mtDay.phase, window.__mtDay.leaveStage])), JSON.stringify(await geo(a)), JSON.stringify(a.errs));
    await a.shot(`${OUT}/${hand}-pack.png`); await a.ctx.close();
  }
  await br.close();
})();
