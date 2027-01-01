/** 코드로 합성한 가락. 오펜바흐 '캉캉'(1858, 저작권 만료)의 앞부분 */
import type Phaser from 'phaser';

const N: Readonly<Record<string, number>> = { r: 0, d: 587, e: 659, f: 740, g: 784, a: 880, b: 988, c: 1109, D: 1175 };
/** [높이, 길이(박)] */
export const CANCAN: readonly (readonly [number, number])[] = ('d2 e1 g1 f1 e1 a2 a2 a1 b1 f1 g1 e2 e2 e1 g1 f1 e1 d1 D1 c1 b1 a1 g1 f1 e1').split(' ').map((s) => [N[s[0]!]!, Number(s[1])] as const);

let ctx: AudioContext | null = null;
export function tone(scene: Phaser.Scene, f: number, sec: number, vol: number): void {
  if (!f || scene.sound.mute) return;
  try {
    const C = (ctx ??= new AudioContext()), T = C.currentTime + 0.01;
    if (C.state === 'suspended') void C.resume();
    for (const [m, v] of [[1, 1], [2, 0.3], [0.5, 0.5]] as const) {
      const o = C.createOscillator(), g = C.createGain();
      o.type = m === 0.5 ? 'triangle' : 'square'; o.frequency.value = f * m;
      g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(vol * v * 0.35, T + 0.006); g.gain.exponentialRampToValueAtTime(0.001, T + sec);
      o.connect(g).connect(C.destination); o.start(T); o.stop(T + sec + 0.03);
    }
  } catch { /* 소리 없이 진행 */ }
}
/** 부를 때마다 dt만큼 이어 연주 */
export class Song {
  private i = 0;
  private wait = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly beat = 0.13) {}
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return;
    const [f, n] = CANCAN[this.i++ % CANCAN.length]!;
    this.wait += n * this.beat; if (this.wait < 0) this.wait = n * this.beat;
    tone(this.scene, f, n * this.beat * 0.95, 0.2);
  }
}
