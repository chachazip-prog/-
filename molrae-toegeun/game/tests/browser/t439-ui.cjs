/** T-439 실제 클릭 확인: 프롤로그(여성·건너뛰기·누르기·효과 줄이기), 결과 → [다시 하기], 승진 카드가 떠 있을 때 [다음 날 출근].
 *  QA_DEV=<개발 서버> node t439-ui.cjs <출력폴더> <female,skip,reduce,retry,promo,caught> — 입력은 모두 page.mouse, 판 진행만 qaBot */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2], MODES = (process.argv[3] || 'female,skip,reduce,retry,promo').split(',');
const R = []; const rec = (m, n, ok, d) => { R.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} [${m}] ${n} ${d === undefined ? '' : JSON.stringify(d)}`); };
const scenes = (a) => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
const sc = (a) => a.page.evaluate(() => { const s = window.__mtGame.scene.getScenes(true).find((x) => ['Game', 'Crackdown'].includes(x.scene.key) && x.sim); if (!s) return null; const c = s.cine, p = c && c.beats; const bt = p ? c.beats.filter((b) => b.at <= c.t + 1e-9).pop() : null;
  return { day: s.day, pro: !!p, cut: !!(c && c.cuts), wait: c === 'wait', step: bt && bt.step, t: p ? +c.t.toFixed(3) : null, sec: p ? c.sec : null, closing: p ? c.closing : null, closeSec: p ? c.closeSec : null, reduce: p ? c.h.reduceFx : null, play: p ? c.h.play : null, me: p ? c.h.marks.find((m) => m.kind === 'me').icon[0] : null, drawn: p ? c.view.views.filter((v) => v.icon).map((v) => v.icon.frame.name) : null,
    ph: s.sim.phase, time: +(s.sim.time ?? 0).toFixed(3), dayTime: s.sim.dayTime, sus: s.sim.floor ? s.sim.floor.suspicion.value : 0, mode: s.sim.floor && s.sim.floor.player.mode, dest: s.sim.floor && s.sim.floor.destination, overlay: s.overlay, card: !!s.evoCard, skin: s.playerKey,
    btns: (s.buttons || []).map((q) => { const b = q.b, r = b; return { t: (b.text && b.text.text) || (b.label && b.label.text) || '', x: r.x + r.w / 2, y: r.y + r.h / 2 }; }) }; });
const texts = (a) => a.page.evaluate(() => { const r = []; for (const s of window.__mtGame.scene.getScenes(true)) { const w = (o) => { if (!o.visible) return; if (o.list) return o.list.forEach(w); if (o.type === 'BitmapText' && o.text) { const b = o.getBounds(); r.push({ k: s.scene.key, t: o.text, x: b.centerX, y: b.centerY }); } }; s.children.list.forEach(w); } return r; });
const down = async (a, x, y) => { const r = await a.bx(), z = r.w / 180; await a.page.mouse.move(r.x + x * z, r.y + y * z); await a.page.mouse.down(); await a.wait(15); };
const up = async (a) => { await a.page.mouse.up(); await a.wait(15); };
const prog = (day, o = {}) => ({ 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: Math.max(day, 5), bestStars: {}, ...o }) });
async function open(br, day, q = '', st = {}, p = {}) { const a = await L.open(br, { q: `day=${day}&seed=a${q}`, storage: { ...prog(day, p), ...st } }); await a.boot(); await a.step(30); return a; }
/** 타이틀 → 출근 준비 → [출근!] → 프롤로그가 뜰 때까지(컷 장면은 톡으로 넘김) */
async function enter(a, stopAtPro = true) {
  for (let k = 0; k < 6 && !(await scenes(a)).includes('Prep'); k++) { await a.tap(90, 218); for (let i = 0; i < 20; i++) { await a.step(3); await a.wait(8); if ((await scenes(a)).includes('Prep')) break; } }
  await a.step(10); await a.tap(90, 296);
  for (let k = 0; k < 400; k++) { const s = await sc(a); if (s && s.pro) return s; if (s && s.cut) await a.tap(90, 150); else await a.step(1); await a.wait(5); }
  return sc(a);
}
/** 결과 화면까지. 이어하기 제안이 뜨면 '그냥 결과' */
async function toResult(a, max = 1500) {
  for (let i = 0; i < max; i++) { const s = await sc(a); if (!s) { await a.step(5); await a.wait(5); continue; } if (s.overlay === 'result') return s; if (s.overlay === 'offer') { const b = s.btns.find((x) => /그냥|결과/.test(x.t)); if (b) await a.tap(b.x, b.y); } await a.step(8); if (i % 10 === 0) await a.wait(4); }
  return sc(a);
}
const M = {
  async female(br) {
    for (const [day, q] of [[8, ''], [21, '']]) {
      const a = await open(br, day, q, { 'mt-mock:mt.player.variant': 'f' }); let s = await enter(a);
      rec('female', `${day}일 여성 캐릭터 얼굴 아이콘`, s.pro && s.me === 'icon_face_player_f' && s.drawn.includes('icon_face_player_f'), { skin: s.skin, me: s.me, play: s.play, sec: s.sec });
      let last = ''; for (let k = 0; k < 330; k++) { s = await sc(a); if (!s.pro) break; const n = s.closing >= 0 ? 'close' : s.step; if (n !== last) { last = n; await a.step(16); await a.shot(`${OUT}/f-${day}-${n}.png`); } await a.step(1); }
      await a.step(40); s = await sc(a); await a.shot(`${OUT}/f-${day}-day.png`); rec('female', `${day}일 끝까지 두면 근무 시작`, s.ph === 'day', s.time); rec('female', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close();
    }
  },
  async skip(br) {
    let a = await open(br, 9); let s = await enter(a);
    await down(a, 90, 150); await a.step(3); await up(a); await a.step(1); s = await sc(a);
    rec('skip', '시작 0.2초 안 톡은 무시', s.pro && s.closing < 0, { t: s.t, closing: s.closing });
    await a.step(20); const t0 = (await sc(a)).t;
    // 빠른 연타 4번: 첫 톡이 건너뛰고 나머지가 이동으로 이어지지 않는가(판 시작 직후까지)
    let n = 0; for (let i = 0; i < 4; i++) { await down(a, 60, 120); await a.step(3); n += 3; await up(a); await a.step(5); n += 5; }
    s = await sc(a); rec('skip', '연타 중 이동·의심 없음', s.dest === null && s.sus === 0 && s.time === 0 || s.ph === 'intro', { t0, n, pro: s.pro, ph: s.ph, dest: s.dest, closing: s.closing });
    let f = 0; while ((s = await sc(a)).ph !== 'day' && f < 120) { await a.step(1); f++; } rec('skip', '첫 톡 누름부터 조작까지 ≤ 0.9초', (n + f) / 60 <= 0.9, { sec: ((n + f) / 60).toFixed(2), dest: s.dest });
    rec('skip', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close();
    // 누르고 있기: 여러 장면, 5초, 누른 채 창 밖에서 떼기
    a = await open(br, 12); s = await enter(a); await a.step(50);
    await down(a, 90, 150); await a.step(20); const p = await sc(a); await a.step(300); s = await sc(a); await a.shot(`${OUT}/hold-12.png`);
    rec('skip', '5초 누르고 있어도 그 장면 그대로', s.pro && s.t === p.t && s.step === p.step && s.time === 0, { step: s.step, t: s.t });
    await a.page.mouse.move(5, 5); await a.page.mouse.move(-20, -20); await a.page.mouse.up(); await a.wait(20); await a.step(20); s = await sc(a);
    rec('skip', '화면 밖에서 떼도 이어서 재생(멈춘 채 굳지 않음)', !s.pro || s.t > p.t, { t: s.t, closing: s.closing });
    if (s.pro && s.t === p.t) { await a.tap(90, 150); await a.step(60); s = await sc(a); rec('skip', '굳은 뒤 다시 톡하면 풀림', !s.pro || s.t > p.t || s.closing >= 0, { t: s.t }); }
    rec('skip', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close();
  },
  async reduce(br) {
    const a = await open(br, 12); let T = await texts(a); const set = T.find((x) => /설정/.test(x.t)); await a.tap(set.x, set.y); await a.step(30); await a.wait(100); await a.step(10);
    T = await texts(a); let h = T.find((x) => /화면 효과 줄이기/.test(x.t)); if (!h) { rec('reduce', '설정에서 찾음', false, T.map((x) => x.t)); return; }
    await a.tap(h.x, h.y); await a.step(10); await a.wait(60); const h2 = (await texts(a)).find((x) => /화면 효과 줄이기/.test(x.t)); await a.shot(`${OUT}/reduce-settings.png`);
    rec('reduce', '설정 톡 → 켜짐', h2.t !== h.t, [h.t, h2.t]);
    T = await texts(a); const back = T.find((x) => /닫기|뒤로|돌아가기|타이틀/.test(x.t)); if (back) await a.tap(back.x, back.y); await a.step(30); await a.wait(80); await a.step(10);
    if (!(await scenes(a)).includes('Title')) { rec('reduce', '타이틀로 돌아옴', false, [await scenes(a), T.map((x) => x.t)]); }
    let s = await enter(a); rec('reduce', '프롤로그 닫힘 0.2초, 효과 줄임', s.pro && s.reduce === true && Math.abs(s.closeSec - 0.2) < 1e-6, { closeSec: s.closeSec, sec: s.sec });
    await a.step(2); await a.shot(`${OUT}/reduce-open.png`); let f = 0, c0 = -1; while ((s = await sc(a)).pro && f < 400) { if (s.closing >= 0 && c0 < 0) { c0 = f; await a.shot(`${OUT}/reduce-close.png`); } await a.step(1); f++; }
    rec('reduce', '닫히는 데 걸린 시간 ≤ 0.25초', (f - c0) / 60 <= 0.25, ((f - c0) / 60).toFixed(2)); rec('reduce', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close();
  },
  async retry(br) {
    const a = await open(br, 7, '&qaBot=1'); let s = await enter(a); const first = s.sec; s = await toResult(a); await a.step(90); await a.shot(`${OUT}/retry-result.png`); s = await sc(a);
    const b = s.btns.find((x) => /다시/.test(x.t)); if (!b) { rec('retry', '[다시 하기] 버튼', false, s.btns); await a.ctx.close(); return; }
    await a.tap(b.x, b.y); let f = 3; let q = null; for (let k = 0; k < 900; k++) { q = await sc(a); if (q && q.pro && q.overlay !== 'result') break; const T = await texts(a); const pr = await scenes(a); if (pr.includes('Prep')) { await a.tap(90, 296); } await a.step(1); f++; await a.wait(4); }
    rec('retry', '[다시 하기] → 1.0초 프롤로그', q && q.pro && Math.abs(q.sec - 1) < 1e-6 && q.day === 7, { first, sec: q && q.sec, play: q && q.play, frames: f }); await a.step(28); await a.shot(`${OUT}/retry-pro.png`);
    const f0 = f; while ((q = await sc(a)).ph !== 'day' && f < 1500) { await a.step(1); f++; } rec('retry', '프롤로그 → 조작 ≤ 1.4초', (f - f0 + 28) / 60 <= 1.45, ((f - f0 + 28) / 60).toFixed(2));
    rec('retry', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close();
  },
  async promo(br) {
    for (const [day, v] of [[5, 'm'], [15, 'f']]) {
      let done = false; for (const sd of ['a', 'b', 'c', 'd', 'e']) {
        const stars = {}; for (let i = 1; i < day; i++) stars[i] = 3;
        const a = await open(br, day, `&qaBot=1`.replace('', '') + `&x=${sd}`, { 'mt-mock:mt.player.variant': v }, { bestStars: stars }); await a.page.evaluate(() => 0);
        if (sd !== 'a') { await a.page.goto(a.page.url().replace('seed=a', `seed=${sd}`)); await a.boot(); await a.step(30); }
        let s = await enter(a); s = await toResult(a); await a.step(6); s = await sc(a);
        if (!s.card) { console.log('승진 카드 없음', day, sd, s.btns.map((x) => x.t)); await a.ctx.close(); continue; }
        done = true; await a.step(30); await a.shot(`${OUT}/promo-${day}.png`); s = await sc(a); const b = s.btns.find((x) => /다음 날/.test(x.t));
        rec('promo', `${day}일(${v}) 실제로 깨서 승진 카드 뜸`, s.card && !!b, { seed: sd, b }); if (!b) { await a.ctx.close(); break; }
        const save = await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.progress.v2')); rec('promo', '다음 날 열림 저장', JSON.parse(save).unlockedDay === day + 1, JSON.parse(save).unlockedDay);
        await a.tap(b.x, b.y); await a.step(4); const s2 = await sc(a); await a.wait(100); await a.shot(`${OUT}/promo-${day}-tap1.png`);
        let ok = false, where = ''; for (let k = 0; k < 400; k++) { where = await scenes(a); const q = await sc(a); if (where.includes('Prep') || (q && q.day === day + 1)) { ok = true; break; } await a.step(2); await a.wait(6); if (k === 200) await a.shot(`${OUT}/promo-${day}-wait.png`); }
        rec('promo', '카드가 떠 있을 때 [다음 날 출근] 한 번 → 다음 날', ok, { where, card: s2 && s2.card, overlay: s2 && s2.overlay }); await a.step(20); await a.shot(`${OUT}/promo-${day}-next.png`);
        if (ok && where.includes('Prep')) { await a.tap(90, 296); let q = null; for (let k = 0; k < 400; k++) { q = await sc(a); if (q && q.pro) break; if (q && q.cut) await a.tap(90, 150); await a.step(1); await a.wait(5); } rec('promo', `${day + 1}일 프롤로그까지`, !!(q && q.pro && q.day === day + 1), { day: q && q.day, sec: q && q.sec }); }
        rec('promo', '콘솔 오류 0', !a.errs.length, a.errs.slice(0, 3)); await a.ctx.close(); break;
      }
      if (!done) rec('promo', `${day}일 승진`, false, '시드 5개 모두 승진 못 함');
    }
  },
};
(async () => { const br = await L.launch(); for (const m of MODES) { try { await M[m](br); } catch (e) { rec(m, '예외', false, String(e.stack).slice(0, 400)); } } await br.close(); console.log(`합계 ${R.filter(Boolean).length}/${R.length}`); })();
