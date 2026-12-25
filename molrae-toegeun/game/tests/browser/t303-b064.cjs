/** T-303 BUG-064 재촬영용(t298-lt 사본, 파일 이름만 t303-b064)(?lt=1). vite 5179 필요. 인자: 모드(play|hide) 일차들(쉼표)
 *  play: qaBot=1로 판 진행, ①복귀자(화면 안/화살표)·②잠깐만!·③줌(HUD 띠 픽셀 비교) 첫 순간 스크린샷
 *  hide: 봇 없이 DaySim.hideBot(내부 필드)을 잠깐 켜 숨는 곳까지 걸어가 숨긴 뒤 끔 → 숨음·확인 상사 기울이기 좌우 스크린샷 */
const { L, scenes } = require('./t248-lib.cjs');
const fs = require('fs');
const SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots';
const mode = process.argv[2] || 'play'; const days = (process.argv[3] || '7,9,11').split(',').map(Number);
const PNG = (buf) => buf; // 원본 버퍼 비교(같은 크기 PNG의 픽셀 비교는 page에서 함)
const R = { mode, runs: [] };
const state = (a) => a.page.evaluate(() => {
  const d = window.__mtDay, s = window.__mtScene; if (!d) return null; const lt = d.localTension; const fx = s && s.ltFx;
  const f = d.floor;
  const ret = f.npcs.filter((n) => n.def.role === 'returnee');
  return { t: f.time, phase: d.phase, stage: d.leaveStage, sus: f.suspicion.value,
    retOn: ret.filter((n) => f.isOnScreen(n)).length, retN: ret.length, retArrow: lt && lt.arrows ? (() => { try { return lt.arrows().length; } catch { return -1; } })() : -1,
    wait: lt && lt.waitView ? lt.waitView.stage : null, zoomAge: fx ? fx.zoomAge : -1, camZoom: s.cameras.main.zoom,
    hide: lt && lt.hideView ? lt.hideView.state : null, chk: lt && lt.checkView ? { st: lt.checkView.stage, left: lt.checkView.leanLeft, on: f.isOnScreen(lt.checkView.npc) } : null,
    st: lt ? lt.stats : null, ended: d.phase === 'ended', result: d.result ? d.result.outcome : null };
});
// HUD 띠(위 24px·아래 덱) 픽셀 비교: 캔버스에서 직접 읽음(논리 해상도 기준 행)
const hudShot = async (a) => { const b = await a.bx(); const z = b.w / 180; return a.page.screenshot({ clip: { x: b.x + 60 * z, y: b.y, width: 120 * z, height: 22 * z } }); };
const hudPixOld = (a) => a.page.evaluate(() => {
  const c = document.querySelector('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl');
  const W = c.width, H = c.height; const px = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px);
  const z = W / 180; const top = Math.round(24 * z); const out = [];
  // webgl은 아래가 0행 → 위 띠 = H-top..H
  for (let y = H - top; y < H; y++) for (let x = 0; x < W; x += 2) out.push(px[(y * W + x) * 4], px[(y * W + x) * 4 + 1]);
  return out.join(',');
});
(async () => {
  const br = await L.launch();
  for (const day of days) {
    const run = { day, shots: [], errs: 0 };
    const q = mode === 'play' ? `day=${day}&lt=1&qaBot=1` : `day=${day}&lt=1`;
    const a = await L.open(br, { q, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }) } });
    await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(20); }
    for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(20); } await a.tap(90, 296); }
    run.scenes = await scenes(a);
    const seen = {}; let prevHud = null, prevZoom = -1; const shot = async (name) => { const p = `${SHOTS}/t303-b064-d${day}-${name}.png`; await a.shot(p); run.shots.push(p.split('/').pop()); };
    let hideArmed = false, hideOffAt = -1;
    for (let i = 0; i < 1400; i++) {
      await a.step(mode === 'play' ? 3 : 4);
      const s = await state(a); if (!s) { await a.wait(20); continue; }
      if (mode === 'play') {
        if (s.retOn > 0 && !seen.ret) { seen.ret = s.t; await shot('ot-onscreen'); }
        if (s.retArrow > 0 && !seen.retArrow) { seen.retArrow = s.t; await shot('ot-arrow'); }
        if (s.wait === 'tell' && !seen.wtell) { seen.wtell = s.t; await shot('wc-tell'); }
        if (s.wait === 'decide' && !seen.wdec) { seen.wdec = s.t; await shot('wc-decide'); }
        if ((s.wait === 'dash' || s.wait === 'talk') && !seen.wres) { seen.wres = s.wait; await shot('wc-' + s.wait); }
        // ③ 줌: 시작 직전 HUD와 최대 줌 HUD 비교
        if (s.zoomAge < 0) prevHud = await hudShot(a);
        else if (s.camZoom > 1.05 && !seen.zoom) { const h = await hudShot(a); const same = !!prevHud && Buffer.compare(prevHud, h) === 0; if (!same) { fs.writeFileSync(`${SHOTS}/t303-b064-d${day}-gz-hud-before.png`, prevHud || Buffer.alloc(0)); fs.writeFileSync(`${SHOTS}/t303-b064-d${day}-gz-hud-zoom.png`, h); } seen.zoom = { t: s.t, camZoom: s.camZoom, hudStripIdentical: same }; await shot('gz-zoom'); }
      } else {
        // 08:30 이후 몇 초 뒤 숨는 곳으로
        if (!hideArmed && s.phase === 'day' && s.t > 6) { await a.page.evaluate(() => { window.__mtDay.hideBot = { minSuspicion: 0, maxTiles: 60 }; }); hideArmed = true; }
        if (s.hide === 'in' && hideOffAt < 0) { await a.page.evaluate(() => { window.__mtDay.hideBot = null; }); hideOffAt = s.t; await shot('hd-in'); seen.hideIn = s.t; }
        if (s.chk && !seen['chk_' + s.chk.st]) { seen['chk_' + s.chk.st] = { t: s.t, left: s.chk.left, on: s.chk.on }; if (s.chk.st === 'peekTell' || s.chk.st === 'tell' || s.chk.st === 'peek') await shot(`hd-chk-${s.chk.st}-${s.chk.left ? 'L' : 'R'}`); }
        if (hideOffAt >= 0 && !s.hide && !s.chk && s.t > hideOffAt + 12) { seen.hideStats = s.st && s.st.hide ? { entries: s.st.hide.entries, checks: s.st.hide.checks.map((c) => c.result), found: s.st.hide.found, spots: s.st.hide.spotTiles } : null; break; }
      }
      if (s.ended) { seen.result = s.result; break; }
    }
    run.seen = seen; run.errs = a.errs.length; run.errSamples = a.errs.slice(0, 3);
    await shot('end'); R.runs.push(run); await a.ctx.close();
  }
  await br.close(); console.log(JSON.stringify(R, null, 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
