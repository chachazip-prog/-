import type Phaser from 'phaser';
import { CUES, SFX_URLS, type CueKey } from './cues';

export function preloadSfx(scene: Phaser.Scene): void {
  const need = new Set<string>(Object.values(CUES));
  for (const k of need) { const url = SFX_URLS[k]; if (url) scene.load.audio(k, url); }
}

type PannableSound = Phaser.Sound.BaseSound & { setPan?: (v: number) => unknown; setVolume?: (v: number) => unknown };

/** 큐 재생 + 위치 소리(팬·볼륨). Web Audio가 아니면(HTML5) 팬 생략 */
export class Sfx {
  private loops = new Map<CueKey, PannableSound>();
  constructor(private readonly scene: Phaser.Scene) {}

  private has(cue: CueKey): boolean { return this.scene.cache.audio.exists(CUES[cue]); }

  play(cue: CueKey, volume = 1, pan = 0, rate = 1): void {
    if (!this.has(cue)) return;
    const cfg: Phaser.Types.Sound.SoundConfig = { volume, rate };
    if (pan !== 0) cfg.pan = Math.max(-1, Math.min(1, pan));
    this.scene.sound.play(CUES[cue], cfg);
  }

  /** 루프 시작(이미 재생 중이면 유지) */
  loop(cue: CueKey): void {
    if (this.loops.has(cue) || !this.has(cue)) return;
    const s = this.scene.sound.add(CUES[cue], { loop: true, volume: 0 }) as PannableSound;
    s.play();
    this.loops.set(cue, s);
  }
  setLoop(cue: CueKey, volume: number, pan: number): void {
    const s = this.loops.get(cue);
    if (!s) return;
    s.setVolume?.(Math.max(0, Math.min(1, volume)));
    s.setPan?.(Math.max(-1, Math.min(1, pan)));
  }
  stop(cue: CueKey): void {
    const s = this.loops.get(cue);
    if (s) { s.stop(); s.destroy(); this.loops.delete(cue); }
  }
  stopAll(): void { for (const k of [...this.loops.keys()]) this.stop(k); }
}
