/**
 * T-429(REQ-053 ①) 캐릭터 진화 그리기(표시 전용, 판정 무관). 규칙은 content/evoRules, 배치는 art/style-guide.md §29.
 * - EvoOverlay: 살아 있는 몸 스프라이트를 따라다니는 머리·목·손 겹침 3장. 매 프레임 갱신 뒤(POST_UPDATE)에 몸의 위치·크기·투명도·표시를 그대로 따름
 * - evoTexture: 옷 색까지 합친 정지 그림(선택 화면·타이틀·승진 카드. 여러 직급을 동시에 보여 줘야 해서 아틀라스를 바꾸지 않음)
 */
import Phaser from 'phaser';
import { evoLookOfDay, evoOf, evoParts, type EvoDef, type EvoLook } from '../content/evoRules';
import { debugParam } from '../config/debugQuery';
import { getDataTables } from '../data/loader';
import { reachedDay } from '../state/progress';
import { pristineAtlas, recolor } from './playerPalette';
import { ATLAS_KEY } from './sprites';
import { headKey, headPose } from './bigHead';

/** 지금 외형(최고 직급). 꺼짐 = null. 개발·미리보기 빌드의 ?day=N은 그날까지 온 것으로 봄 */
export function evoNow(): { def: EvoDef; look: EvoLook } | null {
  const def = evoOf(getDataTables());
  return def ? { def, look: evoLookOfDay(def, Math.max(reachedDay(), Number(debugParam('day')) || 0)) } : null;
}

/** player_f → 'f', 그 밖(대체 그림 포함) → 'm' */
const variantOf = (key: string): string => (key.endsWith('_f') ? 'f' : 'm');

export class EvoOverlay {
  private readonly imgs: readonly Phaser.GameObjects.Image[];
  private readonly tex: Phaser.Textures.Texture;
  private readonly v: string;

  /** depthK: 화면 고정 연출처럼 깊이 간격이 좁은 곳에서 겹침 간격을 줄이는 배율 */
  constructor(scene: Phaser.Scene, private readonly body: Phaser.GameObjects.Sprite, playerKey: string,
    private readonly evo: { def: EvoDef; look: EvoLook }, private readonly depthK = 1) {
    this.tex = scene.textures.get(ATLAS_KEY);
    this.v = variantOf(playerKey);
    this.imgs = [0, 1, 2].map(() => scene.add.image(0, 0, ATLAS_KEY, body.frame.name).setVisible(false));
    const E = Phaser.Scenes.Events;
    scene.events.on(E.POST_UPDATE, this.sync, this);
    body.once('destroy', () => { scene.events.off(E.POST_UPDATE, this.sync, this); for (const i of this.imgs) i.destroy(); });
    this.sync();
  }

  private sync(): void {
    const b = this.body, name = String(b.frame.name);
    const p = evoParts(this.evo.def, this.evo.look, this.v, name.slice(name.lastIndexOf('/') + 1));
    [p.hair, p.neck, p.hand].forEach((f, i) => {
      const im = this.imgs[i]!;
      const on = b.visible && f !== null && this.tex.has(f);
      im.setVisible(on);
      if (!on) return;
      if (im.frame.name !== f) im.setFrame(f);
      // 몸(깊이 d) < 머리 < 목 < 손 < 얼굴 표정(d + 0.2)
      im.setFlipX(i > 0 && p.flip).setScale(b.scaleX, b.scaleY).setAlpha(b.alpha).setScrollFactor(b.scrollFactorX, b.scrollFactorY)
        .setPosition(b.x, b.y + p.dy * b.scaleY).setDepth(b.depth + (0.005 + i * 0.001) * this.depthK);
    });
  }
}

/** 옷 색·머리·소품까지 합친 한 장. 반환 = 텍스처 키(프레임 없음), 만들 수 없으면 null */
export function evoTexture(scene: Phaser.Scene, playerKey: string, def: EvoDef, look: EvoLook, frame = 'idle_down', big = true, mood = 'calm'): string | null {
  const key = `evo/${playerKey}/${look.rankId}/${frame}${big ? '' : '/s'}${mood === 'calm' ? '' : `/${mood}`}`;
  if (scene.textures.exists(key)) return key;
  const src = pristineAtlas(scene), body = `${playerKey}/${frame}`;
  if (!src) return null;
  const tex = scene.textures.get(ATLAS_KEY);
  if (!tex.has(body)) return null;
  const f = tex.get(body);
  // T-451 큰 머리까지 들어가게 판을 넓힘(발 = 아랫변 가운데 그대로)
  const pose = big ? headPose(frame) : null, hk = pose ? headKey(tex, playerKey, look.hair, pose[0] === 'up' ? 'back' : pose[0] === 'down' ? 'front' : 'side') : null;
  const w = hk ? 28 : f.width, h = hk ? 34 : f.height, bx = Math.round((w - f.width) / 2);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const put = (id: ImageData, x: number, y: number, flip: boolean) => {
    // putImageData는 투명 픽셀까지 덮으므로 한 장씩 옮겨 겹침
    const t = document.createElement('canvas');
    t.width = id.width; t.height = id.height;
    t.getContext('2d')!.putImageData(id, 0, 0);
    g.save();
    if (flip) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(t, x, y);
    g.restore();
  };
  const cut = (n: string): ImageData => { const r = tex.get(n); return src.getImageData(r.cutX, r.cutY, r.cutWidth, r.cutHeight); };
  const bd = cut(body);
  recolor(bd.data, look.palette);
  put(bd, bx, h - f.height, false);
  const p = evoParts(def, look, variantOf(playerKey), frame);
  // 겹침 기준점은 발(아트 anchor): 손을 든 포즈처럼 키가 큰 프레임도 발에서 같은 높이
  const over = (n: string | null, flip: boolean) => { if (n && tex.has(n)) { const o = tex.get(n); put(cut(n), bx, h - Math.round(o.pivotY * o.height) + p.dy, flip); } };
  over(p.hair, false); over(p.neck, p.flip); over(p.hand, p.flip);
  if (hk && pose) for (const n of pose[0] === 'up' ? [hk] : [hk, `mood/${mood}`]) {
    const o = tex.get(n);
    put(cut(n), Math.round(w / 2 - o.pivotX * o.width) + pose[1] + (n === hk || pose[0] === 'down' ? 0 : 3), h - Math.round(o.pivotY * o.height) + pose[2], pose[0] === 'left');
  }
  scene.textures.addCanvas(key, c);
  return key;
}
