import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DayEvent, DaySim, PatrolNpc } from '../core';
import { vibrate } from '../state/fxSettings';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, fitPanel, placeText, type UIText } from '../ui/pixelText';
import { spriteLift, spriteWiden } from '../render/charMetrics';

/**
 * T-199 재미 1차 연출(F1 갸웃·F2 세이프·F3 슬쩍 퇴근 소리·F5 칭호 리본). 판정은 DaySim 이벤트를 받아 그리기만 한다.
 * - 트윈·컨테이너는 커스텀 Phaser 빌드(D-114)에 없으므로 매 프레임 직접 계산한다
 * - 아트가 없으면 기존 그림(ui/suspect)·도형·글자로 대체, 소리가 없으면 기존 소리로 대체
 * - 세이프 슬로모는 표시 시간 배율(timeScale)만 바꾼다. 고정 스텝 판정은 그대로라 헤드리스 결과와 같다
 */

type ShrugEvent = Extract<DayEvent, { type: 'shrug' }>;
type SafeEvent = Extract<DayEvent, { type: 'safe' }>;
type ComboEvent = Extract<DayEvent, { type: 'combo' }>;
type BackPassEvent = Extract<DayEvent, { type: 'backPass' }>;
type ExcuseEvent = Extract<DayEvent, { type: 'excuse' }>;

/** 첫 번째로 아는 소리(없으면 재생 안 함) */
function sfxFirst(...keys: (string | null | undefined)[]): void {
  const k = keys.find((x): x is string => !!x && audio.knows(x));
  if (k) audio.sfx(k);
}

/** 배율 표시(×1.2) */
function mulText(m: number): string { return `×${Math.round(m * 100) / 100}`; }

/** 표시 기준값(게임플레이 수치 아님) */
const HEAD_DY = 21;
/** T-374: 넓은 캐릭터(20×26)에서 땀 겹침 x 보정(px, 아트 T-375 인계값) */
const SWEAT_DX_WIDE = 3;
const STAMP_POP_SEC = 0.12;
/** 도장 중심이 화면(카메라) 위에서 떨어지는 최소 거리(px): HUD 2줄 + 도장 반 높이 */
const STAMP_TOP_MARGIN = 52;
const SNEAK_BGM_FADE_SEC = 0.2;

export class FunFx {
  private huh = new Map<PatrolNpc, { sprite: Phaser.GameObjects.Sprite; left: number }>();
  private sweat: Phaser.GameObjects.Sprite | null = null;
  private sweatGfx: Phaser.GameObjects.Graphics | null = null;
  private sweatLeft = 0;
  private slowLeft = 0;
  private stamp: { img: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle; text: UIText; burst: Phaser.GameObjects.Sprite | null; age: number; left: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly sim: DaySim) {}

  private has(f: string): boolean { return this.scene.textures.exists(ATLAS_KEY) && this.scene.textures.get(ATLAS_KEY).has(f); }

  /** 표시 시간 배율(세이프 슬로모). 씬이 sim.timeScale과 작은 쪽을 쓴다 */
  get timeScale(): number { return this.slowLeft > 0 ? (this.sim.content.fun?.safe?.slowMoScale ?? 1) : 1; }

  /** 이 상사 머리 위에 갸웃 '?'가 떠 있는가(씬이 기존 머리 위 표식을 숨김) */
  huhOn(npc: PatrolNpc): boolean { return this.huh.has(npc); }

  // ── F1 ──

  onShrug(e: ShrugEvent, say: (npc: PatrolNpc | undefined, text: string, sec: number) => void): void {
    const d = this.sim.content.fun?.shrug;
    if (!d) return;
    const npc = this.sim.floor.findNpc((n) => n.def.id === e.npc);
    // 소리: 후보 중 아는 첫 키(sfx_puzzled_<상사> 별칭 → sfx_puzzled), 없으면 기존 선배 '흠'
    const sfx = e.sfx.find((k) => audio.knows(k)) ?? (audio.knows('sfx_senior_hmm') ? 'sfx_senior_hmm' : undefined);
    if (sfx) audio.sfx(sfx);
    if (npc) {
      const prev = this.huh.get(npc);
      prev?.sprite.destroy();
      const anim = this.scene.anims.exists(d.iconFrame);
      const frame = this.has(`${d.iconFrame}_1`) ? `${d.iconFrame}_1` : this.has(d.iconFrame) ? d.iconFrame : 'ui/suspect';
      const sp = this.scene.add.sprite(0, 0, ATLAS_KEY, frame).setOrigin(0.5, 1).setDepth(5000 + 4.5);
      if (anim) sp.play(d.iconFrame);
      this.huh.set(npc, { sprite: sp, left: d.markSec });
    }
    const str = getStrings();
    if (e.lineKey && str.has(e.lineKey)) say(npc, str.t(e.lineKey, { name: str.t('ui.player_default_name') }), d.bubbleSec);
    // 플레이어 땀방울(남녀 공통 겹침)
    this.sweatLeft = d.markSec;
    if (this.scene.anims.exists(d.sweatFrame) || this.has(`${d.sweatFrame}_0`)) {
      if (!this.sweat) this.sweat = this.scene.add.sprite(0, 0, ATLAS_KEY, `${d.sweatFrame}_0`).setOrigin(0.5, 1);
      this.sweat.setVisible(true);
      if (this.scene.anims.exists(d.sweatFrame)) this.sweat.play(d.sweatFrame); else this.sweat.setFrame(`${d.sweatFrame}_0`);
    } else if (!this.sweatGfx) this.sweatGfx = this.scene.add.graphics();
  }

  // ── F2 ──

  onSafe(e: SafeEvent, playerWorld: { x: number; y: number }): void {
    const d = this.sim.content.fun?.safe;
    if (!d) return;
    this.slowLeft = d.slowMoSec;
    const str = getStrings();
    // 소리는 슬로모와 무관하게 원래 속도(sfx_safe, 없으면 기존 팝)
    audio.sfx(audio.knows(d.sfx) ? d.sfx : 'sfx_pop');
    if (d.vibrate) vibrate('tickMedium'); // D-231: 새 '진동' 설정을 따름
    const text = e.nth >= 2
      ? (str.has(d.countTextKey) ? str.t(d.countTextKey, { n: e.nth }) : `세이프 ×${e.nth}`)
      : (str.has(d.textKey) ? str.t(d.textKey) : '세이프!');
    this.clearStamp();
    const x = Math.round(Phaser.Math.Clamp(playerWorld.x, 40, this.scene.scale.gameSize.width - 40));
    // 플레이어 머리 위 라벨('서류 보는 척')·토스트 위. 화면 위 HUD에 가리지 않게 카메라 위쪽 + 여백 아래로 제한
    const y = Math.max(Math.round(this.scene.cameras.main.scrollY) + STAMP_TOP_MARGIN, Math.round(playerWorld.y) - 58);
    const depth = 5000 + 6;
    const burst = this.scene.anims.exists('fx/safe_burst') ? this.scene.add.sprite(x, y, ATLAS_KEY, 'fx/safe_burst_0').setDepth(depth) : null;
    if (burst) { burst.play('fx/safe_burst'); burst.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => burst.setVisible(false)); }
    const img = this.has(d.stampFrame)
      ? this.scene.add.image(x, y, ATLAS_KEY, d.stampFrame).setDepth(depth + 1)
      : this.scene.add.rectangle(x, y, 72, 28, color('white'), 1).setStrokeStyle(2, color('green_sh')).setDepth(depth + 1);
    const t = addPixelText(this.scene, 0, 0, text, { role: 'label', color: color('green_sh'), align: 'center' }).setDepth(depth + 2);
    placeText(t, x, y, 0.5, 0.5);
    t.setVisible(false);
    this.stamp = { img, text: t, burst, age: 0, left: d.stampSec };
  }

  private clearStamp(): void {
    if (!this.stamp) return;
    this.stamp.img.destroy(); this.stamp.text.destroy(); this.stamp.burst?.destroy();
    this.stamp = null;
  }

  // ── F3 ──

  /** 퇴근 성공 소리: 슬쩍 퇴근이면 BGM 0.2초 줄인 뒤 sfx_clockout_slip '대신'(동시 재생 없음), 아니면 기존 팡파르 */
  playClockout(): void {
    const r = this.sim.result;
    const d = this.sim.content.fun?.sneakLeave;
    if (d && r?.sneakLeave && (r.outcome === 'leave') && audio.knows(d.successSfx)) {
      audio.fadeOutBgm(SNEAK_BGM_FADE_SEC);
      this.scene.time.delayedCall(SNEAK_BGM_FADE_SEC * 1000, () => audio.sfx(d.successSfx));
      return;
    }
    audio.sfx('sfx_clockout_fanfare');
  }

  // ── F5 ──

  /** 결과 화면 칭호 리본(ui/title_ribbon 88×20, 글자 영역 가운데 (44, 8)). 없으면 노랑 띠 도형. 반환: 만든 오브젝트 */
  titleRibbon(cx: number, cy: number, name: string, depth: number): Phaser.GameObjects.GameObject[] {
    const frame = this.sim.content.fun?.titles?.badgeFrame ?? 'ui/title_ribbon';
    const out: Phaser.GameObjects.GameObject[] = [];
    let ty = cy;
    if (this.has(frame)) {
      const im = this.scene.add.image(cx, cy, ATLAS_KEY, frame).setScrollFactor(0).setDepth(depth);
      ty = Math.round(cy - im.height / 2 + 8);
      out.push(im);
    }
    const t = addPixelText(this.scene, 0, 0, name, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(depth + 1);
    placeText(t, cx, ty, 0.5, 0.5);
    if (!this.has(frame)) {
      const bg = this.scene.add.rectangle(0, 0, 1, 1, color('point2'), 1).setScrollFactor(0).setDepth(depth).setStrokeStyle(1, color('wood_sh'));
      fitPanel(bg, t, 8, 3);
      out.push(bg);
    }
    out.push(t);
    return out;
  }

  // ── T-205 F6·F7·F8(새 그림 없음: 기존 토스트·말풍선·글자, 소리는 데이터 키 → 기존 별칭) ──

  /** F6 콤보: 연속 showFromStreak 이상이면 토스트 '연속 {n}! ×{mul} +{bonus}', 끊기면 (문구가 있을 때만) 토스트 */
  onCombo(e: ComboEvent, toast: (text: string) => void): void {
    const d = this.sim.content.fun?.combo;
    if (!d) return;
    const str = getStrings();
    if (e.stage === 'break') {
      if (e.streak >= d.showFromStreak && d.breakToastKey && str.has(d.breakToastKey)) toast(str.t(d.breakToastKey, { n: e.streak }));
      if (e.streak >= d.showFromStreak) sfxFirst(d.breakSfx);
      return;
    }
    if (e.streak < d.showFromStreak) return;
    const vars = { n: e.streak, mul: mulText(e.mul), bonus: Math.round(e.bonus) };
    // [임시] 문구 키가 없으면 개발 대체 문구(기획 T-206이 strings에 키 추가)
    toast(str.has(d.toastKey) ? str.t(d.toastKey, vars) : `연속 ${e.streak}! ${vars.mul}`);
    sfxFirst(d.sfx, 'sfx_modifier_reveal', 'sfx_pop');
  }

  /** F7 등 뒤 통과: 토스트 '스릴! +{n}' */
  onBackPass(e: BackPassEvent, toast: (text: string) => void): void {
    const d = this.sim.content.fun?.backPass;
    if (!d) return;
    const str = getStrings();
    toast(str.has(d.toastKey) ? str.t(d.toastKey, { n: e.points, points: e.points }) : `스릴! +${e.points}`);
    sfxFirst(d.sfx, 'sfx_look_swish', 'sfx_pop');
  }

  /** F8 추궁 소리·대사(오버레이는 씬이 그림). 반환: 말풍선/토스트에 쓸 글자(없으면 null) */
  onExcuse(e: ExcuseEvent): string | null {
    const d = this.sim.content.fun?.excuse;
    if (!d) return null;
    const str = getStrings();
    if (e.stage === 'ask') sfxFirst(d.sfxAsk, 'sfx_hey', 'sfx_pop');
    else if (e.stage === 'ok') sfxFirst(d.sfxOk, 'sfx_puzzled', 'sfx_pop');
    else sfxFirst(d.sfxWrong, 'sfx_gasp', 'sfx_tap');
    if (e.stage === 'ok' && d.okSuspicionRelief > 0) vibrate('tickWeak'); // D-231
    if (!e.key) return null;
    return str.has(e.key) ? str.t(e.key, { name: str.t('ui.player_default_name') }) : null;
  }

  // ── 매 프레임 ──

  sync(dt: number, player: Phaser.GameObjects.Sprite, npcSprite: (npc: PatrolNpc) => Phaser.GameObjects.Sprite | undefined): void {
    if (this.slowLeft > 0) this.slowLeft = Math.max(0, this.slowLeft - dt);
    for (const [npc, h] of this.huh) {
      h.left -= dt;
      const sp = npcSprite(npc);
      if (h.left <= 0 || !sp || !this.sim.floor.npcs.includes(npc)) { h.sprite.destroy(); this.huh.delete(npc); continue; }
      h.sprite.setPosition(sp.x, Math.round(sp.y - HEAD_DY - spriteLift(sp)));
      if (!this.scene.anims.exists(this.sim.content.fun?.shrug?.iconFrame ?? '')) h.sprite.setY(h.sprite.y - (Math.floor(h.left / 0.25) % 2));
    }
    if (this.sweatLeft > 0) {
      this.sweatLeft -= dt;
      const on = this.sweatLeft > 0 && player.visible;
      // 플레이어와 같은 x·y(원점 0.5,1), 깊이 +0.5, 왼쪽을 보면 좌우 반전
      const left = player.frame.name.includes('left');
      // T-374: 20×26 그림은 머리가 오른쪽으로 3px 넓어짐(T-375 인계) → 땀 겹침(24×24, 16×20 기준 그림)을 바라보는 쪽으로 3px
      const sdx = spriteWiden(player) > 0 ? SWEAT_DX_WIDE : 0;
      if (this.sweat) this.sweat.setVisible(on).setPosition(player.x + (left ? -sdx : sdx), player.y).setDepth(player.depth + 0.5).setFlipX(left);
      if (this.sweatGfx) {
        this.sweatGfx.clear();
        if (on) {
          const wd = spriteWiden(player), x = player.x + (left ? -7 - wd : 6 + wd), y = player.y - 17 - spriteLift(player) + Math.min(2, Math.floor((1 - this.sweatLeft) * 3));
          this.sweatGfx.setDepth(player.depth + 0.5).fillStyle(color('cool'), 1).fillRect(x, y, 2, 3).fillRect(x - 1, y + 1, 4, 2);
        }
      }
    }
    if (this.stamp) {
      const s = this.stamp;
      s.age += dt; s.left -= dt;
      if (s.left <= 0) { this.clearStamp(); return; }
      // 찍히는 느낌: 크게 → 1배(회전 없음). 끝나기 직전 깜빡임 없이 사라짐
      const k = s.age < STAMP_POP_SEC ? 1.6 - 0.6 * (s.age / STAMP_POP_SEC) : 1;
      s.img.setScale(k);
      // 픽셀 글자는 배율을 바꾸지 않고, 도장이 다 찍힌 뒤 보임
      s.text.setVisible(s.age >= STAMP_POP_SEC);
    }
  }

  destroy(): void {
    for (const h of this.huh.values()) h.sprite.destroy();
    this.huh.clear();
    this.sweat?.destroy(); this.sweatGfx?.destroy();
    this.sweat = null; this.sweatGfx = null;
    this.clearStamp();
  }
}
