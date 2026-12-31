/**
 * T-175 회사 이름(REQ-020, D-136, features-v4 §3). 1일차 결과 직후 '입사 축하'(건너뛰기 가능) + 설정에서 변경.
 * 입력은 캔버스 위에 DOM <input>을 겹친다(키보드 대응: 입력칸·미리보기를 위쪽 절반 y ≤ 160에 둠, Enter = 확인).
 * 글자 검사 = KS X 1001 한글 + 영문·숫자·공백, 화면 비트맵 글꼴(10·12px)에 글리프가 있는 글자만. 1~8자.
 * 저장은 기기 Storage(mt.profile.v1)만. 이름 값은 로그·공유·랭킹·초대 링크로 내보내지 않는다.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { checkCompanyName } from '../meta/companyName';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { loadProfile, saveProfile } from '../state/progress';
import { companyNameNow, setCompanyNameCache, v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { ART, addArt, glyphChecker } from '../ui/v4ui';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';

export interface CompanySceneData {
  mode: 'welcome' | 'settings';
  /** welcome: 확인·건너뛰기 뒤 출근 준비로 */
  next?: PrepSceneData;
}

const INPUT = { x: 10, y: 128, w: 160, h: 24 } as const;

export class CompanyScene extends Phaser.Scene {
  private data0: CompanySceneData = { mode: 'settings' };
  private input0: HTMLInputElement | null = null;
  private preview!: UIText;
  private hint!: UIText;
  private confirm!: UiButton;
  private later!: UiButton;
  private suggest: { b: UiButton; name: string }[] = [];
  private hasGlyph: ((c: string) => boolean) | undefined;
  private busy = false;

  constructor() { super(SceneKey.Company); }

  init(data: CompanySceneData): void { this.data0 = data ?? { mode: 'settings' }; this.busy = false; this.suggest = []; }

  create(): void {
    const str = getStrings();
    const V = v4();
    const ink = color('outline');
    const cx = LOGICAL_WIDTH / 2;
    this.hasGlyph = glyphChecker(this);
    this.cameras.main.setBackgroundColor(color('wall'));
    const welcome = this.data0.mode === 'welcome';
    placeText(addPixelText(this, 0, 0, str.t(welcome ? 'company.welcome_title' : 'company.settings_button'), { role: 'body', color: ink }), cx, 16, 0.5, 0.5);
    if (welcome) {
      const b = addPixelText(this, 0, 0, str.t('company.welcome_body'), { role: 'label', color: ink, align: 'center', lineSpacing: 3 });
      setWrap(b, LOGICAL_WIDTH - 30); placeText(b, cx, 32, 0.5, 0);
    }
    // 간판 미리보기(입력과 실시간 연동)
    const g = this.add.graphics();
    const sign = addArt(this, cx, 96, ART.sign);
    if (!sign) { g.fillStyle(0xffffff, 1).fillRect(cx - 50, 82, 100, 28); g.lineStyle(2, ink, 1).strokeRect(cx - 49, 83, 98, 26); }
    this.preview = addPixelText(this, 0, 0, companyNameNow(), { role: 'body', color: ink });
    placeText(this.preview, cx, 96, 0.5, 0.5);
    g.lineStyle(1, color('mid'), 1).strokeRect(INPUT.x - 0.5, INPUT.y - 0.5, INPUT.w + 1, INPUT.h + 1);
    this.hint = addPixelText(this, 0, 0, '', { role: 'label', color: color('dark') });
    const sk = V.company.suggestKeys.filter((k) => str.has(k)).slice(0, 3);
    const sw = 54;
    sk.forEach((k, i) => {
      const name = str.t(k);
      this.suggest.push({ b: new UiButton(this, cx - (sk.length * sw + (sk.length - 1) * 3) / 2 + i * (sw + 3), 172, sw, 22, name, { depth: 10, style: 'normal', role: 'label' }), name });
    });
    // 확인·나중에: 같은 크기(D-141 버튼 계층 동일)
    this.confirm = new UiButton(this, 10, 214, LOGICAL_WIDTH - 20, 32, str.t('company.confirm'), { depth: 10, style: 'normal' });
    this.later = new UiButton(this, 10, 252, LOGICAL_WIDTH - 20, 32, str.t(welcome ? 'company.later' : 'shop.close'), { depth: 10, style: 'normal' });
    const note = addPixelText(this, 0, 0, str.t('company.local_only_note'), { role: 'label', color: color('dark') });
    placeText(note, cx, 300, 0.5, 0.5);
    this.mountInput();
    void loadProfile(getPlatform().storage).then((p) => { if (this.input0 && p.companyName) { this.input0.value = p.companyName; this.refresh(); } });
    this.refresh();
    this.input.on(Phaser.Input.Events.POINTER_UP, (ptr: Phaser.Input.Pointer) => this.onUp(ptr.x, ptr.y));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unmountInput());
    this.scale.on(Phaser.Scale.Events.RESIZE, this.placeInput, this);
  }

  /** DOM 입력칸을 캔버스 논리 좌표(INPUT)에 맞춰 겹친다 */
  private mountInput(): void {
    const el = document.createElement('input');
    el.type = 'text';
    el.autocomplete = 'off';
    el.setAttribute('autocapitalize', 'off');
    el.setAttribute('spellcheck', 'false');
    el.setAttribute('enterkeyhint', 'done');
    el.setAttribute('aria-label', getStrings().t('company.settings_button'));
    Object.assign(el.style, {
      position: 'fixed', zIndex: '10', border: '0', outline: 'none', background: '#ffffff', color: '#1b1b22', padding: '0 6px',
      // iOS는 16px 미만 글자에서 확대가 일어남 → 16px 고정
      fontSize: '16px', fontFamily: 'sans-serif', boxSizing: 'border-box', borderRadius: '0',
    } as Partial<CSSStyleDeclaration>);
    el.addEventListener('input', () => this.refresh());
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); void this.doConfirm(); } });
    document.body.appendChild(el);
    this.input0 = el;
    this.placeInput();
  }

  private placeInput(): void {
    const el = this.input0;
    if (!el) return;
    const r = this.game.canvas.getBoundingClientRect();
    const k = r.width / LOGICAL_WIDTH;
    Object.assign(el.style, { left: `${r.left + INPUT.x * k}px`, top: `${r.top + INPUT.y * k}px`, width: `${INPUT.w * k}px`, height: `${INPUT.h * k}px` });
  }

  private unmountInput(): void {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.placeInput, this);
    this.input0?.remove();
    this.input0 = null;
  }

  private check() {
    return checkCompanyName(this.input0?.value ?? '', v4().company, this.hasGlyph);
  }

  private refresh(): void {
    const str = getStrings();
    const c = this.check();
    const cx = LOGICAL_WIDTH / 2;
    setPixelText(this.preview, c.ok ? c.name : c.length === 0 ? companyNameNow() : (c.badChars.length === 0 ? c.name : companyNameNow()));
    placeText(this.preview, cx, 96, 0.5, 0.5);
    const msg = c.error === 'invalid_char' ? str.t('company.invalid_char') : c.error === 'too_long' ? str.t('company.too_long') : str.t('company.input_hint', { n: c.length });
    setPixelText(this.hint, msg);
    // 빨강은 상사·위험 전용(D-025) → 오류도 같은 진한 글자색, 문구로 구분
    this.hint.setTint(c.error && c.error !== 'empty' ? color('outline') : color('dark'));
    placeText(this.hint, cx, 160, 0.5, 0.5);
    this.confirm.setEnabled(c.ok);
  }

  private onUp(x: number, y: number): void {
    if (this.busy) return;
    const s = this.suggest.find((q) => q.b.contains(x, y));
    if (s && this.input0) { this.input0.value = s.name; this.refresh(); return; }
    if (this.confirm.contains(x, y)) { void this.doConfirm(); return; }
    if (this.later.contains(x, y)) { void this.doLater(); return; }
    if (y >= INPUT.y && y < INPUT.y + INPUT.h) this.input0?.focus();
  }

  private async doConfirm(): Promise<void> {
    const c = this.check();
    if (!c.ok || this.busy) return;
    this.busy = true;
    const s = getPlatform().storage;
    const p = await loadProfile(s);
    await saveProfile(s, { ...p, v: 1, companyName: c.name, companyNameSetAt: Date.now(), companyAsked: true });
    setCompanyNameCache(c.name);
    this.leave('company.changed_toast');
  }

  private async doLater(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    if (this.data0.mode === 'welcome') {
      const s = getPlatform().storage;
      const p = await loadProfile(s);
      await saveProfile(s, { ...p, v: 1, companyAsked: true });
    }
    this.leave(null);
  }

  private leave(toastKey: string | null): void {
    if (this.data0.mode === 'welcome' && this.data0.next) this.scene.start(SceneKey.Prep, this.data0.next);
    else this.scene.start(SceneKey.Settings, toastKey ? { toastKey } : {});
  }
}

export const COMPANY_INPUT_RECT = INPUT;
void LOGICAL_HEIGHT;
