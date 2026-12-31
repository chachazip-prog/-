/** T-438 지도 프롤로그 화면 찍기. QA_DEV=http://localhost:5291/ node t438-prologue.cjs <저장 폴더> <일차,…> <폭x높이,…> [추가 쿼리] */
const L = require('./t245-lib.cjs');
const [out, days, vps, extra = '', only = ''] = process.argv.slice(2);
(async () => {
  const br = await L.launch();
  for (const vp of vps.split(',')) for (const day of days.split(',').map(Number)) {
    const [width, height] = vp.split('x').map(Number);
    const a = await L.open(br, { vp: { width, height }, q: `day=${day}&seed=a${extra}`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: Math.max(day, 6), stars: {} }) } });
    await a.boot();
    const scenes = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
    let s;
    await a.step(30); await a.shot(`${out}/title-${day}-${width}.png`); await a.tap(90, 218); await a.wait(100); await a.step(4);
    if (!(await scenes()).includes('Prep')) await a.tap(90, 218); // 승진 카드가 떠 있으면 한 번 더
    for (let k = 0; k < 60; k++) { await a.step(3); await a.wait(8); if ((await scenes()).includes('Prep')) break; }
    await a.step(10); await a.shot(`${out}/prep-${day}-${width}.png`);
    if (only === 'prep') { await a.tap(110, 30); await a.step(6); await a.shot(`${out}/prepcraft-${day}-${width}.png`); await a.ctx.close(); continue; }
    await a.tap(90, 296);
    const seen = new Set(); let log = [];
    for (let i = 0; i < 600; i++) {
      s = await a.page.evaluate(() => { const sc = window.__mtGame.scene.getScenes(true).find((x) => ['Game', 'Crackdown'].includes(x.scene.key) && x.sim) || null; const c = sc && sc.cine; const st = c && c.beats ? c.beats.filter((b) => b.at <= c.t + 1e-9).pop() : null; return { step: c && c.closing >= 0 ? 'close' : st ? st.step : c && c.cuts ? 'cut' : c === 'wait' ? 'wait' : null, age: st ? c.t - st.at : 0, sec: st ? st.sec : 0, ph: sc && sc.sim.phase }; });
      const key = s.step;
      if (key && key !== 'wait' && !seen.has(key) && (key === 'cut' || s.age >= s.sec * 0.75)) { seen.add(key); log.push(key); if (!only || only.split(',').includes(key)) await a.shot(`${out}/p-${day}-${width}-${log.length}${key}.png`); }
      if (s.ph === 'day') break;
      await a.step(1); if (s.step === 'wait' || !s.step) await a.wait(10);
    }
    await a.step(40); await a.shot(`${out}/p-${day}-${width}-day.png`);
    console.log(day, vp, log.join('>'), s.ph, a.errs.slice(0, 3).join(' | '), a.logs.filter((l) => /prologue|\[cine\]|fonts/.test(l)).join(' | '));
    await a.ctx.close();
  }
  await br.close();
})();
