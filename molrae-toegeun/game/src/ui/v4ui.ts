/**
 * T-175 v4 화면 공용 도우미: 아트 키 후보 찾기(T-178 진행 중 → 없으면 도형 대체), 토스트, 아이템 고르기 창, 글리프 판정.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { FONT } from './bitmapFonts';
import { UiButton } from './button';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from './pixelText';

/** 아틀라스에서 첫 번째로 있는 프레임(없으면 null) */
export function frameOf(scene: Phaser.Scene, cands: readonly string[]): string | null {
  if (!scene.textures.exists(ATLAS_KEY)) return null;
  const t = scene.textures.get(ATLAS_KEY);
  return cands.find((c) => t.has(c)) ?? null;
}

/** 아트 키 후보(T-178 원본 이름 기준, 접두 유무 둘 다) */
export const ART = {
  building: ['ui/title_building', 'title_building'],
  sign: ['ui/company_sign', 'company_sign'],
  lock: ['ui/lock', 'lock'],
  star: ['ui/star_full', 'star_full'],
  starEmpty: ['ui/star_empty', 'star_empty'],
  star8: ['ui/star_8', 'star_8'],
  check: ['ui/item_check', 'item_check'],
  slot: ['ui/item_slot', 'item_slot'],
  slotOn: ['ui/item_slot_on', 'item_slot_on'],
  slotOff: ['ui/item_slot_off', 'item_slot_off'],
  tabPrev: ['ui/tab_prev', 'tab_prev'],
  tabNext: ['ui/tab_next', 'tab_next'],
  tabPrevDim: ['ui/tab_prev_dim', 'tab_prev_dim'],
  tabNextDim: ['ui/tab_next_dim', 'tab_next_dim'],
  endless: ['ui_endless', 'ui/ui_endless'],
  cloakBtn: ['ui/cloak_btn', 'cloak_btn'],
  cloakBtnDim: ['ui/cloak_btn_dim', 'cloak_btn_dim'],
  nightSnack: ['icon_night_snack_l', 'icon_night_snack'],
  cell: (s: string) => [`ui/stage_cell_${s}`, `stage_cell_${s}`],
  cloakGauge: (i: number) => [`ui/cloak_gauge_${i}`, `cloak_gauge_${i}`],
  itemIcon: (id: string, large: boolean) => (large ? [`icon_item_${id}_l`, `icon_item_${id}`] : [`icon_item_${id}`]),
  helperLook: (n: number) => [`ui/helper_look_${n}`, `helper_look_${n}`],
} as const;

/** 프레임이 있으면 이미지, 없으면 null */
export function addArt(scene: Phaser.Scene, x: number, y: number, cands: readonly string[], depth = 0): Phaser.GameObjects.Image | null {
  const f = frameOf(scene, cands);
  return f ? scene.add.image(x, y, ATLAS_KEY, f).setDepth(depth).setScrollFactor(0) : null;
}

/** 화면 하단 토스트(씬 하나에 하나) */
export class Toast {
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly t: UIText;
  private timer: Phaser.Time.TimerEvent | null = null;
  constructor(private readonly scene: Phaser.Scene, private y = LOGICAL_HEIGHT - 96, depth = 50) {
    this.bg = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.97).setDepth(depth).setScrollFactor(0).setStrokeStyle(1, color('dark')).setVisible(false);
    this.t = addPixelText(scene, 0, 0, '', { role: 'label', color: color('outline'), align: 'center' }).setDepth(depth + 1).setScrollFactor(0).setVisible(false);
    setWrap(this.t, LOGICAL_WIDTH - 32);
  }
  /** 아래 끝 y를 바꿈(떠 있으면 바로 옮김) */
  moveTo(y: number): void {
    if (y === this.y) return;
    this.y = y;
    if (this.t.visible) { placeText(this.t, LOGICAL_WIDTH / 2, y, 0.5, 1); fitPanel(this.bg, this.t, 5, 4); }
  }
  show(text: string, sec = 2.2): void {
    setPixelText(this.t, text);
    placeText(this.t, LOGICAL_WIDTH / 2, this.y, 0.5, 1);
    this.t.setVisible(true);
    fitPanel(this.bg, this.t, 5, 4);
    this.timer?.remove();
    this.timer = this.scene.time.delayedCall(sec * 1000, () => { this.t.setVisible(false); this.bg.setVisible(false); });
  }
}

/** 비트맵 글꼴(10px·12px 둘 다)에 글자가 있는가. 글꼴을 못 불렀으면 판정하지 않음(KS X 1001 표만) */
export function glyphChecker(scene: Phaser.Scene): ((c: string) => boolean) | undefined {
  const sets: Record<number, unknown>[] = [];
  for (const k of [FONT.label, FONT.body]) {
    const f = scene.cache.bitmapFont.get(k) as { data?: { chars?: Record<number, unknown> } } | undefined;
    if (f?.data?.chars) sets.push(f.data.chars);
  }
  if (sets.length === 0) return undefined;
  return (c: string) => sets.every((s) => s[c.codePointAt(0)!] !== undefined);
}

/** 모달 공통: 반투명 막 + 흰 패널. 반환 객체 목록(닫을 때 destroy) */
export function modalPanel(scene: Phaser.Scene, top: number, height: number, depth: number): Phaser.GameObjects.GameObject[] {
  const shade = scene.add.rectangle(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, color('dark'), 0.35).setOrigin(0, 0).setDepth(depth).setScrollFactor(0);
  const panel = scene.add.rectangle(8, top, LOGICAL_WIDTH - 16, height, 0xffffff, 1).setOrigin(0, 0).setDepth(depth + 1).setScrollFactor(0).setStrokeStyle(1, color('outline'));
  return [shade, panel];
}

export interface PickerItem { readonly id: string; readonly label: string; readonly sub?: string; readonly icon?: readonly string[]; readonly enabled: boolean }

/**
 * 아이템(또는 선택지) 고르기 창: 같은 크기 버튼 목록 + 같은 크기 닫기(선택적). 확률 없음 — 사용자가 직접 고름.
 * 반환: { hit(x, y): 처리했으면 true, destroy() }
 */
export function openPicker(scene: Phaser.Scene, title: string, items: readonly PickerItem[], onPick: (id: string) => void, opts: { depth?: number; closeLabel?: string; onClose?: () => void } = {}): { hit: (x: number, y: number) => boolean; destroy: () => void } {
  const depth = opts.depth ?? 30000;
  const bh = 30, gap = 6;
  const n = items.length + (opts.closeLabel ? 1 : 0);
  const height = 36 + n * (bh + gap) + 6;
  const top = Math.round((LOGICAL_HEIGHT - height) / 2);
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const tt = addPixelText(scene, 0, 0, title, { role: 'body', color: color('outline'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(tt, LOGICAL_WIDTH - 32); placeText(tt, LOGICAL_WIDTH / 2, top + 16, 0.5, 0.5); objs.push(tt);
  const btns: { b: UiButton; id: string | null }[] = [];
  let y = top + 34;
  for (const it of items) {
    const b = new UiButton(scene, 20, y, LOGICAL_WIDTH - 40, bh, it.sub ? `${it.label}\n${it.sub}` : it.label, { depth: depth + 2, style: 'normal', role: 'label' });
    b.setEnabled(it.enabled);
    const ic = it.icon ? addArt(scene, 34, y + bh / 2, it.icon, depth + 4) : null;
    if (ic) objs.push(ic);
    btns.push({ b, id: it.id });
    y += bh + gap;
  }
  if (opts.closeLabel) btns.push({ b: new UiButton(scene, 20, y, LOGICAL_WIDTH - 40, bh, opts.closeLabel, { depth: depth + 2, style: 'normal', role: 'label' }), id: null });
  const destroy = () => { for (const o of objs) o.destroy(); for (const x of btns) x.b.destroy(); };
  return {
    hit: (px, py) => {
      const h = btns.find((x) => x.b.contains(px, py));
      if (!h) return true; // 모달: 바깥 톡은 삼킴
      destroy();
      if (h.id) onPick(h.id); else opts.onClose?.();
      return true;
    },
    destroy,
  };
}

/** 별 n개(6px) 그리기: 아트 없으면 작은 사각 */
export function drawStars(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, cx: number, y: number, n: number, depth: number, out: Phaser.GameObjects.GameObject[]): void {
  const full = frameOf(scene, ART.star), empty = frameOf(scene, ART.starEmpty);
  for (let i = 0; i < 3; i++) {
    const x = cx - 8 + i * 8;
    const f = i < n ? full : empty;
    if (f) out.push(scene.add.image(x, y, ATLAS_KEY, f).setDepth(depth).setScrollFactor(0));
    else if (i < n) g.fillStyle(color('point2'), 1).fillRect(x - 3, y - 3, 6, 6);
    else g.lineStyle(1, color('mid'), 1).strokeRect(x - 2.5, y - 2.5, 5, 5);
  }
}

/**
 * 문구 키가 아직 없을 때의 임시 대체(PM에 키 추가 요청 목록과 같음). 키가 생기면 데이터 문구가 우선
 * [임시] settings.title / settings.company / settings.restore / settings.back / stage.back / item.empty_ad_hint
 */
const PENDING_KEYS: Readonly<Record<string, string>> = {
  'settings.title': '설정',
  'settings.back': '돌아가기',
  'stage.back': '←',
  // T-219 서버 기록 삭제(기획 문구 추가 전 임시, D-185)
  'settings.server_delete': '서버 기록 삭제',
  'settings.server_delete_confirm': '서버에 저장된 진행·아이템 가방·동료 초대 기록을 지울까요? 지우면 기기를 바꿀 때 이어하기가 안 돼요. 이 휴대폰의 게임 기록은 그대로 남아요. (결제 주문 기록은 법에 따라 이용자와의 연결만 끊고 보관돼요.)',
  'settings.server_delete_yes': '지우기',
  'settings.server_delete_no': '취소',
  'settings.server_delete_done': '서버 기록을 지웠어요. 이 기기는 이제 서버에 저장하지 않아요.',
  'settings.server_delete_failed': '지금은 지울 수 없어요. 잠시 뒤 다시 해 주세요.',
};
export function tk(str: { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string }, key: string, vars?: Readonly<Record<string, string | number>>): string {
  if (str.has(key)) return str.t(key, vars);
  return PENDING_KEYS[key] ?? str.t(key, vars);
}
