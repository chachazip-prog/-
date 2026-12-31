/** T-438 프롤로그 입력·다시 보기 확인. QA_DEV=… node t438-play.cjs <저장 폴더> */
const L = require('./t245-lib.cjs');
const out = process.argv[2];
const R = []; const rec = (n, ok, d) => { R.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d === undefined ? '' : JSON.stringify(d)}`); };
const sc = (a) => a.page.evaluate(() => { const s = window.__mtGame.scene.getScenes(true).find((x) => ['Game', 'Crackdown'].includes(x.scene.key) && x.sim); if (!s) return null; const c = s.cine; return { pro: !!(c && c.beats), wait: c === 'wait', cut: !!(c && c.cuts), t: c && c.beats ? c.t : null, sec: c && c.beats ? c.sec : null, closing: c && c.beats ? c.closing : null, ph: s.sim.phase, time: s.sim.time ?? 0, sus: s.sim.suspicion ?? 0, recall: !!s.recall, dest: s.sim.floor ? s.sim.floor.destination : null, mode: s.sim.floor ? s.sim.floor.player.mode : null, mini: s.v5fx ? { x: s.v5fx.miniX + 5, y: s.v5fx.miniY + 12, on: !!(s.v5fx.miniStatic && s.v5fx.miniStatic.visible) } : null, overlay: s.overlay }; });
async function enter(br, day, q = '', st = {}) {
  const a = await L.open(br, { q: `day=${day}&seed=a${q}`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: Math.max(day, 6), stars: {} }), ...st } });
  await a.boot(); await a.step(30); await a.tap(90, 218); await a.wait(100); await a.step(4);
  const scenes = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((x) => x.scene.key).join(','));
  if (!(await scenes()).includes('Prep')) await a.tap(90, 218);
  for (let k = 0; k < 60; k++) { await a.step(3); await a.wait(8); if ((await scenes()).includes('Prep')) break; }
  await a.step(10); await a.tap(90, 296);
  for (let k = 0; k < 200; k++) { const s = await sc(a); if (s && s.pro) break; if (s && s.cut) await a.tap(90, 150); await a.step(1); await a.wait(6); }
  return a;
}
const down = async (a, x, y) => { const r = await a.bx(), z = r.w / 180; await a.page.mouse.move(r.x + x * z, r.y + y * z); await a.page.mouse.down(); await a.wait(15); };
const up = async (a) => { await a.page.mouse.up(); await a.wait(15); };
(async () => {
  const br = await L.launch();
  let a = await enter(br, 8), s = await sc(a);
  rec('8일차 프롤로그 시작(판 정지)', s.pro && s.ph === 'intro' && s.time === 0, s);
  await a.step(40);
  await down(a, 90, 150); await a.step(4); const s1 = await sc(a); await a.step(90); let s2 = await sc(a);
  rec('누르고 있으면 멈춤', Math.abs(s2.t - s1.t) < 0.01 && s2.closing < 0, [s1.t, s2.t]);
  await up(a); await a.step(6); s2 = await sc(a);
  rec('길게 눌렀다 떼면 이어서 재생(건너뛰지 않음)', s2.pro && s2.closing < 0 && s2.t > s1.t, s2.t);
  await down(a, 60, 200); await a.step(3); await up(a); await a.step(2); s2 = await sc(a);
  rec('짧은 톡 = 오므라드는 장면', s2.closing >= 0, s2.closing);
  await a.step(26); s2 = await sc(a);
  rec('0.4초 뒤 끝, 톡이 이동으로 이어지지 않음', !s2.pro && s2.dest === null && s2.sus === 0, s2);
  await a.step(26); s2 = await sc(a);
  rec('0.4초 뒤 근무 시작', s2.ph === 'day', s2.time);
  // 다시 보기
  await a.step(30); s = await sc(a);
  await a.tap(s.mini.x, s.mini.y); s2 = await sc(a);
  rec('미니맵 톡 = 지도 다시 보기', s2.recall, s.mini);
  await a.step(20); await a.shot(`${out}/recall-8.png`); const s3 = await sc(a);
  rec('다시 보기 중 시계는 계속 감', s3.time > s2.time + 0.25, [s2.time, s3.time]);
  if (s3.recall) { await a.tap(90, 200); const s4 = await sc(a); rec('아무 데나 톡 = 닫힘(이동 없음)', !s4.recall && s4.dest === null, s4.dest); }
  await a.tap(s.mini.x, s.mini.y); await a.step(190); s2 = await sc(a); rec('최대 3초 뒤 저절로 닫힘', !s2.recall);
  const moved = await a.page.evaluate(() => { const g = window.__mtGame.scene.getScenes(true).find((x) => x.sim); const m = g.sim.content.leave.gate.spot; return g.sim.floor.moveTo(m); }); await a.step(6);
  s = await sc(a); await a.tap(s.mini.x, s.mini.y); s2 = await sc(a); rec('걷는 중에는 안 열림', s.mode === 'moving' && !s2.recall, [moved, s.mode]);
  await a.shot(`${out}/recall-moving.png`);
  // 다시 하기: 씬 재시작
  await a.page.evaluate(() => { const g = window.__mtGame.scene.getScenes(true).find((x) => x.sim); g.scene.restart({ day: 8, playerVariant: 'm' }); });
  for (let k = 0; k < 100; k++) { s = await sc(a); if (s && s.pro) break; await a.step(1); await a.wait(6); }
  rec('같은 날 다시 하기 = 1.0초 판', s.pro && Math.abs(s.sec - 1) < 1e-6, s.sec);
  await a.step(28); await a.shot(`${out}/retry-8.png`);
  rec('오류 없음', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close();
  a = await enter(br, 11, '&proto=seat'); await a.step(35); await a.shot(`${out}/seat-11.png`); for (let i = 0; i < 12; i++) await a.step(10); await a.shot(`${out}/seat-11-day.png`); rec('시험판 오류 없음', a.errs.length === 0, a.errs.slice(0, 3)); await a.ctx.close();
  a = await enter(br, 25, '&safeTop=44&safeBottom=34'); await a.step(125); await a.shot(`${out}/safe-25.png`); await a.ctx.close();
  a = await enter(br, 21, '', { 'mt-mock:mt.cine.setting.v1': 'off' }); s = await sc(a); console.log('연출 끔', s.sec); await a.ctx.close();
  await br.close(); process.exit(R.every(Boolean) ? 0 : 1);
})();
