/** T-407: 인트로 동안 분위기 줄(banner) 표시 여부 추적. QA_DEV=<url> node t407-intro.cjs <출력폴더> <일차> */
const L = require('./t245-lib.cjs');
(async () => {
  const br = await L.launch(); const day = Number(process.argv[3] || 57), OUT = process.argv[2];
  const a = await L.open(br, { q: `day=${day}&seed=a&qaBot=crack&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
  const adv = async (n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
  await a.boot(); await a.wait(300); await a.step(30);
  const inGame = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Crackdown'));
  await a.tap(90, 218); await adv(20);
  for (let k = 0; k < 14 && !(await inGame()); k++) { await a.tap(90, 296); await adv(10); }
  const seen = new Map(); let n = 0;
  for (let f = 0; f < 60 * 12; f++) {
    await a.step(1); if (f % 20 === 0) await a.wait(2);
    const s = await a.page.evaluate(() => { const sc = window.__mtGame.scene.getScenes(true).find((x) => x.scene.key === 'Crackdown'); const sim = window.__mtCrack; if (!sc || !sim) return null;
      return { ph: sim.phase, bv: !!(sc.banner && sc.banner.visible && sc.banner.alpha > 0.05 && sc.bannerBg.visible), bt: sc.banner ? sc.banner.text : '', cine: sc.cine === null ? 'n' : String(sc.cine && (sc.cine.kind || 'p')) }; });
    if (!s) continue;
    const k = `${s.ph}|${s.bv}|${s.cine}`;
    if (!seen.has(k)) { seen.set(k, f); console.log(f, JSON.stringify(s)); await a.shot(`${OUT}/t407-d${day}-introseq${n++}.png`); }
    if (s.ph === 'day' && f > 60) break;
  }
  await a.ctx.close(); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
