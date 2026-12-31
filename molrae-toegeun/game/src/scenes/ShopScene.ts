/**
 * T-175 상점(결제 기능 플래그가 켜졌을 때만 진입, D-028·D-142·D-145). 출근 준비·설정에서만 열림(플레이 중 0).
 * 1단계 목록: 종류별 낱개 상품 카드 + 광고 제거. 2단계 구매 확인: 상품명·수량·효과·가격(SDK 금액 문자열) +
 * 고지(items.iap.noticeKeys 6개 / 광고 제거는 withdrawalNoteKey·refundContactKey)를 결제 전에 펼쳐 표시. [구매하기]·[닫기] 같은 크기.
 * 실패 문구: SDK가 사용자 취소와 오류를 구분해 주지 않으므로(3.10 onError 하나) 모두 shop.purchase_failed.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { getDataTables } from '../data/loader';
import { wouldOverflow } from '../meta/inventory';
import { getPlatform, type IapProduct } from '../platform';
import { color } from '../render/palette';
import { loadEntitlements, loadInventory } from '../state/progress';
import { grantOrderNow } from '../state/services';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap } from '../ui/pixelText';
import { ART, Toast, addArt } from '../ui/v4ui';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';

export interface ShopSceneData { back: PrepSceneData }

export class ShopScene extends Phaser.Scene {
  private back: PrepSceneData = {};
  private objs: Phaser.GameObjects.GameObject[] = [];
  private btns: { b: UiButton; act: () => void }[] = [];
  private products: IapProduct[] = [];
  private toast!: Toast;
  private busy = false;

  constructor() { super(SceneKey.Shop); }
  init(d: ShopSceneData): void { this.back = d?.back ?? {}; this.busy = false; }

  create(): void {
    this.cameras.main.setBackgroundColor(color('wall'));
    this.toast = new Toast(this, LOGICAL_HEIGHT - 8, 200);
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => { if (!this.busy) this.btns.find((x) => x.b.contains(p.x, p.y))?.act(); });
    void getPlatform().iap.products().then((ps) => { this.products = ps; if (this.scene.isActive()) this.list(); });
  }

  private clear(): void {
    for (const o of this.objs) o.destroy();
    for (const b of this.btns) b.b.destroy();
    this.objs = []; this.btns = [];
  }

  private text(s: string, x: number, y: number, role: 'body' | 'label' = 'label', ox = 0.5, wrap = LOGICAL_WIDTH - 24): number {
    const t = addPixelText(this, 0, 0, s, { role, color: color('outline'), align: ox === 0.5 ? 'center' : 'left', lineSpacing: 2 });
    setWrap(t, wrap); placeText(t, x, y, ox, 0); this.objs.push(t);
    return Math.round(t.getBounds().bottom);
  }

  private priceOf(sku: string): string | null { return this.products.find((p) => p.sku === sku)?.displayAmount ?? null; }

  private list(): void {
    this.clear();
    const str = getStrings();
    const V = v4();
    this.text(str.t('shop.title'), LOGICAL_WIDTH / 2, 8, 'body');
    let y = 30;
    if (V.flags.iapItems) {
      const prods = V.items.iap.products;
      prods.slice(0, 3).forEach((p, i) => {
        const x = 6 + i * 58;
        const id = Object.keys(p.grants)[0] ?? '';
        const card = addArt(this, x + 28, y + 38, [`ui/shop_card_${id}`, `shop_card_${id}`]);
        if (card) this.objs.push(card);
        else { const r = this.add.rectangle(x, y, 56, 76, 0xffffff).setOrigin(0, 0).setStrokeStyle(1, color('mid')); this.objs.push(r); const ic = addArt(this, x + 28, y + 21, ART.itemIcon(id, true)); if (ic) this.objs.push(ic); }
        const t = addPixelText(this, 0, 0, `${str.t(p.nameKey)}\n${str.t('shop.price', { price: this.priceOf(p.sku) ?? '-' })}`, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 1 });
        setWrap(t, 54); placeText(t, x + 28, y + 44, 0.5, 0); this.objs.push(t);
        const b = new UiButton(this, x, y + 80, 56, 20, str.t('shop.buy'), { depth: 10, style: 'normal', role: 'label' });
        b.setEnabled(!!this.priceOf(p.sku));
        this.btns.push({ b, act: () => this.confirm(p.sku) });
      });
      y += 108;
    }
    if (V.flags.iapRemoveAds) {
      y = this.text(`${str.t('shop.remove_ads_name')} · ${this.priceOf(V.ads.removeAdsSku) ?? '-'}`, LOGICAL_WIDTH / 2, y + 4) + 2;
      y = this.text(str.t('shop.remove_ads_desc'), LOGICAL_WIDTH / 2, y) + 4;
      const b = new UiButton(this, 10, y, LOGICAL_WIDTH - 20, 24, str.t('shop.buy'), { depth: 10, style: 'normal', role: 'label' });
      b.setEnabled(!!this.priceOf(V.ads.removeAdsSku));
      void loadEntitlements(getPlatform().storage).then((e) => { if (e.removeAds) b.setEnabled(false); });
      this.btns.push({ b, act: () => this.confirm(V.ads.removeAdsSku) });
    }
    this.btns.push({ b: new UiButton(this, 10, LOGICAL_HEIGHT - 34, LOGICAL_WIDTH - 20, 26, str.t('shop.close'), { depth: 10, style: 'normal', role: 'label' }), act: () => this.scene.start(SceneKey.Prep, this.back) });
  }

  /** 구매 확인: 결제 전 고지 전부 펼침 + 같은 크기 [구매하기]·[닫기] */
  private confirm(sku: string): void {
    this.clear();
    const str = getStrings();
    const V = v4();
    const isRemove = sku === V.ads.removeAdsSku;
    const prod = V.items.iap.products.find((p) => p.sku === sku);
    let y = this.text(isRemove ? str.t('shop.remove_ads_name') : str.t(prod?.nameKey ?? sku), LOGICAL_WIDTH / 2, 6, 'body') + 2;
    y = this.text(str.t('shop.price', { price: this.priceOf(sku) ?? '-' }), LOGICAL_WIDTH / 2, y) + 2;
    if (!isRemove && prod) {
      const id = Object.keys(prod.grants)[0];
      const def = V.items.items.find((d) => d.id === id);
      if (def) y = this.text(str.t(def.descKey), LOGICAL_WIDTH / 2, y) + 3;
    } else y = this.text(str.t('shop.remove_ads_desc'), LOGICAL_WIDTH / 2, y) + 3;
    const ads = (getDataTables()['ads'] as { iap?: { remove_ads?: { withdrawalNoteKey?: string; refundContactKey?: string } } } | undefined)?.iap?.remove_ads ?? {};
    const notes = isRemove
      ? [ads.withdrawalNoteKey ?? 'shop.remove_ads_withdrawal_note', ads.refundContactKey ?? 'shop.refund_contact']
      : noticeKeys();
    for (const k of notes) if (str.has(k)) y = this.text(`· ${str.t(k)}`, 10, y, 'label', 0, LOGICAL_WIDTH - 20) + 2;
    const by = Math.max(y + 6, LOGICAL_HEIGHT - 66);
    const buy = new UiButton(this, 10, by, LOGICAL_WIDTH - 20, 26, str.t('shop.buy'), { depth: 10, style: 'normal', role: 'label' });
    const close = new UiButton(this, 10, by + 32, LOGICAL_WIDTH - 20, 26, str.t('shop.close'), { depth: 10, style: 'normal', role: 'label' });
    this.btns.push({ b: buy, act: () => { void this.buy(sku); } }, { b: close, act: () => this.list() });
  }

  private async buy(sku: string): Promise<void> {
    const str = getStrings();
    const V = v4();
    const prod = V.items.iap.products.find((p) => p.sku === sku);
    const plat = getPlatform();
    if (prod && wouldOverflow(await loadInventory(plat.storage), V.items, prod.grants)) { this.toast.show(str.t('shop.inventory_full')); return; }
    this.busy = true;
    for (const b of this.btns) b.b.setEnabled(false);
    const r = await plat.iap.purchase(sku, (orderId) => grantOrderNow(orderId, sku));
    this.busy = false;
    if (!this.scene.isActive()) return;
    this.list();
    this.toast.show(str.t(r.status === 'success' ? 'shop.purchase_done' : r.status === 'unsupported' ? 'shop.unavailable' : 'shop.purchase_failed'));
  }
}

function noticeKeys(): string[] {
  const n = (getDataTables()['items'] as { iap?: { noticeKeys?: unknown } } | undefined)?.iap?.noticeKeys;
  return Array.isArray(n) ? n.filter((x): x is string => typeof x === 'string') : ['shop.consume_note', 'shop.device_only_note', 'shop.withdrawal_note'];
}
