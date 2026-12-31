/** T-248 (5): 쪽지 후보·허용 칸이 이번 판 경로(visited) 위인지 12판. 사용: node tests/browser/t248-notes.cjs [판 수] */
const { L, Q, playToResult, startDay } = require('./t248-lib.cjs');
const N = Number(process.argv[2] || 12);
(async () => {
  const br = await L.launch(); const rows = [];
  const plan = Array.from({ length: N }, (_, i) => ({ day: 2 + (i % 6) * 3, seed: 11 + i * 7 }));
  for (const [i, p] of plan.entries()) {
    const a = await L.open(br, { q: Q(L.SRV, `day=${p.day}&seed=${p.seed}&anonKey=mock-note${i}`) });
    await startDay(a); await playToResult(a);
    const r = await a.page.evaluate(async () => {
      const fx = window.__mtScene.socialFx; if (!fx) return { err: 'no socialFx' };
      const { noteSpots, phrasesFor } = await import('/src/social/notes.ts'); const { social } = await import('/src/social/index.ts');
      const f = fx.floor; const vis = fx.recorder.visited(f.width); const sp = noteSpots(social().notes, f, vis);
      const bad = [...sp.allowed, ...sp.candidates].filter((k) => !vis.has(k));
      const walk = [...vis.keys()].filter((k) => !f.walkable[k]).length;
      const cfg = social().notes; let doorOnCand = 0;
      for (const k of sp.candidates) if (phrasesFor(cfg, f, k % f.width, Math.floor(k / f.width)).some((q) => q.id === 'door')) doorOnCand++;
      return { visited: vis.size, allowed: sp.allowed.length, candidates: sp.candidates.length, notOnPath: bad.length, visitedNonWalkable: walk, candWithDoorPhrase: doorOnCand };
    });
    rows.push({ ...p, ...r, errs: a.errs.length }); await a.ctx.close();
  }
  console.log(JSON.stringify({ runs: rows.length, notOnPathTotal: rows.reduce((s, r) => s + (r.notOnPath || 0), 0), rows }, null, 1)); await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
