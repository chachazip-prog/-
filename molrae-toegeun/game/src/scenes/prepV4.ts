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
import { getDataTables } from '../data/loader';
import { companyNameNow, refreshCompanyName, v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap, textBox, type UIText } from '../ui/pixelText';
import { PREP, helperBodyFits, planPrep, prepRows } from './prepLayout';
import { createPrepCraft, prepCraftOn } from './prepCraft';
import { ART, Toast, addArt, frameOf } from '../ui/v4ui';
import type { GameSceneData } from './GameScene';
import { SceneKey } from './keys';
import { scenarioDisplay } from './scenarioUi';
import type { CrackdownSceneData } from './CrackdownScene';
import type { ShopSceneData } from './ShopScene';
import { debugParam } from '../config/debugQuery';

const SLOT_W = 52, SLOT_H = PREP.slotH;
const SLOT_X = 10, SLOT_PITCH = 54; // BUG-109: 3칸이 판 안(10~170)에 들어감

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

  // T-429 조합 탭이 있는 날은 머리 두 줄을 줄이고 올려 탭 자리를 만듦
  const craftTab = prepCraftOn(c.craft), headY = craftTab ? 12 : 14;
  const header = addPixelText(scene, 0, 0, f.company ? str.t('prep.header_company', { company: companyNameNow() }) : str.t('prep.title'), { role: craftTab ? 'label' : 'body', color: ink });
  placeText(header, cx, headY, 0.5, 0.5);
  void refreshCompanyName().then((n) => { if (f.company && scene.scene.isActive()) { setPixelText(header, str.t('prep.header_company', { company: n })); placeText(header, cx, headY, 0.5, 0.5); } });
  const sp = stageProgress(V.stages, day);
  const today = str.t('prep.today', { n: c.day, weekday: str.t(`day.weekday.${c.weekday}`) });
  const progress = f.stages ? (sp.endless ? str.t('stage.endless_label') : str.t('stage.progress_prep', { total: sp.total, n: sp.n })) : '';
  placeText(addPixelText(scene, 0, 0, [today, progress].filter(Boolean).join(' · '), { role: 'label', color: color('dark') }), cx, craftTab ? 22 : 29, 0.5, 0.5);
  // T-420(BUG-096) 세로 배치는 순수 함수(prepLayout.ts)로 계산: 정보 줄이 넘치면 동료 설명 줄·제목·덜 중요한 줄 순으로 뺌(smoke-prep이 1~64일 검사)
  const W24 = LOGICAL_WIDTH - 24;
  const meas = addPixelText(scene, -1000, -1000, '', { role: 'label', color: ink, lineSpacing: 2 }).setVisible(false);
  setWrap(meas, W24);
  const h = (text: string) => { setPixelText(meas, text); return Math.round(textBox(meas).h); };
  const h0 = (text: string) => { const t = addPixelText(scene, -1000, -1000, text, { role: 'label', color: ink }); setWrap(t, W24); const v = Math.round(textBox(t).h); t.destroy(); return v; };
  const smode = scenarioDisplay.mode(day);
  const crack = smode === 'crackdown';
  const T = getDataTables();
  const n = c.ceoVisit || crack ? null : newsLines(str, day);
  if (!n) void ensureDaily();
  const rows = prepRows(T, str, day, c, n);
  const hc = V.helper;
  const helperBtnDay = f.helper && !crack && day >= hc.unlockDay && !(hc.blockedOnCeoDay && c.ceoVisit);
  const plan = planPrep({
    H: LOGICAL_HEIGHT, rows, h, ceoPass: !!c.prep?.ceoPassAvailable && !crack,
    items: f.items, itemsOn: f.items && itemsUnlocked(V.items, day) && !crack,
    lockedText: str.t(crack && str.has('crack.locked') ? 'crack.locked' : 'item.locked_tutorial'),
    lbNoteH: f.leaderboard && plat.leaderboard.isSupported() ? h0(str.t(V.leaderboard.noticeKey)) : null, // T-335: 랭킹 못 쓰면 고지도 생략
    helper: f.helper, helperButtons: helperBtnDay, helperTitleH: PREP.helperHead,
  });
  meas.destroy();
  const colOf = { ink, point: color('point'), dark: color('dark') } as const;
  const placed = new Map<string, UIText>();
  for (const r of plan.rows) {
    const t = addPixelText(scene, 0, 0, r.text, { role: 'label', color: colOf[r.row.col], lineSpacing: 2 }); setWrap(t, W24); placeText(t, 12, r.y, 0, 0);
    placed.set(r.row.id, t);
  }
  const ceoLine = placed.get('ceo') ?? null;
  const chLine = placed.get('chal') ?? null;
  // CEO 순시 패스(기존 D-027 그대로)
  if (plan.ceoPassY !== null) {
    const py = plan.ceoPassY;
    void flow.canOffer('ceo_pass').then((ok) => {
      if (!ok || !scene.scene.isActive()) return;
      const p = flow.placement('ceo_pass');
      const pass = new UiButton(scene, 12, py, LOGICAL_WIDTH - 24, 24, str.t(p?.labelKey ?? 'ad.ceo_pass'), { depth: 10, style: 'normal', role: 'label' });
      buttons.push({ b: pass, act: () => {
        busy = true; pass.setEnabled(false);
        void flow.showRewarded('ceo_pass').then((r) => {
          busy = false;
          if (!scene.scene.isActive()) return;
          if (r === 'rewarded') { skipCeo = true; pass.setVisible(false); if (ceoLine) setPixelText(ceoLine, str.t('prep.ceo_none')); }
          else { if (r === 'unavailable') pass.setVisible(false); else pass.setEnabled(p?.onNotEarned === 'keep_visit_button_reenabled'); const k = r === 'not_completed' ? p?.notCompletedKey : p?.unavailableKey; if (k && str.has(k)) toast.show(str.t(k)); }
        });
      } });
    });
  }
  const goY0 = plan.goY;
  const craftGuide = craftTab ? createPrepCraft(scene, c.craft!, goY0, (end) => toast.moveTo(end !== null && end > LOGICAL_HEIGHT - 76 ? 31 : LOGICAL_HEIGHT - 44)) : null;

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
    placeText(head, 12, plan.itemsY, 0, 0);
    if (plan.lbNoteY !== null) {
      const nt = addPixelText(scene, 0, 0, str.t(V.leaderboard.noticeKey), { role: 'label', color: color('dark') });
      setWrap(nt, W24); placeText(nt, 12, plan.lbNoteY, 0, 0);
    }
    if (!itemsOn) {
      const t = addPixelText(scene, 0, 0, str.t(crack && str.has('crack.locked') ? 'crack.locked' : 'item.locked_tutorial'), { role: 'label', color: color('dark'), lineSpacing: 2 });
      setWrap(t, W24); placeText(t, 12, plan.lockedY ?? plan.itemsY + PREP.itemsHead, 0, 0);
    } else {
      slotY = plan.slotY;
      // 설명 자리 = 광고 받기 자리(재고 0인 슬롯을 고르면 설명 대신 버튼)
      desc = addPixelText(scene, 0, 0, '', { role: 'label', color: color('dark'), lineSpacing: 2 });
      setWrap(desc, W24); placeText(desc, 12, plan.descY, 0, 0);
      adBtn = new UiButton(scene, 12, plan.descY, LOGICAL_WIDTH - 24, 30, '', { depth: 10, style: 'normal', role: 'label' }).setVisible(false);
      adBtn.setEnabled(false);
      buttons.push({ b: adBtn, act: () => { if (adFor) watchItemAd(adFor); } });
    }
  }

  const drawSlots = () => {
    for (const o of slotObjs) o.destroy();
    slotObjs.length = 0;
    g.clear();
    if (!inv || !itemsOn) return;
    ITEM_IDS.forEach((id, i) => {
      const x = SLOT_X + i * SLOT_PITCH, sy = slotY;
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
  // 동료 줄은 [출근!] 바로 위에 고정(라벨 12 + 버튼 32). 넘치는 버튼 날은 제목 없이 버튼만(plan.helperTitle false)
  const helperTitle = f.helper && plan.helperTitle ? placeText(addPixelText(scene, 0, 0, str.t('helper.section_title'), { role: 'label', color: ink }), 12, plan.helperY, 0, 0) : null;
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
        setWrap(t, W24); placeText(t, 12, plan.bodyY, 0, 0);
        // T-420(BUG-096, D-271): 정보 줄이 넘쳐 [출근!]에 닿으면 설명 줄을 빼고, 본문 없는 제목도 함께 뺌
        if (!plan.helperTitle || !helperBodyFits(plan, Math.round(textBox(t).h))) { t.destroy(); helperTitle?.destroy(); }
      } else {
        whoBtn = new UiButton(scene, 12, plan.bodyY, 58, 32, helperLabel(), { depth: 10, style: 'normal', role: 'label' });
        fxBtn = new UiButton(scene, 74, plan.bodyY, LOGICAL_WIDTH - 86, 32, '', { depth: 10, style: 'normal', role: 'label' });
        buttons.push({ b: whoBtn, act: () => { helperIdx = helperIdx + 1 >= helpers.length ? -1 : helperIdx + 1; drawHelper(); } });
        buttons.push({ b: fxBtn, act: () => { effect = effect === 'do_mission' ? 'distract_lead' : 'do_mission'; drawHelper(); } });
        drawHelper();
      }
    }
  });

  scene.input.on(Phaser.Input.Events.POINTER_UP, (ptr: Phaser.Input.Pointer) => {
    if (busy) return;
    if (craftGuide?.hit(ptr.x, ptr.y)) return;
    const hit = buttons.find((x) => x.b.contains(ptr.x, ptr.y));
    if (hit) { hit.act(); return; }
    if (!itemsOn || !inv) return;
    const i = Math.floor((ptr.x - SLOT_X) / SLOT_PITCH);
    const id = ITEM_IDS[i];
    if (!id || ptr.y < slotY || ptr.y >= slotY + SLOT_H || ptr.x - SLOT_X - i * SLOT_PITCH >= SLOT_W) return;
    selected = id;
    if (equipped.includes(id)) equipped = equipped.filter((e) => e !== id);
    else if (canEquip(inv, V.items, day, id, equipped)) equipped = [...equipped, id];
    drawSlots();
  });
}
