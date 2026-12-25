import Phaser from 'phaser';
import { preloadSfx } from '../audio/audio';
import { buildTextures } from '../render/textures';
import { preloadBitmapFonts, registerBitmapFonts } from '../ui/bitmapFonts';

export class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  preload(): void {
    preloadBitmapFonts(this);
    preloadSfx(this);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (f: Phaser.Loader.File) => console.warn('[boot] 로드 실패', f.key));
  }
  create(): void {
    registerBitmapFonts(this);
    buildTextures(this);
    this.scene.start('title');
  }
}
