/**
 * T-451(D-292) '내 얼굴' 창: 주인공이 뒤돌아 앉아 있어도 표정을 볼 수 있게 화면 오른쪽 아래에 얼굴을 크게 보여 줌(표시 전용).
 * 테두리 색 = 상황: 평소 남색 / 지금 숨어야 함 빨강(경고) / 초록 칸에 숨음 초록. 인물이 창 뒤로 오면 옅어짐. 탭은 아래 사무실로 그대로 통과
 */
import type Phaser from 'phaser';
import { headKey, moodFrame, type Mood } from './bigHead';
import { color } from './palette';
import { ATLAS_KEY } from './sprites';

const SIZE = 32, DEPTH = 9400;

export class FaceWindow {
  private readonly box: Phaser.GameObjects.Graphics;
  private readonly parts: Phaser.GameObjects.Image[];
  private state = '';
  private mood: Mood = 'calm';
  private since = 0;
  readonly x: number;
  readonly y: number;

  constructor(private readonly scene: Phaser.Scene, charKey: string, hair: number, right: number, bottom: number) {
    this.x = right - SIZE; this.y = bottom - SIZE;
    this.box = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
    const tex = scene.textures.get(ATLAS_KEY), hk = headKey(tex, charKey, hair, 'front')!;
    // 앵커(발)가 얼굴보다 11px 아래(턱) → 얼굴이 창 가운데 오도록
    this.parts = [hk, 'mood/calm', 'emo/sweat_0'].map((f, i) => scene.add.image(this.x + SIZE / 2, this.y + SIZE + 8, ATLAS_KEY, f).setScrollFactor(0).setDepth(DEPTH + 1 + i));
  }

  update(mood: Mood, frame: 'calm' | 'danger' | 'safe', visible: boolean, covered: boolean): void {
    for (const o of [this.box, ...this.parts]) o.setVisible(visible).setAlpha(covered ? 0.35 : 1);
    if (!visible) return;
    if (frame !== this.state) {
      this.state = frame;
      const edge = color(frame === 'danger' ? 'point' : frame === 'safe' ? 'green_sh' : 'outline');
      this.box.clear().fillStyle(edge, 1).fillRect(this.x, this.y, SIZE, SIZE).fillStyle(frame === 'danger' ? 0xffe3e0 : frame === 'safe' ? 0xdff5e2 : 0xe3e9f5, 1).fillRect(this.x + 2, this.y + 2, SIZE - 4, SIZE - 4);
    }
    const now = this.scene.time.now;
    if (mood !== this.mood) { this.mood = mood; this.since = now; }
    const [head, face, emo] = this.parts as [Phaser.GameObjects.Image, Phaser.GameObjects.Image, Phaser.GameObjects.Image];
    // 표정이 바뀌는 순간 1px 튐
    const hop = now - this.since < 120 ? -1 : 0, y = this.y + SIZE + 8 + hop;
    const f = moodFrame(mood, now / 1000);
    if (face.frame.name !== f) { face.setFrame(f); face.setOrigin(face.frame.pivotX, face.frame.pivotY); }
    head.setY(y); face.setY(y);
    const sweat = mood === 'tense' || mood === 'panic';
    emo.setVisible(sweat).setPosition(this.x + SIZE - 5, this.y + 9 + (now % 600) / 100);
  }

  hides(sx: number, sy: number): boolean { return sx > this.x - 8 && sy > this.y - 2 && sy < this.y + SIZE + 24; }
}
