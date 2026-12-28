/**
 * T-461(D-299) 선명한 그리기: 게임 좌표는 180×320 그대로 두고 캔버스 픽셀만 기기 해상도(논리 1px = k 기기 px)로 늘린다.
 * 도트 그림은 최근접 확대라 모양이 같고, 고딕 글자(mt-ui)만 또렷해진다. 판정·배치와 무관.
 * Phaser는 화면 버퍼에 viewport·scissor를 논리 크기로 부르므로, 화면 버퍼일 때만 k배로 바꿔 넘긴다.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, renderScaleFor } from '../config/display';

let k = 1;
/** 지금 논리 1px이 차지하는 캔버스 px(글자 해상도) */
export function textRes(): number { return k; }

type RawRead = (x: number, y: number, w: number, h: number) => { data: Uint8Array; w: number; h: number };
let raw: RawRead | null = null;

/** 논리 좌표 영역을 실제 해상도 캔버스로 복사(그리기 직후에만 유효). WebGL이 아니면 null */
export function grabArea(x: number, y: number, w: number, h: number): HTMLCanvasElement | null {
  if (!raw) return null;
  const r = raw(x, y, w, h), c = document.createElement('canvas'), g = c.getContext('2d');
  if (!g) return null;
  c.width = r.w; c.height = r.h;
  const im = g.createImageData(r.w, r.h), row = r.w * 4;
  for (let i = 0; i < r.h; i++) im.data.set(r.data.subarray((r.h - 1 - i) * row, (r.h - i) * row), i * row);
  for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
  g.putImageData(im, 0, 0);
  return c;
}

/** 부팅 뒤 한 번. zoom이 바뀌면 다시 부른다 */
export function applyHiRes(game: Phaser.Game, zoom: number): void {
  const r = game.renderer;
  if (r.type !== Phaser.WEBGL) return; // 축소 엔진에는 Phaser.Renderer.WebGL이 없음(D-292): type으로 구분
  const gl = (r as Phaser.Renderer.WebGL.WebGLRenderer).gl as WebGLRenderingContext & { mtHi?: boolean };
  k = renderScaleFor(zoom);
  const W = Math.round(LOGICAL_WIDTH * k), H = Math.round(LOGICAL_HEIGHT * k);
  if (game.canvas.width !== W) game.canvas.width = W;
  if (game.canvas.height !== H) game.canvas.height = H;
  if (!gl.mtHi) {
    gl.mtHi = true;
    let screen = true;
    const vp = gl.viewport.bind(gl), sc = gl.scissor.bind(gl), bf = gl.bindFramebuffer.bind(gl), rp = gl.readPixels.bind(gl), q = Math.round;
    let v = [0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT] as [number, number, number, number], c = v;
    const setV = (): void => { const s = screen ? k : 1; vp(q(v[0] * s), q(v[1] * s), q(v[2] * s), q(v[3] * s)); };
    const setC = (): void => { const s = screen ? k : 1; sc(q(c[0] * s), q(c[1] * s), q(c[2] * s), q(c[3] * s)); };
    // 버퍼를 바꾸기 전에 부른 viewport·scissor도 바뀐 버퍼 기준으로 다시 적용
    gl.bindFramebuffer = (t, f) => { const was = screen; screen = f === null; bf(t, f); if (was !== screen) { setV(); setC(); } };
    gl.viewport = (x, y, w, h) => { v = [x, y, w, h]; setV(); };
    gl.scissor = (x, y, w, h) => { c = [x, y, w, h]; setC(); };
    // Phaser의 scissor y 계산은 이 값에서 뺀다 → 논리 높이로 고정
    Object.defineProperty(gl, 'drawingBufferHeight', { value: LOGICAL_HEIGHT });
    raw = (x, y, w, h) => {
      const rw = q(w * k), rh = q(h * k), data = new Uint8Array(rw * rh * 4);
      rp(q(x * k), q((LOGICAL_HEIGHT - y - h) * k), rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { data, w: rw, h: rh };
    };
  }
  r.resize(LOGICAL_WIDTH, LOGICAL_HEIGHT);
}
