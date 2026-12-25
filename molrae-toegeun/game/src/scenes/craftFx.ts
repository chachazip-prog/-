/**
 * T-376(REQ-049) 주섬주섬 표시·입력(판정은 core/day/craft.ts). 켜진 판만 만들어짐(꺼진 판 = 없음 = 화면 불변).
 * - 바닥 재료: craft/<id> 12×12(중앙), 2초마다 fx_mat_glint 1회. 아트 키가 없으면 임시 사각형 + 첫 글자
 * - 가방 4칸 HUD: craft/ui/bag 66×18(칸 x = 2 + 16i, y = 2). 조작대 바로 위, 패드 쪽 끝(상단 HUD·하단 조작대와 겹침 없음).
 *   하단 진행 패널이 보이는 동안은 패널 위로 올림(T-385 BUG-081)
 * - 탭 1번 조합(일시정지 없음), 짝이 둘이면 '어느 걸 만들까?' 띠 2초(띠 밖 탭 = 띠 닫고 평소 처리)
 * - T-429 '?' 버튼(가방 옆) = 오늘 레시피 띠(아이콘만, 판은 계속 흐름). 띠 밖 탭 = 닫고 평소 처리. 짝 없는 재료 칸 탭 = 짝 이름 안내
 * - 완성 토스트(첫 완성만 설명 2줄, 한 줄 18자), 사용 대사, 지속 효과 남은 시간 막대·끝 2초 전 깜빡임
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import { craftGuideOf, craftPhVars, craftViewOf, craftableToday, type CraftGuide, type CraftView } from '../content/craftRules';
import { craftGroupOf, type CraftRun } from '../core/day/craft';
import type { DayEvent, DaySim } from '../core';
import { LOGICAL_WIDTH } from '../config/display';
import { getDataTables } from '../data/loader';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { TILE } from '../render/tilemap';
import type { DeckLayout } from '../ui/deckLayout';
import { addPixelText, placeText, type UIText } from '../ui/pixelText';

const DEPTH = 10040;
const BAG_W = 66, BAG_H = 18, SLOT = 14, HELP = 12;
const GLINT_EVERY = 2;
const BAND_SEC = 2;
const MADE_SEC = 1.2;
const DESC_LINE = 18;

type Img = Phaser.GameObjects.Image;

interface FloorView { key: string; img: Img | null; box: Phaser.GameObjects.Rectangle | null; label: UIText | null; glint: Phaser.GameObjects.Sprite | null; phase: number }
interface SlotView { key: string; frame: Img | Phaser.GameObjects.Rectangle; icon: Img | null; iconBox: Phaser.GameObjects.Rectangle | null; iconLabel: UIText | null; dot: Img | null; barBg: Img | null; barFill: Img | null; barRect: Phaser.GameObjects.Rectangle | null; sel: Img | Phaser.GameObjects.Rectangle }

/** 설명을 한 줄 n자 이하로 나눔(띄어쓰기 기준, 최대 2줄) */
export function wrapDesc(s: string, n = DESC_LINE): string {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > n && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2).join('\n') + (lines.length > 2 ? ` ${lines.slice(2).join(' ')}` : '');
}

export class CraftFx {
  private readonly run: CraftRun;
  private readonly view: CraftView;
  private readonly tex: Phaser.Textures.Texture | null;
  private readonly floor = new Map<string, FloorView>();
  private readonly slots: SlotView[] = [];
  private readonly bagX: number;
  /** 가방 윗변 y. 기본 = 조작대 바로 위(baseY), 하단 진행 패널이 보이면 그 위로 올림(T-385 BUG-081) */
  private bagY: number;
  private readonly baseY: number;
  private readonly bagBg: Img | Phaser.GameObjects.Rectangle;
  private readonly plus: Img | Phaser.GameObjects.Rectangle;
  private band: { slot: number; options: readonly string[]; left: number; objs: Phaser.GameObjects.GameObject[]; hits: { x: number; y: number; w: number; h: number; recipe: string }[] } | null = null;
  private made: { obj: Img | Phaser.GameObjects.Rectangle; left: number } | null = null;
  private t = 0;
  private readonly guide: CraftGuide | null;
  /** '?' 버튼(가방의 빈 쪽 옆) */
  private readonly help: Img | null = null;
  private readonly helpX: number = 0;
  private strip: { left: number; objs: Phaser.GameObjects.GameObject[]; box: { x: number; y: number; w: number; h: number } } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, deck: DeckLayout, private readonly offsetX: () => number, private readonly toast: (t: string, sec?: number) => void,
    private readonly panelTop: () => number | null = () => null) {
    this.run = sim.craft!;
    this.view = craftViewOf(getDataTables());
    this.tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
    // 하단 줄 바로 위, 상황 버튼 반대쪽(T-428: 버튼 위치 오른쪽 = 가방 왼쪽 끝)
    this.bagX = deck.hand === 'left' ? LOGICAL_WIDTH - BAG_W - 2 : 2;
    this.bagY = this.baseY = deck.top - BAG_H - 2;
    const fixed = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d = 0): T => { o.setScrollFactor(0); o.setDepth(DEPTH + d); return o; };
    this.bagBg = this.has('craft/ui/bag') ? fixed(scene.add.image(this.bagX, this.bagY, ATLAS_KEY, 'craft/ui/bag').setOrigin(0, 0))
      : fixed(scene.add.rectangle(this.bagX, this.bagY, BAG_W, BAG_H, 0xffffff, 0.92).setOrigin(0, 0).setStrokeStyle(1, color('dark')));
    for (let i = 0; i < this.run.def.bag; i++) {
      const sx = this.bagX + 2 + 16 * i, sy = this.bagY + 2;
      const frame = this.has('craft/ui/slot_empty') ? fixed(scene.add.image(sx, sy, ATLAS_KEY, 'craft/ui/slot_empty').setOrigin(0, 0), 1)
        : fixed(scene.add.rectangle(sx, sy, SLOT, SLOT, 0xf4f1ea, 1).setOrigin(0, 0).setStrokeStyle(1, 0x9a9a9a), 1);
      const sel = this.has('craft/ui/slot_sel') ? fixed(scene.add.image(sx, sy, ATLAS_KEY, 'craft/ui/slot_sel').setOrigin(0, 0), 4)
        : fixed(scene.add.rectangle(sx, sy, SLOT, SLOT).setOrigin(0, 0).setStrokeStyle(1, color('point')), 4);
      sel.setVisible(false);
      this.slots.push({ key: '', frame, icon: null, iconBox: null, iconLabel: null, dot: null, barBg: null, barFill: null, barRect: null, sel });
    }
    this.plus = this.has('craft/ui/plus') ? fixed(scene.add.image(this.bagX + BAG_W / 2, this.bagY - 5, ATLAS_KEY, 'craft/ui/plus'), 3)
      : fixed(scene.add.rectangle(this.bagX + BAG_W / 2, this.bagY - 5, 7, 7, color('point')), 3);
    this.plus.setVisible(false);
    this.guide = craftGuideOf(getDataTables());
    if (this.guide?.inPlay.button && this.has('craft/ui/help') && craftableToday(this.run.def).length > 0) {
      // 가방이 왼쪽 끝이면 오른쪽 옆, 오른쪽 끝이면 왼쪽 옆
      this.helpX = this.bagX > HELP + 4 ? this.bagX - HELP - 3 : this.bagX + BAG_W + 3;
      this.help = fixed(scene.add.image(this.helpX, this.bagY + 3, ATLAS_KEY, 'craft/ui/help').setOrigin(0, 0));
    }
  }

  private has(k: string): boolean { return !!this.tex && this.tex.has(k); }
  private str(fmt: string, id: string): string { return fmt.replace('{id}', id); }
  private matName(id: string): string { return getStrings().t(this.str(this.view.str.mat, id)); }
  private itemName(id: string): string { return getStrings().t(this.str(this.view.str.name, id)); }
  private iconKey(kind: 'mat' | 'item', id: string): string { return kind === 'mat' ? `craft/${id}` : `craft/i/${id}`; }

  /** 아이콘(아트 키가 없으면 임시 사각형 + 첫 글자) */
  private icon(kind: 'mat' | 'item', id: string, x: number, y: number, depth: number, scroll: boolean, scale = 1): { img: Img | null; box: Phaser.GameObjects.Rectangle | null; label: UIText | null } {
    const k = this.iconKey(kind, id);
    const sc = (o: Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth) => { if (!scroll) o.setScrollFactor(0); o.setDepth(depth); };
    if (this.has(k)) { const img = this.scene.add.image(x, y, ATLAS_KEY, k).setScale(scale); sc(img); return { img, box: null, label: null }; }
    const box = this.scene.add.rectangle(x, y, 12 * scale, 12 * scale, kind === 'mat' ? 0xfff3c4 : 0xd8ecff, 1).setStrokeStyle(1, color('outline'));
    sc(box);
    const name = kind === 'mat' ? this.matName(id) : this.itemName(id);
    const label = addPixelText(this.scene, 0, 0, name.slice(0, 1), { role: 'label', color: color('outline') });
    placeText(label, x, y, 0.5, 0.5);
    sc(label); label.setDepth(depth + 0.5);
    return { img: null, box, label };
  }

  update(dt: number): void {
    this.t += dt;
    this.syncFloor();
    this.placeBag();
    this.syncBag();
    if (this.band) { this.band.left -= dt; if (this.band.left <= 0) this.closeBand(); }
    if (this.strip && ((this.strip.left -= dt) <= 0 || this.sim.craftBlocked)) this.closeStrip();
    if (this.made) { this.made.left -= dt; if (this.made.left <= 0) { this.made.obj.destroy(); this.made = null; } }
  }

  private syncFloor(): void {
    const live = new Set<string>();
    const ox = this.offsetX();
    for (const m of this.run.floorMats) {
      const key = `${m.id}@${m.x},${m.y}`;
      live.add(key);
      let v = this.floor.get(key);
      const x = ox + m.x * TILE + TILE / 2, y = m.y * TILE + TILE / 2;
      if (!v) {
        const ic = this.icon('mat', m.id, x, y, -690, true);
        const gk = this.view.fxSprite;
        const glint = this.has(`${gk}_0`) ? this.scene.add.sprite(x + 4, y - 4, ATLAS_KEY, `${gk}_0`).setDepth(-689).setVisible(false) : null;
        v = { key, img: ic.img, box: ic.box, label: ic.label, glint, phase: ((m.x * 7 + m.y * 3) % 20) / 10 };
        this.floor.set(key, v);
      }
      v.img?.setPosition(x, y);
      if (v.glint && this.t + v.phase >= GLINT_EVERY && Math.floor((this.t + v.phase) / GLINT_EVERY) !== Math.floor((this.t + v.phase - 1 / 60) / GLINT_EVERY)) {
        v.glint.setVisible(true);
        if (this.scene.anims.exists(this.view.fxSprite)) v.glint.play(this.view.fxSprite).once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => v!.glint?.setVisible(false));
      }
    }
    for (const [k, v] of this.floor) {
      if (live.has(k)) continue;
      v.img?.destroy(); v.box?.destroy(); v.label?.destroy(); v.glint?.destroy();
      this.floor.delete(k);
    }
  }

  /**
   * T-385(BUG-081) 하단 진행 패널('가방 챙기는 중'·미션 행동·게이트)이 보이는 동안 가방을 패널 윗변 2px 위로 올림(겹침 0).
   * 패널이 사라지면 제자리. 위치가 바뀌면 칸 아이콘은 다시 만들고 띠는 닫음(띠 탭 영역이 옛 위치 기준)
   */
  private placeBag(): void {
    const pt = this.panelTop();
    const y = pt === null ? this.baseY : Math.min(this.baseY, pt - BAG_H - 2);
    if (y === this.bagY) return;
    const dy = y - this.bagY;
    this.bagY = y;
    this.bagBg.setY(y);
    this.slots.forEach((sv) => { sv.frame.setY(y + 2); sv.sel.setY(y + 2); sv.key = '\u0000'; });
    this.plus.setY(y - 5);
    this.help?.setY(y + 3);
    this.closeStrip();
    if (this.made) this.made.obj.setY(this.made.obj.y + dy);
    this.closeBand();
  }

  private syncBag(): void {
    const mk = this.run.makeable();
    const blink = Math.floor(this.t * 4) % 2 === 0;
    this.run.bag.forEach((s, i) => {
      const sv = this.slots[i]!;
      const sx = this.bagX + 2 + 16 * i, sy = this.bagY + 2;
      const want = s ? `${s.k}:${s.id}` : '';
      if (want !== sv.key) {
        sv.key = want;
        sv.icon?.destroy(); sv.iconBox?.destroy(); sv.iconLabel?.destroy(); sv.dot?.destroy(); sv.barBg?.destroy(); sv.barFill?.destroy(); sv.barRect?.destroy();
        sv.icon = null; sv.iconBox = null; sv.iconLabel = null; sv.dot = null; sv.barBg = null; sv.barFill = null; sv.barRect = null;
        if (s) {
          const ic = this.icon(s.k, s.id, sx + 7, sy + 7, DEPTH + 2, false);
          sv.icon = ic.img; sv.iconBox = ic.box; sv.iconLabel = ic.label;
          if (s.k === 'item') {
            const r = this.run.recipe(s.id);
            const g = r ? craftGroupOf(r.fx.t) : 'mission';
            const dk = `craft/ui/dot_${g}`;
            if (this.has(dk)) sv.dot = this.scene.add.image(sx + SLOT - 3, sy + 3, ATLAS_KEY, dk).setScrollFactor(0).setDepth(DEPTH + 3);
          }
        }
        if (sv.frame instanceof Phaser.GameObjects.Image) sv.frame.setFrame(s ? (s.k === 'mat' ? 'craft/ui/slot_mat' : 'craft/ui/slot_item') : 'craft/ui/slot_empty');
        else sv.frame.setStrokeStyle(1, s?.k === 'item' ? color('outline') : 0x9a9a9a);
      }
      // 지속 효과 남은 시간 막대(칸 아래쪽), 끝나기 endWarnSec 전 깜빡임
      if (s && s.k === 'item' && s.active) {
        const ratio = Math.max(0, Math.min(1, s.left / Math.max(1e-6, s.total)));
        if (this.has('craft/ui/bar_bg') && this.has('craft/ui/bar_fill')) {
          if (!sv.barBg) sv.barBg = this.scene.add.image(sx + 1, sy + SLOT - 4, ATLAS_KEY, 'craft/ui/bar_bg').setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 3);
          if (!sv.barFill) sv.barFill = this.scene.add.image(sx + 2, sy + SLOT - 3, ATLAS_KEY, 'craft/ui/bar_fill').setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 4);
          sv.barFill.setCrop(0, 0, Math.max(0, Math.round(10 * ratio)), 1);
        } else {
          if (!sv.barRect) sv.barRect = this.scene.add.rectangle(sx + 2, sy + SLOT - 3, 10, 1, color('point')).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 4);
          sv.barRect.width = Math.max(0, Math.round(10 * ratio));
        }
        const ending = s.left <= this.run.def.endWarnSec;
        const on = !ending || blink;
        sv.icon?.setAlpha(on ? 1 : 0.35); sv.iconBox?.setAlpha(on ? 1 : 0.35);
      } else { sv.icon?.setAlpha(1); sv.iconBox?.setAlpha(1); }
      sv.sel.setVisible(mk.has(i) && blink);
    });
    this.plus.setVisible(mk.size > 0);
  }

  /**
   * T-385(BUG-082) 띠 밖 탭이면 띠만 닫음(그 탭은 호출한 쪽이 평소대로 처리). 패드·행동 버튼처럼 hit()보다 먼저
   * 처리되는 입력도 사양 §2-3 '띠 밖 탭 = 띠 닫힘'을 지키도록 입력 맨 앞에서 부름
   */
  dismissBandOutside(x: number, y: number): void {
    if (this.strip && !this.onHelp(x, y) && !this.inStrip(x, y)) this.closeStrip();
    if (!this.band) return;
    if (this.band.hits.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) return;
    this.closeBand();
  }

  /** 가방·띠 탭. 처리했으면 true(HUD 탭 = 화면 탭·정지로 치지 않음). 띠 밖 탭은 띠만 닫고 false */
  hit(x: number, y: number): boolean {
    if (this.onHelp(x, y)) {
      if (this.strip) this.closeStrip();
      else if (this.sim.craftBlocked) this.toast(getStrings().t('craft.blocked'), 1);
      else this.openStrip();
      return true;
    }
    if (this.inStrip(x, y)) return true;
    if (this.band) {
      const h = this.band.hits.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
      if (h) { const slot = this.band.slot; this.closeBand(); this.afterTap(this.sim.craftChoose(slot, h.recipe)); return true; }
      this.closeBand();
    }
    if (x < this.bagX || x >= this.bagX + BAG_W || y < this.bagY - 2 || y >= this.bagY + BAG_H + 1) return false;
    const i = Math.floor((x - this.bagX - 1) / 16);
    if (i < 0 || i >= this.run.def.bag) return true;
    const r = this.sim.craftTap(i);
    this.afterTap(r);
    if (r.kind === 'none') this.needHint(i);
    return true;
  }

  /** '?' 누르는 영역: 그림보다 넓게(가방 쪽은 가방 칸이 우선) */
  private onHelp(x: number, y: number): boolean {
    if (!this.help) return false;
    const right = this.helpX > this.bagX;
    return x >= this.helpX - (right ? 2 : 6) && x < this.helpX + HELP + (right ? 6 : 2) && y >= this.bagY - 4 && y < this.bagY + BAG_H + 2;
  }

  private inStrip(x: number, y: number): boolean {
    const b = this.strip?.box;
    return !!b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  }

  /** 짝 없는 재료 칸 탭: 오늘 재료 중 짝 이름(짝이 둘이면 앞 레시피) */
  private needHint(i: number): void {
    const s = this.run.bag[i];
    if (!this.guide?.inPlay.matTapHint || s?.k !== 'mat') return;
    const r = craftableToday(this.run.def).find((x) => x.in.includes(s.id));
    if (r) this.toast(getStrings().t('craft.guide.need', { a: this.matName(s.id), b: this.matName(r.in[0] === s.id ? r.in[1] : r.in[0]) }), 1);
  }

  /** 오늘 레시피 띠(재료 + 재료 → 결과, 아이콘만) */
  private openStrip(): void {
    this.closeBand();
    this.closeStrip();
    const list = craftableToday(this.run.def), ROW = 15, w = 66, h = list.length * ROW + 5;
    const x = Math.max(2, Math.min(LOGICAL_WIDTH - w - 2, this.bagX)), y = this.bagY - h - 3;
    const s = this.scene, objs: Phaser.GameObjects.GameObject[] = [];
    objs.push(s.add.rectangle(x, y, w, h, 0xffffff, 0.96).setOrigin(0, 0).setStrokeStyle(1, color('dark')).setScrollFactor(0).setDepth(DEPTH + 10));
    const g = s.add.graphics().setScrollFactor(0).setDepth(DEPTH + 11).fillStyle(color('dark'), 1);
    objs.push(g);
    list.forEach((r, k) => {
      const cy = y + 3 + ROW * k + 7;
      for (const ic of [this.icon('mat', r.in[0], x + 10, cy, DEPTH + 12, false), this.icon('mat', r.in[1], x + 31, cy, DEPTH + 12, false), this.icon('item', r.id, x + 55, cy, DEPTH + 12, false)]) {
        for (const o of [ic.img, ic.box, ic.label]) if (o) objs.push(o);
      }
      g.fillRect(x + 19, cy, 3, 1).fillRect(x + 20, cy - 1, 1, 3).fillRect(x + 40, cy, 3, 1).fillTriangle(x + 43, cy - 2, x + 43, cy + 3, x + 46, cy + 0.5);
    });
    this.strip = { left: this.guide?.inPlay.stripSec ?? 3, objs, box: { x, y, w, h } };
  }

  private closeStrip(): void {
    if (!this.strip) return;
    for (const o of this.strip.objs) o.destroy();
    this.strip = null;
  }

  private afterTap(r: ReturnType<DaySim['craftTap']>): void {
    if (r.kind === 'choose') this.openBand(r.slot, r.options);
  }

  private openBand(slot: number, options: readonly string[]): void {
    this.closeBand();
    this.closeStrip();
    const str = getStrings();
    const objs: Phaser.GameObjects.GameObject[] = [];
    const w = 84, h = 34;
    const bx = Math.max(2, Math.min(LOGICAL_WIDTH - w - 2, this.bagX + BAG_W - w)), by = this.bagY - h - 3;
    objs.push(this.scene.add.rectangle(bx, by, w, h, 0xffffff, 0.96).setOrigin(0, 0).setStrokeStyle(1, color('dark')).setScrollFactor(0).setDepth(DEPTH + 10));
    const title = addPixelText(this.scene, 0, 0, str.t('craft.pick_one'), { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(DEPTH + 11);
    placeText(title, bx + w / 2, by + 7, 0.5, 0.5);
    objs.push(title);
    const hits: { x: number; y: number; w: number; h: number; recipe: string }[] = [];
    options.slice(0, 2).forEach((rid, k) => {
      const cx = bx + w / 2 + (k === 0 ? -16 : 16), cy = by + 23;
      const ic = this.icon('item', rid, cx, cy, DEPTH + 12, false);
      for (const o of [ic.img, ic.box, ic.label]) if (o) objs.push(o);
      hits.push({ x: cx - 12, y: cy - 10, w: 24, h: 20, recipe: rid });
    });
    this.band = { slot, options, left: BAND_SEC, objs, hits };
  }

  private closeBand(): void {
    if (!this.band) return;
    for (const o of this.band.objs) o.destroy();
    this.band = null;
  }

  onEvent(e: DayEvent): void {
    const str = getStrings();
    const sfx = this.view.sfx;
    switch (e.type) {
      case 'craftPick': audio.sfx(sfx['pick']); this.toast(str.t('craft.picked', { name: this.matName(e.id) }), 1); break;
      case 'craftFull': audio.sfx(sfx['full']); this.toast(str.t('craft.bag_full'), 1.2); break;
      case 'craftBlocked': this.toast(str.t('craft.blocked'), 1); break;
      case 'craftMake': {
        audio.sfx(sfx['make']);
        const r = this.run.recipe(e.recipe);
        let text = str.t('craft.made', { name: this.itemName(e.recipe) });
        if (e.first && r) text += `\n${wrapDesc(str.t(this.str(this.view.str.desc, r.id), craftPhVars(this.view, r)))}`;
        this.toast(text, e.first ? 2.4 : MADE_SEC);
        // 완성 아이콘 ×2(정수 배율) 가방 위에 잠깐
        this.made?.obj.destroy();
        const ic = this.icon('item', e.recipe, this.bagX + 2 + 16 * e.slot + 7, this.bagY - 14, DEPTH + 8, false, 2);
        ic.label?.destroy();
        this.made = { obj: (ic.img ?? ic.box)!, left: MADE_SEC };
        break;
      }
      case 'craftUse': audio.sfx(sfx['use']); this.toast(str.t(this.str(this.view.str.line, e.recipe)), 1); break;
      case 'craftEnd': audio.sfx(sfx['end']); this.toast(str.t('craft.end', { name: this.itemName(e.recipe) }), 1.2); break;
      default: break;
    }
  }

  /** 개발 자동화: 깜빡이는 첫 칸(없으면 첫 만든 물건 칸)을 톡 */
  devTapFirst(choose = true): string {
    const mk = [...this.run.makeable()];
    const i = mk[0] ?? this.run.bag.findIndex((s) => s?.k === 'item' && !s.active);
    if (i < 0) return 'none';
    const r = this.sim.craftTap(i);
    this.afterTap(r);
    if (r.kind === 'choose' && this.band && choose) { const h = this.band.hits[0]!; this.hit(h.x + 1, h.y + 1); return `chose:${h.recipe}`; }
    return `${r.kind}${'recipe' in r ? `:${r.recipe}` : ''}`;
  }

  destroy(): void {
    this.closeBand();
    this.closeStrip();
  }
}

/** 첫 시드 배치 날 인트로 카드 한 줄(craft.notice) */
export function craftNoticeLine(sim: DaySim): string {
  const d = sim.craft?.def;
  return d && d.mode === 'seed' && d.day === d.noticeDay ? getStrings().t('craft.notice') : '';
}
