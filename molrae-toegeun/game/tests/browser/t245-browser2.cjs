/** T-245 (2) 서버 기록 삭제 뒤 소셜 UI 숨김, 서버 꺼짐 시 플레이 정상, 응답 가명 id 노출 검사 */
const L = require('./t245-lib.cjs');
const SRV = L.SRV; const R = {}; const get = async (p) => (await fetch(SRV + p)).json();
const btns = (a) => a.page.evaluate(() => window.__mtScene.buttons.filter((b) => b.b.bg.visible).map((b) => b.b.label.text));
async function playToResult(a) { for (let i = 0; i < 400; i++) { await a.step(30); await a.wait(5); if (a.logs.some((l) => /\[qa\] result/.test(l))) break; } await a.step(150); await a.wait(900); await a.step(90); await a.wait(300); await a.step(30); }
const Q = (e) => `social=1&cloud=1&cloudUrl=${SRV}&qaBot=1&${e}`;
async function startDay(a) { await a.boot(); await a.tap(90, 200); await a.step(40); await a.tap(90, 265); await a.step(1); }
const post = async (p, b, t) => { const r = await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) }); return r.json().catch(() => ({})); };
(async () => {
  // ── API 수준 노출 검사: 사용자 3명 ──
  const tok = {}; for (const k of ['leakUser1', 'leakUser2', 'leakUser3']) tok[k] = (await post('/v1/session', { anonKey: k + '-key' })).token;
  const fk = 'd3-g1-abcdef01', path = Buffer.from([1, 0, 0, 0, 0, 0, 0]).toString('base64');
  const g = await post('/v1/ghost/create', { floorKey: fk, day: 3, timeDs: 500, boost: 0, path }, tok.leakUser1);
  await post('/v1/ghost/react', { ghostId: g.id, react: 'nice', success: 1 }, tok.leakUser2);
  await post('/v1/notes/put', { floorKey: fk, x: 3, y: 3, phrase: 'almost' }, tok.leakUser1);
  const notes = await (await fetch(SRV + '/v1/notes?floor=' + fk)).json();
  await post('/v1/social/sync', { add: 1, votes: notes.notes.map((n) => n.id), since: 0 }, tok.leakUser2);
  await post('/v1/social/sync', { add: 0, since: 0 }, tok.leakUser1);
  await fetch(SRV + '/v1/ghost/' + g.id); await fetch(SRV + '/v1/social/today');
  const ids = await get('/__ids'); const log = await get('/__log');
  const socialLog = log.filter((e) => /^\/v1\/(ghost|notes|social)/.test(e.path));
  const hits = []; for (const e of socialLog) { for (const id of ids) if (e.body.includes(id) || e.body.includes(id.slice(0, 16))) hits.push([e.path, 'id']); if (/owner|user_?id|"u"|anon/i.test(e.body)) hits.push([e.path, 'key']); }
  R.leak = { ids: ids.length, socialResponses: socialLog.length, hits, sample: socialLog.filter((e) => /sync|ghost\/[a-z2-9]{8}$/.test(e.path)).map((e) => e.path + ' ' + e.body.slice(0, 160)) };
  // 헤더 노출(Set-Cookie 등) 확인
  const h = await fetch(SRV + '/v1/ghost/' + g.id); R.leak.headers = [...h.headers.keys()];
  const br = await L.launch();
  // ── 서버 기록 삭제 뒤 소셜 UI 숨김 ──
  const a = await L.open(br, { q: Q('day=2&seed=11&anonKey=mock-userDelete1') });
  await startDay(a); await playToResult(a);
  R.delBefore = await btns(a);
  await a.tap(90, 200); // 결과 화면 소셜 버튼 아님: 단순 진행 방지용 대신 바로 도전장 만들기
  const make = (await a.page.evaluate(() => window.__mtScene.buttons.filter((b) => b.b.bg.visible && /도전장/.test(b.b.label.text)).map((b) => [b.b.x + b.b.w / 2, b.b.y + b.b.h / 2])))[0];
  if (make) { await a.tap(make[0], make[1]); await a.wait(600); await a.step(30); }
  R.delGhostsBefore = (await get('/__dump?t=ghosts')).length;
  R.delOk = await a.page.evaluate(async () => (await import('/src/cloud/sync.ts')).deleteServerRecords());
  R.delGhostsAfter = (await get('/__dump?t=ghosts')).length;
  R.delIdsLeft = (await get('/__ids')).length;
  await a.page.evaluate(() => { location.reload(); }); await a.wait(1500); a.logs.length = 0; a.errs.length = 0;
  await startDay(a); await playToResult(a);
  R.delAfterButtons = await btns(a); R.delAfterErrs = a.errs.slice(0, 5);
  // ── 서버 꺼짐 ──
  await fetch(SRV + '/__down?on=1');
  const t0 = Date.now();
  const c = await L.open(br, { q: Q('day=2&seed=11&anonKey=mock-userDown1') });
  await startDay(c); await playToResult(c);
  R.downButtons = await btns(c); R.downResult = c.logs.filter((l) => /\[qa\] result/.test(l)); R.downErrs = c.errs.filter((e) => !/Failed to load resource|ERR_|net::/i.test(e)).slice(0, 5); R.downErrsAll = c.errs.length; R.downMs = Date.now() - t0;
  const mk = (await c.page.evaluate(() => window.__mtScene.buttons.filter((b) => b.b.bg.visible && /도전장/.test(b.b.label.text)).map((b) => [b.b.x + b.b.w / 2, b.b.y + b.b.h / 2])))[0];
  if (mk) { await c.tap(mk[0], mk[1]); await c.wait(4500); await c.step(200); R.downTapAfter = await btns(c); await c.shot('/tmp/claude-0/-home-user--/0b8cc973-5a33-519d-9a7a-0baf1b9a159e/scratchpad/down.png'); }
  await fetch(SRV + '/__down?on=0');
  console.log(JSON.stringify(R, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
