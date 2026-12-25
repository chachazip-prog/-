import Phaser from 'phaser';
import type { DaySim } from '../core';
import type { LookDef } from '../core/day/growth';
import { DIR_VEC } from '../core/player';
import { PAL } from '../render/palette';
import { ATLAS_KEY, facing4 } from '../render/sprites';
import { TILE } from '../render/tilemap';

/**
 * T-225 ③ 캐릭터 변화 연출(design/v5-spec.md §3). 새 그림 0B인 부분만 코드로:
 * - 옷 색: 아틀라스에서 플레이어 프레임(접두 `${playerKey}/`) 안의 팔레트 역할 색만 바꿔 다시 올림(남녀 같은 규칙)
 * - 직급 소품(art/style-guide §21): `${prop}_down`·`${prop}_right`(왼쪽 = right 좌우 반전, 위 = 숨김), 원점 0.5,1, 플레이어와 같은 x·y, 깊이 +0.1
 * - 책상 장식(§21): fx/desk_deco/<id> 16×16 원점 0.5,1, 내 자리 앞 책상 칸에 같은 자리로 누적 겹침(데이터 순서)
 * 프레임이 없으면 그 항목만 생략
 * 판정과 무관(표시 전용).
 */

/** 아틀라스 원본(처음 바꾸기 전) 픽셀. 다른 직급 날에는 원본에서 다시 바꿈 */
let pristine: ImageData | null = null;
let work: HTMLCanvasElement | null = null;
let applied = '';

const rgb = (n: number): [number, number, number] => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

/** 플레이어 프레임 옷 색 바꾸기. 반환: 바꿨는가(지원 안 되는 환경이면 false, 그림 그대로) */
export function applyPlayerPalette(scene: Phaser.Scene, playerKey: string, palette: Readonly<Record<string, string>> | null): boolean {
  const sig = palette && Object.keys(palette).length ? `${playerKey}|${JSON.stringify(palette)}` : '';
  if (sig === applied) return true;
  try {
    const tex = scene.textures.get(ATLAS_KEY);
    const src = tex.source[0];
    if (!src) return false;
    if (!work) {
      const img = src.image as HTMLImageElement | HTMLCanvasElement;
      work = document.createElement('canvas');
      work.width = img.width; work.height = img.height;
      const c0 = work.getContext('2d', { willReadFrequently: true });
      if (!c0) { work = null; return false; }
      c0.drawImage(img, 0, 0);
      pristine = c0.getImageData(0, 0, work.width, work.height);
      src.image = work;
      src.isCanvas = true;
    }
    const ctx = work.getContext('2d', { willReadFrequently: true })!;
    ctx.putImageData(pristine!, 0, 0);
    if (sig) {
      const map = new Map<number, [number, number, number]>();
      for (const [role, hex] of Object.entries(palette!)) {
        const from = PAL[role];
        if (from === undefined) continue;
        map.set(from, rgb(parseInt(hex.slice(1), 16)));
      }
      for (const name of tex.getFrameNames()) {
        if (!name.startsWith(`${playerKey}/`)) continue;
        const f = tex.get(name);
        const w = f.cutWidth, h = f.cutHeight;
        if (w <= 0 || h <= 0) continue;
        const id = ctx.getImageData(f.cutX, f.cutY, w, h), d = id.data;
        let changed = false;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const to = map.get((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
          if (to) { d[i] = to[0]; d[i + 1] = to[1]; d[i + 2] = to[2]; changed = true; }
        }
        if (changed) ctx.putImageData(id, f.cutX, f.cutY);
      }
    }
    src.update();
    applied = sig;
    return true;
  } catch {
    return false;
  }
}

export class GrowthFx {
  private prop: Phaser.GameObjects.Image | null = null;
  private desk: Phaser.GameObjects.Image[] = [];
  private readonly look: LookDef | null;

  constructor(private readonly scene: Phaser.Scene, sim: DaySim, playerKey: string, offsetX: number) {
    this.look = sim.content.growth?.look ?? null;
    // 성장 데이터가 없으면 원본 그대로(이전 날 바꾼 색도 되돌림)
    applyPlayerPalette(scene, playerKey, this.look?.palette ?? null);
    const lk = this.look;
    if (!lk) return;
    const has = (f: string) => scene.textures.get(ATLAS_KEY).has(f);
    if (lk.prop && has(`${lk.prop}_down`)) this.prop = scene.add.image(0, 0, ATLAS_KEY, `${lk.prop}_down`).setOrigin(0.5, 1);
    // 책상 장식: 자리 방향 1칸 앞(책상) 칸 위에 왼쪽부터
    const seat = sim.content.spots['player_seat'];
    const t = seat?.tile ?? sim.content.playerSeat;
    const v = DIR_VEC[seat?.facing ?? 'up'];
    const dx = t.x + v[0], dy = t.y + v[1];
    lk.desk.filter(has).forEach((fr, i) => {
      this.desk.push(scene.add.image(offsetX + dx * TILE + TILE / 2, (dy + 1) * TILE, ATLAS_KEY, fr).setOrigin(0.5, 1).setDepth((dy + 1) * TILE + 1 + i * 0.01));
    });
  }

  /** 매 프레임: 소품을 플레이어에 겹침(방향 프레임이 있으면 방향별) */
  sync(player: Phaser.GameObjects.Sprite, facing: number): void {
    const p = this.prop, lk = this.look;
    if (!p || !lk?.prop) return;
    const d = facing4(facing);
    const f = `${lk.prop}_${d === 'left' ? 'right' : d === 'up' ? 'down' : d}`;
    if (this.scene.textures.get(ATLAS_KEY).has(f) && p.frame.name !== f) p.setFrame(f);
    p.setFlipX(d === 'left').setPosition(player.x, player.y).setDepth(player.depth + 0.1).setVisible(player.visible && d !== 'up');
  }

  destroy(): void {
    this.prop?.destroy();
    for (const d of this.desk) d.destroy();
    this.desk = [];
  }
}
