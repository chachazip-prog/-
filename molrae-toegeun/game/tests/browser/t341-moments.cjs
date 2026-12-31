/** T-341 긴장 연출 QA(개발 서버 5179, mock). 인자: JSON {day,seed,moments,storage,qaEnd,qaEndSec,bot,maxSec,tapWin:[sec...],extra}
 *  스파이: 진동 호출(플랫폼 haptic 교체), 연출 update 래핑 → 프레임별 플레이어 배율·애니 배속·띠 호출·들썩·말풍선 배율, 흠칫/안도 횟수, 성공 연출 길이 */
const { L, scenes } = require('./t248-lib.cjs');
const cfg = JSON.parse(process.argv[2] || '{}');
(async () => {
  const br = await L.launch();
  const q = [`day=${cfg.day || 12}`, `seed=${cfg.seed || 'a'}`, cfg.bot === 0 ? '' : 'qaBot=' + (cfg.bot || 1), cfg.moments !== undefined ? `moments=${cfg.moments}` : '', cfg.qaEnd ? `qaEnd=${cfg.qaEnd}&qaEndSec=${cfg.qaEndSec || 4}` : '', cfg.extra || ''].filter(Boolean).join('&');
  const a = await L.open(br, { q, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), ...(cfg.storage || {}) } });
  await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(20); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(20); } await a.tap(90, 296); }
  const out = { cfg, q, scenes: await scenes(a) };
  out.hook = await a.page.evaluate(async () => {
    const m = await import('/src/platform/index.ts'); const p = m.getPlatform(); window.__hap = []; const t0 = () => window.__qa.now;
    p.haptic = (k) => window.__hap.push([+(t0() / 1000).toFixed(2), k]);
    const s = window.__mtScene, fx = s.momentFx; if (!fx) return { fx: false };
    const R = window.__rec = { frames: 0, scaleNon1: 0, animNon1: 0, slowFrames: 0, bandPx: 0, hopFrames: 0, bubbleScaled: 0, stampScaleNon1: 0, spot: { full: 0, mark: 0 }, relief: 0, brinkEnter: 0, talkWarn: 0, talk: 0, nod: 0, winStart: null, winDone: null, winMaxAge: 0, caughtStart: null, maxScale: 1, minAnim: 1, cutinFrames: 0, overlays: [], startFull: null, pulseMin: null, nodHz: null, nodHzMax: 0, clockHz: null };
    const tr = fx.tr, ts = tr.step.bind(tr);
    tr.step = (i) => { const o = ts(i); if (o.spotted === 'full') R.spot.full++; else if (o.spotted === 'mark') R.spot.mark++; if (o.relief) R.relief++; if (o.brinkEnter) R.brinkEnter++; return o; };
    const bd = fx.band.bind(fx); fx.band = (px, c, al) => { if (Math.round(Math.min(fx.def.fairness.maxLetterboxPx, px)) > 0) R.bandPx++; return bd(px, c, al); };
    for (const n of ['onTalkWarn', 'onTalk', 'onNod']) { const f = fx[n].bind(fx); fx[n] = (...x) => { R[n === 'onTalkWarn' ? 'talkWarn' : n === 'onTalk' ? 'talk' : 'nod']++; return f(...x); }; }
    const sw = fx.startWin.bind(fx); fx.startWin = (o) => { R.winStart = window.__qa.now; R.winFull = o.full; return sw(o); };
    const sc = fx.startCaught.bind(fx); fx.startCaught = (o) => { R.caughtStart = window.__qa.now; R.caughtFull = o.full; return sc(o); };
    const upd = fx.update.bind(fx);
    fx.update = (dt, ctx) => {
      upd(dt, ctx); R.frames++;
      const pl = s.player; if (Math.abs(pl.scaleX - 1) > 1e-6) { R.scaleNon1++; R.maxScale = Math.max(R.maxScale, pl.scaleX); }
      if (pl.anims.timeScale > 0 && pl.anims.timeScale < 1) R.slowFrames++; if (Math.abs(pl.anims.timeScale - 1) > 1e-6) { R.animNon1++; R.minAnim = Math.min(R.minAnim, pl.anims.timeScale); }
      if (fx.hop && fx.hop.left > 0) R.hopFrames++;
      if (fx.scaled && fx.scaled.size > 0) R.bubbleScaled++;
      const st = fx.start && fx.start.stamp; if (st && Math.abs(st.bg.scaleX - 1) > 1e-6) R.stampScaleNon1++;
      if (R.startFull === null && fx.start) R.startFull = fx.start.full;
      const w = fx.win; if (w) { R.winMaxAge = Math.max(R.winMaxAge, w.age); if (w.done && R.winDone === null) R.winDone = window.__qa.now; }
      const nh = fx.nodPulseHz; if (nh !== null) R.nodHzMax = Math.max(R.nodHzMax, nh); const ca = fx.clockAlert; if (ca) R.clockHz = ca[1];
      const ov = s.overlay; if (ov === 'cutin') R.cutinFrames++;
    };
    return { fx: true };
  });
  // 진행: 봇이 판을 끝낼 때까지. 성공 연출 중 탭 시도
  let resAt = null, tapped = 0; const maxFrames = (cfg.maxSec || 300) * 60; let frames = 0;
  const tapWin = cfg.tapWin || [];
  while (frames < maxFrames) {
    await a.step(6); frames += 6;
    const st = await a.page.evaluate(() => { const s = window.__mtScene, d = window.__mtDay, fx = s && s.momentFx; return { ov: s && s.overlay, ended: d && d.phase === 'ended', age: fx && fx.win ? fx.win.age : null, done: fx && fx.win ? fx.win.done : null, now: window.__qa.now }; });
    if (st.ended && resAt === null) resAt = st.now;
    if (cfg.tapWin && st.ov === 'moment' && st.age !== null && tapped < tapWin.length && st.age >= tapWin[tapped]) { await a.tap(90, 150); tapped++; }
    if (st.ended && (st.ov === 'result' || st.ov === 'offer' || st.ov === 'continue' || (st.ov !== 'moment' && st.ov !== 'cutin' && st.ov !== 'busy' && st.ov !== 'none' && st.ov !== 'excuse'))) { await a.step(30); break; }
    if (st.ended && resAt !== null && st.now - resAt > 9000) break;
  }
  out.final = await a.page.evaluate(() => { const d = window.__mtDay, r = d && d.result; return { phase: d && d.phase, result: r ? { outcome: r.outcome, timeSec: +r.timeSec.toFixed(3), slack: r.slackPoints, stars: r.stars, susp: r.suspicion } : null, overlay: window.__mtScene.overlay }; });
  out.rec = await a.page.evaluate(() => window.__rec); out.hap = await a.page.evaluate(() => window.__hap); out.hapCalls = await a.page.evaluate(async () => (await import('/src/state/fxSettings.ts')).hapticCalls);
  out.fatigue = await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.moments.v1'));
  out.moLogs = a.logs.filter((l) => /\[moments\]|\[qa\] result/.test(l)); out.errs = a.errs;
  if (cfg.shot) await a.shot(cfg.shot);
  console.log(JSON.stringify(out)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
