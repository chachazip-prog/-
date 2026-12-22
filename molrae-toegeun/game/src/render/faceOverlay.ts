import Phaser from 'phaser';
import { ATLAS_KEY } from './sprites';
import { charSizeOf } from './charMetrics';
import { faceKey, isFrontFrame, type Expr } from './expression';

/**
 * T-374(REQ-048·D-244): 정면 얼굴 오버레이. 몸 스프라이트 위에 `face/<캐릭터키>_<표정>`을 겹친다(표시 전용).
 * 키가 아틀라스에 없으면 아무것도 그리지 않는다(아트 반영 전·16×20 시트에서도 안전).
 *
 * 배치 규약 [추측 — 아트 style-guide 확정 시 맞춤]:
 *  - 얼굴 프레임이 몸(`<키>/idle_down`)과 같은 크기면 몸과 같은 자리·같은 원점(0.5, 1)에 통째로 겹친다.
 *  - 더 작으면 몸 캔버스 '윗변 가운데'를 기준점으로 둔다. 프레임 앵커(시트 메타 anchor)가 있으면 그 피벗이 기준점에 오고,
 *    없으면 원점 (0.5, 0)(얼굴 프레임 윗변 가운데 = 머리 윗변 가운데).
 *  - 걷기 들썩임: 몸 프레임의 첫 불투명 행이 idle_down보다 내려간 만큼 얼굴도 내린다(시트 픽셀에서 1회 측정·캐시).
 */
export class FaceOverlay {
  private readonly sp: Phaser.GameObjects.Image;
  private readonly bobCache = new Map<string, number>();
  private readonly tex: Phaser.Textures.Texture | null;

  constructor(private readonly scene: Phaser.Scene, private readonly charKey: string) {
    this.tex = scene.textures.exists(ATLAS_KEY) ? scene.textures.get(ATLAS_KEY) : null;
    this.sp = scene.add.image(0, 0, ATLAS_KEY, '__BASE').setVisible(false);
  }

  /** 이 캐릭터에 표정 그림이 하나라도 있는가(없으면 sync 생략 가능) */
  static hasAny(scene: Phaser.Scene, charKey: string, exprs: readonly Expr[]): boolean {
    if (!scene.textures.exists(ATLAS_KEY)) return false;
    const t = scene.textures.get(ATLAS_KEY);
    return exprs.some((e) => t.has(faceKey(charKey, e)));
  }

  sync(body: Phaser.GameObjects.Sprite, expr: Expr | null): void {
    const tex = this.tex;
    const fname = String(body.frame.name);
    const key = expr ? faceKey(this.charKey, expr) : '';
    if (!tex || !expr || !body.visible || !tex.has(key) || !isFrontFrame(fname) || body.flipX) { this.sp.setVisible(false); return; }
    const size = charSizeOf(tex, this.charKey);
    const f = tex.get(key);
    this.sp.setFrame(key);
    const bob = this.bobOf(fname);
    if (f.width === size.w && f.height === size.h) {
      if (!f.customPivot) this.sp.setOrigin(0.5, 1);
      this.sp.setPosition(body.x, body.y + bob);
    } else {
      if (!f.customPivot) this.sp.setOrigin(0.5, 0);
      this.sp.setPosition(body.x, body.y - size.h + bob);
    }
    this.sp.setDepth(body.depth + 0.2).setAlpha(body.alpha).setVisible(true);
  }

  hide(): void { this.sp.setVisible(false); }
  destroy(): void { this.sp.destroy(); }

  /** 몸 프레임 첫 불투명 행 − idle_down 첫 불투명 행(px, 0 이상) */
  private bobOf(frameName: string): number {
    let v = this.bobCache.get(frameName);
    if (v !== undefined) return v;
    const top = (n: string): number => {
      const tex = this.tex;
      if (!tex || !tex.has(n)) return 0;
      const fr = tex.get(n);
      for (let y = 0; y < fr.height; y++) for (let x = 0; x < fr.width; x++) {
        if (this.scene.textures.getPixelAlpha(x, y, ATLAS_KEY, n) > 0) return y;
      }
      return 0;
    };
    v = Math.max(0, top(frameName) - top(`${this.charKey}/idle_down`));
    this.bobCache.set(frameName, v);
    return v;
  }
}
