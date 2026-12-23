/**
 * T-175 출근 준비(features-v4 §4-7): 회사 헤더 · 일차/진행 · 오늘 정보(기존) · 오늘의 아이템(장착 슬롯 3, 광고로 받기) · 동료 부르기 · [상점] · [출근!].
 * - 장착은 판 밖에서만(D-023). 소모는 [출근!]을 누를 때(망토는 판 중에 켤 때). 하루 한도 없음(D-144), 판당 종류별 1개
 * - 아이템 광고는 이 화면에서만, 종류별 하루 N회(D-141), 보상 수령 때만 지급, 고정 보상(고른 종류 1개)
 * - 동료: 받은 동료를 고르고 효과(대신 해 주기/팀장 붙잡기)를 직접 고름(확률 0). 하루 perRealDayMax판, 대표님 날 불가
 */
import Phaser from 'phaser';
import { AdFlow } from '../ads/adFlow';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings, loadDayContent } from '../content';
import { ensureDaily, newsLines } from '../live';
import type { PlayerVariant } from '../content/gender';
import { ITEM_IDS, parseItemsArg, type ItemId } from '../core/day/items';
import { stageProgress } from '../meta/career';
import { adGrantLeft, applyStarterGift, canEquip, consumeOnStart, itemsUnlocked, onAdGrant, rememberedLoadout, type InventoryV1 } from '../meta/inventory';
import { helperNickKey, type HelperCode } from '../meta/invite';
import type { HelperEffect } from '../meta/config';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { loadHelpers, loadInventory, loadProgress, saveInventory } from '../state/progress';
import { chalFor, rumorDay } from '../content/funX';
import { getDataTables } from '../data/loader';
import { companyNameNow, refreshCompanyName, v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { ART, Toast, addArt, frameOf } from '../ui/v4ui';
import type { GameSceneData } from './GameScene';
import { SceneKey } from './keys';
import { scenarioDisplay } from './scenarioUi';
import type { CrackdownSceneData } from './CrackdownScene';
import type { ShopSceneData } from './ShopScene';
import { debugParam } from '../config/debugQuery';

const SLOT_W = 52, SLOT_H = 56;

export function createPrepV4(scene: Phaser.Scene, day: number, variant: PlayerVariant | null): void {
  const str = getStrings();
  const V = v4();
  const f = V.flags;
  const c = loadDayContent(day, variant);
  const ink = color('outline');
  const cx = LOGICAL_WIDTH / 2;
  const plat = getPlatform();
  const flow = new AdFlow(plat);
  scene.cameras.main.setBackgroundColor(color('wall'));
  scene.add.rectangle(4, 4, LOGICAL_WIDTH - 8, LOGICAL_HEIGHT - 8, 0xffffff, 0.96).setOrigin(0, 0).setStrokeStyle(1, color('dark'));
  const toast = new Toast(scene, LOGICAL_HEIGHT - 44, 60);
  const buttons: { b: UiButton; act: () => void }[] = [];
  let busy = false;
  let skipCeo = false;
  let seenHints: string[] = [];

  const header = addPixelText(scene, 0, 0, f.company ? str.t('prep.header_company', { company: companyNameNow() }) : str.t('prep.title'), { role: 'body', color: ink });
  placeText(header, cx, 14, 0.5, 0.5);
  void refreshCompanyName().then((n) => { if (f.company && scene.scene.isActive()) { setPixelText(header, str.t('prep.header_company', { company: n })); placeText(header, cx, 14, 0.5, 0.5); } });
  const sp = stageProgress(V.stages, day);
  const today = str.t('prep.today', { n: c.day, weekday: str.t(`day.weekday.${c.weekday}`) });
  const progress = f.stages ? (sp.endless ? str.t('stage.endless_label') : str.t('stage.progress_prep', { total: sp.total, n: sp.n })) : '';
  placeText(addPixelText(scene, 0, 0, [today, progress].filter(Boolean).join(' · '), { role: 'label', color: color('dark') }), cx, 29, 0.5, 0.5);
  let y = 38;
  const line = (text: string, col = ink, wrap = LOGICAL_WIDTH - 24) => {
    const t = addPixelText(scene, 0, 0, text, { role: 'label', color: col, lineSpacing: 2 }); setWrap(t, wrap); placeText(t, 12, y, 0, 0);
    y = Math.round(t.getBounds().bottom) + 4; return t;
  };
  // T-312 직책자 시나리오: 오늘 모드 표시. 마감 챙기는 날은 미션·대표님 줄 대신 부제, 아이템·동료 잠금
  const smode = scenarioDisplay.mode(day);
  const crack = smode === 'crackdown';
  const modeLine = scenarioDisplay.modeLine(str, day);
  if (modeLine) line(modeLine, color('point'));
  line(str.variants(c.titleKey) > 1 ? str.t(c.titleKey, undefined, c.day) : str.t(c.titleKey));
  if (crack) { const sub = scenarioDisplay.modeSub(str, day); if (sub) line(sub, color('dark')); }
  // T-353: 필수 0(pacing 1일차)이면 '칼퇴하려면 0개' 대신 '커피는 덤' 안내
  else if (c.missionsRequired === 0 && str.has('pace.tut.coffee_optional')) { line(str.t('pace.tut.coffee_optional'), color('dark')); line(str.t('prep.quota', { n: Math.round(c.work.quota * 100) }), color('dark')); }
  else line(`${str.t('prep.missions', { n: c.missions.length, total: c.missionsRequired })} · ${str.t('prep.quota', { n: Math.round(c.work.quota * 100) })}`, color('dark'));
  const ceoLine = crack ? line('', color('dark')) : line(str.t(c.ceoVisit ? 'prep.ceo_forecast' : 'prep.ceo_none'), c.ceoVisit ? color('point') : color('dark'));
  if (!crack && c.facility?.mineHintKey && c.missions.some((m) => m.facilityMission) && str.has(c.facility.mineHintKey)) line(str.t(c.facility.mineHintKey), color('dark'));
  // T-418 P4 오늘의 도전(출근부 열린 뒤, 1·2일차 첫 판은 숨김)·P2 오늘의 소문(일차 고정, 결과 무관)
  const T = getDataTables(), ch = chalFor(T, day, smode, crack ? { missions: [] } : c), ru = rumorDay(T, day);
  const chLine = ch ? line(str.t('chal.detail', { text: str.t(ch.key) }), color('dark')) : null;
  if (ru) line(`${str.t('rumor.label')}: ${str.t(ru.key)}`, color('dark'));
  // T-271 오늘의 사무실 소식 1~2줄(6일차 이상·대표님 날 아님일 때만 = 변형이 실제로 적용되는 판). 꺼짐·서버 실패면 줄 없음(지금 화면 그대로)
  {
    const n = c.ceoVisit || crack ? null : newsLines(str, day);
    if (n) {
      // 이름 줄은 항상, 설명 줄은 아래 칸(아이템·동료·출근 버튼)을 밀어내지 않을 때만(좁은 화면 겹침 방지)
      const nm = line(n.head ? `${n.head} · ${n.names}` : n.names, color('point'));
      if (nm.getBounds().height > 14) { setPixelText(nm, n.names); y = Math.round(nm.getBounds().bottom) + 4; }
      const below = (f.items ? 12 + SLOT_H + 3 + 32 : 0) + (f.helper ? 12 + 34 : 0);
      if (n.detail) {
        const y0 = y;
        const d = line(n.detail, color('dark'));
        if (Math.max(y + 2, 100) + below > LOGICAL_HEIGHT - 34 - 2) { d.destroy(); y = y0; }
      }
    } else void ensureDaily();
  }
  // CEO 순시 패스(기존 D-027 그대로)
  if (c.prep?.ceoPassAvailable && !crack) {
    const py = y; y += 30;
    void flow.canOffer('ceo_pass').then((ok) => {
      if (!ok || !scene.scene.isActive()) return;
      const p = flow.placement('ceo_pass');
      const pass = new UiButton(scene, 12, py, LOGICAL_WIDTH - 24, 24, str.t(p?.labelKey ?? 'ad.ceo_pass'), { depth: 10, style: 'normal', role: 'label' });
      buttons.push({ b: pass, act: () => {
        busy = true; pass.setEnabled(false);
        void flow.showRewarded('ceo_pass').then((r) => {
          busy = false;
          if (!scene.scene.isActive()) return;
          if (r === 'rewarded') { skipCeo = true; pass.setVisible(false); setPixelText(ceoLine, str.t('prep.ceo_none')); }
          else { if (r === 'unavailable') pass.setVisible(false); else pass.setEnabled(p?.onNotEarned === 'keep_visit_button_reenabled'); const k = r === 'not_completed' ? p?.notCompletedKey : p?.unavailableKey; if (k && str.has(k)) toast.show(str.t(k)); }
        });
      } });
    });
  }
  y = Math.max(y + 2, 100);
  // 아래 칸이 들어갈 자리 계산(좁으면 랭킹 고지는 생략 — 타이틀·이어하기 화면에 같은 고지가 있음)
  const goY0 = LOGICAL_HEIGHT - 34;
  const need = (f.items ? 12 + SLOT_H + 3 + 32 : 0) + (f.helper ? 12 + 34 : 0);
  const showLbNote = f.leaderboard && plat.leaderboard.isSupported() && y + need + 26 <= goY0 - 2; // T-335: 랭킹 못 쓰면 고지도 생략

  // ── 아이템 ──
  let inv: InventoryV1 | null = null;
  let equipped: ItemId[] = [];
  let selected: ItemId | null = null;
  const devItems = plat.name === 'mock' ? debugParam('items') : null;
  const itemsOn = f.items && itemsUnlocked(V.items, day) && !crack;
  const slotObjs: Phaser.GameObjects.GameObject[] = [];
  const g = scene.add.graphics().setDepth(5);
  let desc: UIText | null = null;
  let adBtn: UiButton | null = null;
  let adFor: ItemId | null = null;
  let slotY = 0;
  if (f.items) {
    const head = addPixelText(scene, 0, 0, str.t('item.section_title'), { role: 'label', color: ink });
    placeText(head, 12, y, 0, 0);
    if (showLbNote) {
      const n = addPixelText(scene, 0, 0, str.t(V.leaderboard.noticeKey), { role: 'label', color: color('dark') });
      setWrap(n, LOGICAL_WIDTH - 24); placeText(n, 12, y + 12, 0, 0);
      y += Math.round(n.getBounds().height) + 4;
    }
    y += 14;
    if (!itemsOn) { line(str.t(crack && str.has('crack.locked') ? 'crack.locked' : 'item.locked_tutorial'), color('dark')); }
    else {
      slotY = y;
      y += SLOT_H + 3;
      // 설명 자리 = 광고 받기 자리(재고 0인 슬롯을 고르면 설명 대신 버튼)
      desc = addPixelText(scene, 0, 0, '', { role: 'label', color: color('dark'), lineSpacing: 2 });
      setWrap(desc, LOGICAL_WIDTH - 24); placeText(desc, 12, y, 0, 0);
      adBtn = new UiButton(scene, 12, y, LOGICAL_WIDTH - 24, 30, '', { depth: 10, style: 'normal', role: 'label' }).setVisible(false);
      adBtn.setEnabled(false);
      buttons.push({ b: adBtn, act: () => { if (adFor) watchItemAd(adFor); } });
      y += 32;
    }
  }

  const drawSlots = () => {
    for (const o of slotObjs) o.destroy();
    slotObjs.length = 0;
    g.clear();
    if (!inv || !itemsOn) return;
    ITEM_IDS.forEach((id, i) => {
      const x = 12 + i * (SLOT_W + 6), sy = slotY;
      const on = equipped.includes(id);
      const stock = inv!.items[id];
      const usable = canEquip(inv!, V.items, day, id, equipped.filter((e) => e !== id));
      const fr = frameOf(scene, on ? ART.slotOn : usable ? ART.slot : ART.slotOff);
      if (fr) slotObjs.push(scene.add.image(x + SLOT_W / 2, sy + SLOT_H / 2, ATLAS_KEY, fr).setDepth(4));
      else { g.fillStyle(0xffffff, 1).fillRect(x, sy, SLOT_W, SLOT_H); g.lineStyle(on ? 2 : 1, on ? color('cool') : color('mid'), 1).strokeRect(x + 0.5, sy + 0.5, SLOT_W - 1, SLOT_H - 1); }
      if (selected === id) g.lineStyle(1, color('outline'), 1).strokeRect(x - 1.5, sy - 1.5, SLOT_W + 3, SLOT_H + 3);
      // 아트 §19: 아이콘 32 (10, 4), 'x3' y 42, 체크 (42, 2)
      const ic = addArt(scene, x + 26, sy + 20, ART.itemIcon(id, true), 6);
      if (ic) { ic.setAlpha(usable || on ? 1 : 0.4); slotObjs.push(ic); }
      else { const t = addPixelText(scene, 0, 0, str.t(V.items.items.find((d) => d.id === id)!.nameKey), { role: 'label', color: ink, align: 'center' }).setDepth(6); setWrap(t, SLOT_W - 4); placeText(t, x + 26, sy + 20, 0.5, 0.5); slotObjs.push(t); }
      const st = addPixelText(scene, 0, 0, str.t('item.stock', { n: stock }), { role: 'num', color: ink }).setDepth(6);
      placeText(st, x + 26, sy + 46, 0.5, 0.5); slotObjs.push(st);
      if (on) { const ck = addArt(scene, x + 46, sy + 6, ART.check, 7); if (ck) slotObjs.push(ck); else { g.fillStyle(color('green'), 1).fillCircle(x + 46, sy + 6, 4); } }
    });
    const sel = selected ? V.items.items.find((d) => d.id === selected) : null;
    if (desc) { setPixelText(desc, sel ? `${str.t(sel.nameKey)} · ${str.t(sel.descKey)}` : str.t('item.per_game_note')); placeText(desc, 12, slotY + SLOT_H + 3, 0, 0); }
    void refreshAdButton();
  };

  const refreshAdButton = async () => {
    if (!adBtn || !inv) return;
    const id = selected;
    adFor = null;
    adBtn.setVisible(false);
    desc?.setVisible(true);
    if (!id || inv.items[id] > 0 || inv.items[id] >= V.items.inventoryMaxPerType) return;
    const left = adGrantLeft(inv, V.items, id);
    if (left <= 0 || !(await flow.canOffer('item_grant'))) return;
    if (!scene.scene.isActive() || selected !== id) return;
    const name = str.t(V.items.items.find((d) => d.id === id)!.nameKey);
    adBtn.setText(str.t('ad.item_grant', { item: name, left, max: V.items.adGrantPerDay })).setVisible(true).setEnabled(true);
    desc?.setVisible(false);
    adFor = id;
  };

  const watchItemAd = (id: ItemId) => {
    if (!adBtn) return;
    busy = true; adBtn.setEnabled(false);
    const pl = flow.placement('item_grant');
    void flow.showRewarded('item_grant').then(async (r) => {
      busy = false;
      if (!scene.scene.isActive()) return;
      if (r === 'rewarded') {
        const cur = await loadInventory(plat.storage);
        const g2 = onAdGrant(cur, V.items, id, 'item_grant');
        await saveInventory(plat.storage, g2.inv);
        inv = g2.inv;
        rewardedHere = true;
        toast.show(str.t(g2.granted > 0 ? 'item.granted_toast' : 'item.stock_full', { item: str.t(V.items.items.find((d) => d.id === id)!.nameKey) }));
      } else {
        const k = r === 'not_completed' ? (pl?.notCompletedKey ?? 'ad.item_grant_not_completed') : (pl?.unavailableKey ?? 'ad.continue_unavailable');
        if (str.has(k)) toast.show(str.t(k));
      }
      drawSlots();
    });
  };
  let rewardedHere = false;

  // ── 동료 ──
  let helpers: HelperCode[] = [];
  let helperIdx = -1; // -1 = 안 부름
  let effect: HelperEffect = 'do_mission';
  let whoBtn: UiButton | null = null, fxBtn: UiButton | null = null;
  let helperBlockKey: string | null = null;
  // 동료 줄은 [출근!] 바로 위에 고정(라벨 12 + 버튼 32)
  const helperY = Math.max(y + 2, goY0 - 4 - 32 - 13);
  if (f.helper) {
    placeText(addPixelText(scene, 0, 0, str.t('helper.section_title'), { role: 'label', color: ink }), 12, helperY, 0, 0);
    y = helperY + 13;
  }
  const helperLabel = () => helperIdx < 0 ? `${str.t('helper.prep_toggle')}: -` : str.t('helper.display', { helper: str.t(helperNickKey(V.helper, helpers[helperIdx]!)) });
  const drawHelper = () => {
    if (!f.helper) return;
    if (helperBlockKey) return;
    whoBtn?.setText(helperLabel());
    fxBtn?.setText(str.t(effect === 'do_mission' ? 'helper.effect_mission' : 'helper.effect_distract')).setEnabled(helperIdx >= 0);
  };

  // ── 상점·출근 ──
  const iapOn = (f.iapItems || f.iapRemoveAds) && plat.iap.isSupported();
  const goY = goY0;
  const go = new UiButton(scene, iapOn ? 66 : 12, goY, iapOn ? LOGICAL_WIDTH - 78 : LOGICAL_WIDTH - 24, 26, str.t('prep.go'), { depth: 10, style: 'primary' });
  if (iapOn) {
    const shop = new UiButton(scene, 12, goY, 50, 26, str.t('shop.title'), { depth: 10, style: 'normal', role: 'label' });
    buttons.push({ b: shop, act: () => scene.scene.start(SceneKey.Shop, { back: { day, playerVariant: variant } } satisfies ShopSceneData) });
  }
  buttons.push({ b: go, act: () => { void startDay(); } });

  const startDay = async () => {
    busy = true;
    go.setEnabled(false);
    // T-312 마감 챙기는 날: 아이템 소모·동료 없이 단속 판으로
    if (crack) { scene.scene.start(SceneKey.Crackdown, { day, playerVariant: variant } satisfies CrackdownSceneData); return; }
    let ids: ItemId[] = [];
    let cloakAt: number | undefined;
    if (devItems) { const p = parseItemsArg(devItems); ids = p.ids; cloakAt = p.cloakAtSec; } // 로컬 QA: 재고 소모 없음
    else if (itemsOn && inv) {
      const cur = await loadInventory(plat.storage);
      const r = consumeOnStart(cur, V.items, day, equipped);
      // 소모는 인트로 시작 전에 저장(features-v4 §11)
      await saveInventory(plat.storage, { ...r.inv, helperUsedToday: r.inv.helperUsedToday + (helperIdx >= 0 ? 1 : 0) });
      ids = r.active;
    } else if (helperIdx >= 0) {
      const cur = await loadInventory(plat.storage);
      await saveInventory(plat.storage, { ...cur, helperUsedToday: cur.helperUsedToday + 1 });
    }
    const data: GameSceneData = {
      day, skipCeo, seenHints, playerVariant: variant, rewardedBefore: rewardedHere,
      ...(ids.length > 0 ? { items: ids } : {}), ...(cloakAt !== undefined ? { cloakAutoAtSec: cloakAt } : {}),
      ...(helperIdx >= 0 ? { helper: { code: helpers[helperIdx]!, effect } } : {}),
    };
    scene.scene.start(SceneKey.Game, data);
  };

  void Promise.all([loadProgress(plat.storage), loadInventory(plat.storage), f.helper ? loadHelpers(plat.storage, V.helper.invite.storageKey) : Promise.resolve(null)]).then(async ([p, inv0, hs]) => {
    if (!scene.scene.isActive()) return;
    seenHints = p.seenHints;
    if (day <= V.stages.selectUnlockAfterDay && p.unlockedDay <= V.stages.selectUnlockAfterDay) chLine?.setVisible(false);
    let cur = inv0;
    if (f.items) {
      // 6일차(사원 첫날) 첫 출근 준비: 종류별 1개 한 번(성적 무관 고정, Q12)
      const sg = applyStarterGift(cur, V.items, day);
      if (sg.given) { cur = sg.inv; await saveInventory(plat.storage, cur); toast.show(str.t('item.starter_gift'), 3); }
    }
    inv = cur;
    equipped = itemsOn ? rememberedLoadout(cur, V.items, day) : [];
    drawSlots();
    if (f.helper) {
      helpers = hs?.received ?? [];
      helperBlockKey = crack ? 'crack.locked' : day < V.helper.unlockDay ? 'helper.locked_tutorial'
        : V.helper.blockedOnCeoDay && c.ceoVisit ? 'helper.ceo_day'
          : helpers.length === 0 ? 'helper.empty_hint'
            : cur.helperUsedToday >= V.helper.perRealDayMax ? 'helper.daily_done' : null;
      if (helperBlockKey) {
        const t = addPixelText(scene, 0, 0, str.t(helperBlockKey), { role: 'label', color: color('dark') });
        setWrap(t, LOGICAL_WIDTH - 24); placeText(t, 12, y, 0, 0);
      } else {
        whoBtn = new UiButton(scene, 12, y, 58, 32, helperLabel(), { depth: 10, style: 'normal', role: 'label' });
        fxBtn = new UiButton(scene, 74, y, LOGICAL_WIDTH - 86, 32, '', { depth: 10, style: 'normal', role: 'label' });
        buttons.push({ b: whoBtn, act: () => { helperIdx = helperIdx + 1 >= helpers.length ? -1 : helperIdx + 1; drawHelper(); } });
        buttons.push({ b: fxBtn, act: () => { effect = effect === 'do_mission' ? 'distract_lead' : 'do_mission'; drawHelper(); } });
        drawHelper();
      }
    }
  });

  scene.input.on(Phaser.Input.Events.POINTER_UP, (ptr: Phaser.Input.Pointer) => {
    if (busy) return;
    const hit = buttons.find((x) => x.b.contains(ptr.x, ptr.y));
    if (hit) { hit.act(); return; }
    if (!itemsOn || !inv) return;
    const i = Math.floor((ptr.x - 12) / (SLOT_W + 6));
    const id = ITEM_IDS[i];
    if (!id || ptr.y < slotY || ptr.y >= slotY + SLOT_H || ptr.x - 12 - i * (SLOT_W + 6) >= SLOT_W) return;
    selected = id;
    if (equipped.includes(id)) equipped = equipped.filter((e) => e !== id);
    else if (canEquip(inv, V.items, day, id, equipped)) equipped = [...equipped, id];
    drawSlots();
  });
}
