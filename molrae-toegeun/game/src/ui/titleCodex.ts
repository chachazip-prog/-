import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import type { TitlesDef } from '../core/day/fun';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { UiButton } from './button';
import { addPixelText, placeText, setPixelText, setWrap } from './pixelText';
import { modalPanel } from './v4ui';

interface Str { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string }

/** 카드 배치(ui/title_card 80×24, 글자 영역 (22, 8) 52×11 → 글자 가운데 (48, 13)). 표시 기준값 */
const CARD_W = 80, CARD_H = 24, GAP_Y = 1, COLS = 2;

/**
 * T-204 도감 '칭호' 칸(간단판): 데이터 fun.titles 20종을 2열 카드로. 받은 것 = ui/title_card + 이름, 못 받은 것 = _locked + ???(codex.locked).
 * 카드를 톡하면 아래 줄에 설명(받은 것만). 아트가 없으면 사각형. 반환: { hit, destroy } (openPicker와 같은 모달 규약)
 */
export function openTitleCodex(scene: Phaser.Scene, def: TitlesDef, owned: readonly string[], str: Str, opts: { depth?: number; onClose?: () => void; titleKey?: string } = {}): { hit: (x: number, y: number) => boolean; destroy: () => void } {
  const depth = opts.depth ?? 30000;
  // T-335: 22종(11줄)부터 이미 320을 넘었다(22+11×25+48=345). 화면에 들어가는 줄 수로 쪽을 나누고 ◀ n/m ▶ 톡으로 넘긴다(키보드 없음)
  const head = 22, descH = 26, pagerH = 22, closeH = 24;
  const rowsAll = Math.ceil(def.list.length / COLS);
  const fitRows = Math.floor((LOGICAL_HEIGHT - 4 - head - descH - closeH) / (CARD_H + GAP_Y));
  const paged = rowsAll > fitRows;
  const rowsPer = paged ? Math.max(1, Math.floor((LOGICAL_HEIGHT - 4 - head - descH - closeH - pagerH) / (CARD_H + GAP_Y))) : rowsAll;
  const perPage = rowsPer * COLS;
  const pages = Math.max(1, Math.ceil(def.list.length / perPage));
  const height = head + rowsPer * (CARD_H + GAP_Y) + descH + (paged ? pagerH : 0) + closeH;
  const top = Math.max(2, Math.round((LOGICAL_HEIGHT - height) / 2));
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const has = (f: string) => scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has(f);
  const have = def.list.filter((t) => owned.includes(t.id)).length;
  const title = addPixelText(scene, 0, 0, `${str.t(opts.titleKey ?? 'codex.titles')} ${have}/${def.list.length}`, { role: 'body', color: color('outline') }).setDepth(depth + 2).setScrollFactor(0);
  placeText(title, LOGICAL_WIDTH / 2, top + 11, 0.5, 0.5);
  objs.push(title);
  const x0 = Math.round((LOGICAL_WIDTH - COLS * CARD_W - 4) / 2);
  let cards: { x: number; y: number; id: string; got: boolean }[] = [];
  let cardObjs: Phaser.GameObjects.GameObject[] = [];
  const descY = top + head + rowsPer * (CARD_H + GAP_Y) + 4;
  const desc = addPixelText(scene, 0, 0, '', { role: 'label', color: color('dark'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(desc, LOGICAL_WIDTH - 32);
  objs.push(desc);
  const pagerY = descY - 4 + descH;
  const prev = paged ? new UiButton(scene, 20, pagerY, 28, 18, '◀', { depth: depth + 2, style: 'normal', role: 'label' }) : null;
  const next = paged ? new UiButton(scene, LOGICAL_WIDTH - 48, pagerY, 28, 18, '▶', { depth: depth + 2, style: 'normal', role: 'label' }) : null;
  const pageLbl = paged ? addPixelText(scene, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(depth + 2).setScrollFactor(0) : null;
  if (pageLbl) objs.push(pageLbl);
  let page = 0;
  const draw = () => {
    for (const o of cardObjs) o.destroy();
    cardObjs = []; cards = [];
    def.list.slice(page * perPage, (page + 1) * perPage).forEach((t, i) => {
      const x = x0 + (i % COLS) * (CARD_W + 4), y = top + head + Math.floor(i / COLS) * (CARD_H + GAP_Y);
      const got = owned.includes(t.id);
      const frame = got ? 'ui/title_card' : 'ui/title_card_locked';
      if (has(frame)) cardObjs.push(scene.add.image(x, y, ATLAS_KEY, frame).setOrigin(0, 0).setDepth(depth + 2).setScrollFactor(0));
      else cardObjs.push(scene.add.rectangle(x, y, CARD_W, CARD_H, got ? 0xffffff : color('light'), 1).setOrigin(0, 0).setStrokeStyle(1, color('mid')).setDepth(depth + 2).setScrollFactor(0));
      const name = got && str.has(t.nameKey) ? str.t(t.nameKey, t.nv) : (str.has('codex.locked') ? str.t('codex.locked') : '???');
      const tx = addPixelText(scene, 0, 0, name, { role: 'label', color: got ? color('outline') : color('mid') }).setDepth(depth + 3).setScrollFactor(0);
      placeText(tx, x + (has(frame) ? 48 : CARD_W / 2), y + 13, 0.5, 0.5);
      cardObjs.push(tx);
      cards.push({ x, y, id: t.id, got });
    });
    setPixelText(desc, '');
    if (pageLbl) { setPixelText(pageLbl, `${page + 1}/${pages}`); placeText(pageLbl, LOGICAL_WIDTH / 2, pagerY + 9, 0.5, 0.5); }
    prev?.setEnabled(page > 0); next?.setEnabled(page < pages - 1);
  };
  draw();
  const close = new UiButton(scene, 20, top + height - 24, LOGICAL_WIDTH - 40, 20, str.has('shop.close') ? str.t('shop.close') : '닫기', { depth: depth + 2, style: 'normal', role: 'label' });
  const destroy = () => { for (const o of [...objs, ...cardObjs]) o.destroy(); close.destroy(); prev?.destroy(); next?.destroy(); };
  return {
    hit: (px, py) => {
      if (close.contains(px, py)) { destroy(); opts.onClose?.(); return true; }
      if (prev?.contains(px, py)) { if (page > 0) { page--; draw(); } return true; }
      if (next?.contains(px, py)) { if (page < pages - 1) { page++; draw(); } return true; }
      const c = cards.find((k) => px >= k.x && px < k.x + CARD_W && py >= k.y && py < k.y + CARD_H);
      if (c) {
        const t = def.list.find((x) => x.id === c.id);
        setPixelText(desc, c.got && t?.descKey && str.has(t.descKey) ? str.t(t.descKey) : (str.has('codex.locked') ? str.t('codex.locked') : '???'));
        placeText(desc, LOGICAL_WIDTH / 2, descY, 0.5, 0);
      }
      return true; // 모달: 바깥 톡은 삼킴
    },
    destroy,
  };
}
