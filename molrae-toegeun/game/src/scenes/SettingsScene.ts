/**
 * T-175 설정(v4 타이틀에서 진입): 내 캐릭터 · 조작 위치 · 회사 이름 바꾸기 · 구매 복원(광고 제거 결제가 켜졌을 때) · 돌아가기.
 * 판과 판 사이에서만 열림(플레이 중·일시정지 화면에는 없음).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { devPlayerVariant, getStrings } from '../content';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { controlHandOr, saveControlHand, type ControlHand } from '../state/controlHand';
import { loadPlayerVariant } from '../state/playerVariant';
import { restorePurchases } from '../state/services';
import { loadEntitlements } from '../state/progress';
import { companyNameNow, v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap } from '../ui/pixelText';
import { Toast, tk } from '../ui/v4ui';
import type { CharSelectData } from './CharSelectScene';
import type { CompanySceneData } from './CompanyScene';
import { SceneKey } from './keys';

export interface SettingsSceneData { toastKey?: string }

export class SettingsScene extends Phaser.Scene {
  private toastKey: string | undefined;
  constructor() { super(SceneKey.Settings); }
  init(d: SettingsSceneData): void { this.toastKey = d?.toastKey; }

  create(): void {
    const str = getStrings();
    const V = v4();
    const cx = LOGICAL_WIDTH / 2;
    this.cameras.main.setBackgroundColor(color('wall'));
    placeText(addPixelText(this, 0, 0, tk(str, 'settings.title'), { role: 'body', color: color('outline') }), cx, 16, 0.5, 0.5);
    const toast = new Toast(this, LOGICAL_HEIGHT - 40);
    const items: { b: UiButton; act: () => void }[] = [];
    let y = 36;
    const add = (label: string, act: () => void) => { const b = new UiButton(this, 16, y, LOGICAL_WIDTH - 32, 28, label, { depth: 10, style: 'normal', role: 'label' }); items.push({ b, act }); y += b.h + 8; return b; };
    const storage = getPlatform().storage;
    let busy = false;
    void loadPlayerVariant(storage).then((v0) => {
      if (!this.scene.isActive()) return;
      const variant = devPlayerVariant() ?? v0;
      if (variant) add(str.t('settings.character'), () => this.scene.start(SceneKey.CharSelect, { mode: 'change', current: variant } satisfies CharSelectData));
      const lr = ((getDataTables()['rules'] as { input?: { layout?: { defaultHand?: string; handSetting?: boolean } } } | undefined)?.input?.layout) ?? {};
      if (lr.handSetting !== false && str.has('settings.control_hand')) {
        let hand: ControlHand = controlHandOr(lr.defaultHand === 'left' ? 'left' : 'right');
        const label = () => `${str.t('settings.control_hand')}: ${str.t(`settings.control_hand.${hand}`)}`;
        const b = add(label(), () => { hand = hand === 'right' ? 'left' : 'right'; b.setText(label()); void saveControlHand(storage, hand); });
      }
      if (V.flags.company) add(`${str.t('company.settings_button')} (${companyNameNow()})`, () => this.scene.start(SceneKey.Company, { mode: 'settings' } satisfies CompanySceneData));
      if (V.flags.iapRemoveAds && getPlatform().iap.isSupported()) {
        add(str.t('shop.restore'), () => {
          if (busy) return;
          busy = true;
          void restorePurchases(true).then(async (ok) => {
            busy = false;
            if (!this.scene.isActive()) return;
            if (!ok) { toast.show(str.t('shop.restore_failed')); return; }
            const e = await loadEntitlements(storage);
            toast.show(str.t(e.removeAds ? 'shop.restore_done' : 'shop.restore_none'));
          });
        });
        const n = addPixelText(this, 0, 0, str.t('shop.restore_scope_note'), { role: 'label', color: color('dark'), align: 'center' });
        setWrap(n, LOGICAL_WIDTH - 32); placeText(n, cx, y, 0.5, 0); y += 30;
      }
      add(tk(str, 'settings.back'), () => this.scene.start(SceneKey.Title, {}));
      if (this.toastKey && str.has(this.toastKey)) toast.show(str.t(this.toastKey, { company: companyNameNow() }));
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => items.find((x) => x.b.contains(p.x, p.y))?.act());
  }
}
