import type Phaser from 'phaser';
import { addPixelText, placeText } from './pixelText';

/** 사각 버튼(도트). 탭 시 cb */
export function addButton(scene: Phaser.Scene, cx: number, cy: number, w: number, h: number, label: string, cb: () => void, color = 0x4a6fa5): Phaser.GameObjects.Rectangle {
  const bg = scene.add.rectangle(Math.round(cx - w / 2), Math.round(cy - h / 2), w, h, color).setOrigin(0, 0);
  scene.add.rectangle(Math.round(cx - w / 2), Math.round(cy + h / 2) - 2, w, 2, 0x000000, 0.25).setOrigin(0, 0);
  const t = addPixelText(scene, 0, 0, label, { role: 'body', color: 0xffffff });
  placeText(t, cx, cy - 1, 0.5, 0.5);
  bg.setInteractive({ useHandCursor: true }).on('pointerup', cb);
  return bg;
}
