/**
 * T-216 서버 연동 순수 모듈 스모크(개발자용). `npm run smoke`에 포함.
 * 설정(기본 꺼짐)·원격 설정 허용 목록·진행 충돌 규칙·주문 복원을 헤드리스로 확인한다.
 */
import { cloudSettings } from '../src/cloud/settings';
import { applyRemotePatch, parseRemoteConfig } from '../src/cloud/remotePatch';
import { applyServerOrders, buildBody, decideSync, isFreshProgress, parseBody, progressScore, restoredProgress } from '../src/cloud/merge';
import { freshProgress } from '../src/meta/career';
import { freshInventory } from '../src/meta/inventory';
import { itemsConfig } from '../src/meta/config';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

// ── 설정: 테이블 없으면 전부 꺼짐, 주소 없으면 꺼짐
{
  const off = cloudSettings({}, undefined, null);
  check('테이블 없음 → 꺼짐', !off.on && Object.values(off.features).every((v) => !v));
  const noUrl = cloudSettings({ server: { enabled: true, features: { save: true } } }, undefined, null);
  check('주소 없으면 꺼짐', !noUrl.on && !noUrl.features.save);
  const on = cloudSettings({ server: { enabled: true, baseUrl: 'https://api.example/', features: { save: true, invites: true } } }, undefined, null);
  check('켜짐 + 기능별', on.on && on.features.save && on.features.invites && !on.features.inventory && on.baseUrl === 'https://api.example');
  const forced = cloudSettings({}, undefined, { cloud: 'save', cloudUrl: 'http://127.0.0.1:8787' });
  check('로컬 강제(?cloud=save)', forced.on && forced.features.save && !forced.features.invites);
  check('토스 환경은 강제 무시(override null)', !cloudSettings({}, 'https://x', null).on);
}

// ── 원격 설정 허용 목록
{
  const tables = { ads: { interstitial: { everyNDays: 2, on: true, label: 'a' } }, items: { list: [{ price: 5 }] } };
  const allow = [
    { path: 'ads.interstitial.everyNDays', kind: 'number' as const, min: 1, max: 5 },
    { path: 'ads.interstitial.on', kind: 'boolean' as const, offOnly: true },
    { path: 'items.list.0.price', kind: 'number' as const },
  ];
  const rc = parseRemoteConfig({ v: 1, version: 't', set: { 'ads.interstitial.everyNDays': 3, 'ads.interstitial.on': false, 'items.list.0.price': 7, 'ads.interstitial.label': 'b', 'ads.new.key': 1 } });
  check('원격 설정 파싱', rc !== null);
  const r = applyRemotePatch(tables, rc!, allow);
  const t = r.tables as typeof tables;
  check('허용 경로 적용', t.ads.interstitial.everyNDays === 3 && t.ads.interstitial.on === false && t.items.list[0]!.price === 7);
  check('허용 밖·새 키 거절', r.rejected.includes('ads.interstitial.label') && r.rejected.includes('ads.new.key'));
  check('원본 테이블 그대로', tables.ads.interstitial.everyNDays === 2 && tables.items.list[0]!.price === 5);
  const r2 = applyRemotePatch(tables, parseRemoteConfig({ v: 1, version: 't', set: { 'ads.interstitial.everyNDays': 9, 'ads.interstitial.on': true } })!, allow);
  check('범위 밖 숫자·켜기(offOnly) 거절', r2.applied.length === 0 && r2.rejected.length === 2);
  check('형식 틀린 설정 무시', parseRemoteConfig({ v: 2, set: {} }) === null);
}

// ── 진행 충돌 규칙
{
  const fresh = freshProgress();
  const p5 = { ...fresh, unlockedDay: 5, careerScore: 1200, bestStars: { '1': 3 } };
  const p3 = { ...fresh, unlockedDay: 3, careerScore: 99999, bestStars: { '1': 3 } };
  check('해금일이 우선', progressScore(p5) > progressScore(p3));
  check('새 기기 + 서버 진행 많음 → 즉시 복원', decideSync(fresh, progressScore(p5)) === 'restore_now');
  check('진행 중 기기 + 서버 진행 많음 → 다음 실행', decideSync(p3, progressScore(p5)) === 'stage');
  check('로컬 진행 많음 → 올리기', decideSync(p5, progressScore(p3)) === 'upload');
  check('서버 없음 + 새 기기 → 아무것도 안 함', decideSync(fresh, null) === 'none' && isFreshProgress(fresh));
  const restored = restoredProgress({ ...p5, soundOn: true, controlHand: 'left' }, { ...fresh, soundOn: false, controlHand: 'right' });
  check('복원 시 소리·손잡이는 기기 설정 유지', restored.unlockedDay === 5 && restored.soundOn === false && restored.controlHand === 'right');
  const body = buildBody(p5, freshInventory('2026-12-08'), ['t1'], 1);
  const back = parseBody(JSON.parse(JSON.stringify(body)), '2026-12-08');
  check('저장본 왕복', !!back && back.progress.unlockedDay === 5 && back.titles[0] === 't1' && !!back.inventory);
  check('저장본에 회사 이름 없음', !JSON.stringify(body).includes('companyName'));
}

// ── 주문 복원
{
  const cfg = itemsConfig({ items: { iap: { products: [] } } });
  const grants = (sku: string) => (sku === 'cloak3' ? { cloak: 3 } : null);
  const inv0 = freshInventory('2026-12-08');
  const orders = [
    { orderId: 'o1', sku: 'cloak3', status: 'COMPLETED', claimedAt: 100 },
    { orderId: 'o2', sku: 'cloak3', status: 'COMPLETED', claimedAt: 50 },
  ];
  const a = applyServerOrders(inv0, cfg, orders, 60, grants);
  check('기준 시각 뒤 주문만 지급', a.granted === 1 && a.inv.items.cloak === Math.min(3, cfg.inventoryMaxPerType));
  const b = applyServerOrders(a.inv, cfg, orders, 60, grants);
  check('같은 주문 두 번 지급 안 함', b.granted === 0 && b.inv.items.cloak === a.inv.items.cloak);
  const c = applyServerOrders(a.inv, cfg, [{ orderId: 'o1', sku: 'cloak3', status: 'REFUNDED', claimedAt: 100 }], 0, grants);
  check('환불 주문 회수', c.inv.items.cloak === 0);
}

console.log(failures === 0 ? '\n[smoke-cloud] 전부 통과' : `\n[smoke-cloud] 실패 ${failures}건`);
if (failures) process.exit(1);
