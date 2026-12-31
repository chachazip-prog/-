/**
 * T-260(R-02) 게임 접속 화면 등급 표시. 앱 실행당 한 번, 타이틀 그리기 전에 showSec 동안 보여 준 뒤 onDone.
 * 공식 등급 아이콘(rating_{grade} 프레임/텍스처)이 없으면 글자 상자로 대체. 표시 중 입력은 받지 않음(타이틀은 아직 없음).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { color } from '../render/palette';
import { markRatingShown, ratingLines, type RatingConfig } from '../meta/rating';
import { addPixelText, placeText, setWrap } from './pixelText';
import { addArt } from './v4ui';

export function showRatingSplash(scene: Phaser.Scene, c: RatingConfig, onDone: () => void): void {
  const str = getStrings();
  const L = ratingLines(c, str);
  const cx = LOGICAL_WIDTH / 2;
  const objs: Phaser.GameObjects.GameObject[] = [];
  scene.cameras.main.setBackgroundColor(color('wall'));
  objs.push(scene.add.rectangle(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0xffffff, 1).setOrigin(0, 0).setScrollFactor(0).setDepth(900));
  placeText(addTracked(scene, objs, str.t('ui.title'), 'body', 2), cx, LOGICAL_HEIGHT * 0.3, 0.5, 0.5);
  let y = LOGICAL_HEIGHT * 0.5;
  // 아이콘: 아틀라스 프레임 또는 단독 텍스처(키 그대로). 없으면 글자 상자
  const icon = addArt(scene, cx, y, c.iconKeys, 901)
    ?? (c.iconKeys.find((k) => scene.textures.exists(k)) ? scene.add.image(cx, y, c.iconKeys.find((k) => scene.textures.exists(k))!).setScrollFactor(0).setDepth(901) : null);
  if (icon) { objs.push(icon); y += Math.ceil(icon.displayHeight / 2) + 8; }
  else {
    const t = addTracked(scene, objs, L.grade, 'body', 1);
    placeText(t, cx, y, 0.5, 0.5);
    const box = scene.add.rectangle(cx, y, Math.max(60, t.width + 12), t.height + 8, 0xffffff, 1).setStrokeStyle(1, color('outline')).setScrollFactor(0).setDepth(901);
    objs.push(box);
    y += Math.ceil(box.height / 2) + 8;
  }
  for (const line of [L.number, L.content]) {
    if (!line) continue;
    const t = addTracked(scene, objs, line, 'label', 1);
    setWrap(t, LOGICAL_WIDTH - 24);
    placeText(t, cx, y, 0.5, 0);
    y += Math.ceil(t.height) + 4;
  }
  scene.time.delayedCall(Math.round(c.showSec * 1000), () => {
    for (const o of objs) o.destroy();
    markRatingShown();
    if (scene.scene.isActive()) onDone();
  });
}

function addTracked(scene: Phaser.Scene, objs: Phaser.GameObjects.GameObject[], text: string, role: 'body' | 'label', scale: number) {
  const t = addPixelText(scene, 0, 0, text, { role, color: color('outline'), align: 'center', scale }).setScrollFactor(0).setDepth(902);
  objs.push(t);
  return t;
}
