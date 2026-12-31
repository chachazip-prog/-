import Phaser from 'phaser';
import type { DaySim } from '../core';
import type { LookDef } from '../core/day/growth';
import { DIR_VEC } from '../core/player';
import { applyPlayerPalette } from '../render/playerPalette';
import { EvoOverlay, evoNow } from '../render/evoSprite';
import { growthOf } from '../content/growthRules';
import { getDataTables } from '../data/loader';
import { ATLAS_KEY, facing4 } from '../render/sprites';
import { TILE } from '../render/tilemap';

/**
 * T-225 ③ 캐릭터 변화 연출(design/v5-spec.md §3). 새 그림 0B인 부분만 코드로:
 * - 옷 색: render/playerPalette
 * - T-429 진화(rules.characters.evolution)가 켜지면 옷 색·머리·소품·책상 장식을 최고 직급 기준으로(render/evoSprite). 능력은 content.growth(그날 직급) 그대로
 * - 직급 소품(art/style-guide §21): `${prop}_down`·`${prop}_right`(왼쪽 = right 좌우 반전, 위 = 숨김), 원점 0.5,1, 플레이어와 같은 x·y, 깊이 +0.1
 * - 책상 장식(§21): fx/desk_deco/<id> 16×16 원점 0.5,1, 내 자리 앞 책상 칸에 같은 자리로 누적 겹침(데이터 순서)
 * 프레임이 없으면 그 항목만 생략
 * 판정과 무관(표시 전용).
 */

export class GrowthFx {
  private prop: Phaser.GameObjects.Image | null = null;
  private desk: Phaser.GameObjects.Image[] = [];
  private readonly look: LookDef | null;

  constructor(private readonly scene: Phaser.Scene, sim: DaySim, player: Phaser.GameObjects.Sprite, playerKey: string, offsetX: number) {
    const evo = evoNow();
    this.look = evo ? { palette: evo.look.palette, prop: null, promoKey: null, desk: growthOf(getDataTables(), evo.look.rankId)?.look?.desk ?? [] } : sim.content.growth?.look ?? null;
    if (evo) new EvoOverlay(scene, player, playerKey, evo);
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

  /** T-467 몸짓 뒤에 한 번 더: 소품이 몸을 따라 뛰고 기울게 */
  follow(player: Phaser.GameObjects.Sprite): void {
    this.prop?.setPosition(player.x, player.y).setScale(player.scaleX, player.scaleY).setRotation(player.rotation);
  }

  destroy(): void {
    this.prop?.destroy();
    for (const d of this.desk) d.destroy();
    this.desk = [];
  }
}
