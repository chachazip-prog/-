/**
 * T-428 하단 줄 배경 + 집중 상황 안내(아이콘·이름, 화면 아무 데나 톡) + 상황 버튼(헛기침·미끼·숨기·계단·슬쩍 퇴근).
 * 방향 패드·행동 버튼(옛 ui/dpad.ts)을 대신한다. 상황 버튼 그림은 기존 ui/action_btn(40px)을 배율 1로 재사용.
 */
import Phaser from 'phaser';
import { HUD_BOTTOM_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY, iconFallback } from '../render/sprites';
import { BUTTON_DROP, type DeckLayout } from './deckLayout';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from './pixelText';

const DEPTH = 9990;

export interface BarAction { readonly icon: string; readonly missionIcon?: string | undefined; readonly label: string; readonly enabled: boolean }

export interface TapBarView {
  /** 상황 버튼(없으면 숨김) */
  readonly button: BarAction | null;
  readonly pressed: boolean;
  /** 집중 상황 안내(없으면 상태줄은 HUD가 씀) */
  readonly prompt: BarAction | null;
  /** 안내 깜빡임 Hz(0 = 없음) */
  readonly pulseHz: number;
  /** 안내를 줄 가운데에(버튼 3개 줄) */
  readonly center?: boolean;
  /** 하단 패널 윗변(버튼이 그 위로 피함) */
  readonly panelTop: number | null;
}

export class TapBar {
  private readonly tex: Phaser.Textures.Texture | null;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly btn: Phaser.GameObjects.Image | null;
  private readonly icon: Phaser.GameObjects.Image | null;
  private readonly label: UIText;
  private readonly labelBg: Phaser.GameObjects.Rectangle;
  private readonly pIcon: Phaser.GameObjects.Image | null;
  private readonly pText: UIText;
  private cy: number;
  private shown = false;

  constructor(scene: Phaser.Scene, readonly layout: DeckLayout, private readonly buttonPx: number) {
    this.tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
    this.cy = layout.button.cy;
    const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d: number): T => { o.setScrollFactor(0); o.setDepth(DEPTH + d); return o; };
    this.g = fix(scene.add.graphics(), 0);
    // 첫 프레임을 16px 아이콘으로 만들어야 기준점(origin)이 가운데로 잡힘
    const mkIcon = () => (this.tex ? fix(scene.add.image(0, 0, ATLAS_KEY, this.has('ui/action_icon/idle') ? 'ui/action_icon/idle' : undefined), 3) : null);
    this.btn = this.has('ui/action_btn') ? fix(scene.add.image(0, 0, ATLAS_KEY, 'ui/action_btn'), 2) : null;
    this.icon = mkIcon();
    this.labelBg = fix(scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.94).setStrokeStyle(1, color('dark')), 3);
    this.label = fix(addPixelText(scene, 0, 0, '', { role: 'label', color: color('outline') }), 4);
    this.pIcon = mkIcon();
    this.pText = fix(addPixelText(scene, 0, 0, '', { role: 'label', color: color('outline') }), 3);
  }

  private has(f: string): boolean { return !!this.tex && this.tex.has(f); }

  private frameOf(a: BarAction): string | null {
    for (const f of [`ui/action_icon/${a.icon}`, a.missionIcon, a.missionIcon ? iconFallback(a.missionIcon) : undefined, 'ui/action_icon/idle']) if (f && this.has(f)) return f;
    return null;
  }

  /** 하단 줄 영역인가(지도 톡으로 새지 않게) */
  inBar(y: number): boolean { return y >= this.layout.top; }

  /** 상황 버튼 톡인가(보일 때만, 원 + 라벨) */
  hitButton(x: number, y: number): boolean {
    const r = Math.max(this.buttonPx, 40) / 2 + 2, { cx } = this.layout.button;
    return this.shown && Math.abs(x - cx) <= r && y >= this.cy - r && y < this.cy + BUTTON_DROP - 4;
  }

  /** 하단 줄에 조작 안내가 떠 있나 */
  get prompting(): boolean { return this.pText.visible; }

  update(t: number, v: TapBarView): void {
    const L = this.layout, g = this.g;
    g.clear().fillStyle(color('wall'), 1).fillRect(0, L.top, LOGICAL_WIDTH, LOGICAL_HEIGHT - L.top).fillStyle(color('outline'), 1).fillRect(0, L.top, LOGICAL_WIDTH, 1);
    // 상황 버튼
    const b = v.button, cx = L.button.cx;
    this.shown = b !== null;
    this.cy = v.panelTop === null ? L.button.cy : Math.min(L.button.cy, v.panelTop - BUTTON_DROP);
    this.btn?.setVisible(!!b); this.icon?.setVisible(!!b); this.label.setVisible(!!b); this.labelBg.setVisible(!!b);
    if (b) {
      const dn = v.pressed && b.enabled ? 1 : 0, a = b.enabled ? 1 : 0.45;
      if (this.btn) this.btn.setFrame(dn && this.has('ui/action_btn_pressed') ? 'ui/action_btn_pressed' : !b.enabled && this.has('ui/action_btn_dim') ? 'ui/action_btn_dim' : 'ui/action_btn').setPosition(cx, this.cy);
      else { g.fillStyle(0xffffff, 1).fillCircle(cx, this.cy + dn, 18); g.lineStyle(1, color('cool'), 1).strokeCircle(cx, this.cy + dn, 18); }
      const f = this.frameOf(b);
      if (this.icon) { this.icon.setVisible(!!f); if (f) this.icon.setFrame(f).setPosition(cx, this.cy - 1 + dn).setAlpha(a); }
      setPixelText(this.label, b.label);
      const half = this.label.width / 2 + 4;
      placeText(this.label, Math.round(Math.max(half, Math.min(LOGICAL_WIDTH - half, cx))), this.cy + 23, 0.5, 0.5);
      this.label.setAlpha(b.enabled ? 1 : 0.6);
      fitPanel(this.labelBg, this.label, 3, 1);
    }
    // 집중 상황 안내
    const p = v.prompt;
    this.pText.setVisible(!!p); this.pIcon?.setVisible(!!p);
    if (p) {
      const S = L.status;
      const f = this.frameOf(p);
      const on = v.pulseHz > 0 && Math.floor(t * v.pulseHz * 2) % 2 === 0;
      g.fillStyle(on ? color('point2') : 0xffffff, on ? 0.6 : 1).fillRect(S.x, L.top + 3, S.w, HUD_BOTTOM_PX - 6);
      g.lineStyle(1, color('cool'), 1).strokeRect(S.x + 0.5, L.top + 3.5, S.w - 1, HUD_BOTTOM_PX - 7);
      if (this.pIcon) { this.pIcon.setVisible(!!f); if (f) this.pIcon.setFrame(f); }
      setPixelText(this.pText, p.label);
      const x0 = v.center ? Math.round(S.x + (S.w - 21 - this.pText.displayWidth) / 2) : S.x + 3;
      this.pIcon?.setPosition(x0 + 8, S.cy);
      placeText(this.pText, x0 + 18, S.cy, 0, 0.5);
      this.pText.setAlpha(p.enabled ? 1 : 0.6);
    }
  }
}
