import Phaser from 'phaser';
import { ATLAS_KEY } from './sprites';
import { BigHead, type Mood } from './bigHead';
import { evoNow } from './evoSprite';
import type { Expr } from './expression';

/** 표정 상태기(expression.ts) 결과 → 큰 얼굴 표정 */
const MOOD_OF: Partial<Record<Expr, Mood>> = {
  tense: 'tense', relief: 'relief', caught: 'panic', look: 'look', suspect: 'suspect', found: 'found', happy: 'happy', surprised: 'panic', worried: 'tense',
};

/**
 * 인물 표정(표시 전용). T-374의 작은 얼굴 겹침을 T-451 큰 머리(bigHead.ts)로 바꿈: 정면·옆·뒤 모든 자세를 덮고, 표정 상태만 넘겨준다.
 */
export class FaceOverlay {
  private big: BigHead | null = null;
  private body: Phaser.GameObjects.Sprite | null = null;

  /** T-467 몸짓이 정한 표정(가장 우선) */
  private forced: Mood | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly charKey: string) {}

  static hasAny(scene: Phaser.Scene, charKey: string, _exprs?: readonly Expr[]): boolean {
    return scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has(`head/${charKey}_front`);
  }

  /** hint = 표정 상태가 없을 때 상황 얼굴(간식·낮잠·일하는 척 등) */
  sync(body: Phaser.GameObjects.Sprite, expr: Expr | null, hint: Mood | null = null): void {
    if (body !== this.body) {
      this.big?.destroy();
      this.body = body;
      this.big = new BigHead(this.scene, body, /^player/.test(this.charKey) ? evoNow()?.look.hair ?? 0 : 0);
    }
    this.big!.setMood(this.forced ?? (expr ? MOOD_OF[expr] : undefined) ?? hint);
  }

  force(m: Mood | null): void { this.forced = m; }
  setGag(f: string | null): void { this.big?.setGag(f); }
  setSign(k: string | null): void { this.big?.setSign(k); }
  hide(): void { this.big?.setMood(null); }
  destroy(): void { this.big?.destroy(); this.big = null; this.body = null; }
}
