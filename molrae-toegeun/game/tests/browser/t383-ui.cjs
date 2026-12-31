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
  const all = [];
  for (const hand of ['right', 'left']) {
    const a = await game(br, 12, hand); all.push(a);
    check(`${hand} 판 진입`, await toDay(a));
    await run(a, 60);
    const g = await geo(a);
    check(`${hand} 가방 위치(패드 쪽 끝, 조작대 바로 위)`, g.hand === hand && (hand === 'right' ? g.bx === 180 - 68 : g.bx === 2) && g.by + 18 <= g.deckTop, JSON.stringify({ bx: g.bx, by: g.by, deckTop: g.deckTop, hand: g.hand }));
    await give(a, ['m:mug', 'm:mix', 'm:postit', null]); await run(a, 6);
    let o = await overlap(a);
    check(`${hand} 조작대 패드·행동 버튼 판정과 겹침 없음`, o.pad === 0 && o.act === 0 && o.deck === 0, JSON.stringify(o));
    await a.shot(`${OUT}/${hand}-bag.png`);
    // 가방 탭: 걷는 중(방향키 누른 채)에 눌러도 계속 걷고 위장 안 됨
    let key = 'ArrowLeft', pre;
    for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
      key = k; await a.page.keyboard.down(k); await run(a, 24);
      if (await a.page.evaluate(() => window.__mtDay.floor.player.mode === 'moving')) break;
      await a.page.keyboard.up(k); await run(a, 6);
    }
    const st = () => a.page.evaluate(() => { const p = window.__mtDay.floor.player; return { m: p.mode, x: +p.x.toFixed(2), y: +p.y.toFixed(2), pad: window.__mtDay.padInput, post: window.__mtDay.posture, paused: p.paused, bag: window.__mtDay.craft.bag.map((s) => s && s.id) }; });
    pre = await st();
    await a.tap(g.bx + 9, g.by + 9); await run(a, 6);
    const post = await st();
    await a.page.keyboard.up(key);
    check(`${hand} 걷는 중 상태 확보`, pre.m === 'moving', JSON.stringify(pre));
    check(`${hand} 가방 탭으로 조합(1탭)`, post.bag[0] === 'coffee', JSON.stringify(post.bag));
    check(`${hand} 가방 탭이 정지·위장이 아님(패드 입력 유지)`, post.pad === pre.pad && post.m === 'moving' && !post.paused && (post.x !== pre.x || post.y !== pre.y), `${JSON.stringify(pre)} -> ${JSON.stringify(post)}`);
    await run(a, 4);
    const t = await geo(a); await a.shot(`${OUT}/${hand}-toast-coffee.png`);
    console.log('  토스트', JSON.stringify(t.toast));
    // 띠: 공유 재료(포스트잇 = 볼펜·손거울)
    await run(a, 200);
    await give(a, ['m:postit', 'm:pen', 'm:mirror', null]); await run(a, 6);
    await a.tap(g.bx + 9, g.by + 9); await run(a, 2);
    const hasBand = () => a.page.evaluate(() => !!window.__mtScene.craftFx.band);
    check(`${hand} 짝 둘 → 고르기 띠`, await hasBand());
    await a.shot(`${OUT}/${hand}-band.png`);
    // 띠 밖 탭 = 띠만 닫고 평소 처리(조작 버튼)
    const act = await a.page.evaluate(() => { const l = window.__mtScene.deck; for (let y = window.__mtScene.deck.layout.top; y < 420; y += 2) for (let x = 0; x < 180; x += 2) if (l.hitAction(x, y)) return { x: x + 6, y: y + 6 }; return null; });
    await a.page.evaluate(() => { const sim = window.__mtDay; window.__pa = 0; const o = sim.pressAction.bind(sim); sim.pressAction = (s) => { window.__pa++; return o(s); }; });
    console.log('  행동 버튼 좌표', JSON.stringify(act), JSON.stringify(await a.page.evaluate((p) => ({ pad: window.__mtScene.deck.hitPad(p.x, p.y), act: window.__mtScene.deck.hitAction(p.x, p.y), ov: window.__mtScene.overlay, ph: window.__mtDay.phase, actPtr: window.__mtScene.actPtr }), act)));
    await a.tap(act.x, act.y); await run(a, 2);
    { const closed = !(await hasBand()), n = await a.page.evaluate(() => window.__pa); check(`${hand} 띠 밖(행동 버튼) 탭: 버튼이 바로 동작`, n === 1, `pressAction ${n}`); console.log(`  (참고) 띠 닫힘 ${closed}`); }
    await a.tap(g.bx + 9, g.by + 9); await run(a, 2);
    await a.tap(90, 150); await run(a, 2);
    check(`${hand} 띠 밖(게임 화면) 탭: 띠 닫힘, 조합 안 함`, !(await hasBand()) && (await a.page.evaluate(() => window.__mtDay.craft.bag[0].k)) === 'mat');
    await a.tap(g.bx + 9, g.by + 9); await run(a, 130);
    check(`${hand} 띠 2초 뒤 닫힘`, !(await hasBand()));
    await a.tap(g.bx + 9, g.by + 9); await run(a, 2);
    const h0 = await a.page.evaluate(() => window.__mtScene.craftFx.band.hits[0]);
    await a.tap(h0.x + h0.w / 2, h0.y + h0.h / 2); await run(a, 4);
    check(`${hand} 띠에서 고르면 완성`, (await a.page.evaluate(() => window.__mtDay.craft.bag[0]?.k)) === 'item');
    if (hand === 'right') {
      // 6종 첫 완성 토스트
      const R = [['stamp', 'ink'], ['postit', 'pen'], ['mug', 'mix'], ['mirror', 'postit'], ['clip', 'pen'], ['clip', 'stamp']];
      const ids = ['stamp_set', 'plan', 'coffee', 'mirror', 'clip', 'report'];
      for (let k = 0; k < 6; k++) {
        await run(a, 200);
        await a.page.evaluate(() => window.__mtDay.craft.made.clear());
        await give(a, [`m:${R[k][0]}`, `m:${R[k][1]}`, null, null]); await run(a, 4);
        await a.page.evaluate((id) => { const s = window.__mtScene; const r = window.__mtDay.craftChoose(0, id); }, ids[k]); await run(a, 6);
        const tt = await geo(a); await a.shot(`${OUT}/toast-${ids[k]}.png`);
        const lines = tt.toast ? tt.toast.t.split('\n').length : 0;
        const rows = tt.toast ? Math.round(tt.toast.h) : 0;
        check(`토스트 ${ids[k]}: 제목 + 설명 2줄 이하, 화면 안`, tt.toast && lines <= 3 && tt.toast.x >= 0 && tt.toast.x + tt.toast.w <= 180 && tt.toast.y >= 0, `${JSON.stringify(tt.toast && tt.toast.t)} h=${rows} y=${tt.toast && tt.toast.y} 가방y=${tt.by}`);
      }
      // 사용·지속 막대
      await give(a, ['i:mirror', 'i:clip', 'i:coffee', 'i:report']); await run(a, 4);
      for (let i = 0; i < 2; i++) { await a.tap(g.bx + 9 + 16 * i, g.by + 9); await run(a, 30); }
      await a.shot(`${OUT}/active-bars.png`);
      check('지속 효과 2종 활성', await a.page.evaluate(() => window.__mtDay.craft.bag[0].active && window.__mtDay.craft.bag[1].active));
      // 바닥 재료 보이게: 첫 재료 옆으로 이동
      await a.page.evaluate(() => { const s = window.__mtDay, m = s.craft.floorMats[0]; if (m) { s.floor.player.teleport({ x: m.x, y: m.y + 1 }); s.floor.camera?.snap(s.floor.player.y, s.floor.player.x); } });
      await run(a, 20); await a.shot(`${OUT}/floor-mat.png`);
      // 가득 참
      await give(a, ['m:mug', 'm:mug', 'm:mug', 'm:mug']);
      await a.page.evaluate(() => { const s = window.__mtDay, m = s.craft.floorMats[0]; if (m) s.floor.player.teleport({ x: m.x, y: m.y }); }); await run(a, 6);
      const ft = await geo(a); check('가방 꽉 참 토스트', /꽉/.test(ft.toast?.t ?? ''), ft.toast?.t);
      await a.shot(`${OUT}/bag-full.png`);
    }
    await a.ctx.close();
  }
  // 5일 튜토리얼 화면, 7일 고지
  for (const d of [5, 7]) {
    const a = await game(br, d); all.push(a);
    await run(a, 30); await a.shot(`${OUT}/d${d}-intro.png`);
    const banner = await a.page.evaluate(() => window.__mtScene.banner.text);
    console.log(`  ${d}일 배너`, JSON.stringify(banner));
    await toDay(a); await run(a, 90); await a.shot(`${OUT}/d${d}-play.png`);
    if (d === 7) check('7일 인트로 고지 문구', /판마다/.test(banner));
    await a.ctx.close();
  }
  const errs = all.flatMap((a) => a.errs);
  check('콘솔 에러 0', errs.length === 0, errs.slice(0, 5).join(' | '));
  console.log(`\n${pass} PASS / ${fails.length} FAIL`);
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
