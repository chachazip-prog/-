import Phaser from 'phaser';

/**
 * 짧은 연출 진행(BUG-111). 배포용 Phaser(phaser-custom)에는 트윈이 없어 scene.tweens를 쓰면 배포본에서만 게임이 멈춘다 → 이 함수를 쓴다.
 * step에 0~1 진행률을 매 프레임 넘기고, 대상이 사라졌거나 장면이 끝나면 멈춘다.
 */
export function animate(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject, ms: number, step: (k: number) => void, done?: () => void): void {
  let age = 0;
  const off = (): void => { scene.events.off('update', tick); scene.events.off(Phaser.Scenes.Events.SHUTDOWN, off); };
  const tick = (_t: number, dt: number): void => {
    if (!target.active) { off(); return; }
    age += dt;
    const k = Math.min(1, age / ms);
    step(k);
    if (k >= 1) { off(); done?.(); }
  };
  scene.events.on('update', tick);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
}
