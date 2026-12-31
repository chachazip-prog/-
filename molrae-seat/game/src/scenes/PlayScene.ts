import Phaser from 'phaser';
import { Sfx } from '../audio/audio';
import { isCue } from '../audio/cues';
import { FIXED_DT, GameSim } from '../core/game';
import { DEFAULT_PARAMS } from '../core/params';
import { VIEW_YAW, type Dir, type Input, type SimEvent, type View } from '../core/types';
import { DeskView, distStage } from '../render/deskView';
import { W } from '../render/layout';
import { RunView } from '../render/runView';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';

const ORDER: readonly View[] = ['left', 'front', 'right'];
const DIR_AZ: Readonly<Record<Dir, number>> = { left: -1, front: 0, right: 1, back: 0 };
/** 스와이프 판정 최소 이동(px, 게임 좌표) */
const SWIPE_PX = 24;

/**
 * 한 판(인트로 → 근무 34초 → 18시 종 → 질주 → 결과). 판정은 전부 core/GameSim(고정 dt 1/60)이 하고
 * 이 장면은 입력 수집·연출만 한다.
 */
export class PlayScene extends Phaser.Scene {
  private sim!: GameSim;
  private sfx!: Sfx;
  private desk!: DeskView;
  private runView: RunView | null = null;
  private acc = 0;
  private now = 0;
  /** 이 시각까지 시뮬레이션 정지(인트로·18시 종 연출) */
  private pauseUntil = 0;
  private pendingLook: View | null = null;
  private downX = 0;
  private downView: View = 'front';
  private toggleHold = false;
  private strongLeft = 0;
  private readonly lineCount = new Map<string, number>();
  private banner!: UIText;
  private bannerBg!: Phaser.GameObjects.Rectangle;
  private bannerUntil = 0;
  private endAt = -1;
  private spaceKey: Phaser.Input.Keyboard.Key | null = null;

  constructor() { super('play'); }

  create(data: { seed: number }): void {
    const P = DEFAULT_PARAMS;
    this.sim = new GameSim(data.seed >>> 0, P);
    this.sfx = new Sfx(this);
    this.desk = new DeskView(this, P);
    this.acc = 0; this.now = 0; this.endAt = -1; this.runView = null; this.pendingLook = null; this.toggleHold = false;
    this.strongLeft = P.presentation.strongStimulusPerRound;
    this.lineCount.clear();
    this.bannerBg = this.add.rectangle(0, 0, 10, 10, 0x2a2a35, 0.85).setOrigin(0, 0).setDepth(10);
    this.banner = setWrap(addPixelText(this, 0, 0, '', { role: 'body', color: 0xffffff, align: 'center' }), 168).setDepth(11);
    this.showBanner(P.strings['intro.default'] ?? '17:20', P.presentation.introSec);
    this.pauseUntil = P.presentation.introSec;

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.downX = p.x; this.downView = this.sim.desk.view;
      if (this.sim.phase === 'desk') this.pendingLook = ORDER[Math.max(0, Math.min(2, Math.floor(p.x / (W / 3))))]!;
      else if (this.sim.phase === 'run' && P.run.control === 'tap_toggle') this.toggleHold = !this.toggleHold;
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.sim.phase !== 'desk') return;
      const dx = p.x - this.downX;
      if (Math.abs(dx) < SWIPE_PX) return;
      // 화면을 끄는 방향: 손가락을 왼쪽으로 밀면 오른쪽을 봄
      const i = ORDER.indexOf(this.downView) + (dx < 0 ? 1 : -1);
      this.pendingLook = ORDER[Math.max(0, Math.min(2, i))]!;
    });
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-LEFT', () => { this.pendingLook = ORDER[Math.max(0, ORDER.indexOf(this.sim.desk.view) - 1)]!; });
      kb.on('keydown-RIGHT', () => { this.pendingLook = ORDER[Math.min(2, ORDER.indexOf(this.sim.desk.view) + 1)]!; });
      kb.on('keydown-DOWN', () => { this.pendingLook = 'front'; });
      kb.on('keydown-UP', () => { this.pendingLook = 'front'; });
      this.spaceKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.sfx.stopAll(); this.input.removeAllListeners(); this.input.keyboard?.removeAllListeners(); });
  }

  private showBanner(text: string, sec: number): void {
    setPixelText(this.banner, text);
    placeText(this.banner, W / 2, 120, 0.5, 0.5);
    fitPanel(this.bannerBg, this.banner, 8, 6);
    this.bannerUntil = this.now + sec;
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000);
    this.now += dt;
    if (this.sim.phase !== 'done' && this.now >= this.pauseUntil) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= FIXED_DT && n++ < 6 && !this.sim.result) {
        this.acc -= FIXED_DT;
        const input: Input = {};
        if (this.pendingLook) { input.look = this.pendingLook; this.pendingLook = null; }
        const P = this.sim.params.run;
        input.hold = P.control === 'tap_toggle' ? this.toggleHold : (this.input.activePointer.isDown || (this.spaceKey?.isDown ?? false));
        const ev = this.sim.step(FIXED_DT, input);
        for (const e of ev) this.onEvent(e);
      }
    } else this.acc = 0;

    // 렌더
    if (this.sim.phase === 'desk' || (this.sim.phase === 'done' && !this.sim.run)) {
      this.desk.render(this.sim.desk, this.now);
      this.updateDirectorSteps();
    } else if (this.sim.run) {
      if (!this.runView) {
        this.desk.setVisible(false);
        this.runView = new RunView(this, this.sim.run.watchers.length);
        this.children.bringToTop(this.bannerBg); this.children.bringToTop(this.banner);
      }
      this.runView.render(this.sim.run, dt);
    }
    const showB = this.now < this.bannerUntil;
    this.banner.setVisible(showB); this.bannerBg.setVisible(showB);

    if (this.sim.phase === 'done' && this.sim.result) {
      if (this.endAt < 0) this.endAt = this.now;
      if (this.now - this.endAt >= 1.6) this.scene.start('result', { result: this.sim.result });
    }
  }

  /** 본부장 발소리 루프: 거리 단계 볼륨 + 고개 방향 기준 패닝 */
  private updateDirectorSteps(): void {
    const b = this.sim.desk.director;
    if (!b || !(b.state === 'approach' || b.state === 'leave')) { this.sfx.stop('step_shoe'); return; }
    this.sfx.loop('step_shoe');
    const vol = this.sim.params.desk.distLevels[distStage(Math.min(1, b.dist))]?.volume ?? 0.5;
    this.sfx.setLoop('step_shoe', b.state === 'leave' ? vol * 0.6 : vol, this.panFor('left'));
  }

  private panFor(dir: Dir): number {
    if (dir === 'back') return 0;
    return Math.max(-1, Math.min(1, DIR_AZ[dir] - VIEW_YAW[this.sim.desk.view])) * 0.8;
  }

  private cue(key: string, vol: number, dir: Dir): void { if (isCue(key)) this.sfx.play(key, vol, this.panFor(dir)); }

  /** 강한 자극(판당 presentation.strongStimulusPerRound회, 소리 강조만) */
  private strong(): void {
    if (this.strongLeft > 0) { this.strongLeft--; this.sfx.play('caught', 1.0); } else this.sfx.play('caught', 0.6);
  }

  private onEvent(e: SimEvent): void {
    const P = this.sim.params;
    switch (e.type) {
      case 'turn': this.sfx.play('turn', 0.25); break;
      case 'tell':
        if (e.cue !== 'step_shoe') this.cue(e.cue, 0.9, e.dir); // 본부장 발소리는 루프(updateDirectorSteps)
        break;
      case 'step':
        if (e.cue !== 'step_shoe') this.cue(e.cue, (P.desk.distLevels[distStage(e.dist)]?.volume ?? 0.5) * 0.7, 'left');
        break;
      case 'final': this.cue(e.cue, 0.9, 'back'); this.desk.cough(this.now); break;
      case 'phone': this.cue(e.cue, 0.6, 'front'); break;
      case 'safe': this.sfx.play('safe', 0.4); break;
      case 'caught': {
        const keys = P.lineKeys[e.actor] ?? [];
        const n = this.lineCount.get(e.actor) ?? 0;
        this.lineCount.set(e.actor, n + 1);
        const name = P.strings[`actor.${e.actor}.name`] ?? e.actor;
        const line = keys.length ? P.strings[keys[n % keys.length]!] ?? '' : '';
        this.desk.say(`${name}: ${line}`, this.now);
        if (this.sim.desk.suspicion < P.desk.suspicionMax) this.sfx.play('caught', 0.6);
        break;
      }
      case 'desk_end':
        if (e.reason === 'time') {
          this.sfx.stopAll();
          this.cue('chime_18', 0.8, 'front');
          this.showBanner('18:00 딩동! 퇴근이다\n누르고 있으면 멈춤', 1.4);
          this.pauseUntil = this.now + 1.4;
        } else { this.sfx.stopAll(); this.strong(); this.showBanner(P.strings['end.caught_desk.stamp'] ?? '야근 확정', 2); }
        break;
      case 'watch_warn': {
        const w = this.sim.run?.watchers[e.id];
        this.cue('chair_creak', 0.8, w && w.side < 0 ? 'left' : 'right');
        break;
      }
      case 'spotted': this.sfx.play('spotted', 0.7); break;
      case 'run_end':
        if (e.outcome === 'escaped') { this.sfx.play('escaped', 0.8); this.showBanner(P.strings['end.escaped.line'] ?? '', 1.6); }
        else if (e.outcome === 'caught_run') { this.strong(); this.showBanner(P.strings['end.caught_run.line'] ?? '', 1.6); }
        else { this.sfx.play('fail', 0.7); this.showBanner(P.strings['end.timeout_run.line'] ?? '', 1.6); }
        break;
      default: break;
    }
  }
}

