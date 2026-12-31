/**
 * T-451(D-292) 큰 머리·표정(표시 전용, 판정 무관). 그림 = art/tools/bighead.py(head/·mood/·acc/·emo/).
 * 몸 스프라이트를 따라다니며 원래 머리를 덮는다. 자세마다 머리 위치가 다른 것은 POSE 표(몸 그림에서 잰 값)로 맞춘다.
 */
import Phaser from 'phaser';
import { ATLAS_KEY } from './sprites';
import { reduceFxNow } from '../state/fxSettings';

export type Mood = 'calm' | 'stern' | 'look' | 'suspect' | 'found' | 'nod' | 'tense' | 'panic' | 'relief' | 'smug' | 'poker' | 'sleepy' | 'yum' | 'happy';
export type Emo = 'sweat' | 'vein' | 'steam' | 'note' | 'dots';
type Dir = 'down' | 'right' | 'left' | 'up';

/** 자세 → [머리 방향, x, y]. 이름의 방향 그대로이고 어긋남이 없으면 적지 않음 */
const POSE: Readonly<Record<string, readonly [Dir, number, number]>> = {
  carry_box_down_0: ['down', 0, 1],
  carry_box_down_1: ['down', 0, 1],
  carry_box_up_0: ['up', 0, 1],
  carry_box_up_1: ['up', 0, 1],
  carry_cup_down_0: ['down', 0, 1],
  carry_cup_down_1: ['down', 0, 1],
  carry_cup_up_0: ['up', 0, 1],
  carry_cup_up_1: ['up', 0, 1],
  carry_paper_down_0: ['down', 0, 1],
  carry_paper_down_1: ['down', 0, 1],
  carry_paper_up_0: ['up', 0, 1],
  carry_paper_up_1: ['up', 0, 1],
  disguise_step_back_down_0: ['down', 0, 1],
  disguise_step_back_left_0: ['left', 0, 1],
  disguise_step_back_right_0: ['right', 0, 1],
  disguise_step_back_up_0: ['up', 0, 1],
  hop_0: ['down', 0, 3],
  hop_1: ['down', 0, -5],
  lean_right: ['right', 2, 2],
  near_sit_0: ['right', -3, -4],
  near_sit_1: ['down', 0, -1],
  pose_breath_left_1: ['left', 0, 1],
  pose_breath_right_1: ['right', 0, 1],
  pose_nap_on_sofa_down_0: ['down', 0, 2],
  pose_nap_on_sofa_down_1: ['down', 0, 2],
  pose_nod_up_1: ['up', 0, 1],
  rise_down_0: ['down', 0, 2],
  rise_down_1: ['down', 0, 1],
  rise_up_0: ['up', 0, 1],
  sit_down: ['down', 0, 2],
  sit_stretch_0: ['up', 0, 2],
  sit_stretch_1: ['up', 1, 1],
  sit_turn_0: ['down', 0, 2],
  sit_turn_1: ['down', 0, 2],
  sit_type_0: ['up', 0, 2],
  sit_type_1: ['up', 0, 2],
  sit_up: ['up', 0, 2],
  slump: ['down', 0, 2],
  stand_phone_left_1: ['left', 0, 1],
  stand_phone_right_1: ['right', 0, 1],
  stretch_1: ['down', 0, -1],
  walk_down_1: ['down', 0, 1],
  walk_down_3: ['down', 0, 1],
  walk_left_1: ['left', 0, 1],
  walk_left_3: ['left', 0, 1],
  walk_right_1: ['right', 0, 1],
  walk_right_3: ['right', 0, 1],
  walk_up_1: ['up', 0, 1],
  walk_up_3: ['up', 0, 1],
};
/** 원래 머리를 그대로 두는 자세(가구 뒤에서 머리끝만 내밂) */
const SKIP = /^(hide|peek_seat)/;
/** 머리가 커진 만큼 머리 위 표식을 더 올림(px) */
export const BIG_HEAD_LIFT = 6;

/** 표정마다 함께 붙는 만화 기호 */
const EMO_OF: Partial<Record<Mood, readonly Emo[]>> = {
  found: ['vein', 'steam'], tense: ['sweat'], panic: ['sweat'], yum: ['note'], smug: ['note'], poker: ['dots'],
};
/** 기호 위치(머리 가운데 기준 x, 발 기준 y) */
const EMO_AT: Readonly<Record<Emo, readonly [number, number]>> = { sweat: [13, -21], vein: [9, -27], steam: [-15, -24], note: [14, -26], dots: [14, -27] };
/** 눈을 깜빡이는 표정 */
const BLINKS = new Set<Mood>(['calm', 'stern', 'poker', 'smug']);

export function moodFrame(m: Mood, t: number): string {
  if (m === 'look') return Math.floor(t / 0.45) % 2 ? 'mood/look2' : 'mood/look';
  if (BLINKS.has(m) && t % 3.1 < 0.12) return 'mood/blink';
  return `mood/${m}`;
}

export function headPose(frame: string): readonly [Dir, number, number] | null {
  if (SKIP.test(frame)) return null;
  return POSE[frame] ?? [(/_(right|left|up)(?:_|$)/.exec(frame)?.[1] ?? 'down') as Dir, 0, 0];
}

/** 이 인물의 큰 머리 그림 키(머리 단계가 있으면 그 그림). 없으면 null */
export function headKey(tex: Phaser.Textures.Texture, charKey: string, hair: number, view: 'front' | 'side' | 'back'): string | null {
  const a = `head/${charKey}_h${hair}_${view}`, b = `head/${charKey}_${view}`;
  return hair > 0 && tex.has(a) ? a : tex.has(b) ? b : null;
}

const hasGlasses = (k: string): boolean => k.startsWith('snitch');

/** 평상시 얼굴: 상사는 무표정, 그 밖은 편안함 */
export function restMood(charKey: string): Mood {
  return /^(senior|teamlead|exec|ceo|hr|guard)/.test(charKey) ? 'stern' : charKey.startsWith('snitch') ? 'smug' : 'calm';
}

export class BigHead {
  private readonly head: Phaser.GameObjects.Image;
  private readonly face: Phaser.GameObjects.Image;
  private readonly acc: Phaser.GameObjects.Image;
  private readonly emo: readonly Phaser.GameObjects.Image[];
  private readonly tex: Phaser.Textures.Texture;
  /** T-453·T-454: 숨기 소품(얼굴 위 겹침)과 버릇 기호 */
  private readonly gagIm: Phaser.GameObjects.Image;
  private readonly signIm: Phaser.GameObjects.Image;
  private gag: string | null = null;
  private sign: string | null = null;
  private mood: Mood | null = null;
  private since = 0;
  private readonly seed = Math.random() * 3;
  private readonly rd = reduceFxNow();

  /** depthK: 화면 고정 연출처럼 깊이 간격이 좁은 곳의 배율 */
  constructor(private readonly scene: Phaser.Scene, private readonly body: Phaser.GameObjects.Sprite, private readonly hair = 0, private readonly depthK = 1) {
    this.tex = scene.textures.get(ATLAS_KEY);
    const mk = () => scene.add.image(0, 0, ATLAS_KEY, body.frame.name).setVisible(false);
    this.head = mk(); this.face = mk(); this.acc = mk(); this.emo = [mk(), mk()]; this.gagIm = mk(); this.signIm = mk();
    const E = Phaser.Scenes.Events;
    scene.events.on(E.POST_UPDATE, this.sync, this);
    body.once('destroy', () => this.destroy());
    this.sync();
  }

  static available(scene: Phaser.Scene): boolean {
    return scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has('mood/calm');
  }

  /** null = 평상시 얼굴 */
  setMood(m: Mood | null): void { if (m !== this.mood) { this.mood = m; this.since = this.scene.time.now; } }

  /** 숨기 소품 프레임(gag/…) 또는 null */
  setGag(f: string | null): void { this.gag = f && this.tex.has(f) ? f : null; }
  /** 머리 옆 버릇 기호(emo/<이름>_0|1) 또는 null */
  setSign(k: string | null): void { this.sign = k && this.tex.has(`emo/${k}_0`) ? k : null; }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.sync, this);
    for (const i of [this.head, this.face, this.acc, this.gagIm, this.signIm, ...this.emo]) i.destroy();
  }

  private sync(): void {
    const b = this.body, all = [this.head, this.face, this.acc, this.gagIm, this.signIm, ...this.emo];
    const name = String(b.frame.name), cut = name.lastIndexOf('/'), who = name.slice(0, cut);
    const p = b.visible && cut > 0 ? headPose(name.slice(cut + 1)) : null;
    const view = p?.[0] === 'up' ? 'back' : p?.[0] === 'down' ? 'front' : 'side';
    const hk = p ? headKey(this.tex, who, this.hair, view) : null;
    if (!p || !hk) { for (const i of all) i.setVisible(false); return; }
    const left = (p[0] === 'left') !== b.flipX, side = view === 'side';
    const m = this.mood ?? restMood(who), now = this.scene.time.now, t = now / 1000 + this.seed, age = (now - this.since) / 1000;
    // 놀람·버럭: 처음 0.35초만 좌우로 1px 떨림
    const shake = !this.rd && (m === 'found' || m === 'panic') && age < 0.35 ? (Math.floor(age / 0.05) % 2 ? 1 : -1) : 0;
    const ox = (b.flipX ? -p[1] : p[1]) + shake;
    const C = Math.cos(b.rotation), Z = Math.sin(b.rotation); // T-467 몸이 기울면 머리도 발 기준으로 같이
    const put = (im: Phaser.GameObjects.Image, f: string, x: number, y: number, k: number, flip: boolean) => {
      if (im.frame.name !== f) im.setFrame(f);
      // 기준점은 프레임 앵커(발). 반전하면 좌우 앵커도 뒤집음
      const fr = im.frame;
      im.setOrigin(fr.customPivot ? (flip ? 1 - fr.pivotX : fr.pivotX) : 0.5, fr.customPivot ? fr.pivotY : 0.5).setFlipX(flip)
        .setScale(b.scaleX, b.scaleY).setAlpha(b.alpha).setScrollFactor(b.scrollFactorX, b.scrollFactorY)
        .setRotation(b.rotation).setPosition(b.x + (ox + x) * b.scaleX * C - (p[2] + y) * b.scaleY * Z, b.y + (ox + x) * b.scaleX * Z + (p[2] + y) * b.scaleY * C).setDepth(b.depth + (0.21 + k * 0.001) * this.depthK).setVisible(true);
    };
    put(this.head, hk, 0, 0, 0, side && left);
    if (view === 'back') { this.face.setVisible(false); this.acc.setVisible(false); }
    else {
      const fx = side ? (left ? -3 : 3) : 0;
      put(this.face, moodFrame(m, t), fx, 0, 1, side && left);
      if (hasGlasses(who)) put(this.acc, 'acc/glasses', fx, 0, 2, side && left); else this.acc.setVisible(false);
    }
    if (this.gag) put(this.gagIm, this.gag, 0, 0, 6, false); else this.gagIm.setVisible(false);
    if (this.sign) put(this.signIm, `emo/${this.sign}_${this.rd ? 0 : Math.floor(t / 0.3) % 2}`, side && left ? 15 : -15, -19, 7, false); else this.signIm.setVisible(false);
    const es = this.gag ? undefined : EMO_OF[m];
    this.emo.forEach((im, i) => {
      const e = es?.[i];
      // 기분 좋은 기호·점점점은 표정이 바뀐 직후 잠깐만(화면이 어수선하지 않게)
      if (!e || ((e === 'note' || e === 'dots') && age > 1.6) || (e === 'steam' && view === 'back')) { im.setVisible(false); return; }
      const [ex, ey] = EMO_AT[e], n = Math.floor(t / (e === 'sweat' ? 0.3 : 0.22)) % 2;
      put(im, `emo/${e}_${this.rd ? 0 : n}`, ex, ey + (e === 'sweat' && !this.rd ? (t % 0.6) * 6 : 0), 3 + i, false);
    });
  }
}
