/**
 * T-429(REQ-053 ②) 출근 준비 [오늘 근무][주섬주섬] 탭. 주섬주섬 탭 = 정보 줄 자리(탭 아래 ~ [출근!] 위)를 흰 판으로 덮고 그날 재료·레시피를 보여 줌.
 * 기존 배치(prepLayout)는 건드리지 않는다. 그날 재료 = 판 배치와 같은 정의(content.craft, 대표님 날 1개 뺀 뒤).
 * 처음 보는 레시피가 있는 날·튜토리얼 날은 이 탭으로 열림.
 */
import Phaser from 'phaser';
import { LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { craftGuideOf, craftPhVars, craftViewOf, craftableToday } from '../content/craftRules';
import type { CraftDayDef } from '../core/day/craft';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addCraftSeen, loadCraftSeen, type CraftSeen } from '../state/craftSeen';
import { addPixelText, placeText, setWrap, textBox, type UIText } from '../ui/pixelText';

/** 탭 줄: 일차 줄 아래 ~ 정보 줄 위. 누르는 영역은 위아래로 넓힘 */
const TAB = { y: 28, h: 9, x: 8, w: 62, gap: 3, hitTop: 18, hitBottom: 40 } as const;
const DEPTH = 40;

export interface PrepCraft {
  /** 탭을 눌렀으면 true. 조합 탭이 열려 있으면 덮은 자리의 톡도 먹음 */
  hit(x: number, y: number): boolean;
}

/** 조합 안내를 그리는 날인가(제목 줄을 탭만큼 당기는 데 씀) */
export function prepCraftOn(def: CraftDayDef | null | undefined): def is CraftDayDef {
  return !!def && craftGuideOf(getDataTables()) !== null && craftableToday(def).length > 0;
}

/** bottom = [출근!] 윗변. onTab = 탭이 바뀜(조합 탭이면 마지막 줄 아래 끝 y, 아니면 null) */
export function createPrepCraft(scene: Phaser.Scene, def: CraftDayDef, bottom: number, onTab: (contentEnd: number | null) => void = () => undefined): PrepCraft {
  const T = getDataTables(), guide = craftGuideOf(T)!, view = craftViewOf(T), str = getStrings(), store = getPlatform().storage;
  const recipes = craftableToday(def).slice(0, guide.prep.maxRecipes);
  const tabG = scene.add.graphics().setDepth(DEPTH - 10);
  const tabs = ['craft.guide.tab_info', 'craft.guide.tab_craft'].map((k, i) => {
    const x = TAB.x + i * (TAB.w + TAB.gap);
    const t = addPixelText(scene, 0, 0, str.t(k), { role: 'label', color: color('outline') }).setDepth(DEPTH - 9);
    placeText(t, x + TAB.w / 2, TAB.y + TAB.h / 2, 0.5, 0.5);
    return { x, t };
  });
  let sel = 0;
  let seen: CraftSeen | null = null;
  let paneEnd = 0;
  let pane: Phaser.GameObjects.GameObject[] = [];

  const drawTabs = () => {
    tabG.clear();
    tabs.forEach((tb, i) => {
      const on = i === sel;
      tabG.fillStyle(on ? color('cool') : color('light'), 1).fillRect(tb.x, TAB.y - 1, TAB.w, TAB.h + 1);
      tb.t.setAlpha(on ? 1 : 0.7);
      // 다른 탭에 볼 레시피가 있다는 점(레시피 수)
      if (i === 1 && !on) for (let k = 0; k < recipes.length; k++) tabG.fillStyle(color('outline'), 1).fillRect(tb.x + TAB.w + 4 + k * 4, TAB.y + 4, 2, 2);
    });
  };

  const drawPane = (was: CraftSeen) => {
    const x0 = 12, W = LOGICAL_WIDTH - x0 * 2, top = TAB.y + TAB.h, end = bottom - 2;
    const add = <O extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(o: O, d = 1): O => { o.setDepth(DEPTH + d); pane.push(o); return o; };
    const text = (s: string, y: number, c = 'outline', x = x0, w = W): UIText => {
      const t = add(addPixelText(scene, 0, 0, s, { role: 'label', color: color(c), lineSpacing: 1 }), 2);
      setWrap(t, w);
      return placeText(t, x, y, 0, 0);
    };
    const icon = (k: string, x: number, y: number) => { if (scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has(k)) add(scene.add.image(x, y, ATLAS_KEY, k), 2); };
    const name = (fmt: string, id: string) => str.t(fmt.replace('{id}', id));
    // withNames: 재료 이름 줄까지. 넘치면 아이콘만(사양 §2-2)
    const draw = (withNames: boolean): number => {
      for (const o of pane) o.destroy();
      pane = [];
      const g = add(scene.add.graphics(), 1);
      // 아래 화면(정보 줄·아이템 칸)을 덮음. 아이템 칸이 판 테두리 밖까지 나오므로 오른쪽 여백·테두리도 다시 그림
      g.fillStyle(color('wall'), 1).fillRect(LOGICAL_WIDTH - 5, top, 5, end - top).fillStyle(0xffffff, 1).fillRect(5, top, LOGICAL_WIDTH - 10, end - top)
        .fillStyle(color('dark'), 1).fillRect(LOGICAL_WIDTH - 5, top, 1, end - top);
      let y = top + 5;
      if (guide.prep.showMats) {
        text(str.t('craft.guide.mats'), y);
        y += 13;
        def.kit.forEach((m, i) => { g.fillStyle(color('light'), 1).fillRect(x0 + i * 20, y, 16, 16); icon(`craft/${m}`, x0 + 8 + i * 20, y + 8); });
        y += 21;
      }
      text(str.t('craft.guide.recipes'), y);
      y += 14;
      for (const r of recipes) {
        g.fillStyle(color('light'), 1).fillRect(x0, y, W, 1);
        y += 3;
        const cy = y + 6;
        icon(`craft/${r.in[0]}`, x0 + 6, cy); icon(`craft/${r.in[1]}`, x0 + 25, cy); icon(`craft/i/${r.id}`, x0 + 46, cy);
        g.fillStyle(color('dark'), 1).fillRect(x0 + 14, cy, 3, 1).fillRect(x0 + 15, cy - 1, 1, 3)
          .fillRect(x0 + 33, cy, 3, 1).fillTriangle(x0 + 36, cy - 2, x0 + 36, cy + 3, x0 + 39, cy + 0.5);
        const nm = text(name(view.str.name, r.id), cy - 5, 'outline', x0 + 54, W - 50);
        if (!was.ids.includes(r.id)) { const nb = textBox(nm); text(str.t('craft.guide.new'), cy - 5, 'point', nb.x + nb.w + 3, 40); }
        y += 15;
        if (withNames) { const f = text(str.t('craft.guide.formula', { a: name(view.str.mat, r.in[0]), b: name(view.str.mat, r.in[1]) }), y, 'dark'); y += textBox(f).h + 2; }
        const d = text(str.t(view.str.desc.replace('{id}', r.id), craftPhVars(view, r)), y);
        y += textBox(d).h + 4;
      }
      g.fillStyle(color('light'), 1).fillRect(x0, y, W, 1);
      const ft = text(str.t(was.opens < guide.prep.footerFirstN ? guide.prep.footerKey : 'craft.notice'), y + 4, 'dark');
      return y + 4 + textBox(ft).h;
    };
    paneEnd = draw(true);
    if (paneEnd > end) paneEnd = draw(false);
  };

  const select = (i: number) => {
    if (i === sel) return;
    sel = i;
    for (const o of pane) o.destroy();
    pane = [];
    if (i === 1 && seen) {
      drawPane(seen);
      // 이 화면에 있는 동안은 '처음!'을 유지하고 저장만 함
      void addCraftSeen(store, guide.seenKey, seen, recipes.map((r) => r.id));
    }
    drawTabs();
    onTab(i === 1 && pane.length > 0 ? paneEnd : null);
  };

  drawTabs();
  void loadCraftSeen(store, guide.seenKey).then((s) => {
    if (!scene.scene.isActive()) return;
    seen = s;
    const fresh = recipes.some((r) => !s.ids.includes(r.id));
    if ((def.mode === 'tut' && guide.tutAutoOpen) || (guide.prep.autoOpen && fresh)) select(1);
  });

  return {
    hit: (x, y) => {
      if (y >= TAB.hitTop && y < TAB.hitBottom) {
        const i = tabs.findIndex((tb) => x >= tb.x - 2 && x < tb.x + TAB.w + 1);
        if (i >= 0 && seen) select(i);
        return true;
      }
      return sel === 1 && y < bottom - 2;
    },
  };
}
