/**
 * T-193 사본(T-189와 같은 단계). T-189 사본(rest 단계에 벽 방향 입력 = 토스트 0 확인 추가). T-184 사본(T-168 + rest 단계: 화장실 휴식 중 패드 이탈 → left_early 토스트 1회·겹침, BUG-027/T-185). T-168 브라우저 회귀(방향 패드). 사전 설치 Playwright + Chromium, 트레이스 미사용, deviceScaleFactor 1, 가짜 rAF(1/60초씩 결정적).
 * 준비(스냅샷 폴더 tests/.out/t184-snap 에서):
 *   npx vite build --outDir ../t184/dist --emptyOutDir && npx vite preview --outDir ../t184/dist --port 5180   (프로덕션, D-114)
 *   npx vite --port 5179                                                                                         (개발: window.__mtDay로 수치 판정)
 * 실행: node tests/browser/t168-browser.cjs <url> <prod|dev> [단계=all|load|hand|tut|touch|ad|inter|layout|bubble|char]
 * 개발 모드는 입력(마우스·터치 좌표, 프레임)을 tests/.out/t184/rec-*.json에 기록하고, 프로덕션 모드는 그 기록을 같은 프레임에 재생한다.
 * 스크린샷: qa/screenshots/t184-<prod|dev>-*.png
 */
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL0 = process.argv[2] || 'http://localhost:5180/';
const MODE = process.argv[3] || 'prod';
const ONLY = process.argv[4] || 'all';
const SHOTS = path.resolve(__dirname, '../../../qa/screenshots');
const OUTD = path.resolve(__dirname, '../.out/t196');
fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(OUTD, { recursive: true });
const results = [];
const summary = {};
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const FAKE_RAF = `
  window.__qa = { raf: [], now: 0, frame: 0 };
  window.requestAnimationFrame = (cb) => { window.__qa.raf.push(cb); return window.__qa.raf.length; };
  window.cancelAnimationFrame = () => {};
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__qa.now += 1000 / 60; window.__qa.frame++; const q = window.__qa.raf; window.__qa.raf = []; for (const cb of q) cb(window.__qa.now); } };
`;
const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const STORE = (variant, day = 1, extra = {}) => ({
  'mt-mock:mt.player.variant': variant,
  'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day, ...extra }),
});

async function open(browser, query, { storage = null, viewport = { width: 360, height: 640 }, hasTouch = false } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch });
  const page = await context.newPage();
  const errors = [], logs = [];
  page.on('console', (m) => { logs.push({ type: m.type(), text: m.text() }); if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(FAKE_RAF);
  await page.addInitScript((st) => {
    try { if (!sessionStorage.getItem('qa-init')) { localStorage.clear(); if (st) for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); sessionStorage.setItem('qa-init', '1'); } } catch {}
  }, storage);
  await page.goto(URL0 + (query ? `?${query}` : ''), { waitUntil: 'load' });
  const cdp = hasTouch ? await context.newCDPSession(page) : null;
  return { context, page, errors, logs, cdp, rec: [], frame: 0 };
}
const step = async (s, n) => { if (n > 0) { await s.page.evaluate((k) => window.__step(k), n); s.frame += n; } };
async function boot(s) {
  for (let i = 0; i < 200; i++) { await step(s, 3); await s.page.waitForTimeout(25); if (s.logs.some((l) => /\[boot\]/.test(l.text)) && i > 20) break; }
  await s.page.waitForTimeout(150); await step(s, 30);
}
async function box(page) { return page.evaluate(() => { const c = document.querySelector('canvas'); const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }); }
async function client(s, lx, ly) { const r = await box(s.page); const z = r.w / 180; return [r.x + lx * z, r.y + ly * z]; }
async function tap(s, lx, ly) { const [x, y] = await client(s, lx, ly); await s.page.mouse.click(x, y); await s.page.waitForTimeout(30); }
async function shot(s, name) { const b = await box(s.page); await s.page.screenshot({ path: path.join(SHOTS, `t196-${MODE}-${name}.png`), clip: { x: b.x, y: b.y, width: b.w, height: b.h } }); }
const hasHooks = (s) => s.page.evaluate(() => !!window.__mtDay);
async function st(s) {
  return s.page.evaluate(() => {
    const d = window.__mtDay; if (!d) return null;
    const p = d.floor.player;
    return { phase: d.phase, leave: d.leaveStage, x: p.x, y: p.y, tx: p.tile.x, ty: p.tile.y, mode: p.mode, pad: d.padInput, act: d.actionState().kind, guide: d.guide ? d.guide.id : null, outcome: d.result ? d.result.outcome : null, time: d.time, susp: d.suspicion, activity: d.activity ? d.activityView().kind : null, gateAttempts: d.gateAttempts, frozen: d.frozen };
  });
}
// 조작대(deckLayout.ts와 같은 식, lift 0)
const DECK = (hand) => { const m = (x) => (hand === 'right' ? x : 180 - x); return { pad: [m(141), 284], act: [m(74), 280], chip: (i) => [m(2 + (i % 2) * 24 + 11), 252 + Math.floor(i / 2) * 22 + 11] }; };
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** 마우스 = 손가락 하나로 패드 조작: dir null = 뗌 */
async function padMouse(s, hand, dir) {
  const d = DECK(hand);
  if (dir === null) { if (s.mouseDown) { await s.page.mouse.up(); s.mouseDown = false; s.rec.push([s.frame, 'up']); } return; }
  const [x, y] = await client(s, d.pad[0] + VEC[dir][0] * 20, d.pad[1] + VEC[dir][1] * 20);
  await s.page.mouse.move(x, y);
  if (!s.mouseDown) { await s.page.mouse.down(); s.mouseDown = true; }
  s.rec.push([s.frame, 'pad', dir]);
}
async function actTap(s, hand) { const d = DECK(hand); if (s.mouseDown) { await s.page.mouse.up(); s.mouseDown = false; } const [x, y] = await client(s, d.act[0], d.act[1]); await s.page.mouse.click(x, y); s.rec.push([s.frame, 'act']); }
async function replay(s, hand, rec, upto = Infinity) {
  for (const r of rec) {
    if (r[0] > upto) break;
    await step(s, r[0] - s.frame);
    if (r[1] === 'pad') await padMouse(s, hand, r[2]);
    else if (r[1] === 'up') await padMouse(s, hand, null);
    else if (r[1] === 'act') await actTap(s, hand);
  }
}
const adLogs = (s) => s.logs.filter((l) => /\[mock ads\]/.test(l.text)).map((l) => l.text);
async function toGame(s) { await tap(s, 90, 200); await step(s, 40); await tap(s, 90, 265); s.frame = 0; await step(s, 1); }

(async () => {
  const browser = await chromium.launch();
  try {
    // ── 1. 첫 진입 ──
    if (ONLY === 'all' || ONLY === 'load') {
      const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = []; const logs = []; let bytes = 0; const files = [];
      page.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('response', async (r) => { try { const b = await r.body(); bytes += b.length; files.push([r.url().replace(URL0, ''), b.length]); } catch {} });
      const t0 = Date.now();
      await page.goto(URL0 + '?platform=mock', { waitUntil: 'load' });
      const tLoad = Date.now() - t0;
      let tBoot = -1;
      for (let i = 0; i < 400; i++) { if (logs.some((l) => /\[boot\]/.test(l))) { tBoot = Date.now() - t0; break; } await page.waitForTimeout(25); }
      await page.waitForTimeout(1500);
      summary.load = { tLoadMs: tLoad, tBootMs: tBoot, bytesBeforeTouch: bytes, files: files.length, audio: files.filter(([u]) => /\.mp3/.test(u)).length, errors };
      if (MODE === 'prod') check('초기 로드(첫 터치 전) ≤ 2,000,000B', bytes > 0 && bytes <= 2000000, `${bytes}B, 파일 ${files.length}개, 오디오 ${summary.load.audio}개`);
      check('첫 화면 진입 시간', tBoot > 0, `load ${tLoad}ms, 부팅 로그 ${tBoot}ms`);
      check('첫 진입 콘솔 오류 0', errors.length === 0, errors.join(' | '));
      await page.screenshot({ path: path.join(SHOTS, `t196-${MODE}-01-title.png`) });
      await context.close();
    }
    // ── 칭호 도감(T-204) ──
    if (ONLY === 'all' || ONLY === 'codex') {
      const s = await open(browser, 'platform=mock&sound=off&v3=1&gender=1&v4=stages&day=8', { storage: { ...STORE('m', 8), 'mt-mock:mt.titles.v1': JSON.stringify({ v: 1, ids: ['first_leave','caught_laugh'] }) } });
      await boot(s);
      await shot(s, '20-title-before-codex');
      await tap(s, 90, 255); await step(s, 30);
      await shot(s, '20b-stage-select');
      await tap(s, 90, 310); await step(s, 20);
      await shot(s, '21-codex');
      await tap(s, 40, 60); await step(s, 10);
      await shot(s, '21b-codex-card');
      const ids = await s.page.evaluate(() => { try { return Object.keys(window.__mtGame?.scene?.keys ?? {}); } catch { return []; } });
      check('칭호 도감 화면 열기·카드 톡 콘솔 오류 0(스크린샷 21-codex 육안 확인 필요)', s.errors.length === 0, s.errors.join(' | ') + ' scenes=' + ids.join(','));
      await s.context.close();
    }
    // ── 2. 타이틀 '조작 위치' + 오른손/왼손 ──
    if (ONLY === 'all' || ONLY === 'hand') {
      for (const hand of ['right', 'left']) {
        const s = await open(browser, 'platform=mock&sound=off&v3=1&gender=1&day=8', { storage: STORE('m', 8) });
        await boot(s);
        if (hand === 'left') {
          await shot(s, '02-title-hand-right');
          await tap(s, 90, 259); await step(s, 10);
          await shot(s, '02b-title-hand-left');
          const saved = await s.page.evaluate(() => localStorage.getItem('mt-mock:mt.progress.v1'));
          check("타이틀 '조작 위치' 톡 → 왼손 저장", /"controlHand":"left"/.test(saved || ''), saved);
        }
        await toGame(s); await step(s, 200);
        await shot(s, `03-${hand}-deck`);
        if (await hasHooks(s)) {
          const a = await st(s);
          await padMouse(s, hand, 'down'); await step(s, 3); const pressed = await st(s); await step(s, 40); const b = await st(s);
          await padMouse(s, hand, null); await step(s, 15); const c = await st(s);
          check(`[${hand}] 패드 누름 → 방향 입력·이동, 뗌 → 정지(칸 중심)`, pressed.pad === 'down' && (Math.abs(b.y - a.y) > 0.5 || Math.abs(b.x - a.x) > 0.5) && c.pad === null && c.mode !== 'moving' && Math.abs(c.x % 1 - 0.5) < 1e-6 && Math.abs(c.y % 1 - 0.5) < 1e-6, `시작 (${a.x},${a.y}) → 누른 뒤 ${pressed.pad} → (${b.x.toFixed(2)},${b.y.toFixed(2)}) ${b.mode} → 뗀 뒤 ${c.pad} (${c.x},${c.y}) ${c.mode}`);
          // 반대쪽 같은 자리(거울 위치)를 누르면 패드가 아님
          const other = hand === 'right' ? 'left' : 'right';
          const [ox, oy] = await client(s, DECK(other).pad[0], DECK(other).pad[1] - 20);
          await s.page.mouse.move(ox, oy); await s.page.mouse.down(); await step(s, 10); const o = await st(s); await s.page.mouse.up(); await step(s, 5);
          check(`[${hand}] 반대쪽(${other} 패드 자리) 누름은 패드 입력 아님`, o.pad === null, `pad=${o.pad}`);
        } else {
          await padMouse(s, hand, 'down'); await step(s, 40); await shot(s, `03b-${hand}-after-down`); await padMouse(s, hand, null); await step(s, 10);
        }
        check(`[${hand}] 콘솔 오류 0`, s.errors.length === 0, s.errors.join(' | '));
        await s.context.close();
      }
    }
    // ── 3. 1일차 튜토리얼 흐름(개발: 자동 조종으로 끝까지 + 입력 기록 / 프로덕션: 같은 입력 재생) ──
    if (ONLY === 'all' || ONLY === 'tut') {
      const s = await open(browser, 'platform=mock&sound=off', { storage: STORE('m', 1) });
      await boot(s);
      await shot(s, '04-tut-title');
      await toGame(s);
      const marks = {};
      if (await hasHooks(s)) {
        const hand = 'right';
        let target = null, phase = '', gateNext = 0, prevM = -1, lastShot = '';
        for (let f = 0; f < 60 * 140; f += 2) {
          const x = await st(s);
          if (!x || x.phase === 'ended') break;
          const info = await s.page.evaluate(() => {
            const d = window.__mtDay; const m = d.missions.find((q) => q.state === 'open' && !q.blocked && q.def.awayFromDesk);
            const carry = d.missions.some((q) => q.state === 'carry');
            const v = d.activity ? d.activityView() : null;
            const goal = d.phase === 'leave' ? (d.leaveStage === 'walk' ? d.content.leave.gate.spot : (d.leaveStage === 'pack' && !d.playerAtSeat ? d.content.playerSeat : null))
              : carry || !m ? (d.playerAtSeat ? null : d.content.playerSeat) : d.missionStartTile(m);
            let dir = null;
            if (goal) { const pth = d.floor.pathTo(goal); const h = d.floor.player.tile; if (pth && pth.length) { const n = pth[0]; dir = n.x > h.x ? 'right' : n.x < h.x ? 'left' : n.y > h.y ? 'down' : 'up'; } }
            return { goal, dir, v, marker: d.gateMarker, win: d.gateWindow, qte: d.qteActive, at: goal ? (d.floor.player.tile.x === goal.x && d.floor.player.tile.y === goal.y) : false, still: d.floor.player.stoppedAtCenter, hint: d.hintsShown ? [...d.hintsShown] : [] };
          });
          const key = `${x.phase}/${x.leave}/${x.activity}/${x.act}`;
          if (key !== lastShot) { lastShot = key; marks[key] = s.frame; }
          if (info.v && info.v.kind === 'pour') { await padMouse(s, hand, null); if (info.v.level >= (info.v.band[0] + info.v.band[1]) / 2) await actTap(s, hand); }
          else if (x.phase === 'leave' && x.leave === 'gate') {
            await padMouse(s, hand, null);
            if (s.frame >= gateNext && Math.abs(info.marker - 0.5) < info.win / 3) { await actTap(s, hand); gateNext = s.frame + 30; }
          } else if (info.dir && !(info.at && info.still)) { if (info.at) await padMouse(s, hand, null); else await padMouse(s, hand, info.dir); }
          else {
            await padMouse(s, hand, null);
            if (x.act === 'use' && x.phase === 'day') { await step(s, 18); await actTap(s, hand); }
          }
          await step(s, 2);
          for (const [k, nm] of [['day/pack/null/none', '05-tut-day'], ['day/pack/pour/activity', '06-tut-coffee'], ['leave/walk/null/none', '07-tut-leave-walk'], ['leave/gate/null/gate', '08-tut-gate']]) {
            if (key === k && !summary[`shot-${nm}`]) { summary[`shot-${nm}`] = s.frame; await shot(s, nm); }
          }
        }
        await step(s, 60); await s.page.waitForTimeout(200); await step(s, 30);
        const end = await st(s);
        await shot(s, '09-tut-result');
        fs.writeFileSync(path.join(OUTD, 'rec-tut.json'), JSON.stringify({ rec: s.rec, endFrame: s.frame, outcome: end.outcome }));
        check('1일차 튜토리얼: 패드·행동 버튼만으로 커피 → 자리 → 퇴근 → 게이트 → 결과', end.outcome === 'leave' || end.outcome === 'leave_short', `결과 ${end.outcome}, 프레임 ${s.frame}, 단계 ${JSON.stringify(marks)}`);
      } else {
        const rec = JSON.parse(fs.readFileSync(path.join(OUTD, 'rec-tut.json'), 'utf8'));
        const shotsAt = { '05-tut-day': 400, '06-tut-coffee': rec.rec.find((r) => r[1] === 'act')?.[0] + 10 };
        for (const r of rec.rec) {
          await step(s, r[0] - s.frame);
          for (const [nm, fr] of Object.entries(shotsAt)) if (fr && s.frame >= fr && !summary[`p-${nm}`]) { summary[`p-${nm}`] = 1; await shot(s, nm); }
          if (r[1] === 'pad') await padMouse(s, 'right', r[2]); else if (r[1] === 'up') await padMouse(s, 'right', null); else await actTap(s, 'right');
        }
        await step(s, rec.endFrame - s.frame + 60); await s.page.waitForTimeout(300); await step(s, 30);
        await shot(s, '09-tut-result');
        check('1일차 튜토리얼 입력 재생(프로덕션) 콘솔 오류 0', s.errors.length === 0, `개발 결과 ${rec.outcome}; 결과 화면은 스크린샷 t196-prod-09-tut-result.png. ${s.errors.join(' | ')}`);
      }
      check('1일차 튜토리얼 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
    // ── 3-b. 화장실 휴식 중 패드 이탈(BUG-027·T-185): left_early 토스트 1회·겹침 없음. 개발 = 자동 조종 + 입력 기록, 프로덕션 = 재생 ──
    if (ONLY === 'all' || ONLY === 'rest') {
      const s = await open(browser, 'platform=mock&sound=off', { storage: STORE('m', 2) });
      await boot(s); await toGame(s);
      const toastHook = async () => s.page.evaluate(() => { const g = window.__mtScene; if (!g || g.__qaT) return; g.__qaT = 1; window.__toasts = []; const o = g.showToast.bind(g); g.showToast = (t) => { window.__toasts.push([window.__qa.frame, t]); return o(t); }; });
      if (await hasHooks(s)) {
        await toastHook();
        let restFrame = -1, pressed = false, released = -1;
        for (let f = 0; f < 60 * 70; f += 2) {
          const info = await s.page.evaluate(() => {
            const d = window.__mtDay; const m = d.missions.find((q) => q.def.mechanic === 'trip_safe_zone');
            const v = d.activity ? d.activityView() : null;
            let goal = null, dir = null;
            if (m && m.state === 'open' && !m.blocked && d.phase === 'day') goal = d.missionStartTile(m);
            if (goal) { const pth = d.floor.pathTo(goal); const h = d.floor.player.tile; if (pth && pth.length) { const n = pth[0]; dir = n.x > h.x ? 'right' : n.x < h.x ? 'left' : n.y > h.y ? 'down' : 'up'; } }
            const h = d.floor.player.tile; let free = null;
            let wall = null;
            for (const [k, dx, dy] of [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]]) { if (d.floor.pathTo({ x: h.x + dx, y: h.y + dy })?.length === 1) { if (!free) free = k; } else if (!wall) wall = k; }
            return { kind: v ? v.kind : null, restLeft: v && v.kind === 'restroom' ? v.restLeft : null, dir, at: goal ? h.x === goal.x && h.y === goal.y : false, free, wall, state: m ? m.state : null, phase: d.phase };
          });
          if ((info.phase === 'leave' || info.phase === 'ended') && !pressed) break;
          if (info.kind === 'restroom' && restFrame < 0) { await padMouse(s, 'right', null); restFrame = s.frame; }
          if (restFrame >= 0 && !summary.wallTried && info.wall && s.frame - restFrame >= 20) { summary.wallTried = { frame: s.frame, dir: info.wall, restLeft: info.restLeft }; await padMouse(s, 'right', info.wall); await step(s, 12); await padMouse(s, 'right', null); const w = await s.page.evaluate(() => { const d = window.__mtDay; const v = d.activity ? d.activityView() : null; return { act: v ? v.kind : null, restLeft: v && v.restLeft, toasts: (window.__toasts || []).length }; }); summary.wallAfter = w; await shot(s, '20a-rest-wall'); continue; }
          if (restFrame >= 0 && !pressed && s.frame - restFrame >= 60) { await padMouse(s, 'right', info.free || 'down'); pressed = true; summary.restPress = { frame: s.frame, restLeft: info.restLeft, dir: info.free }; }
          else if (pressed && released < 0 && s.frame - summary.restPress.frame >= 20) { await padMouse(s, 'right', null); released = s.frame; }
          else if (!pressed && restFrame < 0) { if (info.dir && !info.at) await padMouse(s, 'right', info.dir); else await padMouse(s, 'right', null); }
          await step(s, 2);
          if (pressed && s.frame - summary.restPress.frame === 4) await shot(s, '20-rest-left-early');
          if (released > 0 && s.frame - released >= 100) break;
        }
        const tt = await s.page.evaluate(() => window.__toasts || []);
        if (summary.wallTried) check('[rest] 벽 방향 입력 = 무시(토스트 0, 휴식 계속)', summary.wallAfter.toasts === 0 && summary.wallAfter.act === 'restroom' && summary.wallAfter.restLeft < summary.wallTried.restLeft, `${JSON.stringify(summary.wallTried)} → ${JSON.stringify(summary.wallAfter)}`);
        else check('[rest] 벽 방향 입력 = 무시', false, '벽 방향을 못 찾음');
        const ov = await s.page.evaluate(() => { const g = window.__mtScene; const a = g.toastBg.getBounds(); return { toast: [a.x, a.y, a.width, a.height], vis: g.toast.visible }; });
        fs.writeFileSync(path.join(OUTD, 'rec-rest.json'), JSON.stringify({ rec: s.rec, endFrame: s.frame, press: summary.restPress }));
        const le = tt.filter(([, t]) => /덜 쉬고 나왔다/.test(t));
        summary.restToasts = tt;
        check('[rest] 휴식 중 패드 이탈 → left_early 토스트 1회', le.length === 1, `토스트 ${JSON.stringify(tt)}, 누름 ${JSON.stringify(summary.restPress)}`);
        const near = tt.filter(([fr, t]) => !/덜 쉬고 나왔다/.test(t) && le[0] && Math.abs(fr - le[0][0]) < 120);
        check('[rest] 같은 시점(2초 안) 다른 토스트 겹침 없음', le.length === 1 && near.length === 0, JSON.stringify(near));
        const m2 = await s.page.evaluate(() => { const m = window.__mtDay.missions.find((q) => q.def.mechanic === 'trip_safe_zone'); return m.state; });
        check('[rest] 조기 이탈 뒤 미션 다시 열림(성공 아님)', m2 === 'open', `state=${m2}`);
      } else {
        const rec = JSON.parse(fs.readFileSync(path.join(OUTD, 'rec-rest.json'), 'utf8'));
        for (const r of rec.rec) {
          await step(s, r[0] - s.frame);
          if (r[1] === 'pad') await padMouse(s, 'right', r[2]); else if (r[1] === 'up') await padMouse(s, 'right', null); else await actTap(s, 'right');
          if (rec.press && r[0] === rec.press.frame) { await step(s, 4); await shot(s, '20-rest-left-early'); }
        }
        await step(s, rec.endFrame - s.frame);
      }
      check('[rest] 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
    // ── 4. 멀티터치(패드 + 버튼), pointercancel/touchcancel, blur, visibilitychange, 길게 누름 메뉴 ──
    if (ONLY === 'all' || ONLY === 'touch') {
      const s = await open(browser, 'platform=mock&sound=off&v3=1&gender=1&day=8', { storage: STORE('m', 8), hasTouch: true });
      await boot(s); await toGame(s); await step(s, 200);
      const hooks = await hasHooks(s);
      const T = async (type, pts) => { const out = []; for (const [id, lx, ly] of pts) { const [x, y] = await client(s, lx, ly); out.push({ x, y, id, radiusX: 4, radiusY: 4, force: 1 }); } await s.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: out }); await s.page.waitForTimeout(20); };
      const d = DECK('right');
      const padPt = [1, d.pad[0], d.pad[1] + 20];
      const actPt = [2, d.act[0], d.act[1]];
      // (a) 손가락 1: 패드 아래 꾹 → 이동
      await T('touchStart', [padPt]); await step(s, 20);
      const a = hooks ? await st(s) : null;
      // (b) 손가락 2: 행동 버튼 톡(손가락 1은 그대로)
      await T('touchStart', [padPt, actPt]); await step(s, 2);
      const actLog = hooks ? await s.page.evaluate(() => window.__mtDay.actionState().kind) : null;
      await T('touchEnd', [actPt]); await step(s, 15); // CDP touchEnd 목록 = 뗀 손가락
      const b = hooks ? await st(s) : null;
      if (hooks) check('멀티터치: 패드 누른 채 행동 버튼 톡·뗌 → 패드 입력 유지', a.pad === 'down' && a.mode === 'moving' && b.pad === 'down', `1손가락 후 pad=${a.pad} ${a.mode}, 2손가락 톡·뗌 후 pad=${b.pad} ${b.mode} (버튼 상태 ${actLog})`);
      // (c) touchcancel → 정지
      await T('touchCancel', []); await step(s, 15);
      const c = hooks ? await st(s) : null;
      if (hooks) check('touchcancel(pointercancel) → 패드 뗌·정지(위장)', c.pad === null && c.mode !== 'moving', `pad=${c.pad} mode=${c.mode} 칸 중심 ${Math.abs(c.x % 1 - 0.5) < 1e-6 && Math.abs(c.y % 1 - 0.5) < 1e-6}`);
      await shot(s, '10-touch-after-cancel');
      // (d) 행동 버튼 먼저 누른 채 → 패드 손가락 → 패드 우선 판정 확인
      await T('touchStart', [actPt]); await step(s, 3);
      await T('touchStart', [actPt, padPt]); await step(s, 15);
      const e = hooks ? await st(s) : null;
      await T('touchEnd', []); await step(s, 15);
      if (hooks) check('멀티터치: 행동 버튼 누른 채 두 번째 손가락으로 패드 → 이동', e.pad === 'down', `pad=${e.pad} mode=${e.mode}`);
      // (e) blur
      await T('touchStart', [padPt]); await step(s, 15);
      await s.page.evaluate(() => window.dispatchEvent(new Event('blur'))); await step(s, 15);
      const f = hooks ? await st(s) : null;
      await T('touchEnd', []); await step(s, 5);
      if (hooks) check('창 blur → 패드 뗌·정지', f.pad === null && f.mode !== 'moving', `pad=${f.pad} mode=${f.mode}`);
      // (f) visibilitychange(hidden)
      await T('touchStart', [padPt]); await step(s, 15);
      await s.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      await step(s, 15);
      const g = hooks ? await st(s) : null;
      await s.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); });
      await T('touchEnd', []); await step(s, 5);
      if (hooks) check('visibilitychange(hidden) → 패드 뗌·정지', g.pad === null && g.mode !== 'moving', `pad=${g.pad} mode=${g.mode}`);
      // (g) 길게 누름: contextmenu 기본 동작 막힘, 선택 없음, 콜아웃 CSS
      await T('touchStart', [padPt]); await step(s, 60); await s.page.waitForTimeout(800);
      const cm = await s.page.evaluate(() => { const c = document.querySelector('canvas'); const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); const r = c.dispatchEvent(ev); const cs = getComputedStyle(c); return { notPrevented: r, defaultPrevented: ev.defaultPrevented, selection: String(window.getSelection()), touchAction: cs.touchAction, userSelect: cs.userSelect || cs.webkitUserSelect, callout: cs.webkitTouchCallout ?? '(미지원)' }; });
      await T('touchEnd', []); await step(s, 5);
      check('길게 누름: 메뉴(contextmenu) 차단·선택 없음', cm.defaultPrevented && cm.selection === '' && cm.touchAction === 'none' && cm.userSelect === 'none', JSON.stringify(cm));
      check('터치 시나리오 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
    // ── 5. 광고 D-050: 패드로 적발(헤드리스 탐색 입력 재생) → 이어하기 제안 → 보상/거절/중도 종료 + 결과 패널 토스트 ──
    if (ONLY === 'all' || ONLY === 'ad') {
      const plan = JSON.parse(fs.readFileSync(path.join(OUTD, 'caughtplan.json'), 'utf8').trim().split('\n')[0]);
      for (const mode of ['rewarded', 'decline', 'dismiss']) {
        const q = `platform=mock&sound=off&v3=1&gender=1&day=${plan.day}${mode === 'dismiss' ? '&adResult=dismiss' : ''}`;
        const s = await open(browser, q, { storage: STORE('m', plan.day) });
        await boot(s); await toGame(s);
        const rec = plan.seq.map(([fr, d]) => (d ? [fr, 'pad', d] : [fr, 'up']));
        await replay(s, 'right', rec);
        await padMouse(s, 'right', null);
        for (let i = 0; i < 40 && !(s.frame > plan.caughtStep + 60); i++) await step(s, 30);
        await s.page.waitForTimeout(300); await step(s, 240); await s.page.waitForTimeout(300); await step(s, 90);
        const x = (await hasHooks(s)) ? await st(s) : null;
        await shot(s, `11-${mode}-offer`);
        const before = adLogs(s).length;
        if (x) summary[`ov_${mode}`] = await s.page.evaluate(() => { const g = window.__mtScene; return { ov: g.overlay, age: g.overlayAge, btn: (g.buttons || []).map((q) => ({ t: q.b.label && q.b.label.text, x: q.b.x, y: q.b.y, w: q.b.w, h: q.b.h })) }; });
        if (x) console.log('overlay', JSON.stringify(summary[`ov_${mode}`]));
        if (x) check(`[${mode}] 패드 재생으로 적발 재현`, x.outcome === 'caught', `outcome=${x.outcome}`);
        check(`[${mode}] D-050 제안 화면까지 광고 호출 0`, before === 0, `${before}회`);
        const y1 = Number(process.env.QA_BTN1 || 186), y2 = Number(process.env.QA_BTN2 || 218);
        if (mode === 'decline') { await tap(s, 90, y2); await step(s, 30); await shot(s, '12-decline-result'); }
        else { await tap(s, 90, y1); await step(s, 5); await s.page.waitForTimeout(400); await step(s, 30); await s.page.waitForTimeout(200); await step(s, 30); await shot(s, `12-${mode}-after`); }
        const ads = adLogs(s);
        summary[`ad_${mode}`] = ads;
        const y = (await hasHooks(s)) ? await st(s) : null;
        if (mode === 'rewarded') check('[rewarded] 보상형 1회 노출 → 같은 판 재개', ads.length === 1 && (!y || (y.outcome === null && y.phase !== 'ended')), `${ads.join(' | ')} ${y ? `phase=${y.phase} 의심=${y.susp.toFixed(2)}` : ''}`);
        if (mode === 'decline') check('[decline] 거절 시 광고 0회', ads.length === 0, ads.join(' | '));
        if (mode === 'dismiss') { check('[dismiss] 중도 종료 1회·자동 재시도 없음', ads.length === 1, ads.join(' | ')); await step(s, 20); await shot(s, '12b-dismiss-toast'); }
        check(`[${mode}] 콘솔 오류 0`, s.errors.length === 0, s.errors.join(' | '));
        await s.context.close();
      }
    }
    // ── 6. 전면광고 예고(3판째, 앉은 채 끝까지) ──
    if (ONLY === 'all' || ONLY === 'inter') {
      const stg = { ...STORE('m', 3), 'mt-mock:mt.adCounters.v1': JSON.stringify({ installDate: '2026-11-01', gamesPlayedLifetime: 10, gamesSinceLastInterstitial: 2, interstitialShownToday: 0, lastInterstitialAt: 0, rewardedShownToday: 0, rewardedByPlacementToday: {}, countersDate: TODAY }) };
      const s = await open(browser, 'platform=mock&sound=off&day=3', { storage: stg });
      await boot(s); await toGame(s);
      let during = 0;
      for (let i = 0; i < 400; i++) { await step(s, 30); const x = (await hasHooks(s)) ? await st(s) : null; if (x && x.phase !== 'ended') during = adLogs(s).length; }
      const atEnd = adLogs(s).length;
      await shot(s, '13-inter-result');
      await tap(s, 90, 260);
      const seq = [];
      for (let k = 0; k < 6; k++) { await step(s, 15); await s.page.waitForTimeout(150); await shot(s, `14-inter-after-tap-${k}`); seq.push(adLogs(s).length); }
      await s.page.waitForTimeout(400); await step(s, 60);
      const ads = adLogs(s);
      summary.inter = { ads, seq, during, atEnd };
      check('전면광고: 플레이 중·결과 화면까지 0회', during === 0 && atEnd === 0, `플레이 중 ${during}, 결과까지 ${atEnd}`);
      check("전면광고: '다음' 탭 뒤 예고 → 1회 노출", ads.length === 1 && /interstitial|전면/.test(ads[0]), `${ads.join(' | ')} 탭 뒤 프레임별 누적 ${seq.join(',')} (예고 화면은 t196-${MODE}-14-*.png)`);
      check('전면광고 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
    // ── 7. 세로 레이아웃(조작대 포함) ──
    if (ONLY === 'all' || ONLY === 'layout') {
      for (const [w, h] of [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024]]) {
        const s = await open(browser, 'platform=mock&sound=off&v3=1&gender=1&day=41', { storage: STORE('f', 41), viewport: { width: w, height: h } });
        await boot(s); await toGame(s); await step(s, 300);
        const b = await box(s.page);
        await s.page.screenshot({ path: path.join(SHOTS, `t196-${MODE}-15-layout-${w}x${h}.png`) });
        const z = b.w / 180;
        check(`세로 ${w}×${h}: 정수 배율·넘침 없음`, Math.abs(z - Math.round(z)) < 1e-6 && b.x >= 0 && b.x + b.w <= w + 0.5 && b.y >= 0 && b.y + b.h <= h + 0.5, `배율 ${z} 캔버스 ${b.w}×${b.h} @(${b.x},${b.y})`);
        check(`세로 ${w}×${h} 콘솔 오류 0`, s.errors.length === 0, s.errors.join(' | '));
        await s.context.close();
      }
    }
    // ── 8. 말풍선 아이콘(BUG-023): 79일 qa141-12 통화 끊고 출발 장면(앉은 채) ──
    if (ONLY === 'all' || ONLY === 'bubble') {
      const s = await open(browser, 'platform=mock&sound=off&v3=1&gender=1&day=79&seed=qa141-12', { storage: STORE('m', 79) });
      await boot(s); await toGame(s);
      // tests/sim/t168-bubble.ts: 79일 qa141-12 앉은 채 스텝 464 순회 출발(화이트보드 아이콘+말), 1219 회의(아이콘+말)
      const frame = Number(process.env.QA_PHONE_FRAME || 464);
      await step(s, frame - 20);
      for (const m of [5, 20, 40, 755, 775, 800]) { await step(s, frame + m - s.frame); await shot(s, `16-bubble-${m}`); }
      check('말풍선 장면 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
    // ── 9. 설정 '바꾸기'(캐릭터 변경 확인 버튼) ──
    if (ONLY === 'all' || ONLY === 'char') {
      const s = await open(browser, 'platform=mock&sound=off', { storage: STORE('f', 3) });
      await boot(s);
      await shot(s, '17-title-settings');
      await tap(s, 90, 287); await step(s, 40);
      await shot(s, '18-charsel-settings');
      await tap(s, 47, 110); await step(s, 10);
      await shot(s, '18b-charsel-picked');
      await tap(s, 90, 273); await step(s, 30);
      await shot(s, '19-title-after-change');
      const v = await s.page.evaluate(() => localStorage.getItem('mt-mock:mt.player.variant'));
      check('설정에서 캐릭터 변경 저장(여→남)', /m/.test(v || ''), v);
      check('설정 흐름 콘솔 오류 0', s.errors.length === 0, s.errors.join(' | '));
      await s.context.close();
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(OUTD, `browser-${MODE}.json`), JSON.stringify({ results, summary }, null, 1));
    console.log(`통과 ${results.filter((r) => r.ok).length}/${results.length}`);
  }
})();
