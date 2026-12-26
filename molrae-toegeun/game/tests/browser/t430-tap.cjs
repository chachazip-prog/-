/** T-430 탭 이동 실제 클릭 확인. QA_DEV=<개발 서버> node t430-tap.cjs <출력폴더> <hide|stairs|sneak|freeze|restroom|left|seat25|chips,…>
 *  입력은 전부 page.mouse 클릭(화면 좌표). window.__mtDay는 상태를 읽기만 함. stairs·sneak은 그 상황이 될 때까지만 qaBot이 진행 */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2], MODES = (process.argv[3] || 'hide,stairs,sneak,freeze,restroom,left,seat25').split(',');
const scenes = (a) => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
const st = (a) => a.page.evaluate(() => {
  const sim = window.__mtDay, sc = window.__mtScene; if (!sim || !sc || !sc.bar) return null;
  const f = sim.floor, p = f.player, c = sc.cameras.main, L = sc.deck, ctx = sim.contextAction(), act = sim.actionState();
  return { t: +f.time.toFixed(2), ph: sim.phase, stage: sim.leaveStage, ov: sc.overlay, cine: !!sc.cine, mode: p.mode, tile: p.tile, dest: f.destination, resume: f.resumeDestination, ctx: ctx && ctx.kind, act: act.kind, focus: act.focus, av: sim.activityView(),
    btn: { cx: L.button.cx, cy: sc.bar.cy, shown: sc.bar.shown }, hand: L.hand, chips: L.chips.map((x) => ({ x: x.cx, y: x.cy })), ms: sim.missions.map((m) => ({ id: m.def.id, s: m.state, b: !!m.blocked })), sx: c.scrollX - sc.offsetX, sy: c.scrollY,
    hide: sim.lt && sim.lt.hideView && sim.lt.hideView.state, hideSpots: (sim.content.localTension?.hide?.spots || []).map((s) => ({ t: s.tile, e: s.entries })), stairs: !!(sim.lt && sim.lt.stairsOffered), frozen: sim.frozen, guard: sim.padFreezeGuard, ceo: sim.ceoState, sneakOk: sim.canSneakLeave(), seat: sim.content.playerSeat, gate: sim.content.leave.gate.spot, gm: sim.gateMarker, gw: sim.gateWindow, work: sim.work / sim.content.work.quota, sus: f.suspicion.value,
    stops: { ...f.tapStats }, thr: f.npcs.some((n) => { const h = f.threatOfNpc(n); return (h === 'seeing' || h === 'turning') && n.gazeMultiplier > 0; }), res: sim.result && { o: sim.result.outcome, s: sim.result.stars, by: sim.result.caughtBy }, excuse: !!sim.excuseRun, clock: sim.clockMin, view: sim.seatP ? sim.seatP.view : null, toast: sc.toastText ? sc.toastText.text : null, offer: !!sim.offer, qte: sim.qte && sim.qte.phase };
});
const tileTap = async (a, s, t) => a.tap(t.x * 16 + 8 - s.sx, t.y * 16 + 8 - s.sy);
const visible = (s, t) => { const y = t.y * 16 + 8 - s.sy, x = t.x * 16 + 8 - s.sx; return y > 26 && y < 292 && x > 1 && x < 179; };
const inv = (day, extra) => ({ 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day, ...(extra || {}) }) });
async function start(br, day, q, extra, vp) {
  const a = await L.open(br, { vp, q: `day=${day}${/seed=/.test(q || '') ? '' : '&seed=a'}${q || ''}`, storage: inv(day, extra) });
  await a.boot(); await a.step(30); await a.tap(90, 218);
  for (let k = 0; k < 40; k++) { for (let i = 0; i < 4; i++) { await a.step(6); await a.wait(6); } const sc = await scenes(a); if (sc.includes('Game')) break; if (sc.includes('Prep')) await a.tap(90, 296); }
  for (let k = 0; k < 200; k++) { const s = await st(a); if (s && s.ph !== 'intro' && !s.cine) break; if (s && s.cine) await a.tap(90, 150); await a.step(5); }
  return a;
}
/** 보이는 경로 끝 칸을 톡해 목적지까지. 길막·정지되면 다시 톡 */
async function goto(a, t, max = 900) {
  for (let k = 0; k < max; k += 4) {
    const s = await st(a); if (!s || s.ph === 'ended') return s;
    if (s.tile.x === t.x && s.tile.y === t.y && s.mode !== 'moving') return s;
    if (s.mode !== 'moving' && s.mode !== 'talked' && !s.dest) {
      let to = t;
      if (!visible(s, t)) { const path = await a.page.evaluate((g) => window.__mtDay.floor.pathTo(g), t); if (path) for (const c of path) if (visible(s, c)) to = c; }
      await tileTap(a, s, to);
    } else if (s.mode === 'talked') await a.tap(90, 150);
    await a.step(4);
  }
  return st(a);
}
const until = async (a, f, n = 3000, step = 3) => { for (let i = 0; i < n; i++) { const s = await st(a); if (s && f(s)) return s; if (s && (s.ph === 'ended')) return s; await a.step(step); if (i % 40 === 0) await a.wait(1); } return null; };
const R = [];
const rec = (mode, name, ok, d) => { R.push({ mode, name, ok, d }); console.log(JSON.stringify({ mode, name, ok, d })); };

const M = {
  async hide(br, hand) {
    for (const day of [8, 12, 17, 22]) {
      const a = await start(br, day, '', hand ? { controlHand: hand } : null); let s = await st(a);
      if (!s.hideSpots.length) { await a.ctx.close(); continue; }
      const d = await a.page.evaluate(() => { const sim = window.__mtDay; return sim.content.localTension.hide.spots.flatMap((sp) => sp.entries.map((e) => ({ e, n: (sim.floor.pathTo(e) || { length: 99 }).length }))).sort((x, y) => x.n - y.n)[0]; });
      s = await goto(a, d.e); await a.step(10); s = await st(a);
      const tag = hand || 'right';
      await a.shot(`${OUT}/hide-${tag}-d${day}-offer.png`);
      if (s.ctx !== 'hide') { rec('hide', `${tag} ${day}일 버튼`, false, { ctx: s.ctx, tile: s.tile, want: d.e, ph: s.ph }); await a.ctx.close(); continue; }
      rec('hide', `${tag} ${day}일 '숨기' 버튼 보임`, s.btn.shown, { btn: s.btn, hand: s.hand });
      if (hand === 'left') { await a.tap(157, s.btn.cy); await a.step(10); const x = await st(a); rec('left', '오른쪽 빈 자리 톡은 버튼이 아님', !x.hide, { hide: x.hide, mode: x.mode }); s = await goto(a, d.e); await a.step(8); s = await st(a); }
      await a.tap(s.btn.cx, s.btn.cy); await a.step(30); s = await st(a);
      await a.shot(`${OUT}/hide-${tag}-d${day}-in.png`); rec('hide', `${tag} ${day}일 숨기 누름 → 숨음`, s.hide === 'in' || s.hide === 'enter', { hide: s.hide, ctx: s.ctx });
      await a.tap(s.btn.cx, s.btn.cy); await a.step(40); let s2 = await st(a); rec('hide', `${tag} ${day}일 나가기 버튼 → 나옴`, !s2.hide, { hide: s2.hide, ctx: s2.ctx });
      if (s2.ctx === 'hide') { await a.tap(s2.btn.cx, s2.btn.cy); await a.step(40); s2 = await st(a); if (s2.hide) { await a.tap(90, 150); await a.step(40); s2 = await st(a); rec('hide', `${tag} ${day}일 숨은 채 지도 톡 → 나옴`, !s2.hide, { hide: s2.hide }); } }
      rec('hide', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); return;
    }
    rec('hide', '숨는 곳 도달', false, '시도한 날 모두 실패');
  },
  async stairs(br) {
    for (const day of [20, 44, 56]) {
      const a = await start(br, day, '&qaBot=1');
      const s = await until(a, (x) => x.stairs, 2200, 3);
      if (!s || !s.stairs) { await a.ctx.close(); continue; }
      const x = await st(a); await a.step(4); await a.shot(`${OUT}/stairs-d${day}.png`);
      const y = await st(a); rec('stairs', `${day}일 '계단' 버튼 보임`, y.ctx === 'stairs' && y.btn.shown, { ctx: y.ctx, btn: y.btn });
      await a.tap(y.btn.cx, y.btn.cy); await a.step(20); const z = await st(a);
      const stat = await a.page.evaluate(() => window.__mtDay.lt.stats.elevatorBoss || window.__mtDay.lt.stats.elev || null);
      rec('stairs', `${day}일 계단 누름 → 예고 끝`, !z.stairs, { stat, stage: z.stage, ph: z.ph }); await a.shot(`${OUT}/stairs-d${day}-after.png`);
      const e = await until(a, (q) => q.ph === 'ended', 1500, 3); rec('stairs', '판이 끝까지 감', !!(e && e.res), e && e.res); rec('stairs', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); return;
    }
    rec('stairs', '엘리베이터 상사 예고 만남', false, '시도한 날 모두 안 나옴');
  },
  async sneak(br) {
    for (const day of [6, 7, 9, 10, 12, 13, 8, 11, 14, 16]) {
      const a = await start(br, day, '&qaBot=1&qaBotWork=0');
      const s = await until(a, (x) => x.ctx === 'sneak' || x.ph === 'leave', 1500, 2);
      if (!s || s.ctx !== 'sneak') { await a.ctx.close(); continue; }
      await a.step(2); await a.shot(`${OUT}/sneak-d${day}.png`); const y = await st(a);
      await a.tap(y.btn.cx, y.btn.cy); await a.step(5); const z = await st(a);
      rec('sneak', `${day}일 슬쩍 퇴근 누름 → 퇴근 시작`, z.ph === 'leave' && z.clock < 18 * 60, { ph: z.ph, clock: z.clock, before: y.clock }); await a.shot(`${OUT}/sneak-d${day}-after.png`);
      rec('sneak', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); return;
    }
    rec('sneak', '슬쩍 퇴근 가능 상황', false, '시도한 날 모두 안 나옴');
  },
  async freeze(br) {
    for (const day of [44, 28, 32, 33, 36]) {
      const a = await start(br, day, ''); let s = await st(a);
      const fl = await a.page.evaluate(() => { const sim = window.__mtDay, f = sim.floor, p = f.player.tile; for (let r = 2; r < 5; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const g = { x: p.x + dx, y: p.y + dy }; const q = f.pathTo(g); if (q && q.length <= 5 && q.length > 0) return g; } return null; });
      s = await until(a, (x) => x.guard, 2500, 2);
      if (!s || !s.guard) { console.log('얼음 못 만남', day, s && [s.t, s.ph, s.ceo, s.res]); await a.ctx.close(); continue; }
      await a.step(6); s = await st(a); const tgt = fl;
      await tileTap(a, s, tgt); const s1 = await st(a); await a.shot(`${OUT}/freeze-d${day}-1tap.png`);
      rec('freeze', `${day}일 얼음 중 한 번 톡 = 안 움직임`, s1.mode !== 'moving' && s1.stops.moves === s.stops.moves, { mode: s1.mode, frozen: s1.frozen, ceo: s1.ceo });
      await a.step(50); const s2 = await st(a);
      await tileTap(a, s2, tgt); const s3 = await st(a); rec('freeze', `${day}일 0.6초 지난 뒤 톡 = 다시 첫 톡으로 침`, s3.mode !== 'moving', { mode: s3.mode, frozen: s3.frozen });
      await a.step(6); await tileTap(a, s3, tgt); const s4 = await st(a); await a.shot(`${OUT}/freeze-d${day}-2tap.png`);
      rec('freeze', `${day}일 0.6초 안 두 번 톡 = 움직임`, s4.mode === 'moving' || s4.stops.moves > s.stops.moves, { mode: s4.mode, frozen: s4.frozen, sus: [s3.sus, s4.sus] });
      rec('freeze', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); return;
    }
    rec('freeze', '얼음 상황', false, '안 나옴');
  },
  async restroom(br) {
    for (const how of ['floor', 'self']) for (const day of [5, 2, 6, 7, 8]) {
      const a = await start(br, day, ''); let s = await st(a);
      const i = s.ms.findIndex((m) => /restroom/.test(m.id)); if (i < 0) { await a.ctx.close(); continue; }
      s = await until(a, (x) => x.ms[i].s === 'open', 800, 3);
      await a.tap(s.chips[i].x, s.chips[i].y); await a.step(4); rec('restroom', `${day}일 화장실 칩 톡 → 출발`, (await st(a)).mode === 'moving', null);
      for (let k = 0; k < 700; k++) { s = await st(a); if ((s.av && s.av.kind === 'restroom') || s.ph !== 'day') break; if (s.mode !== 'moving' && !s.dest) await a.tap(s.chips[i].x, s.chips[i].y); await a.step(3); }
      if (!s.av || s.av.kind !== 'restroom') { rec('restroom', `${day}일 화장실 도착`, false, { ph: s.ph, tile: s.tile }); await a.ctx.close(); continue; }
      await a.shot(`${OUT}/restroom-${how}-in.png`);
      s = await until(a, (x) => !x.av || x.av.restLeft <= 0, 600, 3);
      if (how === 'floor') { const g = await a.page.evaluate(() => { const sim = window.__mtDay, f = sim.floor, p = f.player.tile, q = f.pathTo(sim.content.playerSeat); return q[Math.min(4, q.length - 1)]; }); s = await st(a); await tileTap(a, s, g); await a.step(3); const z = await st(a); rec('restroom', `${day}일 바닥 톡 → 나가며 그 칸으로`, !z.av && (z.mode === 'moving'), { av: z.av && z.av.kind, mode: z.mode, dest: z.dest, g, ms: z.ms[i].s }); }
      else { s = await st(a); await tileTap(a, s, s.tile); await a.step(3); const z = await st(a); rec('restroom', `${day}일 나를 톡 → 나가기`, !z.av, { av: z.av && z.av.kind, mode: z.mode, ms: z.ms[i].s }); }
      await a.shot(`${OUT}/restroom-${how}-out.png`); rec('restroom', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); break;
    }
  },
  async left(br) {
    const a = await L.open(br, { q: 'day=8&seed=a', storage: inv(8) }); await a.boot(); await a.step(30);
    const txt = () => a.page.evaluate(() => { const r = []; for (const sc of window.__mtGame.scene.getScenes(true)) { const walk = (o) => { if (!o.visible) return; if (o.list) { o.list.forEach(walk); return; } if (o.type === 'BitmapText' && o.text) { const b = o.getBounds(); r.push({ k: sc.scene.key, t: o.text, x: b.centerX, y: b.centerY }); } }; sc.children.list.forEach(walk); } return r; });
    let T = await txt(); const set = T.find((x) => /설정/.test(x.t));
    if (set) { await a.tap(set.x, set.y); await a.step(30); await a.wait(100); await a.step(10); }
    T = await txt(); let h = T.find((x) => /버튼 위치/.test(x.t)); await a.shot(`${OUT}/left-settings0.png`);
    if (!h) rec('left', "설정에서 '버튼 위치' 찾음", false, T.map((x) => x.t).slice(0, 30));
    else { await a.tap(h.x, h.y); await a.step(10); await a.wait(80); T = await txt(); const h2 = T.find((x) => /버튼 위치/.test(x.t)); const sv = await a.page.evaluate(() => localStorage.getItem('mt-mock:mt.progress.v1')); rec('left', '설정 톡 → 왼쪽 저장', /"controlHand":"left"/.test(sv), { before: h.t, after: h2 && h2.t, sv }); await a.shot(`${OUT}/left-settings1.png`); }
    await a.ctx.close(); await M.hide(br, 'left');
  },
  async seat25(br) { for (const sd of ['a', 'b', 'c', 'd']) { const r = await seatRun(br, sd); if (r && r.o !== 'caught') return; } },
};
async function seatRun(br, sd) {
    const a = await start(br, 25, `&proto=seat&seed=${sd}`); let s = await st(a); let shots = 0, last = '', stopAt = -9, restAt = 0; const log = []; let checks = 0, prevChk = null, lureUsed = 0;
    await a.shot(`${OUT}/seat25-start.png`);
    for (let k = 0; k < 9000; k++) {
      s = await st(a); if (!s) break; if (s.res) break;
      const chk = s.view && s.view.check ? s.view.check.stage : null;
      if (chk && !prevChk) { checks++; await a.shot(`${OUT}/seat25-check${checks}.png`); } prevChk = chk;
      const mark = `${s.ph}/${s.stage || ''}`; if (mark !== last) { last = mark; log.push(`${s.t} ${mark}`); await a.shot(`${OUT}/seat25-${shots++}.png`); }
      const seatChip = s.chips[s.ms.length];
      if (s.excuse) { await a.tap(90, 230); }
      else if (s.qte) { if (s.qte === 'window') await a.tap(90, 150); }
      else if (s.stage === 'gate') { if (Math.abs(s.gm - 0.5) < s.gw / 4) await a.tap(90, 150); }
      else if (s.mode === 'moving') { if (s.thr && s.stage !== 'lobby' && s.t - stopAt > 1) { await a.tap(90, 150); stopAt = s.t; } }
      else if (s.mode === 'talked') await a.tap(90, 150);
      else if (s.thr && s.t - stopAt < 4) { /* 멈춰 기다림 */ }
      else if (s.av) { const v = s.av; if (v.kind === 'pour' ? !v.paused && v.level >= v.band[0] + 0.03 : v.kind === 'restroom' ? v.restLeft <= 0 : v.kind === 'nap' ? (!v.headUp && v.head > 0.7) || (v.headUp && v.head < 0.1) : v.kind === 'snack' ? v.sinceLast >= 0.7 : v.kind === 'grab' ? v.done : v.kind === 'queue' ? v.stage === 'window' : false) await a.tap(90, 150); }
      else if (s.ph === 'day') {
        const atSeat = s.tile.x === s.seat.x && s.tile.y === s.seat.y;
        const bar = s.view && typeof s.view.ratio === 'number' ? s.view.ratio : 1;
        if (chk && s.ctx === 'decoy' && !atSeat) { await a.tap(s.btn.cx, s.btn.cy); lureUsed++; }
        if (!atSeat && (chk || s.ms.some((m) => m.s === 'carry') || bar < Number(process.env.QA_SEATLOW || 0.35) || !s.ms.some((m) => m.s === 'open' && !m.b))) { if (!s.dest) await a.tap(seatChip.x, seatChip.y); restAt = s.t; }
        else if (atSeat && (process.env.QA_SEATFULL ? bar < 0.95 || chk : s.t - restAt < 1.2)) { /* 앉아 막대 채움 */ }
        else { const i = s.ms.findIndex((m) => m.s === 'open' && !m.b); if (i >= 0 && !s.dest) await a.tap(s.chips[i].x, s.chips[i].y); }
      } else if (s.ph === 'leave' && !s.dest) { if (s.stage === 'pack') { if (!(s.tile.x === s.seat.x && s.tile.y === s.seat.y)) await goto(a, s.seat, 200); } else if (s.stage === 'walk') { await a.tap(s.chips[0].x, s.chips[0].y); await a.step(2); const q = await st(a); if (!q.dest && q.mode !== 'moving' && q.ph === 'leave' && q.stage === 'walk') await goto(a, s.gate, 40); } }
      await a.step(3); if (k % 40 === 0) await a.wait(1);
    }
    const v = await a.page.evaluate(() => { const sp = window.__mtDay.seatP; return sp ? { view: sp.view, stats: sp.stats || null } : null; });
    rec('seat25', `시험판 25일 한 판 끝까지(시드 ${sd})`, !!(s && s.res), { res: s && s.res, t: s && s.t, ms: s && s.ms, checks, lureUsed, log, taps: s && s.stops, v });
    const res = s && s.res; let shown = false;
    for (let i = 0; i < 80; i++) { await a.step(10); await a.wait(5); const o = await a.page.evaluate(() => window.__mtScene && window.__mtScene.overlay); const b = await a.page.evaluate(() => { const sc = window.__mtScene; const x = (sc.buttons || []).find((q) => /그냥 결과/.test(q.b.text?.text || q.b.label?.text || '')); if (!x) return null; const r = x.b; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }); if (o === 'offer') { if (b && isFinite(b.x)) await a.tap(b.x, b.y); else await a.tap(90, 213); } if (o === 'result') { shown = true; await a.step(60); break; } }
    await a.shot(`${OUT}/seat25-${sd}-end.png`); rec('seat25', `결과 화면까지(시드 ${sd})`, shown, null);
    rec('seat25', '콘솔 오류 0', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close(); return res;
}
M.trace = async (br) => { for (const day of [44, 28, 32]) { const a = await start(br, day, ''); let p = ''; for (let k = 0; k < 900; k++) { const s = await st(a); if (!s) break; const q = `${s.ph}/${s.ceo}/${s.frozen}/${s.mode}/${s.act}/${s.ov}/${s.cine}`; if (q !== p) { console.log(day, s.t, q); p = q; } if (s.ph === 'ended') break; await a.step(3); } await a.ctx.close(); } };
(async () => { const br = await L.launch(); for (const m of MODES) { try { await M[m](br); } catch (e) { rec(m, '예외', false, String(e.stack).slice(0, 400)); } } await br.close(); console.log(`합계 ${R.filter((r) => r.ok).length}/${R.length}`); })();
