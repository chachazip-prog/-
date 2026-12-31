/// <reference types="node" />
/**
 * T-267 광고 로드 실패 연속 시 보상 버튼 숨김·보상 0 (헤드리스). 실제 AdFlow를 가짜 Platform(preload 항상 실패)에 물려 검증.
 * 번들: node tests/sim/build-t267-ads.mjs (loader.ts의 import.meta.glob만 플러그인으로 대체, 제품 코드 불변)
 */
import { AdFlow } from '../../src/ads/adFlow';
import { loadAdCounters } from '../../src/state/progress';

const mem = new Map<string, string>();
const storage = { async getItem(k: string) { return mem.get(k) ?? null; }, async setItem(k: string, v: string) { mem.set(k, v); }, async removeItem(k: string) { mem.delete(k); } };
let preloads = 0, shows = 0, mode: 'fail' | 'ok' = 'fail';
const loaded = new Set<string>();
const ads = {
  isSupported: () => true,
  async preload(k: string) { preloads++; if (mode === 'fail') return false; loaded.add(k); return true; },
  isLoaded: (k: string) => loaded.has(k),
  async show(k: string) { shows++; loaded.delete(k); return k === 'rewarded' ? { status: 'rewarded', unitType: 'x', unitAmount: 1 } : { status: 'shown' }; },
};
const plat: any = { name: 'mock', storage, ads };
const res: Record<string, unknown> = {};
let fails = 0;
const flow = new AdFlow(plat);
const pid = Object.keys((flow as any).rewarded.placements);
res['placements'] = pid;
const p = pid.includes('continue') ? 'continue' : pid[0]!;
const out: string[] = [];
const ck = (n: string, ok: boolean, d = '') => { out.push(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); if (!ok) fails++; };
ck('처음엔 버튼 제안 가능', await flow.canOffer(p));
const r1 = await flow.showRewarded(p);
ck('로드 실패 1회째 → unavailable', r1 === 'unavailable', r1);
ck('실패 직후 버튼 숨김(canOffer false)', !(await flow.canOffer(p)));
const pl = preloads;
const r2 = await flow.showRewarded(p); const r3 = await flow.showRewarded(p);
ck('간격 중 연속 호출 → unavailable, 재로드 시도 없음', r2 === 'unavailable' && r3 === 'unavailable' && preloads === pl, `preload ${preloads} (실패 후 ${pl})`);
ck('노출 0회·보상 카운터 0', shows === 0 && (await loadAdCounters(storage as any, Date.now())).rewardedShownToday === 0, `shows ${shows}`);
// 연속 실패 간격 증가(시간 앞당기기)
const realNow = Date.now; let off = 0; Date.now = () => realNow() + off;
const gaps: number[] = [];
for (let i = 0; i < 6; i++) { const s0 = AdFlow.retry.rewarded.nextAt; off = Math.max(off, s0 - realNow() + 1); await flow.showRewarded(p); const s = AdFlow.retry.rewarded; gaps.push(Math.round((s.nextAt - Date.now()) / 1000)); }
ck('연속 실패 간격 30·60·120·240·300·300초 (2배, 상한 300)', JSON.stringify(gaps.slice(-5)) === JSON.stringify([60, 120, 240, 300, 300]) || JSON.stringify(gaps) === JSON.stringify([60, 120, 240, 300, 300, 300]), JSON.stringify(gaps) + ' fails=' + AdFlow.retry.rewarded.fails);
ck('연속 실패 내내 보상 0·노출 0', shows === 0 && (await loadAdCounters(storage as any, Date.now())).rewardedShownToday === 0);
// 복구: 간격이 지나고 로드 성공하면 버튼 복귀
mode = 'ok'; off += 400_000;
ck('간격 경과 후 버튼 복귀', await flow.canOffer(p));
const r4 = await flow.showRewarded(p);
ck('복구 후 정상 보상 1회(사용자 버튼 뒤에만 노출)', r4 === 'rewarded' && shows === 1, r4);
ck('성공하면 실패 카운터 초기화', AdFlow.retry.rewarded.fails === 0);
// 전면광고 로드 실패 경로는 이 설정에서 install_day 면제로 건너뛰어 검증 못 함(미실행)
console.log(out.join('\n')); console.log(fails === 0 ? 'ALL PASS' : `FAIL ${fails}`);
process.exit(fails ? 1 : 0);
