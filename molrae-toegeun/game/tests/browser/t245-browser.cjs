/** T-245 소셜 켬 시나리오(개발 서버 5179 + 서버 대역 8787). 사용: node tests/browser/t245-browser.cjs  → 결과 JSON을 stdout */
const L = require('./t245-lib.cjs');
const fs = require('node:fs');
const SHOTS = process.env.QA_SHOTS || '/home/user/-/molrae-toegeun/qa/screenshots';
const SRV = L.SRV; const R = {}; const get = async (p) => (await fetch(SRV + p)).json();
const snap = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
const diff = (a, b) => { const o = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) o.push(k); return o; };
async function playToResult(a) {
  for (let i = 0; i < 400; i++) { await a.step(30); await a.wait(5); if (a.logs.some((l) => /\[qa\] result/.test(l))) break; }
  await a.step(150); await a.wait(900); await a.step(90); await a.wait(300); await a.step(30);
}
const btns = (a) => a.page.evaluate(() => window.__mtScene.buttons.filter((b) => b.b.bg.visible).map((b) => ({ t: b.b.label.text, x: b.b.x, y: b.b.y, w: b.b.w, h: b.b.h })));
async function tapLabel(a, re) { const b = (await btns(a)).find((x) => re.test(x.t)); if (!b) return null; await a.tap(b.x + b.w / 2, b.y + b.h / 2); return b; }
async function startDay(a) { await a.boot(); await a.tap(90, 200); await a.step(40); await a.tap(90, 265); await a.step(1); }
const Q = (extra) => `social=1&cloud=1&cloudUrl=${SRV}&qaBot=1&${extra}`;
(async () => {
  const br = await L.launch();
  // ── A: 도전장 만들기 + 쪽지 후보 검사 ──
  const a = await L.open(br, { q: Q('day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a); await playToResult(a);
  R.aButtons = await btns(a);
  await a.shot(SHOTS + '/t245-result-360x640.png');
  // 쪽지 후보 ⊆ 이번 판 경로
  R.noteCheck = await a.page.evaluate(async () => {
    const fx = window.__mtScene.socialFx; const { noteSpots } = await import('/src/social/notes.ts'); const { social } = await import('/src/social/index.ts');
    const f = fx.floor; const vis = fx.recorder.visited(f.width); const sp = noteSpots(social().notes, f, vis);
    const bad = [...sp.allowed, ...sp.candidates].filter((k) => !vis.has(k));
    return { visited: vis.size, allowed: sp.allowed.length, candidates: sp.candidates.length, notOnPath: bad.length };
  });
  const cr = await tapLabel(a, /도전장/); await a.wait(600); await a.step(30); await a.wait(300);
  R.createTapped = !!cr;
  R.ghosts = await get('/__dump?t=ghosts');
  const link = a.logs.map((l) => /\[mock share\] [\s\S]*?(http\S+)/.exec(l)).filter(Boolean).pop();
  R.shareLink = link ? link[1] : null;
  // 쪽지 붙이기(UI)
  R.noteUi = null;
  const nb = await tapLabel(a, /쪽지 남기기/); await a.wait(500); await a.step(20);
  if (nb) {
    const g = await a.page.evaluate(async () => { const fx = window.__mtScene.socialFx; const { noteSpots } = await import('/src/social/notes.ts'); const { social } = await import('/src/social/index.ts');
      const f = fx.floor; const sp = noteSpots(social().notes, f, fx.recorder.visited(f.width)); return { w: f.width, h: f.height, k: sp.allowed[0] }; });
    const s = Math.max(2, Math.min(6, Math.floor(156 / g.w), Math.floor(240 / g.h))); const mh = g.h * s, mw = g.w * s;
    const top = Math.max(4, Math.round((320 - (mh + 64)) / 2)); const ox = Math.round((180 - mw) / 2), oy = top + 28;
    await a.shot(SHOTS + '/t245-notemap.png');
    await a.tap(ox + (g.k % g.w) * s + s / 2, oy + Math.floor(g.k / g.w) * s + s / 2); await a.wait(300); await a.step(10);
    await a.shot(SHOTS + '/t245-notephrase.png');
    await a.tap(90, 160 - 40 + 0); // 문구 목록 첫 줄 근처(높이 계산은 아래 확인)
    await a.wait(600); await a.step(30); await a.wait(300);
    R.noteUi = { map: g, notes: await get('/__dump?t=notes') };
  }
  R.aErrs = a.errs.slice(0, 5);
  // ── B: 못 연 일차 체험 판 ──
  const gid = R.ghosts[0] && R.ghosts[0].id;
  const b = await L.open(br, { q: Q(`gc=${gid}&seed=11&anonKey=mock-userBBBB2`), storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 1 }) } });
  await b.boot(); await b.step(120); await b.wait(800); await b.step(60);
  R.bScene = await b.page.evaluate(() => (window.__mtGame ? window.__mtGame.scene.getScenes(true).map((s) => s.scene.key) : null));
  await b.shot(SHOTS + '/t245-incoming.png');
  const before = await snap(b.page); R.todayBefore = await get('/v1/social/today');
  await b.tap(90, 183); await b.step(120); await b.wait(500); await b.step(120); await b.wait(500);
  R.bSceneGame = await b.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((s) => s.scene.key));
  await b.step(200); await b.wait(300);
  R.ghostFx = await b.page.evaluate(() => { const fx = window.__mtScene.socialFx; return fx ? { hasRun: !!fx.run, ghostSprite: !!fx.ghost, hasTrack: !!fx.track, recorder: !!fx.recorder, practice: window.__mtScene.practice } : null; });
  await b.shot(SHOTS + '/t245-ghost-replay.png');
  await playToResult(b);
  R.bButtons = await btns(b);
  await b.shot(SHOTS + '/t245-practice-result.png');
  const after = await snap(b.page);
  R.storageDiff = diff(before, after);
  R.storageDiffProgress = R.storageDiff.filter((k) => !/social\.|cloud/i.test(k));
  R.todayAfter = await get('/v1/social/today');
  R.kaltoeRows = await get('/__dump?t=kaltoe_daily');
  // 한마디 회신
  const rc = await tapLabel(b, /한마디|반응|보내|react/i); R.reactTapped = rc && rc.t;
  R.bErrs = b.errs.slice(0, 5);
  fs.writeFileSync('/tmp/claude-0/-home-user--/0b8cc973-5a33-519d-9a7a-0baf1b9a159e/scratchpad/t245-b-before.json', JSON.stringify({ before, after }));
  console.log(JSON.stringify(R, null, 1));
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
