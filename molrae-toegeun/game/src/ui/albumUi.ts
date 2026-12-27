/** T-458 들킨 사진첩 창(타이틀 위). 없는 칸은 그림자. 톡 = 힌트, 있는 칸 톡 = 큰 사진 */
import type Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { ALBUM, type Album } from '../meta/album';
import type { ShareAdapter } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { UiButton } from './button';
import { PHOTO, capturePhoto, drawPhotoCard } from './photoCard';
import { addPixelText, placeText, setPixelText, setWrap } from './pixelText';
import { modalPanel } from './v4ui';

interface Str { t(k: string, v?: Readonly<Record<string, string | number>>): string }
const COLS = 3, CW = 50, CH = 52, GX = 3, GY = 3;

export function openAlbum(s: Phaser.Scene, a: Album, str: Str, o: { playerKey: string; share: ShareAdapter; toast: (t: string) => void; onClose: () => void; depth: number }): { hit: (x: number, y: number) => boolean; destroy: () => void } {
  const D = o.depth, rows = Math.ceil(ALBUM.length / COLS), H = 24 + rows * (CH + GY) + 26 + 28, top = Math.max(2, Math.round((LOGICAL_HEIGHT - H) / 2)), x0 = Math.round((LOGICAL_WIDTH - COLS * CW - (COLS - 1) * GX) / 2);
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(s, top, H, D), tex = s.textures.get(ATLAS_KEY);
  const label = (t: string, x: number, y: number, role: 'body' | 'label', col = 'outline') => { const l = addPixelText(s, 0, 0, t, { role, color: color(col), align: 'center' }).setScrollFactor(0).setDepth(D + 5); setWrap(l, LOGICAL_WIDTH - 28); placeText(l, x, y, 0.5, 0.5); objs.push(l); return l; };
  label(str.t('album.title', { n: ALBUM.filter((x) => a[x.id]).length, total: ALBUM.length }), LOGICAL_WIDTH / 2, top + 13, 'body');
  const im = (frame: string, x: number, y: number, d: number, dark: boolean) => {
    if (!tex.has(frame)) return;
    const i = s.add.image(x, y, ATLAS_KEY, frame).setScrollFactor(0).setDepth(D + d);
    if (i.frame.customPivot) i.setOrigin(i.frame.pivotX, i.frame.pivotY); else i.setOrigin(0.5, 1);
    if (dark) i.setTintFill(color('mid'));
    objs.push(i);
  };
  const cells = ALBUM.map(({ id }, i) => {
    const x = x0 + (i % COLS) * (CW + GX), y = top + 24 + Math.floor(i / COLS) * (CH + GY), got = a[id];
    objs.push(s.add.rectangle(x, y, CW, CH, got ? 0xffe9a8 : color('light'), 1).setOrigin(0, 0).setScrollFactor(0).setDepth(D + 2).setStrokeStyle(1, color(got ? 'outline' : 'mid')));
    const who = got && tex.has(`head/${got.boss}_front`) ? got.boss : id === 'senior' ? 'senior_m' : id === 'guard' ? 'guard_m' : id === 'director' ? 'exec_m' : 'teamlead_f', cx = x + CW / 2, fy = y + 38;
    im(`head/${who}_front`, cx, fy, 3, !got);
    if (got) { im('mood/found', cx, fy, 4, false); im('emo/vein_0', x + CW - 9, y + 12, 4, false); label(`${got.day}일차`, cx, y + CH - 7, 'label'); } else label('?', cx, y + CH - 7, 'label', 'dark');
    return { id, x, y };
  });
  const tip = label(str.t('album.hint'), LOGICAL_WIDTH / 2, top + 24 + rows * (CH + GY) + 11, 'label', 'dark');
  const close = new UiButton(s, 20, top + H - 28, LOGICAL_WIDTH - 40, 22, str.t('photo.close'), { depth: D + 5, role: 'label' });
  let big: { wipe: () => void; save: UiButton | null; back: UiButton; id: string } | null = null;
  const shut = () => { big?.wipe(); big?.save?.destroy(); big?.back.destroy(); big = null; };
  const destroy = () => { shut(); for (const x of objs) x.destroy(); close.destroy(); };
  return {
    destroy,
    hit: (px, py) => {
      if (big) {
        const b = big;
        if (b.save?.contains(px, py)) {
          b.save.setEnabled(false);
          void capturePhoto(s).then((d) => (d ? o.share.saveImage!(d, `molrae-toegeun-${b.id}.png`) : 'failed' as const)).then((r) => { if (!s.scene.isActive()) return; o.toast(str.t(`photo.${r}`)); if (big === b) b.save!.setEnabled(true); });
        } else if (b.back.contains(px, py)) shut();
        return true;
      }
      if (close.contains(px, py)) { destroy(); o.onClose(); return true; }
      const c = cells.find((k) => px >= k.x && px < k.x + CW && py >= k.y && py < k.y + CH), g = c && a[c.id];
      if (!c) return true;
      if (!g) { setPixelText(tip, str.t(`album.${c.id}.tip`)); placeText(tip, LOGICAL_WIDTH / 2, top + 24 + rows * (CH + GY) + 11, 0.5, 0.5); return true; }
      const n = g.day % 4, V = D + 20, y0 = PHOTO.y + PHOTO.h + 8, w = o.share.saveImage ? 75 : 156;
      big = {
        id: c.id, wipe: drawPhotoCard(s, V, o.playerKey, g.boss, { title: str.t(`album.${c.id}`), boss: str.t(`photo.boss.${n}`), me: str.t(`photo.me.${n}`), foot: `${str.t('photo.foot')} · ${g.day}일차` }),
        save: o.share.saveImage ? new UiButton(s, 12, y0, w, 26, str.t('photo.save'), { depth: V + 9, role: 'label' }) : null,
        back: new UiButton(s, LOGICAL_WIDTH - 12 - w, y0, w, 26, str.t('photo.close'), { depth: V + 9, role: 'label' }),
      };
      return true;
    },
  };
}
