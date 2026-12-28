/**
 * T-455(D-295) 들킨 순간 사진: 버럭하는 상사와 놀란 내 얼굴을 한 장에. 화면에 그린 뒤 그 영역만 캡처해 크게 키운다.
 * 회사 이름·성별 값·시설 대사는 넣지 않음(D-136·D-091·shareCard 규칙). 보상 없음(D-021).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { headKey, type Mood } from '../render/bigHead';
import { evoNow, evoTexture } from '../render/evoSprite';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, placeText, setWrap, textBox } from './pixelText';
import { grabArea } from '../render/hiRes';

export const PHOTO = { x: 12, y: 34, w: 156, h: 190, scale: 6 } as const;
type Obj = Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics | ReturnType<typeof addPixelText>;

export interface PhotoText { readonly title: string; readonly boss: string; readonly me: string; readonly foot: string }

/** 카드를 그리고 지우는 함수를 돌려줌. depth부터 +9까지 씀 */
export function drawPhotoCard(s: Phaser.Scene, depth: number, playerKey: string, bossKey: string, t: PhotoText): () => void {
  const all: Obj[] = [], tex = s.textures.get(ATLAS_KEY), { x, y, w, h } = PHOTO;
  const add = <T extends Obj>(o: T, d: number): T => { o.setScrollFactor(0).setDepth(depth + d); all.push(o); return o; };
  add(s.add.rectangle(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, color('outline'), 0.9).setOrigin(0, 0), 0);
  const g = add(s.add.graphics(), 1);
  g.fillStyle(0xffffff, 1).fillRect(x, y, w, h);
  g.fillStyle(0xffe9a8, 1).fillRect(x + 4, y + 22, w - 8, h - 44);
  // 집중선: 가운데로 모이는 부채꼴
  const cx = x + w / 2, cy = y + h / 2 + 4, L = x + 4, T = y + 22, R = x + w - 4, B = y + h - 22;
  const edge = (a: number): [number, number] => {
    const dx = Math.cos(a), dy = Math.sin(a), k = Math.min(dx > 0 ? (R - cx) / dx : dx < 0 ? (L - cx) / dx : 1e9, dy > 0 ? (B - cy) / dy : dy < 0 ? (T - cy) / dy : 1e9);
    return [cx + dx * k, cy + dy * k];
  };
  g.fillStyle(0xffd46b, 1);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, p = edge(a), q = edge(a + 0.13); g.fillTriangle(cx, cy, p[0], p[1], q[0], q[1]); }
  g.lineStyle(1, color('outline'), 1).strokeRect(x + 4.5, y + 22.5, w - 9, h - 45);
  const img = (key: string, frame: string | undefined, fx: number, fy: number, k: number, d: number, flip = false): void => {
    const im = add(frame === undefined ? s.add.image(fx, fy, key) : s.add.image(fx, fy, key, frame), d), fr = im.frame;
    const px = frame !== undefined && fr.customPivot ? fr.pivotX : 0.5, py = frame !== undefined && fr.customPivot ? fr.pivotY : 1;
    im.setOrigin(flip ? 1 - px : px, py).setFlipX(flip).setScale(k);
  };
  const figure = (who: string, mood: Mood, fx: number, fy: number, d: number, emo: readonly [string, number, number][]): void => {
    const hk = headKey(tex, who, 0, 'front');
    if (tex.has(`${who}/idle_down`)) img(ATLAS_KEY, `${who}/idle_down`, fx, fy, 3, d);
    if (hk) { img(ATLAS_KEY, hk, fx, fy, 3, d + 0.1); img(ATLAS_KEY, `mood/${mood}`, fx, fy, 3, d + 0.2); }
    if (who.startsWith('snitch') && tex.has('acc/glasses')) img(ATLAS_KEY, 'acc/glasses', fx, fy, 3, d + 0.3);
    marks(fx, fy, d, emo);
  };
  const marks = (fx: number, fy: number, d: number, emo: readonly [string, number, number][]): void => { for (const [k, ex, ey] of emo) if (tex.has(k)) img(ATLAS_KEY, k, fx + ex, fy + ey, 2, d + 0.4); };
  figure(bossKey, 'found', x + 50, y + 128, 2, [['emo/vein_0', 8, -84], ['emo/steam_0', -36, -66]]);
  // 나: 지금까지 진화한 옷·머리 그대로
  const evo = evoNow(), mine = evo ? evoTexture(s, playerKey, evo.def, evo.look, 'idle_down', true, 'panic') : null, mx = x + 108, my = y + h - 24;
  if (mine) { img(mine, undefined, mx, my, 3, 4); marks(mx, my, 4, [['emo/sweat_0', 38, -66], ['emo/sweat_1', -38, -58]]); } else figure(playerKey, 'panic', mx, my, 4, [['emo/sweat_0', 38, -66]]);
  const text = (str: string, tx: number, ty: number, role: 'label' | 'body', ox: number, wrap: number, d: number, col = 'outline') => {
    const o = add(addPixelText(s, 0, 0, str, { role, color: color(col), align: 'center' }), d);
    setWrap(o, wrap); placeText(o, tx, ty, ox, 0.5);
    return o;
  };
  text(t.title, x + w / 2, y + 11, 'body', 0.5, w - 8, 6);
  text(t.foot, x + w / 2, y + h - 11, 'label', 0.5, w - 8, 6);
  const bubble = (str: string, tx: number, ty: number, wrap: number, tail: number) => {
    const o = text(str, tx, ty, 'label', 0.5, wrap, 8), b = textBox(o), bx = Math.round(tx - b.w / 2) - 4, by = Math.round(ty - b.h / 2) - 3, gg = add(s.add.graphics(), 7);
    gg.fillStyle(0xffffff, 1).fillRect(bx, by, b.w + 8, b.h + 6).lineStyle(1, color('outline'), 1).strokeRect(bx + 0.5, by + 0.5, b.w + 7, b.h + 5);
    gg.fillStyle(0xffffff, 1).fillTriangle(tail, by + b.h + 5, tail + 6, by + b.h + 5, tail + (tail < tx ? -1 : 7), by + b.h + 10);
  };
  bubble(t.boss, x + 116, y + 42, 66, x + 86);
  bubble(t.me, x + 36, y + h - 38, 56, x + 58);
  return () => { for (const o of all) o.destroy(); };
}

/** 카드 영역 캡처 → 6배 PNG(base64, 머리말 없음). 못 만들면 null */
export function capturePhoto(s: Phaser.Scene): Promise<string | null> {
  return new Promise((done) => {
    const timer = window.setTimeout(() => done(null), 3000);
    s.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      window.clearTimeout(timer);
      try {
        const im = grabArea(PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h), c = document.createElement('canvas'), k = PHOTO.scale, g = c.getContext('2d');
        c.width = PHOTO.w * k; c.height = PHOTO.h * k;
        if (!g || !im) { done(null); return; }
        g.imageSmoothingEnabled = im.width > c.width;
        g.drawImage(im, 0, 0, c.width, c.height);
        done(c.toDataURL('image/png').split(',')[1] ?? null);
      } catch { done(null); }
    });
  });
}
