/** T-306 8종 브라우저 재촬영(?lt=8, qaBot=1). vite 5179 필요. 인자: 일차들(쉼표)
 *  ⑤ 소음 경고·듣기, ⑥ 엘리베이터 실루엣, ⑦ 같이 퇴근 초대·따라가기, ⑧ 절전 덮개(상사·콘 밝기: 덮개 켬/끔 같은 프레임 비교) 첫 순간 스크린샷 */
const { L, scenes } = require('./t248-lib.cjs');
const SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots';
const days = (process.argv[2] || '8,20').split(',').map(Number); const lt = process.env.QA_LT || '8';
const R = { runs: [] };
const state = (a) => a.page.evaluate(() => {
  const d = window.__mtDay, s = window.__mtScene; if (!d) return null; const lt = d.localTension; const f = d.floor;
  const pv = lt && lt.powerView; const ps = d.content.localTension && d.content.localTension.powerSave;
  let bossDark = null;
  if (pv && ps && pv.age > 1.5) {
    const dark = new Set(); ps.zones.forEach((z, i) => { if ((pv.sensorLeft[i] || 0) <= 0) for (const t of z.tiles) dark.add(t.x + ',' + t.y); });
    const n = f.npcs.find((q) => q.gazeMultiplier > 0 && f.isOnScreen(q) && q.mode !== 'walk' && dark.has(Math.floor(q.x) + ',' + Math.floor(q.y)));
    if (n) bossDark = { id: n.def.id, x: n.x, y: n.y, cone: n.coneActive };
  }
  return { t: f.time, phase: d.phase, noise: lt ? lt.noiseLevel : null, warn: lt ? lt.noiseWarn : false, hear: lt && lt.noiseListener ? lt.noiseListener.def.id : null,
    elev: lt && lt.elevView ? lt.elevView.stage : null, cw: lt && lt.coWalkView ? (lt.coWalkView.stage || 'on') : null, cover: lt ? lt.coverNear : false,
    pvAge: pv ? pv.age : null, bossDark, ended: d.phase === 'ended', result: d.result ? d.result.outcome : null, st: lt ? lt.stats : null };
});
(async () => {
  const br = await L.launch();
  for (const day of days) {
    const run = { day, shots: [], errs: 0 };
    const a = await L.open(br, { q: `day=${day}&lt=${lt}&qaBot=1`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }) } });
    await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(20); }
    for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(20); } await a.tap(90, 296); }
    run.scenes = await scenes(a);
    const depth = await a.page.evaluate(() => { const s = window.__mtScene, fx = s.ltFx; return fx ? { power: fx.powerG ? fx.powerG.depth : null, cones: s.cones ? s.cones.depth : null } : null; });
    run.depth = depth;
    await a.page.evaluate(() => { const d = window.__mtDay; if (d) d.coWalkBot = true; });
    const seen = {}; const shot = async (name) => { const p = `${SHOTS}/t306-d${day}-${name}.png`; await a.shot(p); run.shots.push(p.split('/').pop()); };
    for (let i = 0; i < 1600; i++) {
      await a.step(3);
      const s = await state(a); if (!s) { await a.wait(20); continue; }
      if (s.warn && !seen.warn) { seen.warn = s.t; await shot('ng-warn'); }
      if (s.hear && !seen.hear) { seen.hear = { t: s.t, npc: s.hear }; await shot('ng-hear'); }
      if (s.elev && !seen['elev_' + s.elev]) { seen['elev_' + s.elev] = s.t; await shot('eb-' + s.elev); }
      if (s.cw && !seen.cw) { seen.cw = { t: s.t, stage: s.cw }; await shot('cw-start'); }
      if (s.cover && !seen.cover) { seen.cover = s.t; await shot('cw-follow'); }
      if (s.pvAge !== null && s.pvAge > 1.2 && !seen.power) { seen.power = s.t; await shot('ps-dark'); }
      if (s.bossDark && !seen.bossDark && s.pvAge > 2.5) {
        // 장면 멈춤(그리기만) → A 덮개 켬, B 덮개 끔, C 덮개 끔+상사 숨김. 상사 픽셀 = B≠C, 그중 A≠B 수 = 덮개가 상사를 어둡게 한 픽셀
        const b = await a.bx(); const z = b.w / 180;
        const box = await a.page.evaluate((id) => { const sc = window.__mtScene; const d = window.__mtDay; const n = d.floor.npcs.find((q) => q.def.id === id); const v = sc.views.get(n); const r = v.sprite.getBounds(); const cam = sc.cameras.main; sc.scene.pause(); return { x: r.x - cam.scrollX, y: r.y - cam.scrollY, w: r.width, h: r.height }; }, s.bossDark.id);
        const clip = { x: b.x + Math.max(0, Math.floor(box.x)) * z, y: b.y + Math.max(0, Math.floor(box.y)) * z, width: Math.ceil(box.w) * z, height: Math.ceil(box.h) * z };
        const render = () => a.page.evaluate(() => { window.__qa.now += 1000 / 60; window.__mtGame.loop.step(window.__qa.now); });
        await render(); const A = await a.page.screenshot({ clip });
        await a.page.evaluate(() => window.__mtScene.ltFx.powerG.setAlpha(0)); await render(); const B = await a.page.screenshot({ clip });
        await a.page.evaluate((id) => { const sc = window.__mtScene; const n = window.__mtDay.floor.npcs.find((q) => q.def.id === id); sc.views.get(n).sprite.setVisible(false); }, s.bossDark.id); await render(); const C = await a.page.screenshot({ clip });
        await a.page.evaluate((id) => { const sc = window.__mtScene; const n = window.__mtDay.floor.npcs.find((q) => q.def.id === id); sc.views.get(n).sprite.setVisible(true); sc.ltFx.powerG.setAlpha(1); sc.scene.resume(); }, s.bossDark.id);
        const fs = require('fs'); const base = `${SHOTS}/t306-d${day}-ps-boss`; fs.writeFileSync(base + 'A.png', A); fs.writeFileSync(base + 'B.png', B); fs.writeFileSync(base + 'C.png', C);
        await shot('ps-boss-dark');
        seen.bossDark = { ...s.bossDark, t: s.t, clipFiles: [base + 'A.png', base + 'B.png', base + 'C.png'] };
      }
      if (s.ended) { seen.result = s.result; seen.st = s.st ? { noise: s.st.noise && { triggers: s.st.noise.triggers, warns: s.st.noise.warns }, elevBoss: s.st.elevBoss, coWalk: s.st.coWalk, powerSave: s.st.powerSave } : null; break; }
    }
    run.seen = seen; run.errs = a.errs.length; run.errSamples = a.errs.slice(0, 3);
    await shot('end'); R.runs.push(run); await a.ctx.close();
  }
  await br.close(); console.log(JSON.stringify(R, null, 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
