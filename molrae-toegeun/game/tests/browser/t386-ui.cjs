/** T-386 BUG-081·082·084 화면 회귀. QA_DEV=<dev url> node t386-ui.cjs <출력폴더> */
const { L } = require('./t248-lib.cjs');
const OUT = process.argv[2];
const VP = { width: 393, height: 852 };
const fails = []; let pass = 0;
const check = (n, ok, d = '') => { if (ok) pass++; else fails.push(n); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); };
async function game(br, day, hand) {
  const progress = { unlockedDay: day === 5 ? 5 : 64, ...(hand ? { controlHand: hand } : {}) };
  const a = await L.open(br, { vp: VP, q: `day=${day}&seed=a&craft=1&safeTop=47&safeBottom=34${day === 5 ? '' : '&craftk=1'}`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify(progress) } });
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

/** 가방과 보이는 하단 패널(진행·공범 제안) 겹침 픽셀 */
const ov = (a) => a.page.evaluate(() => {
  const s = window.__mtScene, f = s.craftFx, d = window.__mtDay;
  const panelY = s.deck.layout.top - 22;
  const pShown = d.phase !== 'ended' && (!!d.activityView() || (d.phase === 'leave' && (d.leaveStage === 'pack' || d.leaveStage === 'gate')));
  const offer = !!d.offer && d.phase === 'day';
  const rects = [];
  if (pShown) rects.push([6, panelY, 168, 21]);
  if (offer) rects.push([6, panelY - 26, 168, 22]);
  let n = 0;
  for (const [x0, y0, w, h] of rects) n += Math.max(0, Math.min(f.bagX + 66, x0 + w) - Math.max(f.bagX, x0)) * Math.max(0, Math.min(f.bagY + 18, y0 + h) - Math.max(f.bagY, y0));
  return { n, bagX: f.bagX, bagY: f.bagY, panelY, pShown, offer, act: d.activityView()?.kind ?? null, label: s.hud.panelText.text, ph: d.phase, stage: d.leaveStage };
});
const setOffer = (a, on) => a.page.evaluate((v) => { const d = window.__mtDay; d.offer = v ? { missionId: 'coffee', left: Infinity, forced: true, textKey: 'npc.accomplice.offer' } : null; }, on);
const calm = (a) => a.page.evaluate(() => { window.__mtDay.floor.suspicion.value = 0; });
const hasBand = (a) => a.page.evaluate(() => !!window.__mtScene.craftFx.band);
const bag0 = (a) => a.page.evaluate(() => window.__mtDay.craft.bag[0]);
const findPt = (a, fn) => a.page.evaluate((name) => { const l = window.__mtScene.deck; for (let y = l.layout.top; y < 420; y += 2) for (let x = 0; x < 180; x += 2) if (l[name](x, y)) return { x: x + 6, y: y + 6 }; return null; }, fn);
/** 띠: 안쪽 아이콘별 조합, 밖(행동·패드·화면) 1탭 */
async function band(a, tag) {
  const open = async () => { await give(a, ['m:postit', 'm:pen', 'm:mirror', null]); await run(a, 6); const o = await ov(a); await a.tap(o.bagX + 9, o.bagY + 9); await run(a, 2); return hasBand(a); };
  for (let k = 0; k < 2; k++) {
    const up = await open();
    const h = up ? await a.page.evaluate((i) => window.__mtScene.craftFx.band.hits[i], k) : null;
    if (k === 0 && up) await a.shot(`${OUT}/${tag}-band.png`);
    if (!h) { check(`${tag} 띠 아이콘 ${k + 1} 조합`, false, '띠 없음'); continue; }
    await a.tap(h.x + h.w / 2, h.y + h.h / 2); await run(a, 4);
    const items = await a.page.evaluate(() => window.__mtDay.craft.bag.filter((s) => s && s.k === 'item').map((s) => s.id));
    check(`${tag} 띠 아이콘 ${k + 1} 탭 → ${h.recipe} 완성, 띠 닫힘`, items.length === 1 && items[0] === h.recipe && !(await hasBand(a)), JSON.stringify(items));
  }
}
async function outside(a, tag) {
  const open = async () => { await give(a, ['m:postit', 'm:pen', 'm:mirror', null]); await run(a, 6); const o = await ov(a); await a.tap(o.bagX + 9, o.bagY + 9); await run(a, 2); return hasBand(a); };
  await a.page.evaluate(() => { const sim = window.__mtDay; window.__pa = 0; if (!sim.__w) { sim.__w = 1; const o = sim.pressAction.bind(sim); sim.pressAction = (s) => { window.__pa++; return o(s); }; } });
  let up = await open(); const act = await findPt(a, 'hitAction');
  await a.page.evaluate(() => { window.__pa = 0; }); await a.tap(act.x, act.y); await run(a, 2);
  const n = await a.page.evaluate(() => window.__pa);
  check(`${tag} 띠 밖 행동 버튼 1탭: 닫힘 + pressAction 1회 + 조합 안 함`, up && !(await hasBand(a)) && n === 1 && (await bag0(a))?.k === 'mat', `n=${n}`);
  await run(a, 20);
  up = await open(); const pad = await findPt(a, 'hitPad');
  await a.page.evaluate(() => { const s = window.__mtScene; window.__pp = null; });
  const r = await a.page.evaluate(() => window.__mtScene.game.canvas.getBoundingClientRect().toJSON());
  const z = r.width / 180; await a.page.mouse.move(r.x + pad.x * z, r.y + pad.y * z); await a.page.mouse.down(); await a.wait(20); await a.step(2);
  const held = await a.page.evaluate(() => window.__mtScene.padPtr !== null);
  await a.page.mouse.up(); await a.step(2);
  check(`${tag} 띠 밖 패드 1탭: 닫힘 + 패드 입력 잡힘 + 조합 안 함`, up && !(await hasBand(a)) && held && (await bag0(a))?.k === 'mat', `held=${held}`);
  up = await open(); await a.tap(90, 150); await run(a, 2);
  check(`${tag} 띠 밖 게임 화면 1탭: 닫힘 + 조합 안 함`, up && !(await hasBand(a)) && (await bag0(a))?.k === 'mat');
}
(async () => {
  const br = await L.launch(); const errs = [];
  for (const hand of ['left', 'right']) {
    const a = await game(br, 12, hand); await toDay(a); await run(a, 200); await calm(a);
    const base = await ov(a);
    check(`${hand} 패널 없을 때 가방 제자리`, !base.pShown && base.bagY === base.panelY + 2, JSON.stringify(base));
    await outside(a, `${hand}`); await band(a, `${hand}`);
    // 공범 제안만
    await give(a, ['m:mug', 'i:coffee', null, null]); await setOffer(a, true); await run(a, 6);
    let o = await ov(a); await a.shot(`${OUT}/${hand}-offer.png`);
    check(`${hand} 공범 제안만: 겹침 0`, o.offer && o.n === 0, JSON.stringify(o));
    await setOffer(a, false);
    // 미션 진행 막대: 자리 간식
    const st = await a.page.evaluate(() => { const d = window.__mtDay; d.floor.player.teleport(d.content.playerSeat); return d.actionState(); });
    await run(a, 6); await calm(a);
    const ab = await findPt(a, 'hitAction'); await a.tap(ab.x, ab.y); await run(a, 6); await calm(a);
    o = await ov(a); await a.shot(`${OUT}/${hand}-mission.png`);
    check(`${hand} 미션 막대: 겹침 0`, o.pShown && !!o.act && o.n === 0, JSON.stringify(o) + ' ' + JSON.stringify(st));
    await setOffer(a, true); await run(a, 6);
    o = await ov(a); await a.shot(`${OUT}/${hand}-mission-offer.png`);
    check(`${hand} 미션 막대+공범 제안: 겹침 0`, o.pShown && o.offer && o.n === 0, JSON.stringify(o));
    await setOffer(a, false); await run(a, 6);
    // 막대가 떠 있는 동안의 띠(올라간 가방 위치)
    if ((await ov(a)).pShown) await band(a, `${hand} 막대 중`);
    // 짐 싸기
    await give(a, ['m:mug', 'i:coffee', null, null]);
    let maxN = 0, shot = false;
    for (let i = 0; i < 400; i++) {
      await run(a, 10); await calm(a);
      o = await ov(a); maxN = Math.max(maxN, o.n);
      if (o.ph === 'leave' && o.stage === 'pack' && o.pShown) { shot = true; break; }
      if (o.ph === 'leave' && o.stage === 'pack') await a.page.evaluate(() => { const d = window.__mtDay; d.floor.player.teleport(d.content.playerSeat); });
    }
    await a.shot(`${OUT}/${hand}-pack.png`);
    check(`${hand} 짐 싸기 막대: 겹침 0`, shot && o.n === 0, JSON.stringify(o));
    // 게이트 막대
    for (let i = 0; i < 100; i++) { await run(a, 10); await calm(a); o = await ov(a); maxN = Math.max(maxN, o.n); if (o.stage !== 'pack') break; }
    for (let i = 0; i < 100; i++) {
      if (o.stage === 'gate') break;
      await a.page.evaluate(() => { const d = window.__mtDay; d.floor.player.teleport(d.content.leave.gate.spot); });
      await run(a, 10); await calm(a); o = await ov(a); maxN = Math.max(maxN, o.n);
    }
    await run(a, 6); o = await ov(a); await a.shot(`${OUT}/${hand}-gate.png`);
    check(`${hand} 게이트 막대: 겹침 0`, o.stage === 'gate' && o.pShown && o.n === 0, JSON.stringify(o));
    check(`${hand} 판 전체 표본 겹침 최대 0`, maxN === 0, String(maxN));
    errs.push(...a.errs); await a.ctx.close();
  }
  // BUG-084: 5일 실제 화면, 방향키로 화장실까지
  {
    const a = await game(br, 5);
    await a.page.evaluate(() => { window.__toasts = []; window.__shown = []; const s = window.__mtScene, o = s.showToast.bind(s); s.showToast = (t, sec) => { window.__toasts.push(t); return o(t, sec); }; });
    await toDay(a); await calm(a);
    const info = await a.page.evaluate(() => {
      const d = window.__mtDay, f = d.floor, m = f.map, W = m.width;
      const ms = d.missions.find((x) => x.def.id === 'restroom') ?? d.missions[0], goal = d.missionStartTile(ms), from = f.player.tile;
      const prev = new Map([[from.y * W + from.x, -1]]), q = [from];
      while (q.length) { const c = q.shift(); if (c.x === goal.x && c.y === goal.y) break;
        for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) { const x = c.x + dx, y = c.y + dy, i = y * W + x; if (x < 0 || y < 0 || x >= W || y >= m.height || !m.walkable[i] || f.blockedForPlayer(x, y) || prev.has(i)) continue; prev.set(i, c.y * W + c.x); q.push({ x, y }); } }
      const path = []; for (let i = goal.y * W + goal.x; i !== undefined && i >= 0; i = prev.get(i)) path.unshift({ x: i % W, y: Math.floor(i / W) });
      return { id: ms.def.id, goal, from, path, mats: d.craft.floorMats.map((x) => ({ ...x })), fb: d.craft.placement.fallbacks };
    });
    console.log('  5일 path', info.path.map((p) => p.x + ',' + p.y).join(' '), JSON.stringify({ id: info.id, from: info.from, goal: info.goal, len: info.path.length, mats: info.mats, fb: info.fb }));
    await a.shot(`${OUT}/d5-start.png`);
    let held = null, k = 1; const trail = [];
    for (let i = 0; i < 900 && k < info.path.length; i++) {
      const p = await a.page.evaluate(() => ({ x: window.__mtDay.floor.player.x, y: window.__mtDay.floor.player.y }));
      const t = info.path[k], dx = t.x + 0.5 - p.x, dy = t.y + 0.5 - p.y;
      if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) { k++; continue; }
      const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp');
      if (key !== held) { if (held) await a.page.keyboard.up(held); await a.page.keyboard.down(key); held = key; }
      await a.step(2); await a.wait(3); await calm(a); if (i % 8 === 0) trail.push(await a.page.evaluate(() => { const p = window.__mtDay.floor.player; return p.tile.x + ',' + p.tile.y; }));
    }
    if (held) await a.page.keyboard.up(held); console.log('  trail', trail.join(' '));
    await run(a, 10);
    // 안내 문구는 HUD 힌트 칸(대기열). 표시될 때까지 보면서 기록
    const watch = async (re, shot) => { for (let i = 0; i < 120; i++) { const h = await a.page.evaluate(() => { const k = window.__mtScene.hud.hintKey; if (k && window.__shown[window.__shown.length - 1] !== k) window.__shown.push(k); return k; }); if (h && re.test(h)) { await run(a, 4); await a.shot(`${OUT}/${shot}`); return true; } await run(a, 10); await calm(a); } return false; };
    const pickQueued = await a.page.evaluate(() => window.__mtDay.hintsShown.has('craft.tut_pick')); check('5일: 첫 재료 안내(craft.tut_pick) 발생', pickQueued);
    const sawMake = await watch(/tut_make/, 'd5-tut-make.png');
    const s = await a.page.evaluate(() => ({ tile: window.__mtDay.floor.player.tile, bag: window.__mtDay.craft.bag.map((x) => x && x.id), toasts: window.__toasts }));
    await a.shot(`${OUT}/d5-arrived.png`);
    check('5일: 방향키로 화장실 도착, 재료 2개 주움', k >= info.path.length && s.bag.includes('mug') && s.bag.includes('mix'), JSON.stringify(s));
    check('5일: 조합 안내(craft.tut_make) 화면 표시', sawMake, JSON.stringify(await a.page.evaluate(() => window.__shown)));
    const o = await ov(a); await a.tap(o.bagX + 9, o.bagY + 9); await run(a, 6);
    const sawUse = await watch(/tut_use/, 'd5-tut-use.png');
    const t2 = await a.page.evaluate(() => ({ bag: window.__mtDay.craft.bag[0]?.id, toasts: window.__toasts.slice(-2) }));
    await a.shot(`${OUT}/d5-made.png`);
    check('5일: 가방 1탭으로 믹스커피 + 사용 안내(craft.tut_use)', t2.bag === 'coffee' && sawUse, JSON.stringify(t2) + ' ' + JSON.stringify(await a.page.evaluate(() => window.__shown)));
    errs.push(...a.errs); await a.ctx.close();
  }
  check('콘솔 에러 0', errs.length === 0, errs.slice(0, 5).join(' | '));
  await br.close();
  console.log(`\n${pass} 통과 / 실패 ${fails.length}${fails.length ? ': ' + fails.join(', ') : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
