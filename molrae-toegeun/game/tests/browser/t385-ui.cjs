/** T-385 BUG-081(가방 vs 하단 진행 패널 겹침 0)·BUG-082(행동 버튼 탭으로 띠 닫힘) 확인. QA_DEV=<dev url> node t385-ui.cjs <출력폴더> */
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
/** 가방(66×18, 띠 탭 여유 -2) vs 하단 패널(진행 패널 21px, 공범 제안 22px) 겹치는 픽셀 수 */
const ov = (a) => a.page.evaluate(() => {
  const s = window.__mtScene, f = s.craftFx, d = window.__mtDay, top = s.hud.bottomPanelsTop();
  const H = 852 * 180 / 393; const panelY = s.deck.layout.top - 22;
  const rects = [];
  const pShown = d.phase !== 'ended' && (!!d.activityView() || (d.phase === 'leave' && (d.leaveStage === 'pack' || d.leaveStage === 'gate')));
  if (pShown) rects.push([6, panelY, 168, 21]);
  if (d.offer && d.phase === 'day') rects.push([6, panelY - 26, 168, 22]);
  let n = 0;
  for (const [x0, y0, w, h] of rects) { const ix = Math.max(0, Math.min(f.bagX + 66, x0 + w) - Math.max(f.bagX, x0)), iy = Math.max(0, Math.min(f.bagY + 18, y0 + h) - Math.max(f.bagY, y0)); n += ix * iy; }
  const lb = s.hud.panelText.getBounds();
  return { n, bagX: f.bagX, bagY: f.bagY, panelY, top, pShown, label: s.hud.panelText.text, lab: [Math.round(lb.x), Math.round(lb.y), Math.round(lb.width), Math.round(lb.height)], stage: d.leaveStage, ph: d.phase, H };
});
(async () => {
  const br = await L.launch();
  for (const hand of ['left', 'right']) {
    const a = await game(br, 12, hand); await toDay(a);
    const g0 = await ov(a);
    // BUG-082: 띠 → 행동 버튼 탭
    await give(a, ['m:postit', 'm:pen', 'm:mirror', null]); await run(a, 6);
    await a.tap(g0.bagX + 9, g0.bagY + 9); await run(a, 2);
    const hasBand = () => a.page.evaluate(() => !!window.__mtScene.craftFx.band);
    check(`${hand} 짝 둘 → 고르기 띠`, await hasBand());
    const act = await a.page.evaluate(() => { const l = window.__mtScene.deck; for (let y = l.layout.top; y < 420; y += 2) for (let x = 0; x < 180; x += 2) if (l.hitAction(x, y)) return { x: x + 6, y: y + 6 }; return null; });
    await a.page.evaluate(() => { const sim = window.__mtDay; window.__pa = 0; const o = sim.pressAction.bind(sim); sim.pressAction = (s) => { window.__pa++; return o(s); }; });
    await a.tap(act.x, act.y); await run(a, 2);
    check(`${hand} 행동 버튼 탭: 띠 닫힘 + 버튼 1회 동작 + 조합 안 함`, !(await hasBand()) && (await a.page.evaluate(() => window.__pa)) === 1 && (await a.page.evaluate(() => window.__mtDay.craft.bag[0].k)) === 'mat');
    // 패드 탭도 띠 닫힘
    await a.tap(g0.bagX + 9, g0.bagY + 9); await run(a, 2);
    const pad = await a.page.evaluate(() => { const l = window.__mtScene.deck; for (let y = l.layout.top; y < 420; y += 2) for (let x = 0; x < 180; x += 2) if (l.hitPad(x, y)) return { x: x + 8, y: y + 8 }; return null; });
    const had = await hasBand();
    await a.tap(pad.x, pad.y); await run(a, 2);
    check(`${hand} 패드 탭: 띠 닫힘`, had && !(await hasBand()));
    await give(a, [null, null, null, null]); await run(a, 4);
    // BUG-081: 근무 중(패널 없음) 가방 제자리, 짐 싸기 중 겹침 0
    check(`${hand} 패널 없을 때 가방 제자리`, g0.top === null && g0.bagY === g0.panelY + 22 - 20, JSON.stringify(g0));
    await give(a, ['m:mug', 'i:coffee', null, null]);
    let maxN = 0, seen = 0;
    for (let i = 0; i < 400; i++) {
      await run(a, 30); await a.page.evaluate(() => { window.__mtDay.floor.suspicion.value = 0; });
      const o = await ov(a); maxN = Math.max(maxN, o.n); if (o.pShown) seen++;
      if (o.ph === 'leave' && o.stage === 'pack' && (await a.page.evaluate(() => window.__mtDay.playerAtSeat))) break;
    }
    await run(a, 30);
    const p = await ov(a);
    console.log(' ', hand, JSON.stringify(p), JSON.stringify(a.errs));
    await a.shot(`${OUT}/${hand}-pack.png`);
    check(`${hand} 가방 챙기는 중: 가방·패널 겹침 0`, p.stage === 'pack' && p.pShown && p.n === 0 && p.bagY + 18 <= p.panelY, `bagY ${p.bagY} panelY ${p.panelY}`);
    check(`${hand} 판 진행 중 패널 표시 프레임(${seen}회 표본) 겹침 최대 0`, maxN === 0, String(maxN));
    check(`${hand} 콘솔 에러 0`, a.errs.length === 0, JSON.stringify(a.errs.slice(0, 3)));
    await a.ctx.close();
  }
  await br.close();
  console.log(`\n${pass} 통과 / 실패 ${fails.length}${fails.length ? ': ' + fails.join(', ') : ''}`);
})();
