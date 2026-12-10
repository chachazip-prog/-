/** T-248 공용: t245-lib 재사용 + 판 진행·판 결과 수집 도우미 */
const L = require('./t245-lib.cjs');
exports.L = L;
exports.Q = (SRV, extra) => `social=1&cloud=1&cloudUrl=${SRV}&qaBot=1&${extra}`;
exports.scenes = (a) => a.page.evaluate(() => window.__mtGame.scene.getScenes(true).map((s) => s.scene.key));
exports.btns = (a) => a.page.evaluate(() => window.__mtScene.buttons.filter((b) => b.b.bg.visible).map((b) => ({ t: b.b.label.text, x: b.b.x, y: b.b.y, w: b.b.w, h: b.b.h })));
exports.tapLabel = async (a, re) => { const b = (await exports.btns(a)).find((x) => re.test(x.t)); if (!b) return null; await a.tap(b.x + b.w / 2, b.y + b.h / 2); return b; };
exports.playToResult = async (a) => {
  for (let i = 0; i < 400; i++) { await a.step(30); await a.wait(5); if (a.logs.some((l) => /\[qa\] result/.test(l))) break; }
  await a.step(150); await a.wait(900); await a.step(90); await a.wait(300); await a.step(30);
};
exports.startDay = async (a) => { await a.boot(); await a.tap(90, 200); await a.step(40); await a.tap(90, 265); await a.step(1); };
exports.snap = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
exports.resultOf = (a) => a.page.evaluate(() => { const r = window.__mtDay.result; return r ? { outcome: r.outcome, timeSec: r.timeSec, slack: r.slackPoints, stars: r.stars, susp: r.suspicion } : null; });
