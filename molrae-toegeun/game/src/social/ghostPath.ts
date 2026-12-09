/**
 * T-242 고스트 경로 기록·부호화·재생 — 순수 함수(렌더링·판정과 무관, 헤드리스 검사 가능).
 * 위치만 기록하고 입력은 기록하지 않는다. 판 상태를 읽기만 하므로 판정 영향 0.
 *
 * 바이너리(base64로 전송):
 *   [0] 버전 1, [1] 사건 수 n(≤ maxEvents)
 *   사건 n × 3바이트: 시각(0.1초, uint16 BE), 코드 번호(eventCodes 순서)
 *   표본: 첫 표본은 escape(0x88) + 절대 x·y(quantTile 단위, 0~255). 이후 1바이트 = dx(상위 4비트)·dy(하위 4비트), 부호 있는 −8~7.
 *         범위를 넘거나 (−8,−8)(= escape와 같은 바이트)이면 escape + 절대 x·y.
 *   표본 i의 시각 = i × sampleSec(판 시간, DaySim.time 기준)
 */
import type { SocialConfig } from './config';

type Rec = SocialConfig['ghost']['rec'];

const nib = (v: number): number => (v & 0xf);
const sNib = (v: number): number => (v >= 8 ? v - 16 : v);

export interface GhostTrack {
  /** 표본 좌표(칸 단위, quant 배수) */
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly sampleSec: number;
  readonly events: readonly { readonly t: number; readonly code: string }[];
}

/** 판 중 기록기. feed()는 매 프레임 판 시간·플레이어 위치로 부른다(읽기 전용) */
export class GhostRecorder {
  private readonly bytes: number[] = [];
  private readonly qx: number[] = [];
  private readonly qy: number[] = [];
  private readonly ev: [number, number][] = [];
  private lastCode = -1;
  private next = 0;
  /** 상한(maxPathBytes·maxRunSec)에 걸려 기록을 멈춤 */
  truncated = false;

  constructor(private readonly rec: Rec) {}

  feed(t: number, x: number, y: number, code: string): void {
    const ci = this.rec.eventCodes.indexOf(code);
    if (ci >= 0 && ci !== this.lastCode && this.ev.length < this.rec.maxEvents && t <= this.rec.maxRunSec) {
      this.lastCode = ci;
      this.ev.push([Math.min(65535, Math.round(t * 10)), ci]);
    }
    while (this.next * this.rec.sampleSec <= t + 1e-9) {
      if (this.truncated || this.next * this.rec.sampleSec > this.rec.maxRunSec) { this.truncated = true; return; }
      this.push(x, y);
      this.next++;
    }
  }

  private push(x: number, y: number): void {
    const q = this.rec.quant;
    const ax = Math.max(0, Math.min(255, Math.round(x / q))), ay = Math.max(0, Math.min(255, Math.round(y / q)));
    const n = this.qx.length;
    const add: number[] = [];
    if (n === 0) add.push(this.rec.escape, ax, ay);
    else {
      const dx = ax - this.qx[n - 1]!, dy = ay - this.qy[n - 1]!;
      const b = (nib(dx) << 4) | nib(dy);
      if (dx < -8 || dx > 7 || dy < -8 || dy > 7 || b === this.rec.escape) add.push(this.rec.escape, ax, ay);
      else add.push(b);
    }
    if (this.bytes.length + add.length > this.rec.maxPathBytes) { this.truncated = true; return; }
    this.bytes.push(...add);
    this.qx.push(ax); this.qy.push(ay);
  }

  get sampleCount(): number { return this.qx.length; }

  /** 지나간 칸별 머문 표본 수(쪽지 후보·미니맵). 키 = y * width + x */
  visited(width: number): Map<number, number> {
    const m = new Map<number, number>();
    const q = this.rec.quant;
    for (let i = 0; i < this.qx.length; i++) {
      const k = Math.floor(this.qy[i]! * q) * width + Math.floor(this.qx[i]! * q);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }

  encode(): Uint8Array {
    const out = new Uint8Array(2 + this.ev.length * 3 + this.bytes.length);
    out[0] = 1; out[1] = this.ev.length;
    let o = 2;
    for (const [t, c] of this.ev) { out[o++] = (t >> 8) & 0xff; out[o++] = t & 0xff; out[o++] = c; }
    out.set(this.bytes, o);
    return out;
  }
}

/** 바이너리 → 경로. 형식이 어긋나면 null(받은 고스트는 그리지 않음) */
export function decodeTrack(rec: Rec, bin: Uint8Array): GhostTrack | null {
  if (bin.length < 5 || bin[0] !== 1) return null;
  const ne = bin[1]!;
  let o = 2;
  if (ne > rec.maxEvents || o + ne * 3 > bin.length) return null;
  const events: { t: number; code: string }[] = [];
  for (let i = 0; i < ne; i++, o += 3) {
    const code = rec.eventCodes[bin[o + 2]!];
    if (code) events.push({ t: ((bin[o]! << 8) | bin[o + 1]!) / 10, code });
  }
  const xs: number[] = [], ys: number[] = [];
  let x = -1, y = -1;
  while (o < bin.length) {
    const b = bin[o++]!;
    if (b === rec.escape) {
      if (o + 2 > bin.length) return null;
      x = bin[o++]!; y = bin[o++]!;
    } else {
      if (x < 0) return null;
      x += sNib(b >> 4); y += sNib(b & 0xf);
    }
    xs.push(x * rec.quant); ys.push(y * rec.quant);
  }
  if (xs.length === 0) return null;
  return { xs: Float32Array.from(xs), ys: Float32Array.from(ys), sampleSec: rec.sampleSec, events };
}

/** 시각 t의 고스트 위치(표본 사이 선형 보간). 끝났으면 done */
export function trackAt(tr: GhostTrack, t: number): { x: number; y: number; done: boolean; dir: number } {
  const n = tr.xs.length;
  const f = Math.max(0, t / tr.sampleSec);
  const i = Math.floor(f);
  if (i >= n - 1) return { x: tr.xs[n - 1]!, y: tr.ys[n - 1]!, done: t > (n - 1) * tr.sampleSec, dir: 0 };
  const a = f - i;
  const x0 = tr.xs[i]!, y0 = tr.ys[i]!, x1 = tr.xs[i + 1]!, y1 = tr.ys[i + 1]!;
  // 순간이동(escape 구간)은 보간하지 않음
  const jump = Math.abs(x1 - x0) > 2 || Math.abs(y1 - y0) > 2;
  return { x: jump ? x0 : x0 + (x1 - x0) * a, y: jump ? y0 : y0 + (y1 - y0) * a, done: false, dir: Math.atan2(y1 - y0, x1 - x0) };
}

export function toBase64(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array | null {
  try {
    const raw = atob(s);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch { return null; }
}

/** 도전 결과(0.1초 단위 비교, 동점 = 받는 사람 성공) */
export type ChallengeOutcome = { kind: 'win'; diffSec: number } | { kind: 'tie' } | { kind: 'lose'; diffSec: number } | { kind: 'lose_caught' };

/** escaped = 퇴근에 성공(적발 아님). [추정] 야근(overtime)도 퇴근은 한 것으로 보고 시간 비교 */
export function compareChallenge(escaped: boolean, mySec: number, ghostDs: number): ChallengeOutcome {
  if (!escaped) return { kind: 'lose_caught' };
  const mine = Math.round(mySec * 10);
  if (mine === ghostDs) return { kind: 'tie' };
  return mine < ghostDs ? { kind: 'win', diffSec: (ghostDs - mine) / 10 } : { kind: 'lose', diffSec: (mine - ghostDs) / 10 };
}

export const challengeSuccess = (o: ChallengeOutcome): boolean => o.kind === 'win' || o.kind === 'tie';
