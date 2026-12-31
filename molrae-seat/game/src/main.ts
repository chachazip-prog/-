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

// QA 훅(?qa=1일 때만): 현재 장면 키·판 상태 읽기 전용(scripts/browser-check.cjs)
if (new URLSearchParams(window.location.search).has('qa')) {
  (window as unknown as { __seat: unknown }).__seat = {
    scene: () => game.scene.getScenes(true).map((s) => s.scene.key).join(','),
    phase: () => (game.scene.getScene('play') as unknown as { sim?: { phase: string } } | null)?.sim?.phase ?? null,
  };
}
