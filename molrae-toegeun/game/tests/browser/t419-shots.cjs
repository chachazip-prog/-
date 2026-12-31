/** T-419(REQ-051): 재미 4종 켠 사본(개발 서버)에서 화면 확인. QA_DEV=<url> node t419-shots.cjs <출력폴더> <prep|play|stage|stamp|first> [일차,...]
 *  prep : 출근 준비 화면(소문·도전 줄) 글자·버튼 사각형 겹침
 *  play : qaBot=1로 판 진행, 일지 마커·혼잣말·불금 가방·말풍선 사각형을 매 프레임 모아 HUD(y<24)·조작대(y≥248)·서로 겹침 셈, 순간 스크린샷
 *  stage: 출근부(도장 칸·머리·상세 패널)·도감 선택 창·관찰 일지 도감
 *  stamp: 브라우저 안에서 stampToday를 직접 불러 기록 제외(이어하기·체험·연습·레이스)·1·2일차 첫 판 숨김·결정론 확인
 *  first: 저장 없는 새 기기로 1일차 첫 판(qaBot) → 결과 뒤 mt.stamps.v1, 출근 준비 화면 도전 줄 여부
 */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2], MODE = process.argv[3], DAYS = (process.argv[4] || '').split(',').filter(Boolean).map(Number);
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const out = [];
const adv = async (a, n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
const scenes = (a) => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));

/** 장면의 보이는 글자·버튼 사각형(화면 좌표, 논리 px) */
const rectsOf = (a, key) => a.page.evaluate((key) => {
  const sc = window.__mtGame.scene.getScene(key); if (!sc) return [];
  const R = []; const cam = sc.cameras.main;
  const walk = (o, depthOk = true) => {
    if (!o || !o.visible || o.alpha === 0) return;
    if (o.list) { for (const c of o.list) walk(c); return; }
    const t = o.type;
    if (t === 'BitmapText' || t === 'Text' || t === 'Image' || t === 'Rectangle' || t === 'Sprite') {
      const b = o.getBounds(); if (b.width < 1 || b.height < 1) return;
      const sf = o.scrollFactorX === 0 ? 0 : 1;
      R.push({ t, txt: o.text !== undefined ? String(o.text).slice(0, 30) : (o.frame && o.frame.name) || '', x: +(b.x - cam.scrollX * sf).toFixed(1), y: +(b.y - cam.scrollY * sf).toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), d: o.depth });
    }
  };
  for (const o of sc.children.list) walk(o);
  return R;
}, key);

(async () => {
  const br = await L.launch();
  if (MODE === 'prep') {
    for (const day of DAYS) {
      const a = await L.open(br, { q: `day=${day}&seed=a&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
      await a.boot(); await a.wait(300); await a.step(30);
      await a.tap(90, 218); await adv(a, 25);
      const R = await rectsOf(a, 'Prep');
      const texts = R.filter((r) => r.t === 'BitmapText' && r.txt.trim());
      const ov = [];
      for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) if (inter(texts[i], texts[j]) > 1) ov.push([texts[i].txt, texts[j].txt, inter(texts[i], texts[j])]);
      // 출근 버튼(가장 아래 큰 사각형)과 글자
      const go = R.filter((r) => r.t === 'Rectangle' && r.w > 100 && r.y > 250).sort((p, q) => q.y - p.y)[0];
      const goOv = go ? texts.filter((t) => !/출근!/.test(t.txt) && inter(t, go) > 1).map((t) => [t.txt, t.y, t.h]) : [];
      const lines = texts.filter((t) => /도전|소문/.test(t.txt)).map((t) => ({ txt: t.txt, y: t.y, h: t.h }));
      await a.shot(`${OUT}/prep-d${day}.png`);
      out.push({ mode: 'prep', day, lines, textOverlap: ov, goBtn: go, underGoBtn: goOv, errs: a.errs });
      await a.ctx.close();
    }
  }
  if (MODE === 'play') {
    for (const day of DAYS) {
      const a = await L.open(br, { q: `day=${day}&seed=a&qaBot=1&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
      await a.boot(); await a.wait(300); await a.step(30);
      await a.tap(90, 218); await adv(a, 20);
      for (let k = 0; k < 10 && !(await scenes(a)).includes('Game'); k++) { await a.tap(90, 296); await adv(a, 10); }
      const rec = { mode: 'play', day, frames: 0, mk: null, mkSeen: 0, mkHud: 0, mkCtl: 0, meFrames: 0, meHud: 0, meCtl: 0, meText: null, bagFrames: 0, bagHud: 0, bagCtl: 0, bagFar: 0, friStages: [], leadBub: [], bubHud: 0, bubCtl: 0, meVsBub: 0, shots: [], res: null };
      let prevFri = 'wait', prevMe = '', mkShot = 0, bagShot = 0;
      const st = () => a.page.evaluate(() => {
        const sc = window.__mtScene, sim = window.__mtDay; if (!sc || !sim) return null;
        const cam = sc.cameras.main;
        const R = (o) => { if (!o || !o.visible) return null; const b = o.getBounds(); const sf = o.scrollFactorX === 0 ? 0 : 1; return { x: +(b.x - cam.scrollX * sf).toFixed(1), y: +(b.y - cam.scrollY * sf).toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
        const fx = sc.fxx;
        const bubs = [];
        if (sc.views) sc.views.forEach((v, n) => { if (v.bubbleBg && v.bubbleBg.visible && v.bubble && v.bubble.visible) bubs.push({ who: n.def.id, txt: v.bubble.text, r: R(v.bubbleBg) }); });
        return { ph: sim.phase, lt: sim.leaveTime, jr: sim.jr, fri: sim.fri ? sim.fri.st : null, mk: fx && fx.mk ? R(fx.mk) : null, bag: fx && fx.bag ? R(fx.bag) : null, lead: sim.fri && sim.fri.n && sc.views.get(sim.fri.n) ? R(sc.views.get(sim.fri.n).sprite) : null,
          me: sc.playerLabel && sc.playerLabel.visible ? { txt: sc.playerLabel.text, r: R(sc.playerLabelBg) } : null, meq: sc.me, bubs, res: sim.result && { o: sim.result.outcome, s: sim.result.stars } };
      });
      for (let f = 0; f < 60 * 140; f++) {
        await a.step(1); if (f % 30 === 0) await a.wait(2);
        const s = await st(); if (!s) continue;
        rec.frames++;
        if (s.mk) { rec.mkSeen++; if (!rec.mk) rec.mk = { jr: s.jr, r: s.mk }; if (s.mk.y < 24 && s.mk.y + s.mk.h > 0) rec.mkHud++; if (s.mk.y + s.mk.h > 248 && s.mk.y < 320) rec.mkCtl++;
          if (!mkShot && s.mk.y > 30 && s.mk.y < 240) { mkShot = 1; await a.shot(`${OUT}/play-d${day}-marker.png`); rec.shots.push('marker'); } }
        const meOn = s.meq && s.meq[1] > 0 && s.me;
        if (meOn) { rec.meFrames++; if (s.me.r.y < 24) rec.meHud++; if (s.me.r.y + s.me.r.h > 248) rec.meCtl++; for (const b of s.bubs) if (b.r && inter(b.r, s.me.r) > 1) rec.meVsBub++;
          if (s.me.txt !== prevMe) { rec.meText = rec.meText || []; rec.meText.push(s.me.txt); await a.shot(`${OUT}/play-d${day}-me${rec.meText.length}.png`); rec.shots.push('me:' + s.me.txt); } prevMe = s.me.txt; } else prevMe = '';
        if (s.bag) { rec.bagFrames++; if (s.bag.y < 24) rec.bagHud++; if (s.bag.y + s.bag.h > 248) rec.bagCtl++; if (s.lead && (Math.abs(s.bag.x - s.lead.x) > 24 || Math.abs(s.bag.y - s.lead.y) > 24)) rec.bagFar++;
          if (!bagShot && s.bag.y > 30 && s.bag.y < 240) { bagShot = 1; await a.step(6); await a.shot(`${OUT}/play-d${day}-bag.png`); rec.shots.push('bag'); } }
        for (const b of s.bubs) { if (b.r.y < 24) rec.bubHud++; if (b.r.y + b.r.h > 248) rec.bubCtl++; if (s.fri && s.lead && /p_tl/.test(b.who) && s.fri !== 'wait') { if (!rec.leadBub.includes(b.txt)) rec.leadBub.push(b.txt); } }
        if (s.fri && s.fri !== prevFri) { rec.friStages.push([s.fri, +(s.lt || 0).toFixed(2)]); if (['tell', 'meet', 'elev'].includes(s.fri)) { await a.step(8); await a.shot(`${OUT}/play-d${day}-fri-${s.fri}.png`); rec.shots.push('fri-' + s.fri); } prevFri = s.fri; }
        if (s.ph === 'ended') { rec.res = s.res; await adv(a, 20); await a.shot(`${OUT}/play-d${day}-result.png`); rec.stamps = await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.stamps.v1')); rec.journal = await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.journal.v1')); break; }
      }
      rec.errs = a.errs;
      out.push(rec);
      await a.ctx.close();
    }
  }
  if (MODE === 'stage') {
    const a = await L.open(br, { q: `seed=a&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 12, stars: { 1: 3, 2: 2, 3: 3, 4: 1, 5: 2, 9: 3 } }), 'mt-mock:mt.stamps.v1': JSON.stringify({ v: 1, days: [1, 2, 3, 9] }), 'mt-mock:mt.journal.v1': JSON.stringify({ v: 1, ids: ['j01', 'j02', 'j07'] }) } });
    await a.boot(); await a.wait(300); await a.step(30);
    await a.tap(45, 254); await adv(a, 25);
    const sc0 = await scenes(a);
    await a.shot(`${OUT}/stage-grid.png`);
    const R = await rectsOf(a, 'StageSelect');
    const texts = R.filter((r) => r.t === 'BitmapText' && r.txt.trim());
    const imgs = R.filter((r) => r.t === 'Image' || r.t === 'Sprite');
    const head = texts.filter((t) => t.y < 24);
    const ov = []; for (let i = 0; i < head.length; i++) for (let j = i + 1; j < head.length; j++) if (inter(head[i], head[j]) > 1) ov.push([head[i].txt, head[j].txt]);
    const stampImgs = imgs.filter((r) => /coupon_stamp/.test(r.txt));
    // 9일 칸 선택 → 상세 패널
    const cells = await a.page.evaluate(() => { const sc = window.__mtGame.scene.getScene('StageSelect'); return (sc.cellRects || null); });
    out.push({ mode: 'stage', scenes: sc0, head, headOverlap: ov, stampImgs, cells, errs: a.errs.slice() });
    // 상세: 3일 칸(그리드 좌표는 스크린샷으로 확인) — 칸 위치는 drawPage 규칙 몰라서 후보 탭
    for (const [x, y, n] of [[46, 70, 'd2'], [74, 70, 'd3']]) { await a.tap(x, y); await adv(a, 6); await a.shot(`${OUT}/stage-detail-${n}.png`); const D = await rectsOf(a, 'StageSelect'); const det = D.filter((r) => r.t === 'BitmapText' && r.y > 180 && r.y < 240); const go = D.filter((r) => r.y >= 238 && r.y < 280 && r.t === 'Rectangle'); out.push({ mode: 'stage-detail', n, det, go: go.slice(0, 2), stamps: D.filter((r) => /coupon_stamp/.test(r.txt) && r.y > 180) }); }
    // 도감 선택 창
    await a.tap(90, 310); await adv(a, 10); await a.shot(`${OUT}/stage-codex-picker.png`);
    const P = await rectsOf(a, 'StageSelect');
    out.push({ mode: 'codex-picker', btns: P.filter((r) => r.t === 'BitmapText' && r.d >= 20000).map((r) => [r.txt, r.x, r.y, r.w, r.h]) });
    // [관찰 일지] 누르기: 선택 창 글자에서 찾아 탭
    const jb = P.find((r) => r.t === 'BitmapText' && /관찰/.test(r.txt));
    if (jb) { await a.tap(jb.x + jb.w / 2, jb.y + jb.h / 2); await adv(a, 10); await a.shot(`${OUT}/stage-codex-journal.png`); const J = await rectsOf(a, 'StageSelect'); out.push({ mode: 'codex-journal', texts: J.filter((r) => r.t === 'BitmapText' && r.d >= 20000).map((r) => r.txt).slice(0, 20) }); }
    out.push({ mode: 'stage-errs', errs: a.errs });
    await a.ctx.close();
  }
  if (MODE === 'stamp') {
    const a = await L.open(br, { q: `seed=a&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: 1 }) } });
    await a.boot(); await a.wait(300);
    const r = await a.page.evaluate(async () => {
      const m = await import('/src/scenes/funXFx.ts');
      const X = await import('/src/content/funX.ts');
      const D = await import('/src/data/loader.ts');
      const F = await import('/src/core/day/fun.ts');
      const T = D.getDataTables();
      const stats = { ...F.freshStats(), talked: 0, missionDoneBy: { coffee: 1, snack: 1, nap: 1, shopping: 1 }, missionsDone: 3, backPasses: 3, endured: 5, comboMax: 3, closeCalls: 1 };
      const facts = (day) => ({ outcome: 'leave', stars: 3, peakSuspicion: 0.1, clockMin: 1070, slackPoints: 300, timeSec: 50, eyeContact: false, day });
      const c = { missions: [{ id: 'coffee' }, { id: 'snack' }, { id: 'nap' }] };
      const reset = (u) => { localStorage.removeItem('mt-mock:mt.stamps.v1'); const k = 'mt-mock:mt.progress.v2'; const p = JSON.parse(localStorage.getItem(k) || '{}'); p.unlockedDay = u; localStorage.setItem(k, JSON.stringify(p)); };
      const res = {};
      for (const [nm, no] of [['continued', { continued: true }], ['trial', { trial: true }], ['practice', { practice: true }], ['race', { race: true, practice: true }], ['normal', {}]]) {
        reset(12); res[nm] = { ret: await m.stampToday(9, 'sneak', c, stats, facts(9), no), saved: localStorage.getItem('mt-mock:mt.stamps.v1') };
      }
      reset(1); res.day1first = { ret: await m.stampToday(1, 'sneak', c, stats, facts(1), {}), saved: localStorage.getItem('mt-mock:mt.stamps.v1') };
      reset(2); res.day2first = { ret: await m.stampToday(2, 'sneak', c, stats, facts(2), {}), saved: localStorage.getItem('mt-mock:mt.stamps.v1') };
      reset(3); res.day2replay = { ret: await m.stampToday(2, 'sneak', c, stats, facts(2), {}), saved: localStorage.getItem('mt-mock:mt.stamps.v1') };
      reset(12); res.star1 = { ret: await m.stampToday(9, 'sneak', c, stats, { ...facts(9), stars: 1, outcome: 'overtime' }, {}), saved: localStorage.getItem('mt-mock:mt.stamps.v1') };
      // 같은 날 두 번 = 두 번째는 null(처음 달성에만)
      reset(12); await m.stampToday(9, 'sneak', c, stats, facts(9), {}); res.again = { ret: await m.stampToday(9, 'sneak', c, stats, facts(9), {}) };
      // 결정론: 1~64일 도전 두 번 계산
      const pick = []; let nd = 0;
      for (let d = 1; d <= 64; d++) { const p1 = X.chalFor(T, d, 'sneak', c), p2 = X.chalFor(T, d, 'sneak', c); if (JSON.stringify(p1) !== JSON.stringify(p2)) nd++; pick.push(p1 && p1.id); }
      res.det = { nd, first15: pick.slice(0, 15).join(',') };
      res.v2 = localStorage.getItem('mt-mock:mt.progress.v2');
      return res;
    });
    out.push({ mode: 'stamp', r, errs: a.errs });
    await a.ctx.close();
  }
  if (MODE === 'first') {
    // 새 기기: 진행 저장 없음 → 타이틀 → 1일차
    const a = await L.open(br, { q: `seed=a&qaBot=1&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: Number(DAYS[0] || 1) }) } });
    await a.boot(); await a.wait(300); await a.step(30);
    const seen = [];
    await a.shot(`${OUT}/first-title.png`);
    await a.tap(90, 218); await adv(a, 20);
    for (let k = 0; k < 12 && !(await scenes(a)).includes('Game'); k++) {
      const s = await scenes(a); seen.push(s);
      if (s.includes('Prep')) { const R = await rectsOf(a, 'Prep'); out.push({ mode: 'first-prep', chal: R.filter((r) => r.t === 'BitmapText' && /도전/.test(r.txt)).map((r) => r.txt) }); await a.shot(`${OUT}/first-prep-d${DAYS[0] || 1}.png`); }
      await a.tap(90, 296); await adv(a, 10);
    }
    let res = null;
    for (let f = 0; f < 60 * 160; f++) { await a.step(2); if (f % 30 === 0) await a.wait(2); const r = await a.page.evaluate(() => window.__mtDay && window.__mtDay.result && { o: window.__mtDay.result.outcome, s: window.__mtDay.result.stars, talked: window.__mtDay.result.stats && window.__mtDay.result.stats.talked }); if (r) { res = r; break; } }
    await adv(a, 40);
    await a.shot(`${OUT}/first-result-d${DAYS[0] || 1}.png`);
    out.push({ mode: 'first', day: DAYS[0] || 1, seen, res, stamps: await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.stamps.v1')), progress: await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.progress.v1')), errs: a.errs });
    await a.ctx.close();
  }
  await br.close();
  for (const o of out) console.log(JSON.stringify(o));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
