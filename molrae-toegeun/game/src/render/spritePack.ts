import Phaser from 'phaser';
import pack from 'virtual:sprite-pack';
import { ATLAS_KEY } from './sprites';
import { decodeSpritePack, upgradeWalkAnim, type DecodedAnim } from './spritePackCodec';

type AnimDef = { key: string; frameRate: number; repeat: number; defaultTextureKey: string; frames: { frame: string }[] };

/**
 * T-210·T-374: 빌드가 만든 압축형 아틀라스·애니메이션 정의(spritePackCodec)를 Phaser 텍스처 프레임·애니메이션으로 복원한다.
 * load.image로 올린 ATLAS_KEY 텍스처에 JSONHash 파서와 같은 방식(frame + anchor→커스텀 피벗)으로 프레임을 추가한다.
 * 프레임 크기는 시트 메타 값 그대로(16×20·20×26 공용).
 */
export function registerSpritePack(scene: Phaser.Scene): void {
  if (!scene.textures.exists(ATLAS_KEY)) return;
  const tex = scene.textures.get(ATLAS_KEY);
  const defs: AnimDef[] = [];
  const raw: DecodedAnim[] = [];
  const names = new Set<string>();
  decodeSpritePack(pack, (fr) => {
    names.add(fr.name);
    const f = tex.add(fr.name, 0, fr.x, fr.y, fr.w, fr.h);
    if (f && fr.anchor) { f.customPivot = true; f.pivotX = fr.anchor[0]; f.pivotY = fr.anchor[1]; }
  }, (a0) => raw.push(a0));
  // T-374: walk_<dir>_0~3이 있으면 4박자 걷기, 없으면 기존 2장 + idle
  for (const a0 of raw) {
    const a = upgradeWalkAnim(a0, (n) => names.has(n));
    defs.push({ key: a.key, frameRate: a.frameRate, repeat: a.repeat, defaultTextureKey: ATLAS_KEY, frames: a.frames.map((frame) => ({ frame })) });
  }
  scene.anims.fromJSON({ anims: defs } as unknown as Phaser.Types.Animations.JSONAnimations);
}
