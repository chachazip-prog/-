/// <reference types="node" />
/**
 * T-420 헤드리스 글자 측정(개발 smoke 전용, 번들 미포함). public/fonts 압축 BMFont + Phaser 3.90 GetBitmapTextSize(줄바꿈·경계 계산 원본)를
 * 그대로 써서 BitmapText(origin 0, 배율 1)의 높이를 계산한다. 씬의 getBounds().height와 같은 값
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeCompactFont, type CompactBmFont2 } from '../../src/ui/bmfontCompact';
// @ts-expect-error Phaser 내부 CommonJS 모듈(타입 없음)
import GetBitmapTextSize from 'phaser/src/gameobjects/bitmaptext/GetBitmapTextSize.js';

export function textMeasurer(root: string, key: string): (text: string, wrap: number, lineSpacing?: number) => { w: number; h: number } {
  const f = JSON.parse(readFileSync(join(root, 'public', 'fonts', `${key}.json`), 'utf8')) as CompactBmFont2;
  const chars: Record<number, unknown> = {};
  for (const g of decodeCompactFont(f)) chars[g.cp] = { x: g.x, y: g.y, width: g.w, height: g.h, xOffset: g.xo, yOffset: g.yo, xAdvance: g.xa, kerning: {}, data: {} };
  const fontData = { font: f.info.face, size: f.info.size, lineHeight: f.common.lineHeight, retroFont: false, chars };
  return (text, wrap, lineSpacing = 0) => {
    const src = {
      text, maxWidth: wrap, wordWrapCharCode: 32, fontData, letterSpacing: 0, lineSpacing, _align: 0, fontSize: f.info.size,
      scaleX: 1, scaleY: 1, x: 0, y: 0, _displayOriginX: 0, _displayOriginY: 0, originX: 0, originY: 0,
    };
    // out을 안 넘기면 Phaser가 빈 결과를 바로 돌려줌(BitmapText는 항상 _bounds를 넘김)
    const out = { local: { x: 0, y: 0, width: 0, height: 0 }, global: { x: 0, y: 0, width: 0, height: 0 }, lines: { shortest: 0, longest: 0, lengths: null, height: 0 }, wrappedText: '', words: [], characters: [], scaleX: 0, scaleY: 0 };
    const s = GetBitmapTextSize(src, true, false, out) as { global: { width: number; height: number } };
    return { w: s.global.width, h: s.global.height };
  };
}
