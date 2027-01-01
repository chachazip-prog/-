/** T-470 광고가 안 나오는 기간·나오기 시작할 때·끊길 때의 버튼 표시(브라우저 없음). 실행: bash tests/run-t470.sh */
import { AdFlow } from '../src/ads/adFlow';
import { replaceTables } from '../src/data/loader';
import { readFileSync } from 'node:fs';
const ads = JSON.parse(readFileSync('data/ads.json', 'utf8'));
try { replaceTables({ ads } as never); } catch (e) { console.log('표 넣기 실패', e); }
const mk = (ids: string[], fill: () => 'ok' | 'fail' | 'hang', m = new Map<string, string>()) => {
  const L = new Set<string>(); let n = 0;
  return { m, n: () => n, p: { storage: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } },
    ads: { needsProof: true, isSupported: (k?: string) => (k ? ids.includes(k) : ids.length > 0), isLoaded: (k: string) => L.has(k),
      preload: (k: string) => { n++; const f = fill(); return f === 'hang' ? new Promise<boolean>(() => {}) : new Promise<boolean>((r) => setTimeout(() => { if (f === 'ok') L.add(k); r(f === 'ok'); }, 20)); },
      show: async (k: string) => { L.delete(k); return { status: 'rewarded', unitType: '', unitAmount: 1 }; } } } as never };
};
const reset = () => { const A = AdFlow as never as Record<string, unknown>; A['proof'] = null; A['loading'] = {}; A['retry'] = { rewarded: { fails: 0, nextAt: 0 }, interstitial: { fails: 0, nextAt: 0 } }; };
const w = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ok = (t: string, c: boolean) => { console.log(c ? 'PASS' : 'FAIL', t); if (!c) process.exitCode = 1; };
(async () => {
  let a = mk([], () => 'ok'); let f = new AdFlow(a.p); ok('ID 없음: 버튼 없음·불러오기 0', !(await f.canOffer('continue')) && a.n() === 0);
  reset(); a = mk(['rewarded'], () => 'fail'); f = new AdFlow(a.p); f.warmUp(); const r1 = await f.canOffer('continue'); await w(60); const r2 = await f.canOffer('continue');
  ok('광고 없음 기간: 버튼 안 보임, 불러오기 1회만', !r1 && !r2 && a.n() === 1);
  reset(); a = mk(['rewarded'], () => 'ok'); f = new AdFlow(a.p); f.warmUp(); const r3 = await f.canOffer('continue'); await w(60); const r4 = await f.canOffer('continue');
  ok('광고가 나오기 시작: 불러온 뒤 버튼 보임', !r3 && r4 && a.n() === 1 && a.m.get('ad.rewardedProof') === '1');
  ok('보상 받기', (await f.showRewarded('continue')) === 'rewarded' && a.n() === 1);
  reset(); const b = mk(['rewarded'], () => 'ok', new Map([['ad.rewardedProof', '1']])); f = new AdFlow(b.p); ok('다음 실행: 바로 보임, 누르기 전 불러오기 0', (await f.canOffer('salary_double')) && b.n() === 0);
  reset(); const c = mk(['rewarded'], () => 'fail', new Map([['ad.rewardedProof', '1']])); f = new AdFlow(c.p); const q = await f.showRewarded('salary_double'); ok('나오던 광고가 끊김: 안내 뒤 버튼 숨김', q === 'unavailable' && !(await f.canOffer('salary_double')) && !c.m.has('ad.rewardedProof'));
  // D-305 광고가 안 나오는 동안 무료 이어하기 하루 1번, 광고 이어하기와 한도 공유
  reset(); const g = mk(['rewarded'], () => 'fail'); f = new AdFlow(g.p); const g1 = (await f.freeBecauseNoAds()) && (await f.canFreeContinue()); await f.recordFreeContinue(); ok('광고 없음: 무료 이어하기 하루 1번만', g1 && (await f.freeBecauseNoAds()) && !(await f.canFreeContinue()));
  reset(); const g2 = mk(['rewarded'], () => 'ok', g.m); f = new AdFlow(g2.p); await f.freeBecauseNoAds(); await w(60); ok('같은 날 광고가 나오기 시작: 이어하기 추가로 못 받음', !(await f.freeBecauseNoAds()) && !(await f.canOffer('continue')) && (await f.canOffer('salary_double')));
  reset(); const g3 = mk([], () => 'ok'); f = new AdFlow(g3.p); ok('광고 미지원 기기도 무료', await f.freeBecauseNoAds());
  reset(); const g4 = mk(['rewarded'], () => 'ok', new Map([['ad.rewardedProof', '1']])); f = new AdFlow(g4.p); ok('광고가 나오는 기기: 무료 아님, 광고 이어하기', !(await f.freeBecauseNoAds()) && (await f.canOffer('continue')));
  reset(); const old = Date.now() - 9 * 86400000; const d = new Date(old).toISOString().slice(0, 10);
  const h = mk(['interstitial'], () => 'hang'); f = new AdFlow(h.p); AdFlow.sessionPlaySec = 9999; await (await import('../src/state/progress')).saveAdCounters((h.p as never as { storage: never }).storage, { ...(await (await import('../src/state/progress')).loadAdCounters((h.p as never as { storage: never }).storage, old)), installDate: d, playSecSinceLastInterstitial: 9999, playSecToday: 9999, countersDate: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), gamesSinceLastInterstitial: 9 } as never);
  const t = Date.now(); await f.afterGame(false, async () => {}, false, 200, true); const el = Date.now() - t; ok(`전면광고 응답 없음: ${el}ms 안에 넘어감(불러오기 ${h.n()})`, h.n() === 1 && el < 2000);
})();
