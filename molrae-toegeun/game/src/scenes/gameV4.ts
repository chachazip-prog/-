/**
 * T-175 판 화면 v4 확장: 아이템 효과 표시(운동화 먼지·애니 배속, 망토 겹침·HUD 버튼), 동료 등장 연출, 결과 반영(커리어·승진 재심사).
 * 판정은 모두 DaySim(코어). 여기서는 장착 정보 → DaySim 옵션 변환과 그림·문구만 다룬다.
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import { dayHelperFor, dayItemsFor } from '../content/items';
import type { DayEvent, DaySim, DaySimOptions } from '../core/day/daySim';
import type { DayResult } from '../core/day/types';
import type { PatrolNpc } from '../core/patrol';
import { getDataTables } from '../data/loader';
import { applyDayResultV2, stageProgress, type ApplyResult } from '../meta/career';
import { helperNickKey } from '../meta/invite';
import { progressUiOf, stageBarModel } from '../meta/stageBar';
import { getPlatform } from '../platform';
import { ATLAS_KEY } from '../render/sprites';
import { loadProgress, saveProgress } from '../state/progress';
import { submitCareerIfNeeded } from '../state/services';
import { v4 } from '../state/v4';
import { CLOAK_HIT, type HudV4 } from '../ui/hud';
import type { GameSceneData } from './GameScene';
import { debugParam } from '../config/debugQuery';

const TILE = 16;
const FOOT_PX = 6;

/** 판 시작: 장착 아이템·동료 → DaySim 옵션. 아이템·동료가 없으면 빈 객체(= 기존 판과 같음) */
export function gameV4Init(day: number, d: GameSceneData): Pick<DaySimOptions, 'items' | 'helper'> {
  const t = getDataTables();
  const items = d.items && d.items.length > 0 ? dayItemsFor(t, d.items, d.cloakAutoAtSec) : undefined;
  const helper = d.helper && v4().flags.helper ? dayHelperFor(t, day, d.helper.effect) : undefined;
  return { ...(items ? { items } : {}), ...(helper ? { helper } : {}) };
}

export class GameV4 {
  private player: Phaser.GameObjects.Sprite | null = null;
  private cloakFx: Phaser.GameObjects.Sprite | null = null;
  private dustLeft = 0;
  private helperSprite: Phaser.GameObjects.Sprite | null = null;
  private helperBase = '';
  /** T-379 도우미 그림(동료 표정 오버레이용). 없으면 null */
  get helperView(): { readonly sprite: Phaser.GameObjects.Sprite; readonly base: string } | null { return this.helperSprite ? { sprite: this.helperSprite, base: this.helperBase } : null; }
  private helperLeft = 0;
  private readonly moveMul: number;
  private readonly helperName: string;
  private readonly helperKey: string | null;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim, private readonly day: number, private readonly data: GameSceneData) {
    const V = v4();
    this.moveMul = data.items?.includes('move_boost') ? V.items.moveMul : 1;
    const h = data.helper;
    const look = h ? V.helper.looks.find((l) => l.id === h.code.look) : undefined;
    this.helperName = h ? getStrings().t(helperNickKey(V.helper, h.code)) : '';
    this.helperKey = look ? (look.outfit ? `${look.spriteKey}_${look.outfit}` : look.spriteKey) : null;
  }

  hudOptions(): HudV4 {
    const V = v4();
    const sp = stageProgress(V.stages, this.day);
    return {
      ...(V.flags.stages ? { dayCounter: { n: this.day, total: sp.total, endless: sp.endless, ...this.hudBar() } } : {}),
      ...(this.sim.cloak.equipped ? { cloak: true } : {}),
    };
  }

  /** T-353 HUD 진행 미니 막대(progressUi 켜짐·엔드리스 아님) */
  private hudBar(): { bar?: NonNullable<NonNullable<HudV4['dayCounter']>['bar']> } {
    const pu = progressUiOf(getDataTables());
    const m = stageBarModel(v4().stages, this.day);
    return pu && !m.endless ? { bar: { model: m, widthPx: pu.hud.widthPx, heightPx: pu.hud.heightPx, showNumber: pu.hud.showNumber } } : {};
  }

  private has(f: string): boolean { return this.scene.textures.exists(ATLAS_KEY) && this.scene.textures.get(ATLAS_KEY).has(f); }

  attachPlayer(p: Phaser.GameObjects.Sprite): void {
    this.player = p;
    // 운동화: 걷기 애니메이션도 ×moveMul(features-v4 §4-4)
    if (this.moveMul !== 1) p.anims.timeScale = this.moveMul;
    if (this.sim.cloak.equipped && this.has('fx/cloak/idle_down')) {
      this.cloakFx = this.scene.add.sprite(0, 0, ATLAS_KEY, 'fx/cloak/idle_down').setOrigin(0.5, 1).setVisible(false);
      if (this.moveMul !== 1) this.cloakFx.anims.timeScale = this.moveMul;
    }
  }

  /** 망토 버튼(HUD 오른쪽 끝). 반환: 이 톡을 처리했는가 */
  hitCloak(x: number, y: number): boolean {
    if (!this.sim.cloak.equipped) return false;
    if (x < CLOAK_HIT.x || y >= CLOAK_HIT.y + CLOAK_HIT.h) return false;
    if (this.sim.activateCloak()) void this.consumeCloak();
    return true;
  }

  /** 망토를 켠 순간 가방에서 1개 소모(판 밖 화면이 아니라도 Storage 쓰기만, 광고·결제 없음). QA 자동 켬(?items)은 소모 안 함 */
  private async consumeCloak(): Promise<void> {
    if (this.data.cloakAutoAtSec !== undefined || debugParam('items')) return;
    const { updateInventory } = await import('../state/progress');
    const { consumeCloak } = await import('../meta/inventory');
    await updateInventory(getPlatform().storage, consumeCloak);
  }

  onEvent(e: DayEvent, say: (npc: PatrolNpc | undefined, text: string, sec: number) => void, toast: (t: string) => void): void {
    const str = getStrings();
    const sfx = (k: string) => { if (audio.knows(k)) audio.sfx(k); };
    if (e.type === 'cloak') {
      if (e.stage === 'on') { toast(str.t('item.cloak.on_toast')); sfx('sfx_cloak_on'); }
      else if (e.stage === 'warn') sfx('sfx_cloak_end');
      else if (e.stage === 'off') toast(str.t('item.cloak.end_toast'));
      else if (e.stage === 'dodge') say(this.sim.floor.findNpc((n) => n.def.id === e.npc), str.t('item.cloak.dodge_line'), 1.4);
    } else if (e.type === 'helper') {
      const vars = { helper: this.helperName };
      if (e.stage === 'tell') { toast(str.t('helper.arrive', vars)); sfx('sfx_helper_arrive'); }
      else if (e.stage === 'arrive') {
        this.spawnHelper();
        const lead = this.sim.floor.findNpc((n) => n.def.actorId === 'team_lead' && !!n.def.seated);
        if (this.data.helper?.effect === 'distract_lead' && lead) say(lead, str.t('helper.distract_line', vars), 2.4);
      }
      else if (e.stage === 'missionDone') {
        const m = this.sim.content.missions.find((x) => x.id === e.missionId);
        toast(str.t('helper.mission_done', { ...vars, mission: m ? str.t(m.nameKey) : '' }));
      } else if (e.stage === 'distractEnd') { toast(str.t('helper.distract_end', vars)); this.helperLeft = Math.min(this.helperLeft, 0.6); }
    }
  }

  private spawnHelper(): void {
    const key = this.helperKey;
    const V = v4();
    const effect = this.data.helper?.effect;
    const lead = this.sim.floor.findNpc((n) => n.def.actorId === 'team_lead' && !!n.def.seated);
    const at = effect === 'distract_lead' && lead ? { x: lead.x - 1, y: lead.y } : { x: this.sim.floor.player.x + 1, y: this.sim.floor.player.y };
    const base = key && this.has(`${key}/idle_down`) ? key : this.has('helper_f/idle_down') ? 'helper_f' : null;
    if (!base) return;
    const off = (this.scene.cameras.main.width - this.sim.floor.map.width * TILE) / 2;
    this.helperSprite?.destroy();
    const sp = this.scene.add.sprite(Math.round(off + at.x * TILE), Math.round(at.y * TILE) + FOOT_PX, ATLAS_KEY, `${base}/idle_down`).setOrigin(0.5, 1);
    sp.setDepth(sp.y);
    const anim = effect === 'distract_lead' ? `${base}/talk_right` : `${base}/wave`;
    if (this.scene.anims.exists(anim)) sp.play(anim);
    this.helperSprite = sp;
    this.helperBase = base;
    this.helperLeft = effect === 'distract_lead' ? V.helper.distractSec + 0.5 : 1.8;
  }

  sync(dt: number, _pw: { x: number; y: number }): void {
    const p = this.player;
    if (!p) return;
    // 망토 겹침: 켜져 있는 동안. 같은 자리·같은 프레임 이름, _up은 플레이어 위(+0.5), 나머지 아래(−0.5)
    const cf = this.cloakFx;
    if (cf) {
      const on = this.sim.cloak.left > 0 && p.visible;
      cf.setVisible(on);
      if (on) {
        const name = String(p.frame.name);
        const m = /\/((?:idle|walk)_(up|down|left|right)(?:_\d+)?)$/.exec(name);
        const dir = m?.[2] ?? facingName(this.sim.floor.player.facing);
        const frame = m && this.has(`fx/cloak/${m[1]}`) ? `fx/cloak/${m[1]}` : `fx/cloak/idle_${dir}`;
        if (this.has(frame)) cf.setFrame(frame);
        cf.setPosition(p.x, p.y).setDepth(p.depth + (dir === 'up' ? 0.5 : -0.5));
      }
    }
    // 운동화 먼지: 걷는 동안 0.25초마다 발 뒤쪽에(8fps 1회)
    if (this.moveMul !== 1 && this.sim.floor.player.mode === 'moving' && this.has('fx_speed_dust_0')) {
      this.dustLeft -= dt;
      if (this.dustLeft <= 0) {
        this.dustLeft = 0.25;
        const f = this.sim.floor.player.facing;
        const d = this.scene.add.sprite(Math.round(p.x - Math.cos(f) * 5), Math.round(p.y - Math.sin(f) * 3), ATLAS_KEY, 'fx_speed_dust_0').setOrigin(0.5, 1).setDepth(p.depth - 1);
        if (this.scene.anims.exists('fx_speed_dust')) { d.play('fx_speed_dust'); d.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => d.destroy()); }
        else this.scene.time.delayedCall(250, () => d.destroy());
      }
    } else this.dustLeft = 0;
    if (this.helperSprite) {
      this.helperLeft -= dt;
      if (this.helperLeft <= 0) { this.helperSprite.destroy(); this.helperSprite = null; }
    }
  }

  // ── 결과 반영(결과 화면이 확정될 때 한 번) ─────────────────

  private committed: Promise<ApplyResult & { submitted: boolean }> | null = null;

  /** 진행 v2 반영(최고 별·랭킹용 최고 점수·커리어·해금·승진 재심사) → 저장 → (rules.leaderboard 켜짐) 커리어 점수 제출 */
  commitResult(r: DayResult): Promise<ApplyResult & { submitted: boolean }> {
    if (this.committed) return this.committed;
    this.committed = (async () => {
      const V = v4();
      const st = getPlatform().storage;
      const p0 = await loadProgress(st);
      const res = applyDayResultV2(p0, { ...V.stages, enabled: V.flags.stages }, V.leaderboard, this.day, { stars: r.stars, slackPoints: r.slackPoints, continued: r.continued === true });
      await saveProgress(st, res.progress);
      let submitted = false;
      if (V.flags.leaderboard && res.careerDelta >= 0) {
        await submitCareerIfNeeded();
        const p1 = await loadProgress(st);
        submitted = p1.careerScoreSubmitted >= res.progress.careerScore && res.careerDelta > 0;
      }
      return { ...res, submitted };
    })();
    return this.committed;
  }
}

function facingName(a: number): 'up' | 'down' | 'left' | 'right' {
  const c = Math.cos(a), s = Math.sin(a);
  return Math.abs(c) > Math.abs(s) ? (c > 0 ? 'right' : 'left') : (s > 0 ? 'down' : 'up');
}
