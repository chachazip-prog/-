/** T-421(REQ-051 재검증): 재미 4종 켠 사본(개발 서버). QA_DEV=<url> node t421-shots.cjs <출력폴더> <prep|excuse> [일차,...] [대상]
 *  prep  : 동료 1명 받은 저장(mt.helpers.v1) + 해금 = 그날. 출근 준비 화면의 글자·버튼 사각형 ↔ [출근!] 겹침, 도전·소문 줄, 동료 버튼 유무
 *  excuse: 그날 qaBot 판을 돌리다 퇴근 단계(불금이면 sneak)에서 대상(bg = 배경 인물, ret = 복귀자)만 보고 있는 것으로 만들어 추궁을 강제(시선 배열·의심만 조작).
 *          답하지 않고 시간 초과 → 적발 컷인·결과 화면 문구와 result.caughtBy 기록
 */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2], MODE = process.argv[3], DAYS = (process.argv[4] || '').split(',').filter(Boolean).map(Number), WHO = process.argv[5] || 'bg';
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const out = [];
const adv = async (a, n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
const scenes = (a) => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
const rectsOf = (a, key) => a.page.evaluate((key) => {
  const sc = window.__mtGame.scene.getScene(key); if (!sc) return [];
  const R = []; const cam = sc.cameras.main;
  const walk = (o) => {
    if (!o || !o.visible || o.alpha === 0) return;
    if (o.list) { for (const c of o.list) walk(c); return; }
    const t = o.type;
    if (['BitmapText', 'Text', 'Image', 'Rectangle', 'Sprite', 'NineSlice', 'Graphics'].includes(t)) {
      if (t === 'Graphics') return;
      const b = o.getBounds(); if (b.width < 1 || b.height < 1) return;
      const sf = o.scrollFactorX === 0 ? 0 : 1;
      R.push({ t, txt: o.text !== undefined ? String(o.text).replace(/\n/g, '⏎').slice(0, 40) : (o.frame && o.frame.name) || '', x: +(b.x - cam.scrollX * sf).toFixed(1), y: +(b.y - cam.scrollY * sf).toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), d: o.depth });
    }
  };
  for (const o of sc.children.list) walk(o);
  return R;
}, key);
const helpers = JSON.stringify({ v: 1, received: [{ look: 1, nick: 1 }], own: [] });

(async () => {
  const br = await L.launch();
  if (MODE === 'prep') {
    for (const day of DAYS) {
      const a = await L.open(br, { q: `day=${day}&seed=a&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }), 'mt-mock:mt.helpers.v1': helpers } });
      await a.boot(); await a.wait(300); await a.step(30);
      await a.tap(90, 218); await adv(a, 25);
      const sc = await scenes(a);
      const R = await rectsOf(a, 'Prep');
      const texts = R.filter((r) => r.t === 'BitmapText' && r.txt.trim());
      const goTxt = texts.find((t) => /출근!/.test(t.txt));
      // [출근!] 버튼 사각형 = 글자를 감싸는 가장 큰 사각형
      const go = goTxt ? R.filter((r) => r.t !== 'BitmapText' && inter(r, goTxt) > 0 && r.w > 60 && r.w < 200 && r.h < 40).sort((p, q) => q.w * q.h - p.w * p.h)[0] || null : null;
      const goBox = go || (goTxt ? { x: 12, y: goTxt.y - 6, w: 156, h: 26 } : null);
      const under = goBox ? R.filter((r) => r !== go && r !== goTxt && r.d !== undefined && inter(r, goBox) > 1 && !(r.t !== 'BitmapText' && r.w >= 170)).map((r) => [r.t, r.txt, r.y, r.h]) : [];
      const minGap = goBox ? Math.min(...texts.filter((t) => t !== goTxt && t.y < goBox.y).map((t) => goBox.y - (t.y + t.h))) : null;
      const ov = []; for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) if (inter(texts[i], texts[j]) > 1) ov.push([texts[i].txt, texts[j].txt]);
      const chal = texts.filter((t) => /도전/.test(t.txt)).map((t) => [t.txt, t.y]);
      const rumor = texts.filter((t) => /소문/.test(t.txt)).map((t) => [t.txt, t.y]);
      const helperBtn = texts.some((t) => /동료|효과|업무 대신|팀장 붙잡/.test(t.txt) && t.y > 200);
      const offTop = texts.filter((t) => t.y < 4 || t.y + t.h > 320).map((t) => [t.txt, t.y]);
      await a.shot(`${OUT}/prep-d${day}.png`);
      out.push({ mode: 'prep', day, sc, goBox, minGap, under, textOverlap: ov, chal, rumor, helperBtn, offTop, texts: texts.map((t) => `${t.y}|${t.h}|${t.txt}`), errs: a.errs });
      await a.ctx.close();
    }
  }
  if (MODE === 'excuse') {
    for (const day of DAYS) {
      const a = await L.open(br, { q: `day=${day}&seed=a&qaBot=1&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
      await a.boot(); await a.wait(300); await a.step(30);
      await a.tap(90, 218); await adv(a, 20);
      for (let k = 0; k < 10 && !(await scenes(a)).includes('Game'); k++) { await a.tap(90, 296); await adv(a, 10); }
      // 강제 장치: 대상 인물이 보이는 퇴근 단계에서 한 번만 시선 배열을 대상만 true로, 의심을 문턱으로
      await a.page.evaluate((who) => {
        window.__qaEx = { armed: false, done: false, target: null, log: [] };
        const hook = () => {
          const sim = window.__mtDay; if (!sim || sim.__qaHooked) return !!sim; sim.__qaHooked = true;
          const orig = sim.maybeExcuse;
          sim.maybeExcuse = function () {
            const E = window.__qaEx, f = this.floor;
            const isT = (n) => who === 'bg' ? !!(n.def.actorId && n.def.actorId.startsWith('background:')) : (!n.def.actorId && /returnee/.test(n.def.id));
            if (!E.done && this.phase === 'leave' && (!this.fri || this.fri.st !== 'wait')) {
              const t = f.npcs.find((n) => isT(n) && f.isOnScreen(n)) || f.npcs.find(isT);
              if (t) {
                E.done = true; E.target = t.def.id + '/' + (t.def.actorId || '-');
                f.seeing = f.npcs.map((n) => n === t);
                const max = this.content.floor.rules.suspicion.max; f.suspicion.value = max * this.content.fun.excuse.triggerRatio + 1e-6; this.excuseArmed = true;
                const r = orig.call(this); E.log.push('forced ' + r + ' run=' + JSON.stringify(this.excuseRun && { npc: this.excuseRun.npc && this.excuseRun.npc.def.id, actor: this.excuseRun.actor }));
                return r;
              }
            }
            return orig.call(this);
          };
          return true;
        };
        window.__qaHookIv = setInterval(hook, 5); hook();
      }, WHO);
      const rec = { mode: 'excuse', day, who: WHO, shots: [], res: null };
      let asked = false, cut = false;
      for (let f = 0; f < 60 * 160; f++) {
        await a.step(2); if (f % 30 === 0) await a.wait(2);
        const s = await a.page.evaluate(() => { const sim = window.__mtDay; return sim && { ph: sim.phase, ex: !!sim.excuseRun, res: sim.result && { o: sim.result.outcome, s: sim.result.stars, by: sim.result.caughtBy, rk: sim.result.reactionKey, title: sim.result.titleKey }, E: window.__qaEx, fri: sim.fri && sim.fri.st }; });
        if (!s) continue;
        if (s.ex && !asked) { asked = true; await a.step(10); await a.shot(`${OUT}/ex-d${day}-${WHO}-ask.png`); rec.shots.push('ask'); rec.askTexts = (await rectsOf(a, 'Game')).filter((r) => r.t === 'BitmapText' && r.txt.trim() && r.d >= 1000).map((r) => r.txt); }
        if (s.res && !cut) { cut = true; rec.res = s.res; rec.E = s.E; rec.fri = s.fri; await a.step(30); await a.shot(`${OUT}/ex-d${day}-${WHO}-cutin.png`); rec.cutTexts = (await rectsOf(a, 'Game')).filter((r) => r.t === 'BitmapText' && r.txt.trim()).map((r) => r.txt).slice(-8); }
        if (cut) break;
      }
      if (!rec.res) rec.E = await a.page.evaluate(() => window.__qaEx);
      // 컷인 → 결과 화면(연출은 탭으로 건너뜀). 각 단계 활성 장면의 글자 기록
      rec.flow = [];
      for (let k = 0; k < 30 && rec.res; k++) {
        await adv(a, 12);
        const sc = await scenes(a);
        let tx = [];
        for (const key of sc.split(',')) tx = tx.concat((await rectsOf(a, key)).filter((r) => r.t === 'BitmapText' && r.txt.trim() && !/eta |trip /.test(r.txt)).map((r) => r.txt));
        const sig = sc + '|' + tx.join('/');
        if (!rec.flow.length || rec.flow[rec.flow.length - 1].sig !== sig) { rec.flow.push({ k, sc, sig, tx: tx.slice(0, 40) }); await a.shot(`${OUT}/ex-d${day}-${WHO}-f${k}.png`); }
        let btn = null;
        for (const key of sc.split(',')) { const b = (await rectsOf(a, key)).find((r) => r.t === 'BitmapText' && /그냥 결과 보기/.test(r.txt)); if (b) btn = b; }
        if (btn) await a.tap(btn.x + btn.w / 2, btn.y + btn.h / 2); else if (k % 3 === 2 && !/Result/.test(sc)) await a.tap(90, 150);
      }
      for (const f of rec.flow) delete f.sig;
      rec.errs = a.errs;
      out.push(rec);
      await a.ctx.close();
    }
  }
  await br.close();
  for (const o of out) console.log(JSON.stringify(o));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
