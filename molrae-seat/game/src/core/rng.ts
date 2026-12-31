/** 시드 RNG(mulberry32). 같은 시드 → 같은 수열. Math.random 사용 금지(결정론) */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  /** [0,1) */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  chance(p: number): boolean { return this.next() < p; }
}

/** 문자열 → 32비트 시드(FNV-1a). 하루 시드·공유 시드용 */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
