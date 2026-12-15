import Phaser from 'phaser';
import { H, W } from './render/layout';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { PlayScene } from './scenes/PlayScene';
import { ResultScene } from './scenes/ResultScene';

/** 세로 180×320 고정, 정수 배율만 */
function integerZoom(): number {
  const el = document.getElementById('game');
  const w = el?.clientWidth || window.innerWidth, h = el?.clientHeight || window.innerHeight;
  return Math.max(1, Math.floor(Math.min(w / W, h / H)));
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#1b1b22',
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.NONE, zoom: integerZoom() },
  input: { activePointers: 2 },
  scene: [BootScene, TitleScene, PlayScene, ResultScene],
});

window.addEventListener('resize', () => {
  const z = integerZoom();
  if (game.scale.zoom !== z) game.scale.setZoom(z);
});
