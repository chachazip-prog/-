// 규칙 v4(천장 뚫기). 화면·시계와 무관: 같은 씨앗 + 같은 입력 = 같은 결과.
// 꾹 = 쌓기 / 떼기 = 숨긴 탑에 붙음 / 숨긴 탑이 천장에 닿으면 바로 위층으로 / 들키면 변명 고르기
import { rng } from './sim.js';
export { rng };
export const HZ = 30, HEARTS = 3, RED = 0.5, ASK = 5;
export const SEATS = [[38, 95], [92, 95], [148, 95], [38, 138], [92, 138], [148, 138], [38, 181], null, [148, 181]], ME = 4;
export const LINES = ['오늘은 31일', '지구는 둥글어요', '7 × 8 = 56', '숙제는 24쪽까지', '봄 여름 가을 겨울', '12 × 12 = 144', '달은 지구를 돌아요', '삼각형은 180도', '한글은 세종대왕'];
/** 변명: [내 말, 선생님 대답]. ok = 그 선생님에게 통하는 말, no = 안 통하는 말 */
export const FLOORS = [
  { n: '교실', sound: '사각사각', who: '수학 선생님', weak: '숫자', item: '지우개', goal: 50, N: 7, w: [3, 4], tell: [1, 1.2], look: 1, base: 1.6, acc: 1.05, say: '돌아보기 전에 떼요',
    ok: [['정확히 17개예요. 소수죠', '소수라니… 감동이야'], ['높이의 평균을 내려고요', '평균! 아름다운 말이지'], ['쌓으면서 구구단 외워요', '오, 8단까지 부탁해!']],
    no: [['지우개가 저절로 쌓였어요', '지우개는 발이 없단다'], ['탑이 저를 쌓았어요', '그럼 탑을 혼내야겠구나'], ['제 거 아닌데요', '네 이름이 적혀 있는데?']] },
  { n: '과학실', sound: '부글부글', who: '과학 선생님', weak: '실험', item: '비커', goal: 95, N: 8, w: [2.6, 4.2], tell: [0.85, 1.15], look: 1, base: 2.6, acc: 1.5, cap: 16, snap: 0.35, say: '16층이면 넘쳐요',
    ok: [['중력이 있나 확인했어요', '있었니? 다행이구나!'], ['언제 무너질지 예측 중이에요', '가설이 아주 훌륭해!'], ['실험 기록에 쓸 거예요', '드디어 조수가 생겼어!']],
    no: [['예뻐서 쌓았어요', '예쁨은 단위가 없잖니'], ['유령이 그랬어요', '유령은 앞치마를 안 입어'], ['원래 이렇게 있었어요', '나도 원래 있었단다']] },
  { n: '급식실', sound: '지글지글', who: '영양사 선생님', weak: '칭찬', item: '급식판', goal: 115, N: 8, w: [2.6, 4], tell: [0.8, 1.1], look: 1, base: 1.8, acc: 1.15, lump: 5, fake: 0.4, say: '5층씩 한꺼번에 붙어요',
    ok: [['맛있어서 판을 못 놓겠어요', '어머, 한 그릇 더!'], ['설거지 도와드리려고요', '우리 학교 보물이네'], ['국이 예술이라 탑을 바쳤어요', '국에 눈물 들어갈라']],
    no: [['당근이 시켰어요', '당근은 입이 무거워'], ['배가 안 고파서요', '그럴 리가. 카레인데?'], ['판이 심심해 보여서요', '네 국이 더 심심하겠다']] },
  { n: '음악실', sound: '딴따라라', who: '음악 선생님', weak: '음악', item: '악보', goal: 165, N: 9, w: [3, 3], tell: [0.75, 1], look: 0.9, base: 1.4, acc: 0.9, combo: 0.2, fake: 0.25, say: '안 들키면 점점 빨라져요',
    ok: [['4분의 4박자로 쌓았어요', '쿵 짝 쿵 짝… 맞네!'], ['제목은 탑의 노래예요', '앙코르!'], ['쉼표를 높이 쌓았어요', '쉼표까지! 넌 천재야']],
    no: [['조용하면 모를 줄 알고…', '조용해서 더 잘 들렸단다'], ['옆 반이 그랬어요', '옆 반은 화장실이야'], ['음악은 잘 몰라서요', '그래서 지금 배우잖니']] },
  { n: '옥상', sound: '휘이이잉', who: '경비 아저씨', weak: '걱정', item: '상자', goal: 125, N: 9, w: [3.2, 4.8], tell: [0.72, 1], look: 1.2, base: 0.7, acc: 1.7, gust: 0.55, twice: 0.15, say: '바람 불면 날아가요',
    ok: [['떨어질까 봐 붙잡고 있었어요', '안전 제일! 장하다'], ['비둘기 집 지어 주려고요', '구구… 고맙다는데?'], ['바람 막아 드리려고요', '어쩐지 따뜻하더라']],
    no: [['상자가 저를 따라왔어요', '나도 안 따라오던데?'], ['저 여기 없는데요', '그럼 난 누구랑 말하니'], ['하늘에 닿고 싶어서요', '내려올 땐 어쩌려고?']] },
];
export function plan(fl, seed, start = 0) {
  const f = FLOORS[fl], r = rng(seed), u = ([a, b]) => a + (b - a) * r(), seg = [], add = (k, d, o) => { seg.push({ k, a: t, b: t + d, ...o }); t += d; }; let t = 0, li = -1;
  const must = 1 + Math.floor(r() * 2); // 그 층의 방해는 앞쪽에서 반드시 한 번 보여 줌
  for (let n = 0; n < f.N; n++) {
    li = (li + 1 + Math.floor(r() * (LINES.length - 1))) % LINES.length; const on = (p) => p && (n === must || (n > must && r() < p)), o = { li, n }, w = u(f.w), snap = !!on(f.snap), fake = !snap && !!on(f.fake), cut = snap ? 0.45 + r() * 0.3 : 1, g = on(f.gust) ? 0.35 + r() * 0.2 : 0;
    add('write', w * cut, { ...o, p0: 0, p1: cut, ...(g ? { ga: t + w * g, gb: t + w * g + 1 } : {}) });
    if (fake) { add('tell', 0.45 + r() * 0.25, { ...o, fake: true, p1: 1 }); add('write', 1.1 + r() * 0.7, { ...o, p0: 1, p1: 1, more: true }); }
    add('tell', u(f.tell), { ...o, p1: cut, snap }); add('look', (0.8 + r() * 0.3) * f.look, o);
    if (n && r() < (f.twice || 0)) { add('write', 0.8 + r() * 0.3, { ...o, p0: 1, p1: 1, more: true }); add('tell', 0.75, { ...o, p1: 1 }); add('look', 0.8, o); }
  }
  // 변명 차례: 통하는 말 하나 + 안 통하는 말 하나. 한 판에 같은 말은 다시 안 나옴
  const mix = () => [0, 1, 2].sort(() => 0).map((v, i, a) => { const j = i + Math.floor(r() * (3 - i)); [a[i], a[j]] = [a[j], a[i]]; return a; })[0], A = mix(), C = mix();
  const q = seg.filter((c) => c.k === 'write' && !c.more && c.n >= 1), sur = q[Math.min(q.length - 1, Math.floor(r() * 2))].a + 1.2; // 이때부터 8층 넘게 쌓고 있으면 불쑥 물어봄(층마다 한 번)
  return { fl, seed, f, seg, sur, start, goal: f.goal, end: t + 0.2, asks: A.map((a, i) => ({ ok: a, no: C[i], left: r() < 0.5 })) };
}
export const create = (p) => ({ p, n: 0, t: 0, i: 0, h: 0, up: 0, hold: false, block: false, bank: p.start, hearts: HEARTS, near: 0, chain: 0, ai: 0, ask: null, at: 0, over: false, win: false, out: false, ev: [], last: 0 });
export const cur = (s) => s.p.seg[Math.min(s.i, s.p.seg.length - 1)];
export const phase = (s) => cur(s).k;
export const turn = (s) => { const c = cur(s); return c.k === 'tell' ? Math.min(1, (s.t - c.a) / (c.b - c.a)) * (c.fake ? 0.45 : 1) : 0; };
export const floors = (s) => { const l = s.p.f.lump || 1; return Math.floor(s.h / l) * l; };
export const gust = (s) => { const c = cur(s); return c.ga !== undefined ? (s.t >= c.ga && s.t < c.gb ? 1 : s.t < c.ga ? Math.max(0, 1 - (c.ga - s.t) / 0.9) * 0.99 : 0) : 0; };
/** 입력 {hold, pick?:0|1} pick = 위/아래 변명. 첫 변명은 시간제한 없음(p.calm) */
export function step(s, x) {
  s.ev.length = 0; if (s.over) return s; const dt = 1 / HZ, p = s.p, f = p.f; s.n++;
  const fall = () => { s.last = floors(s); s.h = s.up = 0; s.chain = 0; s.hearts--; s.block = true; s.hold = false; if (s.hearts <= 0) s.over = s.out = true; }, put = (v) => { s.last = v; s.bank += v; if (s.bank >= p.goal) { s.over = s.win = true; s.ev.push('win'); } };
  if (s.ask) { // 변명하는 동안 수업 시간은 멈춤
    s.at += dt; if (x.pick === undefined && (s.at < ASK || p.calm)) return s;
    const good = x.pick !== undefined && (x.pick === 0) === s.ask.left; s.said = x.pick === undefined ? -1 : good ? 1 : 0; s.was = s.ask; s.ask = null; s.ai++;
    if (good) { const v = floors(s); s.h = s.up = 0; s.block = true; s.hold = false; s.ev.push('saved'); put(v); } else { fall(); s.ev.push('lost'); }
    return s;
  }
  s.t += dt; while (s.i < p.seg.length - 1 && p.seg[s.i].b <= s.t) s.i++;
  const c = cur(s), k = c.k; if (c !== s.pc) { s.pc = c; s.ev.push(k); }
  let hold = !!x.hold; if (!hold) s.block = false; if (s.block) hold = false; const gu = gust(s); if (gu === 1 && s.gu !== 1) s.ev.push('gust'); s.gu = gu;
  if (hold && k === 'write' && !s.sur && s.t >= p.sur && floors(s) >= 8 && !gu && s.ai < p.asks.length) { s.sur = true; s.ask = p.asks[s.ai]; s.at = 0; s.last = floors(s); s.hold = false; s.ev.push('ask'); return s; }
  if (hold && k !== 'look') {
    s.up += dt; const o = floors(s);
    if (gu === 1) { s.h -= dt * 16; s.up = Math.max(0, s.up - dt * 2); if (s.h <= 0) { s.h = s.up = 0; hold = false; s.block = true; } } else s.h += dt * (f.base + f.acc * s.up) * (k === 'tell' ? 1.9 : 1) * (f.combo ? 1 + Math.min(1.2, s.chain * f.combo) : 1);
    if (floors(s) > o) s.ev.push('floor'); else if (floors(s) < o) s.ev.push('blow');
    if (f.cap && s.h >= f.cap) { s.last = Math.floor(s.h); s.h = s.up = 0; s.block = true; hold = false; s.chain = 0; s.ev.push('spill'); }
  } else if (hold) {
    if (floors(s) >= 3 && s.ai < p.asks.length) { s.ask = p.asks[s.ai]; s.at = 0; s.last = floors(s); s.ev.push('ask'); } else { fall(); s.ev.push('grab'); } hold = false;
  } else if (s.hold && s.h > 0) {
    const d = turn(s), near = d > 0.6, v = Math.ceil(floors(s) * (d > 0.84 ? 2 : near ? 1.5 : 1)); s.max = d > 0.84; s.h = s.up = 0;
    if (v) { s.chain++; if (near) s.near++; s.ev.push(near ? 'near' : 'hide'); put(v); }
  }
  s.hold = hold; if (!s.over && s.t >= p.end) { s.over = true; s.ev.push('bell'); }
  return s;
}
export function recorder() { const log = []; let h = false; return { log, put(n, x) { if (!!x.hold !== h) { h = !!x.hold; log.push([n, 0, +h]); } if (x.pick !== undefined) log.push([n, 1, x.pick]); } }; }
export function player(log) { let i = 0, h = false; return (n) => { const x = {}; while (i < log.length && log[i][0] <= n) { const [, k, v] = log[i++]; if (k === 0) h = !!v; else x.pick = v; } x.hold = h; return x; }; }
export function replay(p, log) { const s = create(p), f = player(log); while (!s.over) step(s, f(s.n + 1)); return s; }
/** skill 0~1. know = 통하는 변명을 고를 확률 */
export function bot(p, seed, skill, know = 0.5) {
  const r = rng(seed), s = create(p), rec = recorder(); let seg = null, wait = 0, rel = 0, lim = p.f.cap ? p.f.cap - 3 : 0;
  while (!s.over) {
    const nx = p.seg[Math.min(s.i, p.seg.length - 1)], x = { hold: false };
    if (s.ask) { if (s.at > 1.2) x.pick = (r() < know) === s.ask.left ? 0 : 1; } else {
      if (nx !== seg) { seg = nx; if (nx.k === 'write') wait = 0.15 + r() * (0.7 - 0.5 * skill); if (nx.k === 'tell') rel = (nx.b - nx.a) * (0.42 + 0.33 * skill) + (r() - 0.4) * (0.75 - 0.62 * skill) + (r() < 0.16 * (1 - skill) ? 1.2 : 0); if (p.f.cap) lim = p.f.cap - 0.6 - r() * (5 - 3.6 * skill); }
      if (nx.k === 'write') { wait -= 1 / HZ; x.hold = wait <= 0; } else if (nx.k === 'tell') { rel -= 1 / HZ; x.hold = s.hold && rel > 0; } else x.hold = s.hold && rel > 0 && (rel -= 1 / HZ) > 0;
      if (lim && s.h >= lim) { x.hold = false; wait = 0.2 + r() * 0.3; if (nx.k === 'tell') rel = 0; }
      const gu = gust(s); if (gu > 0.5 + r() * (0.9 - 0.6 * skill)) { x.hold = false; wait = 0.2 + r() * 0.3; }
    }
    rec.put(s.n + 1, x); step(s, x);
  }
  return { log: rec.log, end: s };
}
