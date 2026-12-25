/** T-283 ③친구 고자질 동료 브라우저 확인. vite 5179 + t248-server(8787) 필요. 인자: 시험용 도전장 JSON(t283-mkghost 출력)
 *  ① 꺼짐(liveSnitch 없음): 빌려준 도전장 창 = 빌려주지 않은 도전장 창(버튼·패널 배치 동일)
 *  ② 켜짐(?liveSnitch=1): 버튼 3개 + 설명 줄, 대체(자리만 있는 경로) 안내 한 줄, 친구 경로 판 이름표 '{별명}의 동료' */
const { L, btns: btns0, scenes } = require('./t248-lib.cjs');
const btns = (a) => a.page.evaluate(() => { const g = window.__mtGame.scene.getScenes(true).find((s) => Array.isArray(s.buttons) && s.buttons[0] && s.buttons[0].act); if (g) return g.buttons.filter((x) => x.b.bg ? x.b.bg.visible : true).map((x) => ({ t: x.b.label ? x.b.label.text : '', x: x.b.x, y: x.b.y, w: x.b.w, h: x.b.h })); return window.__mtScene ? window.__mtScene.buttons.filter((b) => b.b.bg.visible).map((b) => ({ t: b.b.label.text, x: b.b.x, y: b.b.y, w: b.b.w, h: b.b.h })) : []; });
const tapLabel = async (a, re) => { const b = (await btns(a)).find((x) => re.test(x.t)); if (!b) return null; await a.tap(b.x + b.w / 2, b.y + b.h / 2); return b; };
const fs = require('fs');
const G = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const SHOTS = '/home/user/-/molrae-toegeun/qa/screenshots'; const SRV = L.SRV; const R = {};
const post = async (p, b, t) => (await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) })).json().catch(() => ({}));
const tok = async (k) => (await post('/v1/session', { anonKey: k })).token;
const texts = (a) => a.page.evaluate(() => { const out = []; const walk = (l) => { for (const o of l) { if (o.visible !== false && typeof o.text === 'string' && o.text) out.push(o.text); if (o.list) walk(o.list); } }; for (const s of window.__mtGame.scene.getScenes(true)) walk(s.children.list); return out; });
const rects = (a) => a.page.evaluate(() => { const g = window.__mtGame.scene.getScenes(true).find((x) => x.scene.key === 'Ghost'); return (g ? g.children.list : []).filter((o) => o.type === 'Rectangle' && o.width > 100).map((o) => [o.x, o.y, o.width, o.height]); });
const vp = { width: 180, height: 320 };
(async () => {
  let sn = 0; const run = Date.now().toString(36);
  const mk = async (path, lend) => (await post('/v1/ghost/create', { floorKey: G.floorKey, day: G.day, timeDs: G.timeDs, boost: 0, path, ...(lend ? { lendAsSnitch: 1 } : {}) }, await tok(`qa-t283-${run}-s${sn++}`))).id;
  const gLend = await mk(G.path, true), gPlain = await mk(G.path, false), gSeat = await mk(G.seatPath, true);
  R.ids = { gLend, gPlain, gSeat };
  const br = await L.launch();
  const open = async (id, extra, name) => {
    const a = await L.open(br, { vp, q: `social=1&cloud=1&cloudUrl=${SRV}&anonKey=mock-t283recv01&gc=${id}${extra}` });
    await a.boot(); await a.step(30); await a.wait(400); await a.step(30);
    const v = { scenes: await scenes(a), btns: (await btns(a)).map((b) => [b.t, b.x, b.y, b.w, b.h]), rects: await rects(a), texts: (await texts(a)).slice(0, 12) };
    await a.shot(`${SHOTS}/t283-${name}.png`);
    return { a, v };
  };
  // ① 꺼짐
  const off1 = await open(gLend, '', 'off-lend'); R.offLend = off1.v; R.offLendErrs = off1.a.errs.slice(0, 3); await off1.a.ctx.close();
  const off2 = await open(gPlain, '', 'off-plain'); R.offPlain = off2.v; await off2.a.ctx.close();
  R.offSame = JSON.stringify([R.offLend.btns, R.offLend.rects]) === JSON.stringify([R.offPlain.btns, R.offPlain.rects]);
  // ② 켜짐 + 빌려주지 않은 도전장 = 꺼짐과 같은 배치
  const on0 = await open(gPlain, '&liveSnitch=1', 'on-plain'); R.onPlain = on0.v.btns; await on0.a.ctx.close();
  R.onPlainSame = JSON.stringify(R.onPlain) === JSON.stringify(R.offPlain.btns);
  // ② 켜짐 + 자리만 있는 경로 → 대체 안내
  const fb = await open(gSeat, '&liveSnitch=1', 'on-lend'); R.onLend = fb.v;
  await tapLabel(fb.a, /고자질/);
  const toastSeen = [];
  for (let i = 0; i < 20; i++) { await fb.a.step(3); await fb.a.wait(40); const t = await texts(fb.a); for (const x of t) if (/기본 동료/.test(x) && !toastSeen.includes(x)) toastSeen.push(x); if (toastSeen.length && i > 4) break; }
  await fb.a.shot(`${SHOTS}/t283-fallback.png`);
  R.fallbackToast = toastSeen; R.fallbackErrs = fb.a.errs.slice(0, 3);
  for (let i = 0; i < 40; i++) { await fb.a.step(6); await fb.a.wait(30); }
  R.fallbackScenes = await scenes(fb.a); await fb.a.ctx.close();
  // ③ 친구 경로 판 이름표
  const on = await open(gLend, '&liveSnitch=1&qaBot=1', 'on-lend2'); R.onLend2 = on.v;
  await tapLabel(on.a, /고자질/);
  for (let i = 0; i < 30; i++) { await on.a.step(6); await on.a.wait(30); }
  R.afterTapScenes = await scenes(on.a); await on.a.shot(`${SHOTS}/t283-prep.png`); R.prepTexts = (await texts(on.a)).slice(0, 30); R.afterTapBtns = (await btns(on.a)).map((b) => b.t);
  // 준비 화면에서 출근(가장 아래 큰 버튼)
  for (let k = 0; k < 10 && !(await scenes(on.a)).includes('Game'); k++) { for (let i = 0; i < 20; i++) { await on.a.step(10); await on.a.wait(25); } await on.a.tap(90, 299); if (k >= 99) { R.prepEmit = await on.a.page.evaluate(() => { const p = window.__mtGame.scene.getScene('Prep'); if (!p || !p.scene.isActive()) return 'inactive'; const r = [p.busy, p.input.enabled, p.buttons.length]; p.input.emit('pointerdown', { x: 90, y: 265 }); return r; }); } }
  R.gameScenes = await scenes(on.a);
  const tags = new Set(); let snitchPos = [];
  for (let i = 0; i < 160; i++) {
    await on.a.step(12); await on.a.wait(10);
    const t = await texts(on.a); for (const x of t) if (/의 동료/.test(x)) tags.add(x);
    if (i === 40) await on.a.shot(`${SHOTS}/t283-tag.png`);
    const p = await on.a.page.evaluate(() => { const d = window.__mtDay; if (!d) return null; const n = d.floor.npcs.find((q) => q.def.actorId === 'snitch'); return n ? [d.time.toFixed(1), n.def.patrolId, Math.floor(n.x), Math.floor(n.y), n.mode] : null; });
    if (p && (!snitchPos.length || snitchPos[snitchPos.length - 1][1] !== p[1] || snitchPos[snitchPos.length - 1][2] !== p[2] || snitchPos[snitchPos.length - 1][3] !== p[3])) snitchPos.push(p);
    if (await on.a.page.evaluate(() => window.__mtDay?.phase === 'ended')) break;
  }
  R.tags = [...tags]; R.snitchTrack = snitchPos.slice(0, 30); R.gameErrs = on.a.errs.slice(0, 5); R.errCount = on.a.errs.length;
  await on.a.ctx.close();
  console.log(JSON.stringify(R, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
