/** 탐색: 인자 = "tap x,y|step n|shot name" 시퀀스(; 구분). QA_STORE = JSON 저장소 초기값 */
const L = require('./t319-lib.cjs');
(async () => {
  const br = await L.launch(); const a = await L.open(br, JSON.parse(process.env.QA_STORE || '{}'));
  await a.boot();
  for (const cmd of (process.argv[2] || '').split(';').filter(Boolean)) {
    const [op, arg] = cmd.trim().split(' ');
    if (op === 'tap') { const [x, y] = arg.split(',').map(Number); await a.tap(x, y); }
    else if (op === 'step') { const n = Number(arg); for (let i = 0; i < n; i += 30) { await a.step(Math.min(30, n - i)); await a.wait(15); } }
    else if (op === 'shot') await a.shot(arg);
  }
  console.log(JSON.stringify({ errs: a.errs, logs: a.logs.filter((l) => !/^log /.test(l) || true).slice(-15) }, null, 1));
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
