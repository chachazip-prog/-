/** T-469 게임 + 서버 통합(가짜 인증). 데이터에서 서버 기능을 모두 켠 사본(5179) + 실제 서버 코드(8787). 인자: 시나리오 이름 */
const fs = require('fs'), { chromium } = require('playwright');
const DEV = 'http://localhost:5179/', SRV = 'http://localhost:8787', OUT = process.env.OUT || '/tmp/t469'; fs.mkdirSync(OUT, { recursive: true });
const RAF = `window.__qa={raf:[],now:0};window.requestAnimationFrame=(cb)=>{window.__qa.raf.push(cb);return window.__qa.raf.length;};window.cancelAnimationFrame=()=>{};window.__step=(n)=>{for(let i=0;i<n;i++){window.__qa.now+=1000/60;const q=window.__qa.raf;window.__qa.raf=[];for(const cb of q)cb(window.__qa.now)}};`;
const get = async (p) => (await fetch(SRV + p)).json(), run = Date.now().toString(36);
let fails = 0; const ok = (t, c, x = '') => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', t, x === '' ? '' : JSON.stringify(x).slice(0, 300)); };
const mt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => ['mt-mock:' + k, typeof v === 'string' ? v : JSON.stringify(v)]));
async function open(br, anon, o = {}) {
  const ctx = o.ctx || await br.newContext({ viewport: { width: 360, height: 640 } }), page = await ctx.newPage(), logs = [], errs = [], net = [];
  page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  page.on('response', (r) => { if (r.url().startsWith(SRV)) net.push(r.status() + ' ' + r.url().slice(SRV.length)); }); page.on('requestfailed', (r) => { if (r.url().startsWith(SRV)) net.push('끊김 ' + r.url().slice(SRV.length)); });
  await page.addInitScript(RAF);
  await page.addInitScript((st) => { for (const [k, v] of Object.entries(st)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v); }, mt({ 'mt.player.variant': 'm', ...(o.st || {}) }));
  await page.goto(`${DEV}?platform=mock&sound=off&anonKey=${anon}-${run}${o.q || ''}`);
  const a = { ctx, page, logs, errs, net, wait: (ms) => page.waitForTimeout(ms), step: (n) => page.evaluate((k) => window.__step(k), n), ev: (f, x) => page.evaluate(f, x) };
  a.go = async (ms) => { for (let t = 0; t < ms; t += 40) { await a.step(3); await a.wait(40); } };
  a.ls = (k) => a.ev((q) => { const v = localStorage.getItem('mt-mock:' + q); try { return JSON.parse(v); } catch { return v; } }, k);
  a.shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
  a.scenes = () => a.ev(() => window.__mtGame.scene.getScenes(true).map((s) => s.scene.key));
  a.texts = () => a.ev(() => { const out = []; const w = (l) => { for (const o of l) { if (o.visible !== false && typeof o.text === 'string' && o.text) out.push(o.text); if (o.list) w(o.list); } }; for (const s of window.__mtGame.scene.getScenes(true)) w(s.children.list); return out; });
  a.tapT = async (re) => { const p = await a.ev((src) => { const re = new RegExp(src); for (const s of window.__mtGame.scene.getScenes(true).reverse()) for (const o of s.children.list.slice().reverse()) if (o.visible !== false && typeof o.text === 'string' && re.test(o.text)) { const b = o.getBounds(); return { x: b.centerX - s.cameras.main.scrollX * (o.scrollFactorX ?? 1), y: b.centerY - s.cameras.main.scrollY * (o.scrollFactorY ?? 1), t: o.text }; } return null; }, re.source); if (!p) return null; const r = await a.ev(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top, r.width / 180]; }); await page.mouse.click(r[0] + p.x * r[2], r[1] + p.y * r[2]); await a.wait(40); await a.step(4); return p.t; };
  for (let i = 0; i < 100 && !(await a.ev(() => !!window.__mtGame && window.__mtGame.scene.getScenes(true).some((s) => ['Title', 'Ghost', 'StageSelect', 'CharSelect'].includes(s.scene.key)))); i++) { await a.step(4); await a.wait(50); }
  await a.go(800);
  a.play = async (day) => { const n = logs.filter((l) => /\[qa\] result/.test(l)).length; await a.ev((d) => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('Game', { day: d, playerVariant: 'm' }); }, day); for (let i = 0; i < 500 && logs.filter((l) => /\[qa\] result/.test(l)).length === n; i++) { await a.step(30); await a.wait(5); } await a.step(150); await a.wait(700); await a.step(90); await a.wait(400); await a.step(60); await a.go(600); return logs.filter((l) => /\[qa\] result/.test(l)).pop(); };
  return a;
}
const P = (d, x = {}) => ({ 'mt.progress.v1': { unlockedDay: d, ...x } });
const S = {
  async save(br) {
    const a = await open(br, 'save-user', { st: P(9), q: '&qaBot=1' });
    ok('첫 실행에 기존 진행 올림', (await get('/__dump?t=saves')).length >= 1, a.net);
    const r = await a.play(3); const before = (await get('/__dump?t=saves')).map((x) => x.score);
    await a.ev(async () => { const s = await import('/src/cloud/index.ts'); s.notifyCloud({ kind: 'progress' }); });
    ok('한 판 결과', !!r, r); ok('원격 설정 받아 둠', (await a.ls('mt.cloud.remote.v1'))?.version === 't469');
    const mine = await a.ls('mt.progress.v1'); ok('오류 없음(기기 1)', a.errs.length === 0, a.errs); await a.shot('save-result');
    const b = await open(br, 'save-user'); await b.go(1500); const got = await b.ls('mt.progress.v1');
    ok('새 기기에서 진행 복원', got && got.unlockedDay >= 9, { 기기1: mine.unlockedDay, 새기기: got?.unlockedDay, before }); ok('오류 없음(새 기기)', b.errs.length === 0, b.errs);
    const c = await open(br, 'save-user', { st: P(5) }); await c.go(1200); const staged = await c.ls('mt.cloud.staged.v1'), now5 = (await c.ls('mt.progress.v1')).unlockedDay;
    const c2 = await open(br, 'save-user', { ctx: c.ctx }); await c2.go(500); ok('진행이 적은 기기: 이번엔 그대로, 다음 실행에 반영', !!staged && now5 === 5 && (await c2.ls('mt.progress.v1')).unlockedDay >= 9, [now5, (await c2.ls('mt.progress.v1')).unlockedDay]);
    const ev = await c2.ev(async () => { const d = await import('/src/data/loader.ts'); return d.getDataTables().ads.interstitial.everyNGames; }); const ev2 = await (await open(br, 'save-user', { ctx: c.ctx })).ev(async () => (await import('/src/data/loader.ts')).getDataTables().ads.interstitial.everyNGames);
    ok('원격 설정은 다음 실행부터 적용', ev === 5 || ev2 === 5, [ev, ev2]);
  },
  async invite(br) {
    const a = await open(br, 'inv-a', { st: P(9) });
    const tok = await a.ev(async () => (await import('/src/cloud/index.ts')).cloudInviteToken({ look: 2, nick: 5 })); ok('초대 번호 발급', /^\d{10}$/.test(tok || ''), tok);
    const inv = await a.ev(async () => { const m = await import('/src/meta/invite.ts'), v = await import('/src/state/v4.ts'); return m.encodeInvite(v.v4().helper, { look: 2, nick: 5 }); });
    const b = await open(br, 'inv-b', { st: P(9), q: `&inv=${inv}&ir=${tok}` }); await b.go(1500); ok('친구가 링크로 들어옴: 짝 기록', (await get('/__dump?t=invite_pairs')).some((x) => x.token === tok), b.net);
    const hb = await b.ev(() => Object.keys(localStorage).filter((k) => /helper|invite/i.test(k)).map((k) => [k, localStorage.getItem(k).slice(0, 200)])); ok('친구 기기에 동료 추가', /look[^0-9]+2/.test(JSON.stringify(hb)), hb);
    const a2 = await open(br, 'inv-a', { ctx: a.ctx }); await a2.go(1500); const ha = await a2.ev(() => Object.keys(localStorage).filter((k) => /helper|invite/i.test(k)).map((k) => [k, localStorage.getItem(k).slice(0, 200)])); ok('보낸 사람 다음 실행에 친구 도착', /look/.test(JSON.stringify(ha)), ha);
    ok('오류 없음', !a.errs.length && !b.errs.length && !a2.errs.length, [a.errs, b.errs, a2.errs]);
  },
  async league(br) {
    let a = await open(br, 'lg-a', { st: P(12), q: '&qaBot=1' });
    await a.ev(() => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('StageSelect', {}); }); await a.go(2000); await a.shot('league-ask'); const t = await a.texts();
    const y = await a.tapT(/참가하기|참가/); await a.go(1500); ok('참가 창 → 참가', !!y, [y, t.slice(-6)]); ok('서버에 자리 생김', (await get('/__dump?t=league_members')).length >= 1); await a.shot('league-empty');
    await a.ev(async () => { await (await import('/src/live/leagueNet.ts')).recordRun(2); await (await import('/src/social/net.ts')).trySync(); }); const r = 1; await a.go(600); ok('한 판 뒤 점수 올라감', (await get('/__dump?t=league_members')).some((x) => (x.score ?? x.sc ?? 0) > 0), [r, await get('/__dump?t=league_members'), a.net.slice(-5)]); await a.shot('league-result');
    for (let i = 0; i < 5; i++) { const b = await open(br, 'lg-b' + i, { st: P(12) }); await b.ev(async (n) => { const m = await import('/src/live/leagueNet.ts'); await m.join(); for (let k = 0; k <= n; k++) await m.recordRun(3); await (await import('/src/social/net.ts')).trySync(); }, i); if (b.errs.length) ok('친구 오류', false, b.errs); await b.ctx.close(); }
    const st = await a.ev(() => Object.fromEntries(Object.entries(localStorage))); const z = a; await a.ctx.close(); a = await open(br, 'lg-a', { st: { ...P(12), 'live.leagueState': st['mt-mock:live.leagueState'], 'live.leagueOptIn': st['mt-mock:live.leagueOptIn'] } }); await a.ev(() => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('StageSelect', {}); }); await a.go(1500); await a.tapT(/^주간 리그$/); await a.go(1500); await a.shot('league-table');
    const ids = new Set((await get('/__dump?t=league_members')).map((x) => x.user_id).filter(Boolean)); const body = (await get('/__log')).filter((l) => /league\/group/.test(l.path)).map((l) => l.body).join(); ok('순위표 응답에 사용자 식별값 없음', ids.size > 0 && ![...ids].some((i) => body.includes(i)), ids.size); ok('순위표에 여러 명', (body.match(/"sc"/g) || []).length >= 5); ok('오류 없음', !a.errs.length, a.errs);
  },
  async social(br) {
    let a, r = ''; for (const [d, seed] of [[3, 11], [3, 5], [4, 11], [8, 7], [4, 3]]) { a = await open(br, 'so-a' + d + seed, { st: P(12), q: '&qaBot=1&seed=' + seed }); r = await a.play(d); if (/leave/.test(r)) break; await a.ctx.close(); }
    for (let i = 0; i < 12; i++) { const b = await a.tapT(/^닫기$|^그냥 결과 보기$/); await a.step(60); await a.go(400); if (!b && (await a.texts()).includes('도전장 보내기')) break; } const t = await a.texts(); await a.shot('social-result'); ok('결과 화면', !!r, [r, t.slice(0, 30)]); ok('쪽지 버튼 한 개', t.filter((x) => x === '쪽지 남기기').length === 1); await a.go(2500);
    let d = await a.tapT(/도전장/); if (!d) { await a.tapT(/자세히|기록/); await a.go(800); await a.shot('social-detail'); d = await a.tapT(/도전장/); } await a.go(700); await a.shot('social-lend'); const le = await a.tapT(/빌려주지 않고|그냥 보내/); await a.go(1200); await a.shot('social-ghost'); const gs = await get('/__dump?t=ghosts'); console.log(a.logs.filter((l) => /share/.test(l))); ok('도전장 만들기', gs.length >= 1, [d, gs.length, a.net.slice(-4)]);
    const n = await a.tapT(/쪽지/); await a.go(800); await a.shot('social-note'); ok('쪽지 버튼', !!n, n);
    if (gs[0]) { const b = await open(br, 'so-b', { st: P(12), q: `&qaBot=1&gc=${gs[0].id}` }); await b.go(1200); await b.shot('social-incoming'); ok('친구가 도전장 받음', (await b.scenes()).includes('Ghost'), await b.texts()); const c = await b.tapT(/도전|경쟁|시작/); await b.go(1500); ok('도전 시작', !!c, [c, await b.scenes()]); ok('오류 없음(친구)', !b.errs.length, b.errs); }
    const race = await a.ev(async () => { const m = await import('/src/live/raceNet.ts'); return Object.keys(m); }); ok('오늘의 사무실 모듈', race.length > 0); ok('오류 없음', !a.errs.length, a.errs);
  },
  async remove(br) {
    const a = await open(br, 'rm-a', { st: P(9) }); await a.go(600); const n = (await get('/__dump?t=saves')).length;
    await a.ev(() => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('Settings', {}); }); await a.go(900); let b = null; for (let i = 0; i < 5 && !b; i++) { b = await a.tapT(/서버.*(삭제|지우)|기록 (삭제|지우)/); if (!b) { await a.tapT(/^>$/); await a.go(300); } } await a.go(400); await a.shot('remove-confirm'); const y = await a.tapT(/^(지우기|네|삭제|지울).*/); await a.go(1200); await a.shot('remove-done');
    ok('설정에서 서버 기록 삭제', (await get('/__dump?t=saves')).length === n - 1, [b, y, n]); ok('이후 서버 사용 멈춤', (await a.ls('mt.cloud.v1'))?.optOut === true); ok('기기 진행은 그대로', (await a.ls('mt.progress.v1')).unlockedDay >= 9); ok('오류 없음', !a.errs.length, a.errs);
  },
  async ads(br) {
    for (const [n, q] of [['nofill', '&adResult=nofill'], ['off', '&ads=off']]) {
      const a = await open(br, 'ad-' + n, { st: P(12), q: '&qaBot=1' + q }); const all = [];
      await a.ev(() => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('Prep', { day: 12, playerVariant: 'm' }); }); await a.go(1500); all.push(...await a.texts()); await a.shot(`ads-${n}-prep`);
      for (const d of [3, 9]) { await a.play(d); await a.go(2500); all.push(...await a.texts()); await a.shot(`ads-${n}-d${d}`); }
      ok(n + ': 광고 버튼·문구 없음', !all.some((t) => /광고/.test(t)), all.filter((t) => /광고/.test(t))); ok(n + ': 오류 없음', !a.errs.length, a.errs); await a.ctx.close();
    }
  },
  async again(br) {
    const a = await open(br, 'ag-a', { st: P(12), q: '&qaBot=1' + (process.env.AD || '') }); console.log(await a.play(3)); await a.go(2500);
    for (let k = 0; k < 2; k++) { const seq = []; const n = a.logs.filter((l) => /\[qa\] result/.test(l)).length; for (let i = 0; i < 12; i++) { const t = await a.texts(), sc = await a.scenes(); await a.shot(`again-${k}-${i}`); const b = await a.tapT(/^그냥 결과 보기$|^닫기$|^다시 하기$|^다시$|^한 번 더|^바로 다시|^출근!$/); seq.push([sc.join('+'), t.length, b]); await a.go(900); if ((await a.scenes()).includes('Game') && /다시|출근/.test(b || '')) break; }
      for (let i = 0; i < 500 && a.logs.filter((l) => /\[qa\] result/.test(l)).length === n; i++) { await a.step(30); await a.wait(5); } await a.step(150); await a.go(3500); ok(k + '번째 이어서 플레이', (await a.texts()).length > 3, [seq, await a.scenes(), a.logs.filter((l) => /\[qa\] result/.test(l)).length]); }
    ok('오류 없음', !a.errs.length, a.errs);
  },
  async again2(br) {
    const a = await open(br, 'ag2', { st: P(12), q: '&qaBot=1' + (process.env.AD || '') }); const T0 = Date.now(), L = (...x) => console.log(((Date.now() - T0) / 1000).toFixed(1), ...x.map((y) => JSON.stringify(y)).map((y) => (y || '').slice(0, 330)));
    L('play', await a.play(3)); let seen = 1, end = Date.now() + 75000, prev = '';
    while (Date.now() < end && seen < 4) { await a.step(20); await a.wait(15); const n = a.logs.filter((l) => /\[qa\] result/.test(l)).length; if (n > seen) { seen = n; L('결과', n); await a.step(200); await a.go(1500); }
      const i = await a.ev(() => { const s = window.__mtScene; return { sc: window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join('+'), ov: s?.overlay, b: (s?.buttons || []).filter((b) => b.b.bg.visible).map((b) => b.b.label.text) }; });
      const k = JSON.stringify(i); if (k !== prev) { prev = k; L(i); }
      if (i.b.length || i.sc !== 'Game') { const b = await a.tapT(/^그냥 결과 보기$|^닫기$|^다시 하기$|^바로 다시|^출근!$/); if (b) { L('누름', b); await a.go(300); } } }
    L('끝', seen, a.errs); ok('연속 플레이', seen >= 3); ok('오류 없음', !a.errs.length, a.errs); await a.shot('again-end');
  },
  async ghost(br) {
    const a = await open(br, 'gh-a', { st: P(12), q: '&qaBot=1&seed=11' }); await a.play(3); await a.go(4000);
    const i = await a.ev(() => { const s = window.__mtScene; const b = s.buttons.filter((b) => b.b.bg.visible && /도전장/.test(b.b.label.text))[0]; return { ov: s.overlay, modal: !!s.modal, b: b && [b.b.x, b.b.y, b.b.w, b.b.h, b.b.enabled], rec: s.socialFx?.recorder?.sampleCount, fk: s.socialFx?.floorKey, t: s.sim.result.timeSec }; }); console.log(JSON.stringify(i));
    console.log(await a.tapT(/도전장/)); for (let k = 0; k < 6; k++) { await a.go(300); console.log(JSON.stringify([(await a.texts()).slice(-3), await a.ev(() => window.__mtScene.overlay)])); } await a.shot('ghost-after'); console.log(JSON.stringify(a.net.slice(-4)), a.logs.filter((l) => /share|ghost|error/i.test(l)).slice(-5));
  },
  async noad(br) {
    for (const [n, seed, d] of [['ok', 11, 3], ['fail', 5, 9]]) { const a = await open(br, 'na-' + n, { st: P(12), q: `&qaBot=1&adResult=nofill&seed=${seed}` }); console.log(await a.play(d)); await a.go(2500); await a.shot(`noad-${n}-1`); await a.tapT(/^닫기$/); await a.go(1200); await a.tapT(/^닫기$/); await a.go(900); await a.shot(`noad-${n}-2`); ok(n + ' 광고 문구 없음', !(await a.texts()).some((t) => /광고/.test(t))); ok('오류 없음', !a.errs.length, a.errs); await a.ctx.close(); }
  },
  // D-305: 광고 없는 기간 무료 이어하기 하루 1번
  async free(br) {
    const a = await open(br, 'fr-a', { st: P(12), q: '&qaBot=1&seed=5&adResult=nofill' }); await a.play(9); const t = await a.texts(); await a.shot('free-offer'); ok('무료 이어하기 보임, 광고 문구 없음', t.includes('바로 이어하기') && !t.some((x) => /광고/.test(x)), t);
    const s0 = await a.ev(() => window.__mtScene.sim.result?.outcome); await a.tapT(/^바로 이어하기$/); await a.go(300); const s1 = await a.ev(() => [window.__mtScene.overlay, window.__mtScene.sim.phase, window.__mtScene.sim.result?.outcome ?? null]); await a.shot('free-resume'); ok('눌러서 판이 이어짐', s0 === 'caught' && s1[0] === 'none' && s1[1] !== 'ended', [s0, s1]);
    const b = await open(br, 'fr-a', { ctx: a.ctx, q: '&qaBot=1&seed=5&adResult=nofill' }); await b.play(9); await b.go(1500); ok('같은 날 두 번째는 없음', !(await b.texts()).includes('바로 이어하기')); ok('오류 없음', !a.errs.length && !b.errs.length, [a.errs, b.errs]);
  },
  async down(br) {
    await fetch(SRV + '/__down?on=1'); const a = await open(br, 'dn-a', { st: P(12), q: '&qaBot=1' }); const r = await a.play(3); await a.shot('down-result'); ok('서버 끊김: 한 판 끝까지', !!r, [r, a.net.slice(0, 4)]); ok('서버 끊김: 오류 없음', !a.errs.length, a.errs); ok('서버 끊김: 도전장·쪽지 버튼 숨김', !(await a.texts()).some((t) => /도전장|쪽지/.test(t))); ok('진행은 기기에 저장', (await a.ls('mt.progress.v1')).unlockedDay >= 12);
    await a.ev(() => { for (const s of window.__mtGame.scene.getScenes(true)) s.scene.stop(); window.__mtGame.scene.start('StageSelect', {}); }); await a.go(1500); await a.tapT(/참가하기/); await a.go(1500); await a.shot('down-league');
    await fetch(SRV + '/__down?on=0'); await fetch(SRV + '/__pause?on=1'); const b = await open(br, 'dn-b', { st: P(12), q: '&qaBot=1' }); await b.go(600); ok('무료 한도 멈춤(503): 24시간 쉼', ((await b.ls('mt.cloud.v1'))?.pausedUntil ?? 0) > Date.now() / 1000 + 80000, b.net); const n = b.net.length; ok('멈춤 중에도 한 판 끝까지', !!(await b.play(3))); ok('멈춤 중 서버 호출 없음', b.net.length === n, b.net.slice(n)); ok('오류 없음', !b.errs.length, b.errs); await fetch(SRV + '/__pause?on=0');
  },
};
(async () => { const br = await chromium.launch(); for (const n of process.argv.slice(2)) { console.log('== ' + n); try { await S[n](br); } catch (e) { ok(n + ' 중단', false, String(e.stack).slice(0, 500)); } } await br.close(); console.log('실패', fails); })();
