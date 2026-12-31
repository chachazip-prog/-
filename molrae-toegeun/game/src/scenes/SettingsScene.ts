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
import { addPixelText, placeText, setPixelText, setWrap, textBox } from '../ui/pixelText';
import { Toast, openPicker, tk } from '../ui/v4ui';
import { cloudAnyOn, cloudDeleteRecords } from '../cloud';
import { liveLeague, liveRace } from '../live';
import type { CharSelectData } from './CharSelectScene';
import type { CompanySceneData } from './CompanyScene';
import { SceneKey } from './keys';
import { cinematicsOf, type CineSetting } from '../content/cinematics';
import { cineSettingNow, saveCineSetting } from '../state/cine';
import { momentsTableOf } from '../content/momentsRules';
import { hapticSettingNow, reduceFxNow, saveHapticSetting, saveReduceSetting } from '../state/fxSettings';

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
    // T-340: 기능이 모두 켜지면 줄이 화면을 넘음 → 쪽 넘김(아래 쪽 넘김 줄 자리 NAV_H는 늘 비워 둠). 한 쪽에 들어가면 지금과 같은 배치
    const NAV_H = 40, TOP = 36;
    const items: { b: UiButton; act: () => void; page: number; extras: Phaser.GameObjects.GameObject[] }[] = [];
    let y = TOP, page = 0;
    const add = (label: string, act: () => void, extraH = 0) => {
      if (items.length > 0 && y + 28 + extraH > LOGICAL_HEIGHT - NAV_H) { page++; y = TOP; }
      const b = new UiButton(this, 16, y, LOGICAL_WIDTH - 32, 28, label, { depth: 10, style: 'normal', role: 'label' });
      items.push({ b, act, page, extras: [] }); y += b.h + 8; return b;
    };
    const extra = (o: Phaser.GameObjects.GameObject) => { items[items.length - 1]?.extras.push(o); };
    const storage = getPlatform().storage;
    let busy = false;
    let modal: { hit: (x: number, y: number) => boolean } | null = null;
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
      // T-312(C4): 연출 전체/짧게/끄기. 연출이 켜져 있고 문구 키가 있을 때만(키: settings.cine, settings.cine.full|short|off)
      const cdef = cinematicsOf(getDataTables());
      if (cdef && str.has('settings.cine')) {
        const order: CineSetting[] = ['full', 'short', 'off'];
        let cur = cineSettingNow(cdef.settingDefault);
        const label = () => `${str.t('settings.cine')}: ${str.t(`settings.cine.${cur}`)}`;
        const b = add(label(), () => { cur = order[(order.indexOf(cur) + 1) % order.length]!; b.setText(label()); void saveCineSetting(storage, cur); });
      }
      // T-339(REQ-045): 진동 켬/끔(세이프·변명 진동 포함, D-231), 화면 효과 줄이기(기본 = 기기 '동작 줄이기')
      const md = momentsTableOf(getDataTables());
      if (md && str.has(md.settings.haptic.labelKey)) {
        const h = md.settings.haptic;
        let on = hapticSettingNow();
        const label = () => `${str.t(h.labelKey)}: ${str.t(on ? h.onKey : h.offKey)}`;
        const b = add(label(), () => { on = !on; b.setText(label()); void saveHapticSetting(storage, on); });
      }
      if (md && str.has(md.settings.reduceFx.labelKey)) {
        const r = md.settings.reduceFx;
        let on = reduceFxNow();
        const label = () => `${str.t(r.labelKey)}: ${str.t(on ? r.onKey : r.offKey)}`;
        const b = add(label(), () => { on = !on; b.setText(label()); void saveReduceSetting(storage, on); });
      }
      if (V.flags.company) add(`${str.t('company.settings_button')} (${companyNameNow()})`, () => this.scene.start(SceneKey.Company, { mode: 'settings' } satisfies CompanySceneData));
      if (V.flags.iapRemoveAds && getPlatform().iap.isSupported()) {
        // T-340: 안내문 높이를 먼저 재서 버튼과 같은 쪽에 둠(3줄이라 30px보다 큼)
        const n = addPixelText(this, 0, 0, str.t('shop.restore_scope_note'), { role: 'label', color: color('dark'), align: 'center' });
        setWrap(n, LOGICAL_WIDTH - 32);
        const nh = Math.ceil(textBox(n).h) + 6;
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
        }, nh);
        placeText(n, cx, y - 4, 0.5, 0); y += nh; extra(n);
      }
      // T-274(T-272 compliance T2): 레이스 기록 올리기 끄기(끄면 보기만). 레이스가 켜졌을 때만. 칸 표시 = 채움 켬 / 빈 칸 끔
      if (liveRace().on) {
        const R = liveRace();
        const b = add(`   ${tk(str, R.consent.toggleKey)}`, () => {
          void import('../live/raceNet').then(async (m) => {
            const c = await m.loadConsent();
            const next = { ...c, upload: !c.upload };
            await m.saveConsent(next);
            if (this.scene.isActive()) draw(next.upload);
          }).catch(() => {});
        });
        const box = this.add.graphics().setDepth(12);
        extra(box);
        const draw = (on: boolean) => {
          const bx = b.x + 8, by = b.y + Math.round(b.h / 2) - 4;
          box.clear().lineStyle(1, color('outline'), 1).strokeRect(bx + 0.5, by + 0.5, 8, 8);
          if (on) box.fillStyle(color('cool'), 1).fillRect(bx + 2, by + 2, 5, 5);
        };
        draw(false); // D-208: 기본 끔(저장값을 읽으면 다시 그림)
        void import('../live/raceNet').then((m) => m.loadConsent()).then((c) => { if (this.scene.isActive()) draw(c.upload); }).catch(() => {});
      }
      // T-278: 주간 리그 [리그에서 빠지기](다음 주부터 배정 안 함). 참가 중이 아니면 흐리게. 다시 참가는 출근부의 [주간 리그]
      if (liveLeague().on) {
        const b = add(tk(str, 'live.league.leave'), () => {
          if (b.enabled) void import('../live/leagueNet').then((m) => m.leave()).then(() => { if (this.scene.isActive()) { toast.show(tk(str, 'live.league.left')); b.setEnabled(false); } }).catch(() => {});
        }).setEnabled(false);
        void import('../live/leagueNet').then((m) => m.loadOptIn()).then((o) => { if (this.scene.isActive()) b.setEnabled(o.on); }).catch(() => {});
      }
      // T-219(D-185): 서버 기능이 켜졌을 때만. 같은 크기 버튼 두 개의 확인 창 → 삭제 → 결과 토스트
      if (cloudAnyOn()) {
        add(tk(str, 'settings.server_delete'), () => {
          if (busy) return;
          busy = true;
          modal = openPicker(this, tk(str, 'settings.server_delete_confirm'), [{ id: 'yes', label: tk(str, 'settings.server_delete_yes'), enabled: true }], () => {
            modal = null;
            void cloudDeleteRecords().then((ok) => {
              busy = false;
              if (this.scene.isActive()) toast.show(tk(str, ok ? 'settings.server_delete_done' : 'settings.server_delete_failed'));
            });
          }, { closeLabel: tk(str, 'settings.server_delete_no'), onClose: () => { modal = null; busy = false; } });
        });
      }
      add(tk(str, 'settings.back'), () => this.scene.start(SceneKey.Title, {}));
      // 쪽 넘김 줄: [<] n/N [>] (글자 없이 기호·숫자만)
      const pages = page + 1;
      if (pages > 1) {
        let cur = 0;
        const ny = LOGICAL_HEIGHT - NAV_H + 6;
        const prev = new UiButton(this, 16, ny, 44, 28, '<', { depth: 10, style: 'normal', role: 'label' });
        const next = new UiButton(this, LOGICAL_WIDTH - 60, ny, 44, 28, '>', { depth: 10, style: 'normal', role: 'label' });
        const ind = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') });
        const show = (pg: number) => {
          cur = Math.max(0, Math.min(pages - 1, pg));
          for (const it of items) { if (it.page < 0) continue; const on = it.page === cur; it.b.setVisible(on); for (const o of it.extras) (o as unknown as { setVisible(v: boolean): unknown }).setVisible(on); }
          prev.setEnabled(cur > 0); next.setEnabled(cur < pages - 1);
          placeText(setPixelText(ind, `${cur + 1}/${pages}`), cx, ny + 14, 0.5, 0.5);
        };
        items.push({ b: prev, act: () => show(cur - 1), page: -1, extras: [] }, { b: next, act: () => show(cur + 1), page: -1, extras: [] });
        show(0);
      }
      if (this.toastKey && str.has(this.toastKey)) toast.show(str.t(this.toastKey, { company: companyNameNow() }));
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      if (modal) { modal.hit(p.x, p.y); return; }
      items.find((x) => x.b.contains(p.x, p.y))?.act();
    });
  }
}
