/** T-380(REQ-048): 20×26 화면 회귀. 개발 서버에서 qaBot으로 판을 돌리며 프레임마다 머리 위 표식·얼굴 겹침을 검사하고 장면을 캡처.
 * 사용: QA_DEV=<url> node t380-ui.cjs <이름,...> [출력폴더] */
const { L } = require('./t248-lib.cjs');
const OUT = process.argv[3] || __dirname + '/../../../qa/shots-t380';
const V360 = { width: 360, height: 640 }, V393 = { width: 393, height: 852 };
const S360 = '&safeTop=24', S393 = '&safeTop=59&safeBottom=34';
const C = {};
for (const [s, vp, safe] of [['s', V360, S360], ['l', V393, S393]]) {
  for (const [d, extra] of [[1, ''], [5, ''], [6, ''], [28, ''], [42, ''], [63, '']]) C[`d${d}${s}`] = { vp, day: d, q: `day=${d}&seed=a&qaBot=1${extra}${safe}` };
  C[`cloak${s}`] = { vp, day: 6, q: `day=6&seed=a&qaBot=1&items=cloak@3,move${safe}` };
  C[`sneak${s}`] = { vp, day: 8, q: `day=8&seed=b&qaBot=sneak${safe}` };
  C[`caught${s}`] = { vp, day: 6, q: `day=6&seed=a&qaEnd=caught&qaEndSec=6&qaBot=1${safe}` };
  C[`crack${s}`] = { vp, day: 29, q: `day=29&seed=a&qaBot=crack${safe}`, crack: true };
}
const SAMPLER = () => {
  const st = (window.__t = { n: 0, marks: 0, top: [], off: [], box: [], minTop: 999, face: [], cur: null, len: 0, moment: [], scenes: {}, flags: {}, npcFace: {}, npcShort: 0 });
  window.__sample = () => {
    const s = window.__mtScene, sim = window.__mtDay; if (!s || !sim || !s.sys.isActive()) return;
    st.n++;
    const cam = s.cameras.main, W = s.scale.gameSize.width;
    const rsv = s.topReservedBottom ? s.topReservedBottom() : null;
    const hint = s.hud?.hintBg?.visible ? s.hud.hintBg.getBounds() : null;
    const F = st.flags; const playing = s.overlay === 'none' && !s.cine;
    for (const [npc, v] of s.views) {
      for (const [o, kind] of [[v.mark, 'mark'], [v.bubble, 'bubble']]) {
        if (!o.visible || !o.active || !playing) continue;
        const b = o.getBounds(); const top = b.y - cam.scrollY, bot = b.bottom - cam.scrollY, x = b.x - cam.scrollX;
        const footOn = v.sprite.y - cam.scrollY > 40 && v.sprite.y - cam.scrollY < s.scale.gameSize.height - 40;
        if (kind === 'mark') { st.marks++; if (footOn) st.minTop = Math.min(st.minTop, +top.toFixed(1)); }
        if (!footOn) continue;
        const rec = { n: st.n, id: npc.def.id, kind, k: String(o.frame?.name ?? o.text), top: +top.toFixed(1), rsv: rsv && +rsv.toFixed(1), x: +x.toFixed(0), foot: +(v.sprite.y - cam.scrollY).toFixed(0) };
        if (top < 0 && st.off.length < 20) st.off.push(rec);
        if (kind === 'mark' && rsv !== null && top < rsv - 0.5) st.top.push(rec);
        if (hint && b.bottom > hint.y && b.y < hint.bottom && b.right > hint.x && b.x < hint.right) st.box.push(rec);
        if (kind === 'mark') { if (hint) F.markTut = 1; if (top < 70) F.markTop = 1; if (/alert/.test(rec.k)) F.alert = 1; if (/suspect/.test(rec.k)) F.suspect = 1; }
        else F.bubble = 1;
      }
      if (/\/found$/.test(String(v.sprite.anims.currentAnim?.key)) && v.sprite.visible && playing) F.found = 1;
      if (v.face) {
        const k = v.face.sp.visible ? String(v.face.sp.frame.name) : null, m = (st.npcFace[npc.def.id] ||= { k: null, len: 0 });
        if (k === m.k) m.len++; else { if (m.k && m.len <= 2) st.npcShort++; m.k = k; m.len = 1; }
        if (k) F['npc_' + k.split('_').pop()] = 1;
      }
    }
    const pf = s.playerFace;
    if (pf) {
      const k = pf.sp.visible ? String(pf.sp.frame.name).split('_').pop() : 'hidden';
      if (k === st.cur) st.len++; else { if (st.cur !== null) st.face.push([st.cur, st.len, String(s.player.anims.currentAnim?.key).split('/')[1]]); st.cur = k; st.len = 1; }
      if (k === 'tense' || k === 'relief') F['p_' + k] = 1;
      if (s.overlay === 'moment' && pf.sp.visible) { st.moment.push({ sy: s.player.scaleY, body: String(s.player.frame.name), face: k }); if (s.player.scaleY > 1.08) F.momentZoom = 1; }
      if (s.overlay === 'moment') st.scenes.moment = (st.scenes.moment || 0) + 1;
    }
    if (s.overlay === 'moment') F.moment = 1;
    if (/walk_/.test(String(s.player.anims.currentAnim?.key)) && playing) { const f = String(s.player.frame.name).match(/walk_\w+_(\d)/); if (f) { (st.scenes.walk ||= {})[f[1]] = 1; if (s.gameV4?.cloakFx?.visible || sim.cloak?.left > 0) { F.cloakWalk = 1; F['cloakWalk' + f[1]] = 1; } } }
    for (const o of s.occluders || []) if (o.img.alpha < 0.99) F.occluder = 1;
  };
  window.__run = (n) => { for (let i = 0; i < n; i++) { window.__step(1); window.__sample(); } };
};
(async () => {
  const br = await L.launch();
  for (const name of process.argv[2].split(',')) {
    const c = C[name];
    const a = await L.open(br, { vp: c.vp, q: c.q, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: c.day }) } });
    const adv = async (n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
    await a.boot(); await a.wait(400); await a.step(30);
    await a.shot(`${OUT}/${name}-title.png`);
    const inGame = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Game' || x.scene.key === 'Crackdown'));
    await a.tap(90, 218); await adv(20);
    for (let k = 0; k < 14 && !(await inGame()); k++) { await a.tap(90, 296); await adv(10); }
    await a.page.evaluate(SAMPLER);
    const shot = {}; let i = 0, cine = 0, res = false;
    for (i = 0; i < 1500; i++) {
      await a.page.evaluate(() => window.__run(5)); await a.wait(6);
      if (c.crack) {
        if (i % 40 === 5 && i < 600) await a.shot(`${OUT}/${name}-c${String(i).padStart(4, '0')}.png`);
        const done = await a.page.evaluate(() => window.__mtCrack?.phase === 'ended' || !!window.__mtCrack?.result);
        if (done) { for (let k = 0; k < 14; k++) { await a.page.evaluate(() => window.__run(40)); await a.wait(60); if (k % 2 === 0) await a.shot(`${OUT}/${name}-end${k}.png`); } res = true; break; }
        continue;
      }
      const s = await a.page.evaluate(() => ({ ov: window.__mtScene?.overlay, ph: window.__mtDay?.phase, f: window.__t.flags, cine: !!window.__mtScene?.cine }));
      for (const k of Object.keys(s.f)) if (!shot[k]) { shot[k] = 1; await a.shot(`${OUT}/${name}-${k}.png`); }
      if (s.cine && s.ph === 'ended' && i % 6 === 0 && cine < 8) await a.shot(`${OUT}/${name}-outro${cine++}.png`);
      if (s.ov === 'offer') { const b = await a.page.evaluate(() => window.__mtScene.buttons.filter((x) => x.b.bg.visible).map((x) => ({ x: x.b.x, y: x.b.y, w: x.b.w, h: x.b.h }))); const t = b[b.length - 1]; if (t) await a.tap(t.x + t.w / 2, t.y + t.h / 2); }
      if (s.ov === 'result') { await a.page.evaluate(() => window.__run(100)); await a.wait(300); await a.page.evaluate(() => window.__run(10)); await a.shot(`${OUT}/${name}-result.png`); res = true; break; }
    }
    const r = await a.page.evaluate(() => {
      const t = window.__t, d = window.__mtDay;
      const short = t.face.filter((x) => x[1] <= 2);
      const by = {}; for (let j = 1; j < t.face.length - 1; j++) { const [k, l] = t.face[j]; if (l <= 2) { const key = `${t.face[j - 1][0]}>${k}>${t.face[j + 1][0]}`; by[key] = (by[key] || 0) + 1; } }
      const mz = t.moment.filter((m) => m.sy > 1.03);
      return { frames: t.n, marks: t.marks, minMarkTop: t.minTop, underRsv: t.top.length, underRsvEx: t.top.slice(0, 3), offTop: t.off.length, offEx: t.off.slice(0, 3), inHint: t.box.length, inHintEx: t.box.slice(0, 3),
        faceSeg: t.face.length, faceShort: short.length, shortBy: by, npcShort: t.npcShort, walk: Object.keys(t.scenes.walk || {}).join(''), momentFrames: t.scenes.moment || 0, momentZoomFace: mz.length, mzEx: mz.slice(-1), flags: Object.keys(t.flags), out: d?.result && { o: d.result.outcome, s: d.result.stars } };
    });
    console.log(name, JSON.stringify({ reachedResult: res, ...r, errors: a.errs }));
    await a.ctx.close();
  }
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
