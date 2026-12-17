/** T-341 성공 연출 길이·탭 건너뛰기(개발 서버 5179). 봇 12일차 seed a = 칼퇴 */
const { execFile } = require('node:child_process');
const fat = (o) => JSON.stringify({ v: 1, start: 0, win: 0, caught: 0, hint: 0, lastStartDay: 0, caughtDay: 0, caughtToday: 0, star3: false, endlessSeen: false, ...o });
const cases = { 'full': { }, 'full-tap': { tapWin: [0.1, 0.3] }, 'short': { storage: { 'mt-mock:mt.moments.v1': fat({ start: 9, win: 9, caught: 9, star3: true, endlessSeen: true }) } }, 'short-tap': { tapWin: [0.1, 0.3], storage: { 'mt-mock:mt.moments.v1': fat({ start: 9, win: 9, caught: 9, star3: true, endlessSeen: true }) } }, 'full-tap-late': { tapWin: [0.5] } };
for (const [k, c] of Object.entries(cases)) execFile('node', [__dirname + '/t341-moments.cjs', JSON.stringify({ day: 12, seed: 'a', ...c })], { maxBuffer: 1e8 }, (e, so) => {
  try { const j = JSON.parse(so); const r = j.rec; console.log(k.padEnd(14), 'full', r.winFull, 'dur(s)', r.winDone && ((r.winDone - r.winStart) / 1000).toFixed(3), 'res', j.final.result.outcome, 'ov', j.final.overlay, 'errs', j.errs.length); } catch { console.log(k, 'FAIL', e && e.message); }
});
