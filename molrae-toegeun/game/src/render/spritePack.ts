import Phaser from 'phaser';
import pack from 'virtual:sprite-pack';
import { ATLAS_KEY } from './sprites';

type AnimDef = { key: string; frameRate: number; repeat: number; defaultTextureKey: string; frames: { frame: string }[] };

/**
 * T-210: 빌드가 만든 압축형 아틀라스·애니메이션 정의(vite.config.ts spritePack)를 Phaser 텍스처 프레임·애니메이션으로 복원한다.
 * load.image로 올린 ATLAS_KEY 텍스처에 JSONHash 파서와 같은 방식(frame + anchor→커스텀 피벗)으로 프레임을 추가한다.
 */
export function registerSpritePack(scene: Phaser.Scene): void {
  if (!scene.textures.exists(ATLAS_KEY)) return;
  const tex = scene.textures.get(ATLAS_KEY);
  const defs: AnimDef[] = [];
  const mk = (key: string, frameRate: number, rep: number, frames: string[]): void => {
    defs.push({ key, frameRate, repeat: rep === 0 ? -1 : rep - 1, defaultTextureKey: ATLAS_KEY, frames: frames.map((frame) => ({ frame })) });
  };
  for (const [g, si] of pack.g) {
    const [names, xy, runs, anims] = pack.s[si]!;
    const pre = g ? `${g}/` : '';
    let r = 0;
    let left = 0;
    let w = 0, h = 0, ai = -1;
    names.forEach((rest, i) => {
      while (left === 0) { w = runs[r]!; h = runs[r + 1]!; ai = runs[r + 2]!; left = runs[r + 3]!; r += 4; }
      left--;
      const f = tex.add(pre + rest, 0, xy[i * 2]!, xy[i * 2 + 1]!, w, h);
      const a = pack.a[ai];
      if (f && a) { f.customPivot = true; f.pivotX = a[0]; f.pivotY = a[1]; }
    });
    for (const [key, fps, rep, ids] of anims) mk(pre + key, fps, rep, ids.map((id) => pre + names[id]!));
  }
  for (const [key, fps, rep, frames] of pack.x) mk(key, fps, rep, frames);
  scene.anims.fromJSON({ anims: defs } as unknown as Phaser.Types.Animations.JSONAnimations);
}
