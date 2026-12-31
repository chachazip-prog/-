import { readFileSync } from 'node:fs';
import { EMPTY_FATIGUE, MomentTracker, caughtFull, startFull, winFull, type MomentsDef } from '../../src/content/momentsRules';
const def = JSON.parse(readFileSync(new URL('../../data/moments.json', import.meta.url), 'utf8')) as MomentsDef;
let fail = 0; const ck = (n: string, ok: boolean, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); if (!ok) fail++; };
// 시작: 처음 5판 전체, 6판째부터 짧은 판. 직급 첫날은 다시 전체, 같은 날 다시 하기는 짧은 판, cine 끔 = 짧은 판
for (let n = 0; n < 8; n++) ck(`start n=${n}`, startFull(def, { ...EMPTY_FATIGUE, start: n }, { cineOff: false, rankFirstDay: false, sameDayRetry: false }) === (n < 5));
ck('start rankFirstDay 전체', startFull(def, { ...EMPTY_FATIGUE, start: 99 }, { cineOff: false, rankFirstDay: true, sameDayRetry: false }));
ck('start 같은 날 다시 = 짧은 판', !startFull(def, { ...EMPTY_FATIGUE, start: 1 }, { cineOff: false, rankFirstDay: false, sameDayRetry: true }));
ck('start cine 끔 = 짧은 판', !startFull(def, { ...EMPTY_FATIGUE, start: 0 }, { cineOff: true, rankFirstDay: false, sameDayRetry: false }));
for (let n = 0; n < 8; n++) ck(`win n=${n}`, winFull(def, { ...EMPTY_FATIGUE, win: n, star3: true }, { stars: 2, cineOff: false, rankFirstDay: false, firstEndlessResult: false }) === (n < 5));
ck('win 첫 ★3 다시 전체', winFull(def, { ...EMPTY_FATIGUE, win: 99 }, { stars: 3, cineOff: false, rankFirstDay: false, firstEndlessResult: false }));
ck('win 두번째 ★3 짧은 판', !winFull(def, { ...EMPTY_FATIGUE, win: 99, star3: true }, { stars: 3, cineOff: false, rankFirstDay: false, firstEndlessResult: false }));
ck('win cine 끔 = 짧은 판', !winFull(def, { ...EMPTY_FATIGUE, win: 0 }, { stars: 2, cineOff: true, rankFirstDay: false, firstEndlessResult: false }));
for (let n = 0; n < 6; n++) ck(`caught n=${n}`, caughtFull(def, { ...EMPTY_FATIGUE, caught: n }, 5) === (n < 3));
ck('caught 같은 날 두 번째 = 짧은 판', !caughtFull(def, { ...EMPTY_FATIGUE, caught: 1, caughtDay: 5, caughtToday: 1 }, 5));
ck('caught 같은 날 첫 번째 = 전체', caughtFull(def, { ...EMPTY_FATIGUE, caught: 1, caughtDay: 4, caughtToday: 3 }, 5));
// 상한 스트레스: 0.5초마다 시선 안 의심 상승/하락 + 위협 on/off 반복(600초)
const tr = new MomentTracker(def); let full = 0, relief = 0, sus = 0;
for (let i = 0; i < 600 * 60; i++) { const t = i / 60, ph = i % 120; const seeing = ph < 60; sus = seeing ? Math.min(1, sus + 0.01) : Math.max(0, sus - 0.02);
  const o = tr.step({ t, suspicion: sus, sourceSeeing: seeing, threat: seeing, skip: false, safeAt: -Infinity, ended: false }); if (o.spotted === 'full') full++; if (o.relief) relief++; }
ck('흠칫 전체 연출 하루 ≤ 4', full <= 4 && tr.spotFull <= 4, `full=${full}`);
ck('안도 하루 ≤ 3', relief <= 3, `relief=${relief}`);
console.log(`maxFullPerDay=${def.spotted?.maxFullPerDay} relief.maxPerDay=${def.relief?.maxPerDay} caught.fullFirstN=${def.caught?.fullFirstN} start=${def.start?.fullFirstN} win=${def.win?.fullFirstN}`);
process.exit(fail ? 1 : 0);
