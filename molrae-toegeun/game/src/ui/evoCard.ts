/**
 * T-429(REQ-053 §1-4) 진화 전후 카드: 왼쪽 이전 모습 → 오른쪽 새 모습(2배) + 한 줄. 승진 결과 화면·타이틀 따라잡기 공용.
 * 화면을 막지 않는다: 아무 데나 톡 = 닫힘(그 톡은 호출한 쪽이 평소대로 처리), 두지 않아도 잠시 뒤 스스로 닫힘.
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import type { EvoDef, EvoLook } from '../content/evoRules';
import type { StorageAdapter } from '../platform';
import { color } from '../render/palette';
import { evoTexture } from '../render/evoSprite';
import { addPixelText, placeText, setWrap, textBox } from './pixelText';

/** 바뀐 뒤 읽을 시간(초). 화면 표시 기준값 */
const READ_SEC = 2.6;
const PAD = 8, FIG_W = 40, FIG_H = 52;

export interface EvoCard { readonly close: () => void }

export function openEvoCard(scene: Phaser.Scene, o: { playerKey: string; def: EvoDef; from: EvoLook; to: EvoLook; title: string; line?: string | undefined; cy: number; depth: number }): EvoCard | null {
  const a = evoTexture(scene, o.playerKey, o.def, o.from), b = evoTexture(scene, o.playerKey, o.def, o.to);
  if (!a || !b) return null;
  const str = getStrings(), D = o.depth, cx = LOGICAL_WIDTH / 2, w = LOGICAL_WIDTH - 24;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const fix = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(x: T, d: number): T => { x.setScrollFactor(0); x.setDepth(D + d); objs.push(x); return x; };
  const text = (s: string, role: 'body' | 'label', c: string) => setWrap(fix(addPixelText(scene, 0, 0, s, { role, color: color(c), align: 'center', lineSpacing: 2 }), 2), w - PAD * 2);
  const title = text(o.title, 'body', 'outline'), line = o.line ? text(o.line, 'label', 'dark') : null;
  const names = [o.from, o.to].map((l) => text(str.t(l.nameKey), 'label', 'dark'));
  const th = textBox(title).h, lh = line ? textBox(line).h + 6 : 0;
  const h = PAD + th + 6 + FIG_H + 14 + lh + PAD, top = Math.round(o.cy - h / 2);
  fix(scene.add.rectangle(cx - w / 2, top, w, h, 0xffffff, 1).setOrigin(0, 0).setStrokeStyle(2, color('outline')), 0);
  placeText(title, cx, top + PAD, 0.5, 0);
  const foot = top + PAD + th + 6 + FIG_H, xs = [cx - 38, cx + 38] as const;
  const g = fix(scene.add.graphics(), 1);
  for (const x of xs) g.fillStyle(color('light'), 1).fillEllipse(x, foot - 1, 30, 6);
  g.fillStyle(color('dark'), 1).fillRect(cx - 8, foot - 28, 9, 4).fillTriangle(cx + 1, foot - 32, cx + 1, foot - 20, cx + 8, foot - 26);
  names.forEach((n, i) => placeText(n, xs[i]!, foot + 3, 0.5, 0));
  if (line) placeText(line, cx, foot + 14 + 4, 0.5, 0);
  fix(scene.add.image(xs[0] - FIG_W / 2, foot - FIG_H, a).setOrigin(0, 0).setScale(2), 2);
  // 새 모습: 그림자로 있다가 바뀜(번쩍임 없음)
  const next = fix(scene.add.image(xs[1] - FIG_W / 2, foot - FIG_H, b).setOrigin(0, 0).setScale(2).setTintFill(color('mid')), 2);
  const spark = fix(scene.add.graphics(), 3);
  const reveal = scene.time.delayedCall(o.def.promo.sec * 500, () => {
    next.clearTint();
    if (audio.knows('sfx_mission_complete')) audio.sfx('sfx_mission_complete', 0.6);
    spark.fillStyle(color('point2'), 1);
    for (const [dx, dy] of [[-22, -44], [22, -50], [24, -14], [-23, -18]] as const) spark.fillRect(xs[1] + dx - 2, foot + dy, 5, 1).fillRect(xs[1] + dx, foot + dy - 2, 1, 5);
  });
  const sparkOff = scene.time.delayedCall(o.def.promo.sec * 1000, () => spark.setVisible(false));
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    for (const t of [reveal, sparkOff, auto]) t.remove();
    for (const x of objs) x.destroy();
  };
  const auto = scene.time.delayedCall((o.def.promo.sec + READ_SEC) * 1000, close);
  return { close };
}

/** 마지막으로 전후 카드를 보여 준 직급 순서(mt.look.seen, 기기에만). 없으면 null */
export async function loadLookSeen(s: StorageAdapter, def: EvoDef): Promise<number | null> {
  try { const v = Number(await s.getItem(def.seenKey)); return Number.isInteger(v) && v > 0 ? v : null; } catch { return null; }
}
export async function saveLookSeen(s: StorageAdapter, def: EvoDef, order: number): Promise<void> {
  try { await s.setItem(def.seenKey, String(order)); } catch { /* 다음에 한 번 더 보여도 무해 */ }
}
