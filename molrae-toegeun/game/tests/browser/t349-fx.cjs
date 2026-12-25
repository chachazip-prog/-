/** T-349 효과음·움직임 계측. 인자 JSON {day,setting,reduce,end,seed} */
const { L, scenes, btns } = require('./t248-lib.cjs'); const cfg = JSON.parse(process.argv[2] || '{}');
(async () => {
  const br = await L.launch();
  const st = { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), 'mt-mock:mt.cine.setting.v1': cfg.setting || 'full' }; if (cfg.reduce) st['mt-mock:mt.fx.reduce.v1'] = 'on';
  const a = await L.open(br, { q: `day=${cfg.day || 12}&seed=${cfg.seed || 'a'}&qaBot=1${cfg.end ? `&qaEnd=${cfg.end}&qaEndSec=5` : ''}`, storage: st });
  await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
  await a.page.evaluate(async () => { const m = await import('/src/audio/audio.ts'); const au = m.audio; window.__sfx = []; const o = au.sfx.bind(au); au.sfx = (k, v, ...r) => { window.__sfx.push([+(window.__qa.now / 1000).toFixed(2), k, v]); return o(k, v, ...r); }; const kn = au.knows.bind(au); window.__knows = (k) => kn(k); });
  const R = { sfx: [], sc: 0, al: 0, anim: 0, frames: 0, maxSc: 1 }; let seenOut = false, shot = 0;
  for (let i = 0; i < 3000; i++) {
    await a.step(i < 200 ? 3 : 6); if (i % 10 === 0) await a.wait(3);
    const s = await a.page.evaluate(() => { const g = window.__mtScene; const c = g.cine; const o = { ov: g.overlay, ph: window.__mtDay.phase, now: window.__qa.now, has: false, sc: 0, al: 0, an: 0, mx: 1 };
      if (c && c !== 'wait' && c.live && c.live.board) { o.has = true; for (const r of [...c.live.board.rows, c.live.board.stampRow].filter(Boolean)) for (const e of r.objs) { if (Math.abs(e.o.scaleX - 1) > 1e-6) { o.sc++; o.mx = Math.max(o.mx, e.o.scaleX); } if (e.o.visible && e.o.alpha < 0.999) o.al++; } for (const e of c.live.objs) if (e.anims && e.anims.isPlaying) o.an++; if (c.live.actors) for (const x of c.live.actors) if (x.sp.anims.isPlaying) o.an++; }
      return o; });
    if (s.ph === 'ended' && s.ov === 'cine') seenOut = true;
    if (s.has) { R.frames++; if (s.sc) R.sc++; if (s.al) R.al++; if (s.an) R.anim++; R.maxSc = Math.max(R.maxSc, s.mx); }
    if (s.ov === 'offer') { const nb = await btns(a); const t = nb[nb.length - 1]; await a.tap(t.x + t.w / 2, t.y + t.h / 2); }
    if (cfg.shots && seenOut && s.ph === 'ended' && s.ov === 'cine' && i % 6 === 0 && shot < 12) await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-${cfg.tag}-${shot++}.png`);
    if (s.ov === 'result') { await a.step(90); await a.wait(100); if (cfg.shots) await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-${cfg.tag}-result.png`); break; }
  }
  R.sfx = await a.page.evaluate(() => window.__sfx); R.errs = a.errs.length; R.cine = a.logs.filter((l) => /\[cine\] outro/.test(l));
  const rs = R.sfx.filter((x) => /sfx_pop|jingle/.test(x[1])); R.pops = rs.length; R.dist = (() => { const m = {}; for (const x of R.sfx) m[x[1]] = (m[x[1]] || 0) + 1; return m; })();
  console.log(JSON.stringify({ cfg, ...R, sfx: R.sfx.filter((x) => /sfx_pop|jingle|mission|clockout|ding|fanfare|sting/.test(x[1])).slice(-12) })); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
