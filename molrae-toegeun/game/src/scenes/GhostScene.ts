/**
 * T-242 '도전장이 왔어요' 창(REQ-039, D-198). 링크(?gc=무작위 id)나 보관함의 도전장을 보여 주고,
 * 연 일차면 평소 판(출근 준비부터, 진행 반영), 못 연 일차면 체험 판(기록 없음)으로 바로 도전한다.
 * 보상 없음. 표시는 프리셋 별명·일차·시간·아이템 사용 표시뿐(가명 id 비노출).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { devPlayerVariant, getStrings, loadDayContent } from '../content';
import { getDataTables } from '../data/loader';
import { helperNickKey } from '../meta/invite';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { loadPlayerVariant } from '../state/playerVariant';
import { loadProgress } from '../state/progress';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap } from '../ui/pixelText';
import { Toast, tk } from '../ui/v4ui';
import { armGhostRun, markIncomingShown, social, type Incoming } from '../social';
import { floorKeyForContent } from '../social/floor';
import { liveSnitch } from '../live';
import type { GameSceneData } from './GameScene';
import type { CharSelectData } from './CharSelectScene';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';
import type { TitleSceneData } from './TitleScene';

/** 체험 판: 튜토리얼·안내 팝업을 모두 '본 것'으로 넘김(문구 표의 tutorial.*·hint.* 키) */
export function practiceSeenHints(): string[] {
  const t = getDataTables()['strings'];
  const s = t && typeof t === 'object' ? (t as { strings?: Record<string, unknown> }).strings : undefined;
  return s ? Object.keys(s).filter((k) => k.startsWith('tutorial.') || k.startsWith('hint.')) : [];
}

export class GhostScene extends Phaser.Scene {
  private inc: Incoming | null = null;
  private buttons: { b: UiButton; act: () => void }[] = [];
  private busy = false;

  constructor() { super(SceneKey.Ghost); }

  init(data: Incoming): void { this.inc = data ?? null; this.buttons = []; this.busy = false; markIncomingShown(); }

  create(): void {
    const str = getStrings();
    const inc = this.inc;
    const cx = LOGICAL_WIDTH / 2;
    this.cameras.main.setBackgroundColor(color('wall'));
    const panel = this.add.rectangle(10, 60, LOGICAL_WIDTH - 20, 170, 0xffffff, 0.97).setOrigin(0, 0).setStrokeStyle(1, color('dark'));
    const toast = new Toast(this, LOGICAL_HEIGHT - 40);
    const back = (toastKey?: string) => this.scene.start(SceneKey.Title, { toastKey } satisfies TitleSceneData);
    const body = (text: string, y: number) => { const t = addPixelText(this, 0, 0, text, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }); setWrap(t, LOGICAL_WIDTH - 40); placeText(t, cx, y, 0.5, 0); return t; };
    placeText(addPixelText(this, 0, 0, tk(str, 'ghost.incoming_title'), { role: 'body', color: color('outline') }), cx, 76, 0.5, 0.5);
    const btn = (y: number, text: string, act: () => void) => { const b = new UiButton(this, 22, y, LOGICAL_WIDTH - 44, 26, text, { depth: 10, style: 'normal', role: 'label' }); this.buttons.push({ b, act }); return b; };
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (this.busy) return;
      this.buttons.find((x) => x.b.contains(p.x, p.y))?.act();
    });
    if (!inc || 'error' in inc) {
      body(tk(str, inc?.error === 'expired' ? 'ghost.expired' : 'ghost.unavailable') + (inc?.error === 'unavailable' ? `\n${tk(str, 'ghost.saved_note')}` : ''), 100);
      btn(190, tk(str, 'settings.back'), () => back());
      return;
    }
    const run = inc.run;
    const V = v4();
    const nk = helperNickKey(V.helper, { look: run.look, nick: run.nick });
    const lines = [tk(str, 'ghost.incoming_body', { helper: str.has(nk) ? str.t(nk) : '', n: run.day, sec: (run.timeDs / 10).toFixed(1) })];
    if (run.boost) lines.push(tk(str, social().ghost.boostKey));
    // T-282 ③보낸 사람이 빌려준 도전장(8일차 이상)이면 [친구가 고자질 동료로 등장] 버튼을 하나 더(꺼짐이면 지금 배치 그대로)
    const L = liveSnitch(), sn = L.on && run.lend === true && run.day >= L.minDay;
    if (sn) lines.push(tk(str, 'live.snitch.mode_note'));
    const info = body(lines.join('\n'), 96);
    void info;
    const y0 = sn ? 156 : 170;
    if (sn) panel.setSize(LOGICAL_WIDTH - 20, 200);
    btn(y0, tk(str, 'ghost.start'), () => { void this.start(toast); });
    if (sn) btn(y0 + 30, tk(str, 'live.snitch.mode'), () => { void this.start(toast, true); });
    btn(y0 + (sn ? 60 : 30), tk(str, 'ghost.later'), () => {
      this.busy = true;
      void import('../social/net').then((m) => m.inboxAdd(run.id)).then((dropped) => back(dropped ? 'ghost.inbox_full' : 'ghost.saved_note')).catch(() => back());
    });
  }

  private async start(toast: Toast, snitch = false): Promise<void> {
    const inc = this.inc;
    if (!inc || 'error' in inc) return;
    this.busy = true;
    const str = getStrings();
    const run = inc.run;
    const s = getPlatform().storage;
    const [p, v0] = await Promise.all([loadProgress(s), loadPlayerVariant(s)]);
    const variant = devPlayerVariant() ?? v0;
    const net = await import('../social/net');
    // 내 층 키가 다르면(층 형태 원격 끄기 등) 시작하지 않음
    let fk = '';
    let content: ReturnType<typeof loadDayContent> | null = null;
    try { content = loadDayContent(run.day, variant); fk = floorKeyForContent(content, getDataTables()); } catch { fk = ''; }
    await net.inboxRemove(run.id);
    if (!this.scene.isActive()) return;
    if (fk !== run.floorKey) {
      toast.show(tk(str, 'ghost.floor_changed'));
      this.time.delayedCall(1800, () => this.scene.start(SceneKey.Title, {} satisfies TitleSceneData));
      return;
    }
    // T-282: 친구가 머문 곳으로 고자질 동료 순찰을 만듦(결정적). 들를 곳이 2곳 미만·실패 = 기본 자리 동료 + 안내 한 줄(친구 행동은 언급 안 함)
    let extra: { snitch?: { route: import('../core/patrol').NpcDef | null } } = {};
    if (snitch && content) {
      const route = await import('../live/snitch').then((m) => m.snitchRouteFor(m.snitchConfig(getDataTables()), social().ghost.rec, content!, run.path).def).catch(() => null);
      extra = { snitch: { route } };
      if (!route) toast.show(tk(str, 'live.snitch.fallback'));
      if (!this.scene.isActive()) return;
    }
    if (p.unlockedDay >= run.day) {
      armGhostRun({ ...run, practice: false, ...extra });
      // T-429: 도전장으로 처음 들어온 사람도 캐릭터부터 고름(D-088 첫 출근 전 필수)
      const go = () => { if (!this.scene.isActive()) return; if (!variant) this.scene.start(SceneKey.CharSelect, { mode: 'first', day: run.day } satisfies CharSelectData); else this.scene.start(SceneKey.Prep, { day: run.day, playerVariant: variant } satisfies PrepSceneData); };
      if (extra.snitch && !extra.snitch.route) this.time.delayedCall(1600, go); else go();
      return;
    }
    // D-198 못 연 일차 = 체험 판(아이템·동료·이어하기·전면광고 없음, 기록 없음)
    toast.show(`${tk(str, 'ghost.locked', { n: run.day })}`);
    armGhostRun({ ...run, practice: true, ...extra });
    this.time.delayedCall(1600, () => {
      if (!this.scene.isActive()) return;
      const game: GameSceneData = { day: run.day, playerVariant: variant, seenHints: practiceSeenHints() };
      if (variant) this.scene.start(SceneKey.Game, game); else this.scene.start(SceneKey.CharSelect, { mode: 'first', game } satisfies CharSelectData);
    });
  }
}
