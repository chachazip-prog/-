/** T-407(REQ-050): 마감 챙기는 날 ABC 켬 화면 캡처(37·57일). 데이터 enabled를 켠 game/ 사본에서 개발 서버를 띄운 뒤:
 *  QA_DEV=http://localhost:5181/ node t407-shots.cjs <출력폴더> [일차,...] [봇 crack|idle]
 * 장면: 인트로(분위기 줄), 근무 0~1.6초(업무 스타일 이름 말풍선), 점검 전조·등장 첫 프레임·둘러보기·퇴장·러시, 막판 배너, 판 끝 컷인.
 * 등장 첫 프레임에는 본부장 화면 좌표·카메라 안 여부를 기록(갑자기 나타남 확인). */
const L = require('./t245-lib.cjs');
const OUT = process.argv[2];
const DAYS = (process.argv[3] || '37,57').split(',').map(Number);
const BOT = process.argv[4] || 'crack';
(async () => {
  const br = await L.launch();
  const summary = [];
  for (const day of DAYS) {
    const a = await L.open(br, { q: `day=${day}&seed=a&qaBot=${BOT}&safeTop=24`, storage: { 'mt-mock:mt.progress.v1': JSON.stringify({ unlockedDay: day }) } });
    const adv = async (n) => { for (let i = 0; i < n; i++) { await a.step(10); await a.wait(10); } };
    await a.boot(); await a.wait(300); await a.step(30);
    const inGame = () => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).some((x) => x.scene.key === 'Crackdown'));
    await a.tap(90, 218); await adv(20);
    for (let k = 0; k < 14 && !(await inGame()); k++) { await a.tap(90, 296); await adv(10); }
    const st = () => a.page.evaluate(() => {
      const s = window.__mtCrack; if (!s) return null;
      const sc = window.__mtGame.scene.getScenes(true).find((x) => x.scene.key === 'Crackdown');
      const cam = sc && sc.cameras.main;
      return { ph: s.phase, dt: +s.dayTime.toFixed(3), fin: s.finale, ins: s.ins ? { st: s.ins.st, x: +s.ins.x.toFixed(2), y: +s.ins.y.toFixed(2), on: s.ins.on, talk: s.ins.talk } : null,
        mood: s.content.mood && s.content.mood.id, traits: s.content.mood && s.content.mood.traits, cam: cam ? { sx: +cam.scrollX.toFixed(1), sy: +cam.scrollY.toFixed(1) } : null, res: s.result && s.result.stars };
    });
    const tag = (n) => `${OUT}/t407-d${day}-${n}.png`;
    let prev = null, prevIns = 'wait', introShots = 0, early = [0.1, 0.45, 0.8, 1.15, 1.5], ei = 0, finShot = 0, endShots = 0, lookShots = 0, rushShot = 0;
    const rec = { day, enter: null, ev: [] };
    for (let f = 0; f < 60 * 120; f++) {
      await a.step(1); if (f % 20 === 0) await a.wait(2);
      const s = await st(); if (!s) continue;
      if (s.ph === 'intro' && introShots < 3 && f % 45 === 10) { await a.shot(tag(`intro${introShots++}`)); }
      if (s.ph === 'day' && ei < early.length && s.dt >= early[ei]) { await a.shot(tag(`t${early[ei].toFixed(2)}`)); ei++; }
      if (s.ins && s.ins.st !== prevIns) {
        rec.ev.push([s.dt, s.ins.st, s.ins.on, s.ins.x, s.ins.y]);
        if (s.ins.st === 'tell') await a.shot(tag('insp-tell'));
        if (s.ins.st === 'in') { rec.enter = { dt: s.dt, x: s.ins.x, y: s.ins.y, onScreen: s.ins.on, cam: s.cam }; await a.shot(tag('insp-enter')); }
        if (s.ins.st === 'look' && lookShots < 2) await a.shot(tag(`insp-look${lookShots++}`));
        if (s.ins.st === 'gone') await a.shot(tag('insp-exit'));
        prevIns = s.ins.st;
      }
      if (s.ins && s.ins.st === 'done' && !rushShot && rec.ev.length) { rushShot = 1; await a.step(20); await a.shot(tag('rush')); }
      if (s.ins && s.ins.talk > 0 && !rec.talkShot) { rec.talkShot = s.dt; await a.shot(tag('insp-talk')); }
      if (s.fin && finShot < 2) { if (finShot === 0 || f % 30 === 0) { await a.shot(tag(`finale${finShot}`)); finShot++; } }
      if (s.ph === 'ended') { if (endShots < 4 && f % 12 === 0) await a.shot(tag(`end${endShots++}`)); if (endShots >= 4) { rec.res = s.res; rec.mood = s.mood; rec.traits = s.traits; break; } }
      prev = s;
    }
    rec.errors = a.errs;
    summary.push(rec);
    console.log(JSON.stringify(rec));
    await a.ctx.close();
  }
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
