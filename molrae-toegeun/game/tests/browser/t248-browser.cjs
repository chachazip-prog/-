/** T-248 (1)(2)(3): 연 일차 도전 판 · 리액션 회신 전체 UI · 카운터 시드/꺼짐. 서버 대역 t248-server(8787)+vite 5179 필요. 사용: node tests/browser/t248-browser.cjs */
const { L, Q, scenes, btns, tapLabel, playToResult, startDay, snap, resultOf } = require('./t248-lib.cjs');
const SHOTS = process.env.QA_SHOTS || '/home/user/-/molrae-toegeun/qa/screenshots';
const SRV = L.SRV, R = {};
const get = async (p) => (await fetch(SRV + p)).json();
const post = async (p, b, t) => (await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) })).json().catch(() => ({}));
const texts = (a) => a.page.evaluate(() => { const out = []; const walk = (l) => { for (const o of l) { if (o.visible !== false && typeof o.text === 'string' && o.text) out.push(o.text); if (o.list) walk(o.list); } }; walk(window.__mtScene.children.list); return out; });
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
const prepToGame = async (a) => { await a.tap(90, 265); await a.step(60); await a.wait(400); await a.step(30); };
async function openGhostRun(br, gid, anon, extraQ, storage) {
  const b = await L.open(br, { q: Q(SRV, `gc=${gid}&seed=11&anonKey=${anon}${extraQ || ''}`), storage });
  await b.boot(); await b.step(120); await b.wait(800); await b.step(60);
  await b.tap(90, 170); await b.step(60); await b.wait(500); await b.step(60); // 도전하기 → 출근 준비
  await prepToGame(b);
  return b;
}
(async () => {
  const br = await L.launch();
  // 보낸 사람 A: 도전장 만들기
  const a = await L.open(br, { q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a); await playToResult(a);
  R.aResult = await resultOf(a);
  await tapLabel(a, /도전장/); await a.wait(700); await a.step(30);
  const gh = await get('/__dump?t=ghosts'); const gid = gh[0].id; R.ghostRows = gh.length; R.ghostTimeDs = gh[0].time_ds;
  // ── (1) 이미 연 일차(unlockedDay 30) 도전 판 ──
  const base = await L.open(br, { q: Q(SRV, 'day=2&seed=11&anonKey=mock-userCCCC3') }); // 도전장 없이 같은 일차·시드
  await startDay(base); await playToResult(base);
  R.baseResult = await resultOf(base); R.baseStore = await snap(base.page);
  R.baseLb = base.logs.filter((l) => /mock leaderboard/.test(l));
  const b = await openGhostRun(br, gid, 'mock-userBBBB2');
  R.bScenes = await scenes(b);
  await b.step(120);
  R.ghostFx = await b.page.evaluate(() => { const fx = window.__mtScene.socialFx; return fx ? { hasGhost: !!fx.ghost, practice: window.__mtScene.practice, gx: fx.ghost && fx.ghost.x, gy: fx.ghost && fx.ghost.y, vis: fx.ghost && fx.ghost.visible } : null; });
  await b.step(240);
  R.ghostMoved = await b.page.evaluate(() => { const fx = window.__mtScene.socialFx; return fx && fx.ghost ? { x: fx.ghost.x, y: fx.ghost.y } : null; });
  await playToResult(b);
  R.bResult = await resultOf(b); R.bStore = await snap(b.page);
  R.bLb = b.logs.filter((l) => /mock leaderboard/.test(l));
  R.bTexts = (await texts(b)).filter((t) => /도전|고스트/.test(t));
  R.sameJudgement = JSON.stringify(R.bResult) === JSON.stringify(R.baseResult);
  const dk = diff(R.baseStore, R.bStore).filter((k) => !/social\.|anon|cloud/i.test(k));
  R.storeDiffNonSocial = dk;
  R.bBtns = (await btns(b)).map((x) => x.t);
  await b.shot(SHOTS + '/t248-challenge-result.png');
  // ── (2) 리액션 UI: 성공 판(동일 시드 = 동점 이상)에서 열기 ──
  await tapLabel(b, /한마디/); await b.wait(400); await b.step(10);
  R.reactModalTexts = await texts(b);
  await b.shot(SHOTS + '/t248-react-modal.png');
  // 모달 행 좌표: listModal 계산과 동일
  const rowsN = 5, lineH = 16; const height = 30 + rowsN * (lineH + 3) + 22; const top = Math.max(4, Math.round((320 - height) / 2));
  const pick = async (a2, idx) => { await a2.tap(90, top + 28 + idx * (lineH + 3) + lineH / 2); await a2.wait(700); await a2.step(30); await a2.wait(300); };
  // 성공 목록에서 마지막에서 두 번째(any 4개 다음 won)가 아니라 'won'을 고르기 위해 목록 순서를 JSON으로 확인
  R.reactionOrder = JSON.parse(require('node:fs').readFileSync(__dirname + '/../../data/social.json', 'utf8')).ghost.reactions.map((r) => `${r.id}:${r.when}`);
  const successRows = R.reactionOrder.filter((x) => !/:fail/.test(x));
  await pick(b, successRows.findIndex((x) => x.startsWith('won')));
  R.reactToast = (await texts(b)).filter((t) => /한마디|답했/.test(t));
  R.reactsAfterUi1 = await get('/__dump?t=ghost_reacts');
  R.bBtnsAfter = (await btns(b)).map((x) => x.t);
  // 실패 판 D: qaEnd=caught
  const d = await L.open(br, { q: Q(SRV, `gc=${gid}&seed=11&anonKey=mock-userDDDD4&qaEnd=caught&qaEndSec=40`) });
  await d.boot(); await d.step(120); await d.wait(800); await d.step(60);
  await d.tap(90, 170); await d.step(60); await d.wait(500); await d.step(60); await prepToGame(d);
  await playToResult(d);
  await tapLabel(d, /그냥 결과 보기/); await d.wait(900); await d.step(90); await d.wait(500); await d.step(30);
  R.dResult = await resultOf(d); R.dBtns = (await btns(d)).map((x) => x.t);
  R.dLine = (await texts(d)).filter((t) => /도전|고스트/.test(t));
  await tapLabel(d, /한마디/); await d.wait(400); await d.step(10);
  R.failModalTexts = await texts(d);
  const failRows = R.reactionOrder.filter((x) => !/:success/.test(x));
  await pick(d, failRows.findIndex((x) => x.startsWith('how')));
  R.reactsAfterUi2 = (await get('/__dump?t=ghost_reacts')).length;
  // 나머지 4종(any)을 API 사용자 4명으로
  for (const [i, id] of ['respect', 'again', 'close', 'see_you'].entries()) { const t = (await post('/v1/session', { anonKey: 'apiUser' + i + '-key' })).token; R['api_' + id] = (await post('/v1/ghost/react', { ghostId: gid, react: id, success: i % 2 }, t)).ok ?? 'resp'; }
  R.reactsTotal = (await get('/__dump?t=ghost_reacts')).map((r) => r.react);
  // 보낸 사람 쪽 표시: A가 새 세션으로 결과 화면
  const a2 = await L.open(br, { q: Q(SRV, 'day=2&seed=11&anonKey=mock-userAAAA1') });
  await startDay(a2); await playToResult(a2);
  R.aBtns = (await btns(a2)).map((x) => x.t);
  R.inbox = null;
  if (await tapLabel(a2, /답장|받은|한마디|inbox/)) { await a2.wait(500); await a2.step(10); R.inbox = await texts(a2); await a2.shot(SHOTS + '/t248-reply-inbox.png'); }
  R.errs = { a: a.errs, b: b.errs, d: d.errs, a2: a2.errs }.valueOf();
  // ── (3) 카운터 ──
  const cnt = {};
  const runCounter = async (n, label, down) => {
    await fetch(`${SRV}/__seed?n=${n}`); await fetch(`${SRV}/__down?on=${down ? 1 : 0}`);
    const c = await L.open(br, { q: Q(SRV, `day=2&seed=11&anonKey=mock-cnt${label}`) });
    await startDay(c); await playToResult(c);
    const tx = (await texts(c)).filter((t) => /전국|칼퇴 \d/.test(t)); const r = await resultOf(c);
    cnt[label] = { seed: n, down, outcome: r && r.outcome, lines: tx, errsNonNet: c.errs.filter((e) => !/Failed to load|ERR_|net::/i.test(e)).length };
    if (label === 'seed60') await c.shot(SHOTS + '/t248-counter-60.png');
    await fetch(`${SRV}/__down?on=0`); await c.ctx.close();
  };
  await runCounter(60, 'seed60'); await runCounter(49, 'seed49'); await runCounter(130, 'seed130'); await runCounter(60, 'down60', true);
  R.counter = cnt;
  console.log(JSON.stringify(R, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
