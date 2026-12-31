/** T-412(REQ-050·D-266): 마감 날 ABC 켬, 점검 중 '몰래 행동'과 '(급 집중 모드)' 말풍선 겹침 확인(37·57일).
 *  ABC enabled를 켠 game/ 사본에서 개발 서버를 띄운 뒤:
 *  QA_DEV=http://localhost:5191/ node t412-shots.cjs <출력폴더> [일차,...] [봇 crack|idle] [시드]
 *  점검 등장~퇴장 동안 매 프레임 보이는 말풍선 사각형·팀원 스프라이트 사각형을 모아 겹침을 셈:
 *   - 말풍선끼리 겹침(bubble-bubble), 말풍선이 몰래 행동 팀원 스프라이트를 가림(bubble-sneak), '급 집중' 말풍선이 몰래 행동 팀원 말풍선과 겹침 */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2];
const DAYS = (process.argv[3] || '37,57').split(',').map(Number);
const BOT = process.argv[4] || 'crack';
const SEED = process.argv[5] || 'a';
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
(async () => {
  const br = await L.launch();
  for (const day of DAYS) {
    const a = await L.open(br, { q: `day=${day}&seed=${SEED}&qaBot=${BOT}&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
    const adv = async (n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
    await a.boot(); await a.wait(300); await a.step(30);
    const inGame = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Crackdown'));
    await a.tap(90, 218); await adv(20);
    for (let k = 0; k < 14 && !(await inGame()); k++) { await a.tap(90, 296); await adv(10); }
    const st = () => a.page.evaluate(() => {
      const s = window.__mtCrack; if (!s) return null;
      const sc = window.__mtGame.scene.getScenes(true).find((x) => x.scene.key === 'Crackdown');
      const R = (o) => { const b = o.getBounds(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
      const sp = s.plan.find((p) => p.tag === 'sneak');
      const sm = sp ? s.members[sp.member] : null;
      const bubs = [];
      if (sc) {
        sc.views.forEach((v, i) => { if (v.bubbleBg.visible && v.bubble.visible) bubs.push({ who: s.members[i].id, txt: v.bubble.text, r: R(v.bubbleBg) }); });
        if (sc.pBubbleBg && sc.pBubbleBg.visible) bubs.push({ who: 'player', txt: sc.pBubble.text, r: R(sc.pBubbleBg) });
        if (sc.dBub && sc.dBub.bubbleBg.visible) bubs.push({ who: 'director', txt: sc.dBub.bubble.text, r: R(sc.dBub.bubbleBg) });
      }
      return { ph: s.phase, dt: +s.dayTime.toFixed(3), ins: s.ins ? { st: s.ins.st, on: s.ins.on, talk: s.ins.talk } : null,
        sneak: sm ? { id: sm.id, st: sm.state, sp: sc ? R(sc.views[sp.member].sp) : null } : null, dir: sc && sc.dirSp && sc.dirSp.visible ? R(sc.dirSp) : null, bubs, res: s.result && s.result.stars };
    });
    const tag = (n) => `${OUT}/t412-d${day}-${BOT}-${n}.png`;
    const rec = { day, bot: BOT, seed: SEED, sneakAt: null, sneakId: null, busyAt: null, overlapBB: [], overlapSneak: [], busyVsSneak: 0, dirOverSneak: 0, dirOverSneakMax: 0, frames: 0, shots: [] };
    let prevIns = 'wait', prevSn = null, busyShot = 0, snStay = 0, snOver = false;
    for (let f = 0; f < 60 * 120; f++) {
      await a.step(1); if (f % 20 === 0) await a.wait(2);
      const s = await st(); if (!s) continue;
      // 몰래 행동은 전조·머묾이 끝나 자리 근무로 돌아오면 종료(그 뒤 같은 팀원의 일반 행동은 세지 않음)
      if (s.sneak && prevSn && prevSn !== 'work' && s.sneak.st === 'work') snOver = true;
      if (snOver) s.sneak = null;
      if (s.ins && s.ins.st !== prevIns) {
        if (['tell', 'in', 'look', 'gone'].includes(s.ins.st)) { await a.shot(tag(`insp-${s.ins.st}`)); rec.shots.push(`insp-${s.ins.st}`); }
        prevIns = s.ins.st;
      }
      const onFloor = s.ins && ['in', 'lookTell', 'look', 'out'].includes(s.ins.st);
      if (onFloor || (s.sneak && ['tell', 'stay'].includes(s.sneak.st))) {
        rec.frames++;
        const busy = s.bubs.find((b) => /집중/.test(b.txt));
        if (busy && rec.busyAt === null) rec.busyAt = s.dt;
        if (busy && !busyShot) { busyShot = 1; await a.shot(tag('busy')); rec.shots.push('busy'); }
        for (let i = 0; i < s.bubs.length; i++) for (let j = i + 1; j < s.bubs.length; j++) if (inter(s.bubs[i].r, s.bubs[j].r) > 0.5) rec.overlapBB.push([s.dt, s.bubs[i].who, s.bubs[i].txt, s.bubs[j].who, s.bubs[j].txt]);
        if (s.sneak && s.sneak.sp) for (const b of s.bubs) if (b.who !== s.sneak.id && inter(b.r, s.sneak.sp) > 0.5) rec.overlapSneak.push([s.dt, b.who, b.txt, s.sneak.st]);
        if (s.dir && s.sneak && s.sneak.sp && ['tell', 'stay'].includes(s.sneak.st)) { const o = inter(s.dir, s.sneak.sp) / (s.sneak.sp.w * s.sneak.sp.h); if (o > 0.05) { rec.dirOverSneak++; rec.dirOverSneakMax = Math.max(rec.dirOverSneakMax, +o.toFixed(2)); } }
        if (busy && s.sneak) { const sb = s.bubs.find((b) => b.who === s.sneak.id); if (sb && inter(busy.r, sb.r) > 0.5) rec.busyVsSneak++; }
      }
      if (s.sneak && s.sneak.st !== prevSn) {
        if (rec.sneakAt === null) { rec.sneakAt = s.dt; rec.sneakId = s.sneak.id; }
        if (s.sneak.st === 'tell') { await a.shot(tag('sneak-tell')); rec.shots.push('sneak-tell'); }
        if (s.sneak.st === 'stay' && !snStay) { snStay = 1; await a.step(30); await a.shot(tag('sneak-stay')); rec.shots.push('sneak-stay'); }
        prevSn = s.sneak.st;
      }
      if (s.ph === 'ended') { await a.step(60); await a.shot(tag('end')); rec.res = s.res; break; }
    }
    rec.overlapBBn = rec.overlapBB.length; rec.overlapBB = rec.overlapBB.slice(0, 6);
    rec.overlapSneakN = rec.overlapSneak.length; rec.overlapSneak = rec.overlapSneak.slice(0, 6);
    rec.errors = a.errs;
    console.log(JSON.stringify(rec));
    await a.ctx.close();
  }
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
