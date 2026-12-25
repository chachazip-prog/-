/** T-365 BUG-075: 결과(아웃트로) 보드의 '출근 도장'·진행 막대 연출을 0.15초(게임 9프레임) 간격으로 캡처.
 * 사용: node t365-stamp.cjs <url> <이름> <쿼리> [출력폴더]. dev 서버면 보드 내부 상태(prog)도 기록.
 * T-368 환경변수: STEP=프레임 간격(기본 9), ST=추가 저장값 JSON(mt-mock: 접두 키). dev에서는 결과 화면 n/64 글자·화면 밖 객체도 기록. */
const [url, name, q, dir = __dirname + '/../../../qa/shots-t365'] = process.argv.slice(2);
process.env.QA_DEV = url;
const { L } = require('./t248-lib.cjs');
(async () => {
  const br = await L.launch();
  const a = await L.open(br, { vp: { width: 393, height: 852 }, q, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 1 }), ...JSON.parse(process.env.ST || '{}') } });
  const adv = async (n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
  await a.boot(); await a.wait(500); await a.step(30);
  await a.tap(90, 218); await adv(20); await a.tap(90, 296); await adv(6);
  const inGame = () => a.page.evaluate(() => !window.__mtGame || window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Game'));
  for (let k = 0; k < 12 && !(await inGame()); k++) { await a.tap(90, 296); await adv(10); }
  const probe = () => a.page.evaluate(() => {
    const s = window.__mtScene, d = window.__mtDay; if (!s) return null;
    const c = s.cine && s.cine !== 'wait' ? s.cine : null, b = c?.live?.board, p = b?.prog;
    return { ov: s.overlay, ph: d.phase, o: d.result?.outcome, st: d.result?.stars, t: c ? +c.t.toFixed(2) : null,
      board: !!b, prog: p ? { result: p.result, adv: p.p.advance, already: p.p.already, at: +p.at.toFixed(2), sec: p.p.advanceSec, stamped: p.stamped, textVis: p.text?.visible, text: p.text?.text } : null };
  });
  const dev = await a.page.evaluate(() => !!window.__mtScene);
  // dev: 판 끝까지 성기게 진행 후 촘촘히. 프로덕션(QA) 빌드는 qaEnd라 처음부터 촘촘히
  if (dev) for (let i = 0; i < 2000; i++) { await a.step(10); if (i % 5 === 0) await a.wait(3); const s = await probe(); if (s.ph === 'ended') break; if (s.ov === 'offer') break; }
  const rows = [];
  for (let i = 0; i < (dev ? 220 : 140); i++) {
    const pre = dev ? await probe() : null;
    // 진행 칸이 있는 보드 컷 = FINE이면 1프레임(16.7ms)씩
    await a.step(process.env.FINE && pre?.board ? 1 : Number(process.env.STEP || 9)); await a.wait(40);
    if (pre?.ov === 'offer') { const b = await a.page.evaluate(() => window.__mtScene.buttons.filter((x) => x.b.bg.visible).map((x) => ({ x: x.b.x, y: x.b.y, w: x.b.w, h: x.b.h }))); const t = b[b.length - 1]; if (t) await a.tap(t.x + t.w / 2, t.y + t.h / 2); }
    if (process.env.TAPAT) { const [ti, x, y] = process.env.TAPAT.split(',').map(Number); if (i === ti) await a.tap(x, y); }
    const file = `${name}-f${String(i).padStart(3, '0')}.png`;
    await a.shot(`${dir}/${file}`);
    rows.push({ i, ...(dev ? await probe() : {}) });
    if (dev && rows.filter((r) => r.ov === 'result').length >= 4) break;
  }
  if (dev) {
    await a.step(60); await a.wait(400); await a.step(6); await a.shot(`${dir}/${name}-result.png`);
    const lay = await a.page.evaluate(() => {
      const sc = window.__mtScene, H = sc.scale.gameSize.height, W = sc.scale.gameSize.width, cam = sc.cameras.main;
      const objs = [...sc.ovObjects, ...sc.buttons.filter((x) => x.b.bg.visible).map((x) => x.b.bg)];
      const out = [], texts = [];
      for (const o of objs) {
        if (!o.visible || !o.getBounds) continue;
        if (typeof o.text === 'string') texts.push(o.text);
        const b = o.getBounds(); if (b.width && (b.y < 0 || b.bottom > H || b.x < 0 || b.right > W)) out.push({ type: o.type, text: o.text, y: Math.round(b.y), bottom: Math.round(b.bottom), x: Math.round(b.x), right: Math.round(b.right) });
      }
      return { W, H, stage: texts.filter((t) => /^\d+\/\d+$/.test(t)), promo: texts.some((t) => /승진|정규직/.test(t)), outOfScreen: out };
    });
    console.log('layout', JSON.stringify(lay));
  }
  console.log(rows.map((r) => JSON.stringify(r)).join('\n'));
  console.log('errors', JSON.stringify(a.errs));
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
