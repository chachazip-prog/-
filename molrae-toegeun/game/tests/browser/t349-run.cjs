/** T-349 공용: 개발 서버(5179) 한 판 실행·인트로/결과 연출 길이 계측. run(br, cfg) */
const { L, scenes } = require('./t248-lib.cjs');
exports.L = L;
exports.run = async (br, cfg) => {
  const q = [`day=${cfg.day}`, `seed=${cfg.seed || 'a'}`, cfg.bot === 0 ? '' : 'qaBot=' + (cfg.bot || 1), cfg.extra || ''].filter(Boolean).join('&');
  const storage = { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 64 }), ...(cfg.setting ? { 'mt-mock:mt.cine.setting.v1': cfg.setting } : {}), ...(cfg.storage || {}) };
  const a = await L.open(br, { q, storage });
  await a.boot(); await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(10); await a.wait(10); }
  for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) { for (let i = 0; i < 10; i++) { await a.step(10); await a.wait(10); } await a.tap(90, 296); }
  const out = { cfg, ev: [] };
  let prev = null, introStart = null, introEnd = null, outStart = null, outEnd = null, shotIntro = 0, shotOut = 0;
  let frames = 0;
  while (frames < (cfg.maxSec || 400) * 60) {
    await a.step(3); frames += 3; if (frames % 30 === 0) await a.wait(3);
    const s = await a.page.evaluate(() => { const gs = window.__mtGame.scene.getScenes(true); const g = gs.find((x) => x.cine !== undefined); const d = window.__mtCrack && g && g.scene.key === 'Crackdown' ? window.__mtCrack : window.__mtDay; if (!g || !d) return null; return { now: window.__qa.now, cine: g.cine === null ? 'n' : g.cine === 'wait' ? 'w' : 'p', ov: g.overlay || 'x', ph: d.phase, res: !!(g.resultShown || (g.resultObjs && g.resultObjs.length)) }; });
    if (!s) continue;
    const key = s.cine + s.ov + s.ph;
    if (key !== prev) { out.ev.push([+(s.now / 1000).toFixed(2), s.cine, s.ov, s.ph]); prev = key; }
    if (s.cine !== 'n' && s.ph === 'intro' && introStart === null) introStart = s.now;
    if (introStart !== null && introEnd === null && s.cine === 'n') introEnd = s.now;
    if (cfg.shots && introStart !== null && introEnd === null && s.now - introStart > shotIntro * 1000 + 1) { await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-${cfg.tag}-in${shotIntro}.png`); shotIntro += cfg.shotEvery || 0.5; }
    const isOut = s.ph === 'ended' && s.cine !== 'n';
    if (isOut && outStart === null) outStart = s.now;
    if (cfg.shots && outStart !== null && outEnd === null && s.now - outStart > shotOut * 1000 + 1) { await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-${cfg.tag}-out${shotOut}.png`); shotOut += cfg.shotEvery || 0.5; }
    if (outStart !== null && outEnd === null && !isOut) outEnd = s.now;
    if (cfg.tapIntro !== undefined && introStart !== null && introEnd === null && !out.tapped && s.now - introStart >= cfg.tapIntro * 1000) { await a.tap(90, 150); out.tapped = +((window_now = (await a.page.evaluate(() => window.__qa.now))) - introStart).toFixed(0); }
    if (outEnd !== null && s.now - outEnd > 100) { await a.step(120); await a.wait(200); await a.step(60); break; }
  }
  out.introSec = introStart !== null && introEnd !== null ? +((introEnd - introStart) / 1000).toFixed(2) : null;
  out.outroSec = outStart !== null && outEnd !== null ? +((outEnd - outStart) / 1000).toFixed(2) : null;
  out.res = await a.page.evaluate(() => { const r = (window.__mtCrack && window.__mtCrack.result && window.__mtCrack.phase === 'ended' ? window.__mtCrack : window.__mtDay).result; return r ? { o: r.outcome, st: r.stars, by: r.caughtBy } : null; });
  out.cine = a.logs.filter((l) => /\[cine\]/.test(l)); out.goals = a.logs.filter((l) => /\[goals\]/.test(l)); out.errs = a.errs;
  if (cfg.shotEnd) await a.shot(`/home/user/-/molrae-toegeun/qa/screenshots/t349-${cfg.tag}-result.png`);
  out.a = a; return out;
};
