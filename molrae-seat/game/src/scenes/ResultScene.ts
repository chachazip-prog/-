import Phaser from 'phaser';
import type { RoundResult } from '../core/game';
import { DEFAULT_PARAMS } from '../core/params';
import { H, W } from '../render/layout';
import { platform } from '../platform';
import { addButton } from '../ui/button';
import { addPixelText, placeText, setWrap } from '../ui/pixelText';
import { pickSeed } from './TitleScene';

const TITLE: Record<RoundResult['outcome'], string> = {
  escaped: '정시 퇴근 성공', overtime_desk: '야근 확정', caught_run: '퇴근길에 붙잡힘', timeout_run: '엘리베이터 놓침',
};
const LINE: Record<RoundResult['outcome'], string> = {
  escaped: 'end.escaped.line', overtime_desk: 'player.caught_inner', caught_run: 'end.caught_run.line', timeout_run: 'end.timeout_run.line',
};
const BEST_KEY = 'seat.best.v1';

/** 결과(로컬 저장만, S-D-002). 별은 진행 표시일 뿐 보상 없음 */
export class ResultScene extends Phaser.Scene {
  constructor() { super('result'); }

  create(data: { result: RoundResult }): void {
    const r = data.result;
    const S = DEFAULT_PARAMS.strings;
    this.cameras.main.setBackgroundColor('#f2eee6');
    placeText(addPixelText(this, 0, 0, TITLE[r.outcome], { role: 'body', color: r.outcome === 'escaped' ? 0x2f6b3c : 0xb5534f, scale: 1 }), W / 2, 40, 0.5, 0);
    const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
    placeText(addPixelText(this, 0, 0, stars, { role: 'body', color: 0xd9a400, scale: 2 }), W / 2, 62, 0.5, 0);
    const line = setWrap(addPixelText(this, 0, 0, S[LINE[r.outcome]] ?? '', { role: 'label', color: 0x2a2a35, align: 'center', lineSpacing: 2 }), 160);
    placeText(line, W / 2, 98, 0.5, 0);
    const stats = [
      `업무 ${r.work}%   짐 ${r.pack}%`,
      `의심 ${r.suspicion}   들킴 ${r.caughtCount + r.spottedCount}회`,
      r.runTime > 0 ? `질주 ${r.runTime.toFixed(1)}초` : '질주 못 함',
      `점수 ${r.score}`,
    ];
    placeText(addPixelText(this, 0, 0, stats.join('\n'), { role: 'label', color: 0x2a2a35, align: 'center', lineSpacing: 4 }), W / 2, 136, 0.5, 0);
    const best = addPixelText(this, 0, 0, '', { role: 'label', color: 0x6b6f80 });
    placeText(addPixelText(this, 0, 0, `seed ${r.seed}`, { role: 'num', color: 0x8a8f9e }), W / 2, H - 14, 0.5, 0);
    void (async () => {
      const prev = Number((await platform.storage.getItem(BEST_KEY)) ?? 0) || 0;
      if (r.score > prev) await platform.storage.setItem(BEST_KEY, String(r.score));
      if (!best.scene) return;
      best.setText(r.score > prev ? '최고 기록!' : `최고 ${prev}`);
      placeText(best, W / 2, 200, 0.5, 0);
    })();
    addButton(this, W / 2, 238, 120, 22, '다시 하기', () => this.scene.start('play', { seed: pickSeedFresh() }));
    addButton(this, W / 2, 268, 120, 22, '같은 하루 다시', () => this.scene.start('play', { seed: r.seed }), 0x6b6f80);
  }
}

/** 다시 하기: URL seed가 있어도 새 시드 */
function pickSeedFresh(): number {
  const s = pickSeed();
  return new URLSearchParams(window.location.search).has('seed') ? (s + 1 + Math.floor(performance.now())) >>> 0 : s;
}
