import { DaySim, type PatrolNpc } from '/home/user/-/molrae-toegeun/game/src/core';
import { Bot, BOTS, VIEW, loadTables, contentFor } from '/home/user/-/molrae-toegeun/game/tests/lib/t303';
const T = loadTables('/home/user/-/molrae-toegeun/game/data');
const days = (process.argv[2] ?? '5,25').split(',').map(Number);
const nSeeds = Number(process.argv[3] ?? 6);
const bots = (process.argv[4] ?? 'disguise,straight').split(',');
const trace = process.argv[5] === 'trace';
for (const day of days) for (const bn of bots) {
  const agg: Record<string, number> = {}; const add = (k: string, v: number) => { agg[k] = (agg[k] ?? 0) + v; };
  const outs: string[] = [];
  for (let s = 0; s < nSeeds; s++) {
    const seed = `rw-${day}-${s}`;
    const content = contentFor(T, day);
    const sim = new DaySim(content, { view: VIEW }, seed);
    const f = sim.floor; const H = content.floor.rules.fixedStepSec;
    const inputs: { t: number; k: string }[] = [];
    const wrap = (name: string, label: (a: unknown[]) => string | null) => {
      const o = (sim as any)[name].bind(sim);
      (sim as any)[name] = (...a: unknown[]) => { const l = label(a); if (l) inputs.push({ t: f.time, k: l }); return o(...a); };
    };
    let lastPad: unknown = null;
    wrap('setPad', (a) => { const d = a[0]; const r = d !== null && d !== lastPad ? 'pad' : (d === null && lastPad !== null ? 'release' : null); lastPad = d; return r; });
    for (const n of ['pressAction', 'tapChip', 'acceptOffer', 'pressQte', 'pressPlayfield', 'tapAction', 'tapPlayfield', 'tapQte']) wrap(n, () => n);
    const bot = new Bot(BOTS[bn]!, sim, seed);
    const tl: string[] = [];
    let prevThreat = false, prevRise = false;
    let lastInputT = -1;
    for (let i = 0; i < 200 / H && sim.phase !== 'ended'; i++) {
      bot.act();
      const b = f.suspicion.value; sim.step();
      const ev = sim.drainEvents(); const fe = sim.drainFloorEvents();
      if (sim.phase === 'intro') continue;
      const ph = sim.phase === 'leave' ? 'L' : 'D';
      const pl = f.player;
      const cat = sim.activity ? 'act' : sim.seatedWorking ? 'seat' : pl.mode === 'moving' ? 'move' : pl.mode === 'talked' ? 'talk' : 'stop';
      add(`t_${ph}_${cat}`, H); add('t_all', H);
      let thr = false, appr = false;
      f.npcs.forEach((n: PatrolNpc) => { if (!f.isOnScreen(n)) return; const th = f.threatOfNpc(n); if (th === 'seeing' || th === 'turning') thr = true; if (th === 'approaching') appr = true; });
      const stake = thr && cat !== 'seat';
      if (thr) add('t_threat', H); if (stake) add('t_stake', H); if (appr) add('t_appr', H);
      const rise = f.suspicion.value > b + 1e-9; if (rise) add('t_rise', H);
      if (sim.padInput) add('t_padheld', H);
      // 결정 공백: 마지막 입력 이후 경과
      const newIn = inputs.filter((x) => x.t > lastInputT - 1e-9 && x.t <= f.time + 1e-9 && x.t > lastInputT);
      if (newIn.length) lastInputT = f.time;
      if (stake && !prevThreat) add('n_stakeOnset', 1);
      prevThreat = stake;
      for (const e of ev) {
        if (e.type === 'closeCall') add('n_close', 1);
        if (trace && s === 0 && ['missionStart', 'missionDone', 'missionFail', 'phase', 'interrupt', 'offer', 'closeCall', 'gate', 'ceo', 'qte', 'report', 'hrAbsent'].includes(e.type)) tl.push(`${f.time.toFixed(1)} ${ph} ${e.type} ${JSON.stringify(e).slice(0, 90)}`);
      }
      for (const e of fe) { if (e.type === 'talk') add('n_talk', 1); if (e.type === 'talkWarn') add('n_talkWarn', 1);
        if (trace && s === 0 && ['talkWarn', 'talk', 'tell', 'look'].includes(e.type)) tl.push(`${f.time.toFixed(1)} ${ph} F:${e.type} ${(e as any).npc ?? ''}`); }
      if (trace && s === 0 && rise) { const w = f.npcs.filter((n: PatrolNpc, k: number) => f.seeing[k]).map((n: PatrolNpc) => n.def.id + ":" + n.mode).join(","); tl.push(`  rise by [${w}] pmode=${pl.mode} stage=${sim.leaveStage} d=${(f.suspicion.value - b).toFixed(3)}`); }
      if (trace && s === 0) {
        if (stake !== (tl as any)._st) { tl.push(`${f.time.toFixed(1)} ${ph} ${stake ? 'STAKE+' : 'stake-'} cat=${cat} sus=${f.suspicion.value.toFixed(2)}`); (tl as any)._st = stake; }
        if (rise !== prevRise) tl.push(`${f.time.toFixed(1)} ${ph} ${rise ? 'RISE+' : 'rise-'} sus=${f.suspicion.value.toFixed(2)}`);
        if (i % Math.round(5 / H) === 0) tl.push(`${f.time.toFixed(1)} ${ph} [snap] cat=${cat} work=${sim.work.toFixed(2)}/${content.work.quota} done=${sim.missionsDone()}/${content.missions.length} sus=${f.suspicion.value.toFixed(2)}`);
      }
      prevRise = rise;
    }
    const r = sim.result!;
    add('n_inputs', inputs.filter((x) => x.k !== 'release').length);
    const kinds: Record<string, number> = {}; for (const x of inputs) kinds[x.k] = (kinds[x.k] ?? 0) + 1;
    // 입력 간격 > 3초 구간 합
    let gap = 0; const ts = inputs.map((x) => x.t).sort((a, b) => a - b); for (let k = 1; k < ts.length; k++) if (ts[k]! - ts[k - 1]! > 3) gap += ts[k]! - ts[k - 1]! ;
    add('t_gap3', gap);
    add('peak', (r as any).peakSuspicion ?? 0);
    outs.push(`${r.outcome}/★${r.stars}`);
    add('stars', r.stars); add('caught', r.outcome === 'caught' ? 1 : 0); add('ok2', r.stars >= 2 ? 1 : 0);
    if (trace && s === 0) { console.log(`--- trace day ${day} ${bn} kinds=${JSON.stringify(kinds)}`); for (const l of tl) console.log(l); for (const x of inputs) if (x.k !== 'pad' && x.k !== 'release') console.log(`  in ${x.t.toFixed(1)} ${x.k}`); }
  }
  const o: Record<string, string> = {}; for (const [k, v] of Object.entries(agg)) o[k] = (v / nSeeds).toFixed(k.startsWith('t_') ? 1 : 2);
  console.log(JSON.stringify({ day, bot: bn, outs: outs.join(' '), ...o }));
}
