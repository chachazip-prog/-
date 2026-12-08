import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import { getDataTables } from '../data/loader';
import type { DayEvent, DaySim, PatrolNpc, SimEvent } from '../core';
import { findPath } from '../core/pathfinding';
import type { Tile } from '../core/grid';
import { DIR_ANGLE } from '../core/vision';
import { HUD_TOP_PX, LOGICAL_WIDTH } from '../config/display';
import { color } from '../render/palette';
import { TILE } from '../render/tilemap';
import { addPixelText, placeText } from '../ui/pixelText';

/**
 * T-212 v5 1단계 연출(D-180, v5-spec §1-1·§1-2·§1-4). 새 그림 없이 도형·글자·기존 소리만.
 * - ④ 길 찾기: 층 안내도(인트로), HUD 미니맵(구조·나·목적지·출구만, 상사·NPC 미표시 D-180), 목적지 점선, 구역 이름 토스트
 * - ⑥ 팀장 모니터 깜빡임(idle = 안전 신호), 길게 보기 '기지개'·시계 보기 전조 표시, 전조 소리
 * - ② 걷는 동료 힐끔 소리, 자리 뒤 접근 예고(발소리·그림자)
 * 판정과 무관(표시 전용). 길 찾기 표시는 rules.wayfinding(선택)으로 조정, 없으면 사양 기본값.
 */

interface WayCfg {
  readonly enabled: boolean;
  readonly floorGuideSec: number;
  readonly floorGuideRepeatSec: number;
  readonly guidePxPerTile: number;
  readonly minimap: boolean;
  readonly pathPreviewSec: number;
  readonly zoneToastSec: number;
}

/** [제안 키] rules.wayfinding — 기획 데이터가 없으면 v5-spec §1-4 값 */
function wayCfg(): WayCfg {
  const w = ((getDataTables()['rules'] ?? {}) as Record<string, unknown>)['wayfinding'];
  const o = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>;
  const n = (k: string, d: number) => (typeof o[k] === 'number' ? o[k] as number : d);
  return {
    enabled: o['enabled'] !== false,
    floorGuideSec: n('floorGuideSec', 1.5), floorGuideRepeatSec: n('floorGuideRepeatSec', 0.8),
    guidePxPerTile: n('guidePxPerTile', 2), minimap: o['minimap'] !== false,
    pathPreviewSec: n('pathPreviewSec', 1.5), zoneToastSec: n('zoneToastSec', 0.8),
  };
}

/** 이번 실행에서 안내도를 본 층(같은 층을 다시 하면 짧게, 저장 안 함) */
const seenFloors = new Set<string>();

const DEPTH_UI = 9500;
const MINI_MARGIN = 2;

export class V5Fx {
  private readonly cfg = wayCfg();
  private guideObjs: Phaser.GameObjects.GameObject[] = [];
  private guideLeft = 0;
  private miniStatic: Phaser.GameObjects.Graphics | null = null;
  private miniDyn: Phaser.GameObjects.Graphics | null = null;
  private miniX = 0;
  private miniY = 0;
  private world: Phaser.GameObjects.Graphics;
  private path: { tiles: Tile[]; left: number } | null = null;
  private zone: string | null | undefined = undefined;
  private zoneAt = new Map<string, number>();
  private peek = new Map<string, number>();
  private t = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly offsetX: () => number,
    private readonly toast: (text: string, sec: number) => void) {
    this.world = scene.add.graphics().setDepth(4).setVisible(true);
    if (!this.cfg.enabled) return;
    if (this.cfg.minimap) this.buildMinimap();
    if (sim.phase === 'intro') this.openFloorGuide();
  }

  // ── ④ 층 안내도 ──

  private openFloorGuide(): void {
    const c = this.sim.content, map = this.sim.floor.map, str = getStrings();
    const id = c.floor.level.id;
    const sec = Math.min(c.introSec, seenFloors.has(id) ? this.cfg.floorGuideRepeatSec : this.cfg.floorGuideSec);
    seenFloors.add(id);
    if (sec <= 0) return;
    // 최대 128px 높이(가로 층은 폭 기준 축소)
    const k = Math.max(1, Math.min(this.cfg.guidePxPerTile, Math.floor(128 / map.height), Math.floor((LOGICAL_WIDTH - 40) / map.width)));
    const w = map.width * k, h = map.height * k;
    const lines = [str.t('floorguide.title')];
    // 화면 위쪽(HUD 아래)에 둠: 인트로 날짜 배너는 씬이 안내도 아래로 내림(guideBottom)
    const cy = HUD_TOP_PX + 4 + Math.round((h + 34) / 2);
    const x0 = Math.round(LOGICAL_WIDTH / 2 - w / 2 - 34), y0 = Math.round(cy - h / 2);
    this.guideBot = cy + Math.round((h + 34) / 2);
    const bg = this.scene.add.rectangle(LOGICAL_WIDTH / 2, cy, Math.min(LOGICAL_WIDTH - 8, w + 96), h + 34, color('white'), 0.95)
      .setStrokeStyle(1, color('dark')).setScrollFactor(0).setDepth(DEPTH_UI);
    const g = this.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH_UI + 1);
    this.drawMap(g, x0, y0, k);
    const mark = (t: Tile, col: number, s: number) => g.fillStyle(col, 1).fillRect(x0 + t.x * k - (s - k) / 2, y0 + t.y * k - (s - k) / 2, s, s);
    for (const m of this.sim.missions) mark(this.sim.missionStartTile(m), color('point2'), k + 2);
    mark(c.leave.gate.spot, color('green'), k + 3);
    mark(c.playerSeat, color('cool'), k + 3);
    const title = addPixelText(this.scene, 0, 0, lines[0]!, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(DEPTH_UI + 2);
    placeText(title, LOGICAL_WIDTH / 2, y0 - 9, 0.5, 0.5);
    this.guideObjs.push(bg, g, title);
    // 범례: 색 네모 + 글자
    const lx = x0 + w + 8;
    const legend: [number, string][] = [[color('cool'), 'floorguide.seat'], [color('green'), 'floorguide.exit'], [color('point2'), 'floorguide.missions']];
    legend.forEach(([col, key], i) => {
      const y = y0 + 6 + i * 14;
      g.fillStyle(col, 1).fillRect(lx, y - 2, 5, 5);
      const t = addPixelText(this.scene, 0, 0, str.t(key), { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(DEPTH_UI + 2);
      placeText(t, lx + 8, y, 0, 0.5);
      this.guideObjs.push(t);
    });
    const skip = addPixelText(this.scene, 0, 0, str.t('floorguide.skip'), { role: 'label', color: color('mid'), align: 'center' }).setScrollFactor(0).setDepth(DEPTH_UI + 2);
    placeText(skip, LOGICAL_WIDTH / 2, y0 + h + 9, 0.5, 0.5);
    this.guideObjs.push(skip);
    this.guideLeft = sec;
  }

  private guideBot = 0;
  /** 안내도 패널 아래 y(없으면 null) — 인트로 배너 배치용 */
  get guideBottom(): number | null { return this.guideObjs.length > 0 ? this.guideBot : null; }

  /** 안내도가 떠 있으면 닫고 true(탭 = 건너뛰기) */
  guideHit(): boolean {
    if (this.guideObjs.length === 0) return false;
    this.closeGuide();
    return true;
  }

  private closeGuide(): void {
    for (const o of this.guideObjs) o.destroy();
    this.guideObjs = [];
    this.guideLeft = 0;
  }

  // ── ④ 미니맵 ──

  private drawMap(g: Phaser.GameObjects.Graphics, x0: number, y0: number, k: number): void {
    const map = this.sim.floor.map;
    g.fillStyle(color('dark'), 1).fillRect(x0, y0, map.width * k, map.height * k);
    g.fillStyle(color('light'), 1);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.walkable[y * map.width + x]) g.fillRect(x0 + x * k, y0 + y * k, k, k);
  }

  private buildMinimap(): void {
    const map = this.sim.floor.map;
    // 세로 층 1px/타일(64칸까지), 그보다 크면 축소 대신 1px 유지하고 높이 상한 64px 안으로 잘라 그림(가로 층은 폭 기준)
    const w = map.width, h = Math.min(map.height, 64);
    this.miniX = LOGICAL_WIDTH - w - MINI_MARGIN - 1;
    this.miniY = HUD_TOP_PX + MINI_MARGIN + 1;
    this.miniStatic = this.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH_UI - 2).setAlpha(0.85).setVisible(false);
    this.miniStatic.fillStyle(color('white'), 1).fillRect(this.miniX - 1, this.miniY - 1, w + 2, h + 2);
    this.drawMap(this.miniStatic, this.miniX, this.miniY, 1);
    this.miniDyn = this.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH_UI - 1).setVisible(false);
  }

  private miniDot(t: { x: number; y: number }, col: number, s: number): void {
    const g = this.miniDyn!;
    const map = this.sim.floor.map;
    const y = Math.min(Math.floor(t.y), Math.min(map.height, 64) - 1);
    g.fillStyle(col, 1).fillRect(this.miniX + Math.floor(t.x) - Math.floor((s - 1) / 2), this.miniY + y - Math.floor((s - 1) / 2), s, s);
  }

  // ── 이벤트 ──

  onDayEvent(e: DayEvent): void {
    const v5 = this.sim.content.v5;
    if (e.type === 'guide' && e.on && (e.reason === 'chip') && this.cfg.enabled && this.cfg.pathPreviewSec > 0) {
      const g = this.sim.guide;
      if (g) {
        const p = findPath(this.sim.floor.map, this.sim.floor.player.tile, g.goal);
        this.path = p ? { tiles: p, left: this.cfg.pathPreviewSec } : null;
      }
    } else if (e.type === 'v5') {
      if (e.kind === 'longLook' && v5?.longLook) sfx(v5.longLook.tellSfx);
      if (e.kind === 'peekWarn' && e.npc) { this.peek.set(e.npc, 0.8); sfx('sfx_footsteps_1', 'sfx_footsteps_2'); }
    }
  }

  onFloorEvent(e: SimEvent): void {
    if (e.type !== 'tell') return;
    const v5 = this.sim.content.v5;
    const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
    if (!npc) return;
    if (npc.def.role === 'walker' && v5?.walker && npc.tellKind === 'look') sfx(v5.walker.glanceSfx);
    else if (npc.def.actorId === 'team_lead' && this.sim.clockRushOn && v5?.clockRush && !npc.longLookOn && npc.tellKind === 'look') sfx(v5.clockRush.tellSfx);
  }

  // ── 매 프레임 ──

  sync(dt: number, overlayOn: boolean, npcSprite: (npc: PatrolNpc) => Phaser.GameObjects.Sprite | undefined): void {
    this.t += dt;
    const sim = this.sim, floor = sim.floor, c = sim.content;
    if (this.guideLeft > 0) { this.guideLeft -= dt; if (this.guideLeft <= 0) this.closeGuide(); }
    const playing = sim.phase === 'day' || sim.phase === 'leave';
    // 미니맵
    if (this.miniDyn && this.miniStatic) {
      const on = playing && !overlayOn && this.guideObjs.length === 0;
      this.miniStatic.setVisible(on);
      this.miniDyn.setVisible(on).clear();
      if (on) {
        const g = sim.guide;
        if (g) this.miniDot(g.goal, color('point2'), 3);
        else if (sim.phase === 'day') for (const m of sim.missions) if (m.state === 'open') this.miniDot(sim.missionStartTile(m), color('point2'), 2);
        this.miniDot(c.leave.gate.spot, color('green'), sim.phase === 'leave' ? 3 : 2);
        this.miniDot(floor.player.pos, color('cool'), 3);
      }
    }
    // 구역 이름 토스트(새 구역에 들어갈 때, 같은 구역은 4초 안에 다시 안 띄움). 첫 구역(출근 자리)은 띄우지 않음
    if (this.cfg.enabled && playing && !overlayOn) {
      const z = this.zoneOf(floor.player.tile);
      if (this.zone === undefined) this.zone = z;
      else if (z !== this.zone) {
        this.zone = z;
        const str = getStrings();
        if (z && str.has(`zone.${z}`) && this.t - (this.zoneAt.get(z) ?? -99) > 4) { this.zoneAt.set(z, this.t); this.toast(str.t(`zone.${z}`), this.cfg.zoneToastSec); }
      }
    }
    // 월드 그림: 목적지 점선, 팀장 모니터 깜빡임, 길게 보기·시계 전조, 엿보기 그림자
    const w = this.world;
    w.clear();
    const ox = this.offsetX();
    if (this.path) {
      this.path.left -= dt;
      if (this.path.left <= 0) this.path = null;
      else {
        const a = Math.min(1, this.path.left / 0.3);
        w.fillStyle(color('point2'), 0.9 * a);
        this.path.tiles.forEach((p, i) => { if (i > 0) w.fillRect(ox + p.x * TILE + 7, p.y * TILE + 7, 2, 2); });
        this.path.tiles.forEach((p, i) => { if (i > 0 && i < this.path!.tiles.length - 1) { const q = this.path!.tiles[i + 1]!; w.fillRect(ox + ((p.x + q.x) / 2) * TILE + 7, ((p.y + q.y) / 2) * TILE + 7, 1, 1); } });
      }
    }
    const v5 = c.v5;
    if (v5?.longLook || v5?.clockRush) {
      for (const npc of floor.npcs) {
        if (npc.def.actorId !== 'team_lead' || !npc.def.seated) continue;
        const sp = npcSprite(npc);
        if (!sp || !sp.visible) continue;
        if (npc.seatIdle && !sim.frozen) {
          // 모니터 칸(앉은 방향 1칸 앞)에 2×2px 깜빡임: 타이핑 주기(불규칙하게 보이도록 0.12초 단위 패턴)
          const f = DIR_ANGLE[npc.def.waypoints[npc.waypointIndex]?.facing ?? 'up'];
          const mx = ox + (npc.x + Math.round(Math.cos(f))) * TILE, my = (npc.y + Math.round(Math.sin(f))) * TILE;
          const ph = Math.floor(this.t / 0.12);
          if ((ph * 7) % 5 < 3) w.fillStyle(color('cool'), 1).fillRect(Math.round(mx) - 1, Math.round(my) - 4, 2, 2);
        }
        if (npc.mode === 'tell' && npc.tellKind === 'look') {
          const hx = Math.round(sp.x), hy = Math.round(sp.y) - 20;
          if (npc.longLookOn) {
            // 기지개: 양팔 위로(살구색 막대) — [임시] 전용 프레임 대신 도형
            const up = Math.min(4, Math.floor(npc.modeTime / 0.1));
            w.fillStyle(color('skin'), 1).fillRect(hx - 7, hy - up, 2, 5 + up).fillRect(hx + 5, hy - up, 2, 5 + up);
          } else if (sim.clockRushOn && v5.clockRush) {
            // 손목시계 보기: 머리 옆 작은 시계(흰 원 + 바늘)
            w.fillStyle(color('white'), 1).fillCircle(hx + 9, hy + 2, 3).lineStyle(1, color('outline'), 1).strokeCircle(hx + 9, hy + 2, 3);
            w.fillStyle(color('outline'), 1).fillRect(hx + 9, hy, 1, 2).fillRect(hx + 9, hy + 2, 2, 1);
          }
        }
      }
    }
    for (const [id, left] of this.peek) {
      const nl = left - dt;
      if (nl <= 0) { this.peek.delete(id); continue; }
      this.peek.set(id, nl);
      const npc = floor.findNpc((n) => n.def.id === id);
      const sp = npc ? npcSprite(npc) : undefined;
      if (sp) w.fillStyle(color('outline'), 0.25 + 0.15 * (Math.floor(this.t / 0.2) % 2)).fillEllipse(Math.round(sp.x), Math.round(sp.y) + 1, 15, 6);
    }
  }

  private zoneOf(t: Tile): string | null {
    let best: { id: string; a: number } | null = null;
    for (const z of this.sim.content.zones) {
      const [x, y, w, h] = z.rect;
      if (t.x >= x && t.y >= y && t.x < x + w && t.y < y + h && (!best || w * h < best.a)) best = { id: z.id, a: w * h };
    }
    return best?.id ?? null;
  }

  destroy(): void {
    this.closeGuide();
    this.miniStatic?.destroy(); this.miniDyn?.destroy(); this.world.destroy();
  }
}

function sfx(...keys: string[]): void {
  const k = keys.find((x) => audio.knows(x));
  if (k) audio.sfx(k);
}

