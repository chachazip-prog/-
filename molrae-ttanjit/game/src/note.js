// 쪽지 옮기기. 화면·시계와 무관: 같은 씨앗 + 같은 입력 = 같은 결과
// 쪽지를 끌어 친구 곁(안전)에서 친구 곁으로 옮김. 간식을 주울수록 꼬리가 길어지고, 선생님 눈길에 닿은 꼬리는 잘리고, 쪽지가 닿으면 들킴
import { rng } from './sim.js';
export const HZ = 60, SX = [32, 90, 148], SY = [122, 170, 218, 266], ME = 10, BOX = [8, 90, 172, 296], TOP = 72, GAP = 5, SPEED = 135, REACH = 270;
export const SEATS = SY.flatMap((y) => SX.map((x) => [x, y]));
const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b, c, d) => Math.hypot(a - c, b - d);
export const lvl = (s) => s.done * 0.6 + s.t / 14;
export const half = (s) => (11 + Math.min(5, lvl(s) * 0.4)) * D;
export const hold = (s) => Math.max(1.5, 2.8 - lvl(s) * 0.09);
export function create(seed) {
  const r = rng(seed * 131 + 7), [x, y] = SEATS[ME], s = { seed, r, n: 0, t: 0, x, y, his: [], tail: [], candy: [], seat: SEATS.map(() => ({ p: 1, cool: 0 })), to: -1, done: 0, pt: 0, got: 0, best: 0, life: 3, ex: 0, cut: 0, stun: 0, over: false, ev: [], T: { x: 90, y: TOP, k: 'write', t: 3.2, a: 0, goal: 0, wait: 0, path: null, al: -1, v: 0 }, sp: 0 };
  aim(s, 4); return s;
}
/** 눈길이 켜져 있나 */
export const on = (s) => s.T.k === 'watch' || s.T.k === 'alert' || s.T.k === 'walk';
export const seen = (s, x, y) => { if (!on(s)) return false; const T = s.T, dx = x - T.x, dy = y - T.y, d = Math.hypot(dx, dy); if (d < 9) return true; if (d > REACH) return false; let q = Math.atan2(dx, dy) - T.a; while (q > Math.PI) q -= 2 * Math.PI; while (q < -Math.PI) q += 2 * Math.PI; return Math.abs(q) < half(s); };
/** 친구 몸에 가려지는 자리(머리 꼭대기~책상, 보이는 크기와 같음) */
const cover = (i, x, y) => Math.abs(x - SEATS[i][0]) < 16 && y > SEATS[i][1] - 21 && y < SEATS[i][1] + 12;
/** 숨을 수 있는 친구 번호(없으면 -1). 웃음이 터진 친구 곁은 잠깐 안전하지 않음 */
export const nest = (s, x, y) => { for (let i = 0; i < 12; i++) if (!s.seat[i].cool && cover(i, x, y)) return i; return -1; };
export const worth = (n) => 1 + n * (n + 1);
export const piece = (s, i) => s.his[Math.max(0, s.his.length - 1 - (i + 1) * GAP)] || [s.x, s.y];
function aim(s, i) { if (i === undefined) { const c = SEATS.map((q, k) => k).filter((k) => k !== s.to && !s.seat[k].cool && dist(s.x, s.y, ...SEATS[k]) > 90); i = c[Math.floor(s.r() * c.length)]; } s.to = i; }
function drop(s) { for (let q = 0; q < 12; q++) { const v = s.r() < 0.5, x = v ? [12, 61, 119, 168][Math.floor(s.r() * 4)] : 14 + s.r() * 152, y = v ? 100 + s.r() * 190 : [98, 146, 194, 242, 290][Math.floor(s.r() * 5)]; if (SEATS.every((q, i) => !cover(i, x, y) && !cover(i, x, y - 5) && !cover(i, x, y + 5)) && s.candy.every((c) => dist(x, y, c.x, c.y) > 30) && dist(x, y, s.x, s.y) > 30) { s.candy.push({ x, y, t: 9, k: Math.floor(s.r() * 5) }); return; } } }
const turnTo = (T, a, v) => { const d = a - T.a; if (Math.abs(d) <= v) { T.a = a; return true; } T.a += Math.sign(d) * v; return false; };
function teacher(s, dt) {
  const T = s.T, L = lvl(s), u = (a, b) => a + (b - a) * s.r(), v = (30 + Math.min(45, L * 3.5)) * D; T.t -= dt;
  if (T.k === 'write') { if (T.t <= 0) { T.k = 'turn'; T.t = Math.max(0.5, 0.75 - L * 0.02); T.a = u(-45, 45) * D; s.ev.push(['turn']); } }
  else if (T.k === 'turn') { if (T.t <= 0) { if (T.al >= 0) look(s); else { T.k = 'watch'; T.t = u(3.5, 5.5) + Math.min(3, L * 0.25); T.goal = -Math.sign(T.a || 1) * u(20, 55) * D; T.wait = 0; T.side = L >= 3 ? u(40, 140) : 90; T.stroll = L >= 6 && s.r() < 0.5; s.ev.push(['look']); } } }
  else if (T.k === 'watch') {
    T.x += clamp(T.side - T.x, -22 * dt, 22 * dt); if (T.wait > 0) T.wait -= dt; else if (turnTo(T, T.goal, v * dt)) { T.wait = u(0.05, 0.5); T.goal = L >= 4 && s.r() < 0.35 ? T.a + u(-22, 22) * D : -Math.sign(T.a || 1) * u(12, 55) * D; T.goal = clamp(T.goal, -56 * D, 56 * D); }
    if (T.t <= 0) { if (T.stroll) { T.k = 'walk'; T.stroll = false; T.lane = s.r() < 0.5 ? 61 : 119; T.leg = 0; s.ev.push(['walk']); } else back(s); }
  } else if (T.k === 'walk') { // 통로로 내려왔다가 돌아감
    const w = (34 + Math.min(16, L)) * dt; if (T.leg === 0) { turnTo(T, 0, 2.5 * dt); T.x += clamp(T.lane - T.x, -w, w); if (Math.abs(T.x - T.lane) < 0.1) T.leg = 1; } else if (T.leg === 1) { T.y += w; T.a = Math.sin(s.t * 1.6) * 0.45; if (T.y >= 200) { T.leg = 2; T.a += 0; } } else if (T.leg === 2) { if (turnTo(T, Math.PI, 2.6 * dt)) T.leg = 3; } else { T.y -= w * 1.3; T.a = Math.PI + Math.sin(s.t * 1.6) * 0.45; if (T.y <= TOP) { T.y = TOP; back(s); } }
  } else if (T.k === 'alert') { const [x, y] = SEATS[T.al]; let a = Math.atan2(x - T.x, y - T.y); while (a - T.a > Math.PI) a -= 2 * Math.PI; while (a - T.a < -Math.PI) a += 2 * Math.PI; if (turnTo(T, a, 190 * D * dt) && (T.wait -= dt) <= 0) { T.al = -1; if (T.y > TOP) { T.k = 'walk'; T.leg = 2; } else { T.k = 'watch'; T.t = Math.max(T.t, 1.5); T.side = T.x; } } }
}
function back(s) { const T = s.T; T.k = 'write'; T.t = Math.max(1.3, 2.7 - lvl(s) * 0.1) * (0.8 + s.r() * 0.4); T.a = 0; s.ev.push(['back']); }
function look(s) { s.T.k = 'alert'; s.T.wait = 0.8; }
/** 입력 = [x, y] 손가락이 이끄는 자리(없으면 제자리) */
export function step(s, to) {
  s.ev.length = 0; if (s.over) return s; const dt = 1 / HZ; s.n++; s.t = s.n * dt;
  if (s.stun > 0) { s.stun -= dt; if (s.stun <= 0) { [s.x, s.y] = SEATS[ME]; s.his = []; s.seat.forEach((q) => { q.p = 1; q.cool = 0; }); Object.assign(s.T, { x: 90, y: TOP, k: 'write', t: 2, a: 0, al: -1 }); if (s.to === ME) aim(s); s.ev.push(['again']); } return s; }
  if (to) { const x = clamp(to[0], BOX[0], BOX[2]), y = clamp(to[1], BOX[1], BOX[3]), d = dist(x, y, s.x, s.y), m = SPEED * dt; if (d > 0.01) { const k = Math.min(1, m / d); s.x += (x - s.x) * k; s.y += (y - s.y) * k; } }
  s.his.push([s.x, s.y]); if (s.his.length > 400) s.his.shift(); teacher(s, dt);
  const at = nest(s, s.x, s.y); s.at = at;
  s.seat.forEach((q, i) => { if (q.cool > 0) { q.cool = Math.max(0, q.cool - dt); if (!q.cool) q.p = 1; return; } if (i === at) { q.p -= dt / hold(s); if (q.p <= 0) { q.p = 0; q.cool = 2.6; s.ev.push(['burst', i]); const T = s.T; T.al = i; if (T.k === 'write') { T.k = 'turn'; T.t = 0.45; } else if (T.k !== 'turn') look(s); if (i === s.to) aim(s); } } else q.p = Math.min(1, q.p + dt * 0.5); });
  s.candy = s.candy.filter((c) => { c.t -= dt; if (dist(c.x, c.y, s.x, s.y) < 11) { s.tail.push(c.k); s.got++; s.ev.push(['candy', c.x, c.y, s.tail.length]); return false; } return c.t > 0; });
  if (s.candy.length < 4 && (s.sp -= dt) <= 0) { drop(s); s.sp = 0.55; }
  // 꼬리: 눈길에 0.1초 닿으면 그 자리부터 뒤가 모두 잘림
  let hit = -1; for (let i = 0; i < s.tail.length; i++) { const [x, y] = piece(s, i); if (seen(s, x, y) && nest(s, x, y) < 0) { hit = i; break; } }
  s.cut = hit >= 0 ? s.cut + dt : 0; if (s.cut > 0.1) { const n = s.tail.length - hit, p = piece(s, hit); s.tail.length = hit; s.cut = 0; s.ev.push(['cut', p[0], p[1], n]); }
  if (at === s.to) { const n = s.tail.length, w = worth(n); s.pt += w; s.done++; s.best = Math.max(s.best, n); s.tail = []; s.seat[at].p = 1; s.ev.push(['done', at, w, n]); aim(s); }
  if (at < 0 && seen(s, s.x, s.y)) { s.ex += dt; if (s.ex > 0.2) { s.life--; s.ex = 0; s.tail = []; s.stun = 1.3; s.ev.push(['caught']); if (!s.life) { s.over = true; s.ev.push(['over']); } } } else { if (s.ex > 0.07 && at >= 0) { s.pt++; s.ev.push(['near']); } s.ex = at >= 0 ? 0 : Math.max(0, s.ex - dt * 0.5); }
  return s;
}
