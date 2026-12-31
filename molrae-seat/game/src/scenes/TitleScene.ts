import Phaser from 'phaser';
import { H, W } from '../render/layout';
import { addPixelText, placeText } from '../ui/pixelText';

/** 시드: URL ?seed=N 우선, 없으면 시각 기반(코어 밖이라 비결정 허용) */
export function pickSeed(): number {
  const q = new URLSearchParams(window.location.search).get('seed');
  const n = q === null ? NaN : Number(q);
  return Number.isFinite(n) ? n >>> 0 : (Date.now() % 1_000_000) >>> 0;
}

export class TitleScene extends Phaser.Scene {
  constructor() { super('title'); }
  create(): void {
    this.cameras.main.setBackgroundColor('#f2eee6');
    const title = addPixelText(this, 0, 0, '자리 시점 (가칭)', { role: 'body', color: 0x2a2a35, scale: 1 });
    placeText(title, W / 2, 60, 0.5, 0);
    const sub = addPixelText(this, 0, 0, 'B안 기술 시제품 S-T-002', { role: 'label', color: 0x6b6f80 });
    placeText(sub, W / 2, 78, 0.5, 0);
    const lines = [
      '왼쪽·가운데·오른쪽 톡 = 고개 돌리기',
      '(좌우로 밀어도 돼요)',
      '',
      '가운데(모니터) = 일하는 척 = 안전',
      '오른쪽 = 몰래 가방 싸기',
      '왼쪽 = 통로 확인',
      '',
      '발소리가 들리면 모니터로!',
      '',
      '18시 종이 울리면 퇴근 질주',
      '누르고 있으면 멈춤·위장',
    ];
    const body = addPixelText(this, 0, 0, lines.join('\n'), { role: 'label', color: 0x2a2a35, align: 'center', lineSpacing: 3 });
    placeText(body, W / 2, 110, 0.5, 0);
    const go = addPixelText(this, 0, 0, '톡 해서 시작', { role: 'body', color: 0xb5534f });
    placeText(go, W / 2, H - 50, 0.5, 0);
    // 깜빡임 대신 고정 표시(S-D-002 번쩍임 금지)
    this.input.once('pointerup', () => this.scene.start('play', { seed: pickSeed() }));
    this.input.keyboard?.once('keydown', () => this.scene.start('play', { seed: pickSeed() }));
  }
}
