/**
 * T-210·T-374(REQ-048): 스프라이트 아틀라스(sheet.json)·애니메이션(anims.json) 압축형 부호화·복원(순수 함수, Phaser·Node 무관).
 * vite.config.ts spritePack이 encodeSpritePack으로 가상 모듈을 만들고, 런타임 render/spritePack.ts가 decodeSpritePack으로 프레임·애니를 복원한다.
 *
 * 형식(v2, T-374): 이름·애니·크기 런·좌표 목록을 그룹 간에 따로 공유한다(이전 v1은 넷이 모두 같아야 공유 → 변형 캐릭터마다 이름·애니가 중복).
 *  a: 앵커[[x,y]..]
 *  n: 이름 목록(그룹 안 상대 이름을 공백으로 이은 문자열)[]. 앞 이름과 겹치는 앞부분 k(2~25)자는 대문자 하나(chr(65+k))로 줄임(이름에 대문자·공백 금지)
 *  r: 크기·앵커 런[[w,h,앵커idx(-1=없음),개수,..]..]
 *  m: 애니 목록[[[상대키,fps,repeat(-1→0, n→n+1),[그룹 내 idx..]]..]..]
 *  p: 좌표 차분[[dx1,dy1,dx2,dy2..]..](첫 프레임 기준, 직전 프레임과의 차)
 *  g: [[그룹, n idx, r idx, m idx, p idx, 첫 x, 첫 y]..](원본 프레임 순서 유지)
 *  x: 그룹을 넘나드는 애니[[키,fps,repeat,[전체 프레임명..]]..]
 * 프레임 크기는 시트 메타(sheet.json 프레임별 w·h)를 그대로 옮긴다 → 16×20·20×26 어느 시트든 코드 수정 없이 동작.
 */
export interface SheetJson { frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; anchor?: { x: number; y: number } }> }
export interface AnimsJson { anims: { key: string; frameRate: number; repeat: number; frames: { frame: string }[] }[] }

type PackAnim = [string, number, number, number[]];
export interface SpritePack {
  a: [number, number][];
  n: string[];
  r: number[][];
  m: PackAnim[][];
  p: number[][];
  g: [string, number, number, number, number, number, number][];
  x: [string, number, number, string[]][];
}

/** 앞 이름과 같은 앞부분(2~25자)을 대문자 하나로(A=0 기준 길이). 공백 구분 */
export function frontCode(names: readonly string[]): string {
  let prev = '';
  return names.map((n) => {
    let k = 0;
    while (k < 25 && k < prev.length && k < n.length && prev[k] === n[k]) k++;
    prev = n;
    return k >= 2 ? String.fromCharCode(65 + k) + n.slice(k) : n;
  }).join(' ');
}
export function frontDecode(s: string): string[] {
  let prev = '';
  return s.split(' ').map((t) => {
    const c = t.charCodeAt(0);
    prev = c >= 65 && c <= 90 ? prev.slice(0, c - 65) + t.slice(1) : t;
    return prev;
  });
}

export function encodeSpritePack(sheet: SheetJson, anims: AnimsJson): SpritePack {
  const anchors: [number, number][] = [];
  type G = { name: string; names: string[]; xy: number[]; runs: number[]; anims: PackAnim[] };
  const groups: G[] = [];
  const where = new Map<string, [G, number]>();
  for (const [name, f] of Object.entries(sheet.frames)) {
    const slash = name.indexOf('/');
    const g = slash < 0 ? '' : name.slice(0, slash);
    const rest = slash < 0 ? name : name.slice(slash + 1);
    if (/[A-Z ]/.test(rest)) throw new Error('sprite-pack: 프레임 이름에 공백·대문자 불가 ' + name);
    let cur = groups[groups.length - 1];
    if (!cur || cur.name !== g) { cur = { name: g, names: [], xy: [], runs: [], anims: [] }; groups.push(cur); }
    let ai = -1;
    if (f.anchor) {
      const an: [number, number] = [f.anchor.x, f.anchor.y];
      ai = anchors.findIndex((a) => a[0] === an[0] && a[1] === an[1]);
      if (ai < 0) { ai = anchors.length; anchors.push(an); }
    }
    where.set(name, [cur, cur.names.length]);
    cur.names.push(rest);
    cur.xy.push(f.frame.x, f.frame.y);
    const r = cur.runs, L = r.length;
    if (L && r[L - 4] === f.frame.w && r[L - 3] === f.frame.h && r[L - 2] === ai) r[L - 1]!++;
    else r.push(f.frame.w, f.frame.h, ai, 1);
  }
  const cross: SpritePack['x'] = [];
  for (const a of anims.anims) {
    if (!Number.isInteger(a.repeat) || a.repeat < -1) throw new Error('sprite-pack: repeat 값 확인 필요 ' + a.key);
    const rep = a.repeat === -1 ? 0 : a.repeat + 1;
    const locs = a.frames.map((fr) => { const w = where.get(fr.frame); if (!w) throw new Error('sprite-pack: 없는 프레임 ' + fr.frame); return w; });
    const g = locs[0]?.[0];
    if (g && g.name && locs.every((w) => w[0] === g) && a.key.startsWith(g.name + '/')) g.anims.push([a.key.slice(g.name.length + 1), a.frameRate, rep, locs.map((w) => w[1])]);
    else cross.push([a.key, a.frameRate, rep, a.frames.map((fr) => fr.frame)]);
  }
  const out: SpritePack = { a: anchors, n: [], r: [], m: [], p: [], g: [], x: cross };
  const idx = { n: new Map<string, number>(), r: new Map<string, number>(), m: new Map<string, number>(), p: new Map<string, number>() };
  const put = <K extends 'n' | 'r' | 'm' | 'p'>(k: K, v: SpritePack[K][number]): number => {
    const key = JSON.stringify(v);
    let i = idx[k].get(key);
    if (i === undefined) { i = out[k].length; (out[k] as unknown[]).push(v); idx[k].set(key, i); }
    return i;
  };
  for (const g of groups) {
    const d: number[] = [];
    for (let i = 2; i < g.xy.length; i += 2) d.push(g.xy[i]! - g.xy[i - 2]!, g.xy[i + 1]! - g.xy[i - 1]!);
    out.g.push([g.name, put('n', frontCode(g.names)), put('r', g.runs), put('m', g.anims), put('p', d), g.xy[0]!, g.xy[1]!]);
  }
  return out;
}

export interface DecodedFrame { name: string; x: number; y: number; w: number; h: number; anchor: [number, number] | null }
export interface DecodedAnim { key: string; frameRate: number; repeat: number; frames: string[] }

export function decodeSpritePack(pack: SpritePack, onFrame: (f: DecodedFrame) => void, onAnim: (a: DecodedAnim) => void): void {
  const anim = (key: string, frameRate: number, rep: number, frames: string[]): void =>
    onAnim({ key, frameRate, repeat: rep === 0 ? -1 : rep - 1, frames });
  for (const [g, ni, ri, mi, pi, x0, y0] of pack.g) {
    const names = frontDecode(pack.n[ni]!);
    const runs = pack.r[ri]!, d = pack.p[pi]!;
    const pre = g ? `${g}/` : '';
    let r = 0, left = 0, w = 0, h = 0, ai = -1, x = x0, y = y0;
    names.forEach((rest, i) => {
      while (left === 0) { w = runs[r]!; h = runs[r + 1]!; ai = runs[r + 2]!; left = runs[r + 3]!; r += 4; }
      left--;
      if (i > 0) { x += d[(i - 1) * 2]!; y += d[(i - 1) * 2 + 1]!; }
      onFrame({ name: pre + rest, x, y, w, h, anchor: pack.a[ai] ?? null });
    });
    for (const [key, fps, rep, ids] of pack.m[mi]!) anim(pre + key, fps, rep, ids.map((id) => pre + names[id]!));
  }
  for (const [key, fps, rep, frames] of pack.x) anim(key, fps, rep, frames);
}

/**
 * T-374: 걷기 4박자. 애니 `<pre>walk_<dir>`에 대해 `<pre>walk_<dir>_0~3` 프레임이 모두 시트에 있으면 [0,1,2,3]으로 바꾼다
 * (fps·repeat 유지, anims.json이 이미 4장이면 그대로). 없으면 기존 정의(walk_0 → idle → walk_1 → idle) 그대로.
 */
export function upgradeWalkAnim(a: DecodedAnim, hasFrame: (name: string) => boolean): DecodedAnim {
  const m = /^(.*\/)?walk_(up|down|left|right)$/.exec(a.key);
  if (!m) return a;
  const pre = `${m[1] ?? ''}walk_${m[2]}_`;
  const four = [0, 1, 2, 3].map((i) => pre + i);
  if (!four.every(hasFrame)) return a;
  if (a.frames.length === 4 && new Set(a.frames).size === 4) return a;
  return { ...a, frames: four };
}
