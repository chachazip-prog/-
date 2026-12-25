/**
 * T-343 목표 아이콘 한 줄(사양 §3-4 결과 화면 resultRow, §3-5 근무 시작 배너 bannerRow).
 * 아이콘 12px + (결과) 체크 8px 또는 회색 빈 칸, 도장(결과 표시 글자). 빨강·가위표 없음. 표시 전용(보상·판정 무관)
 */
import Phaser from 'phaser';
import type { DayGoals } from '../content/goals';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, placeText, setWrap, textBox, type UIText } from '../ui/pixelText';

/** 목표 아이콘(12px). 인물처럼 큰 프레임은 머리 12px만 잘라 (x, y) 가운데에. 20×26은 눈·턱이 들어오게 2줄 내려 자르고, 폭은 16px(옆 체크칸에 안 겹침, BUG-078) */
export function goalIcon(s: Phaser.Scene, x: number, y: number, f: string, depth: number): Phaser.GameObjects.Image {
  // 시트에 기준점(발밑)이 있는 소품도 가운데로 맞춤
  const im = s.add.image(x, y, ATLAS_KEY, f).setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(depth);
  if (im.height > 12) {
    const top = Math.max(0, im.height - 24), w = Math.min(im.width, 16);
    im.setCrop((im.width - w) / 2, top, w, 12).setOrigin(0.5, (top + 6) / im.height);
  }
  return im;
}

/** 결과 패널 글자에서 목표 줄 자리(공백 두 칸 한 줄) */
export const GOAL_ROW = '  ';

/** 가운데 (cx, cy)에 한 줄. marks 없으면 아이콘만(배너). 반환 = 만든 오브젝트(호출 쪽이 정리) */
export function drawGoalRow(s: Phaser.Scene, cx: number, cy: number, g: DayGoals, depth: number, marks: { done: readonly boolean[]; mark: string | null; caught: boolean } | null, bg = false): Phaser.GameObjects.GameObject[] {
  const tex = s.textures.exists(ATLAS_KEY) ? s.textures.get(ATLAS_KEY) : null;
  const has = (f: string) => !!tex && tex.has(f);
  const out: Phaser.GameObjects.GameObject[] = [];
  const ICON = 12, CHK = marks ? 10 : 0, GAP = 6;
  const items = g.lines.map((l) => l.icons.find(has) ?? null);
  const mt = marks?.mark ? addPixelText(s, 0, 0, marks.mark, { role: 'label', color: color(marks.caught ? 'dark' : 'green_sh') }).setScrollFactor(0).setDepth(depth + 1) : null;
  const stampW = marks && g.special ? (has('ui/coupon_stamp') ? 10 : 0) + (mt ? 2 + Math.ceil(textBox(mt).w) : 0) : 0;
  const w = items.length * (ICON + CHK) + Math.max(0, items.length - 1) * GAP + (stampW ? GAP + stampW : 0);
  let x = Math.round(cx - w / 2);
  const y = Math.round(cy);
  const gr = s.add.graphics().setScrollFactor(0).setDepth(depth);
  out.push(gr);
  if (bg) gr.fillStyle(0xffffff, 0.94).fillRect(x - 4, y - 8, w + 8, 16).lineStyle(1, color('dark'), 1).strokeRect(x - 3.5, y - 7.5, w + 7, 15);
  items.forEach((ic, i) => {
    if (ic) out.push(goalIcon(s, x + ICON / 2, y, ic, depth + 1));
    x += ICON;
    if (marks) {
      const bx = x + 2, by = y - 4;
      if (marks.done[i] && has('ui/item_check')) out.push(s.add.image(bx, by, ATLAS_KEY, 'ui/item_check').setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 1));
      else if (marks.done[i]) gr.fillStyle(color('green'), 1).fillRect(bx, by, 8, 8);
      else gr.fillStyle(color('light'), 1).fillRect(bx, by, 8, 8).lineStyle(1, color('mid'), 1).strokeRect(bx + 0.5, by + 0.5, 7, 7);
      x += CHK;
    }
    x += GAP;
  });
  if (stampW) {
    if (has('ui/coupon_stamp')) { out.push(s.add.image(x + 5, y, ATLAS_KEY, 'ui/coupon_stamp').setScrollFactor(0).setDepth(depth + 1)); x += 12; }
    if (mt) placeText(mt, x, y, 0, 0.5);
  }
  if (mt) { if (stampW) out.push(mt); else mt.destroy(); }
  return out;
}

/** 결과 패널 글자(t, 줄 목록 lines)의 GOAL_ROW 자리에 목표 줄. 앞 줄들의 실제 높이(줄바꿈 포함)를 재서 위치를 맞춤 */
export function goalRowInPanel(s: Phaser.Scene, t: UIText, lines: readonly string[], g: DayGoals, depth: number, marks: { done: readonly boolean[]; mark: string | null; caught: boolean }): Phaser.GameObjects.GameObject[] {
  const k = lines.indexOf(GOAL_ROW);
  if (k < 0) return [];
  const probe = addPixelText(s, 0, 0, [...lines.slice(0, k), '가'].join('\n'), { role: 'label', align: 'center', lineSpacing: t instanceof Phaser.GameObjects.BitmapText ? t.lineSpacing : 3 });
  setWrap(probe, (t instanceof Phaser.GameObjects.BitmapText ? t.maxWidth : 0) || 144);
  const h = textBox(probe).h;
  probe.destroy();
  return drawGoalRow(s, 90, textBox(t).y + h - 4, g, depth, marks);
}
