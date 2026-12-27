import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { isPlayerVariant, type PlayerVariant } from '../content/gender';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { savePlayerVariant } from '../state/playerVariant';
import { evoOf, evoLookOfRank } from '../content/evoRules';
import { evoTexture } from '../render/evoSprite';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap, type UIText } from '../ui/pixelText';
import type { GameSceneData } from './GameScene';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';

/** first = 첫 출근 전(필수, 선택 후 출근 준비로) / change = 설정 '내 캐릭터'(다음 판부터 적용, 타이틀로 복귀) */
/** game = 고른 뒤 출근 준비 대신 바로 시작할 판(받은 도전장 체험 판) */
export interface CharSelectData { mode: 'first' | 'change'; day?: number; current?: PlayerVariant | null; game?: GameSceneData }

interface Card { v: PlayerVariant; x: number; y: number; w: number; h: number; card: Phaser.GameObjects.Image; label: UIText }

/** 카드 배율(아트 40×52 → 정수 2배) */
const SCALE = 2;
/** 진화 미리보기 4단계 x(카드 기준). 오른손 태블릿과 왼손 텀블러가 닿지 않게 마지막 칸을 띄움 */
const PREVIEW_X = [-2, 17, 37, 61] as const;

/**
 * 캐릭터 선택(D-088, rules.characters.playerSelection): 카드 2장 같은 크기·같은 강조, 미리 선택된 쪽 없음(preselected false),
 * 고르기 전에는 확인 버튼 비활성. 선택은 Storage에만 저장(D-095).
 */
export class CharSelectScene extends Phaser.Scene {
  private data0: CharSelectData = { mode: 'first' };
  private chosen: PlayerVariant | null = null;
  private cards: Card[] = [];

  constructor() { super(SceneKey.CharSelect); }

  init(data: CharSelectData): void {
    this.data0 = data;
    this.chosen = null; // 설정에서 열어도 미리 선택하지 않음(preselected false)
    this.cards = [];
  }

  create(): void {
    const str = getStrings();
    const sel = ((getDataTables()['rules'] as { characters?: { playerSelection?: Record<string, unknown>; playerVariants?: { id?: unknown; labelKey?: unknown }[] } })?.characters) ?? {};
    const ps = sel.playerSelection ?? {};
    const key = (k: string, d: string) => (typeof ps[k] === 'string' ? ps[k] as string : d);
    const order = (Array.isArray(ps['displayOrder']) ? ps['displayOrder'] : ['m', 'f']).filter(isPlayerVariant);
    const labelOf = (v: PlayerVariant) => {
      const pv = (sel.playerVariants ?? []).find((x) => x.id === v) as { labelKey?: unknown; settingsLabelKey?: unknown } | undefined;
      // T-159·T-162: 설정(타이틀 '내 캐릭터')에서는 직급 없는 라벨('남성'/'여성'). 키 = playerVariants[].settingsLabelKey → settings.character_option.<v>.
      // 키가 데이터에 없으면 첫 출근 라벨로(안전망)
      if (this.data0.mode === 'change') {
        const sk = typeof pv?.settingsLabelKey === 'string' ? pv.settingsLabelKey : `settings.character_option.${v}`;
        if (str.has(sk)) return sk;
      }
      return typeof pv?.labelKey === 'string' ? pv.labelKey : `charsel.option.${v}`;
    };
    const ink = color('outline');
    const cx = LOGICAL_WIDTH / 2;
    this.cameras.main.setBackgroundColor(color('wall'));
    this.add.rectangle(6, 16, LOGICAL_WIDTH - 12, LOGICAL_HEIGHT - 32, 0xffffff, 0.96).setOrigin(0, 0).setStrokeStyle(1, color('dark'));
    // 설정에서 열면 '첫 출근' 문구 대신 설정용 제목·안내(settings.character_title / character_hint, T-162). 키가 없으면 첫 출근 문구(안전망)
    const change = this.data0.mode === 'change';
    const pick = (settingsKey: string, firstKey: string) => (change && str.has(settingsKey) ? settingsKey : firstKey);
    const titleKey = pick('settings.character_title', key('titleKey', 'charsel.title'));
    const title = addPixelText(this, 0, 0, str.t(titleKey), { role: 'label', color: ink, align: 'center', lineSpacing: 2 });
    setWrap(title, LOGICAL_WIDTH - 28); 
    // T-429 진화 미리보기(카드마다 직급 4단계, 남녀 같은 크기·같은 직급)가 들어가면 제목·카드를 위로 당김
    const evo = evoOf(getDataTables());
    const steps = evo ? evo.previewRanks.map((r) => evoLookOfRank(evo, r)).filter((l) => l !== undefined).slice(0, 4) : [];
    const lift = steps.length ? 12 : 0;
    placeText(title, cx, 28 - (lift ? 6 : 0), 0.5, 0);

    const tex = this.textures.exists(ATLAS_KEY) ? this.textures.get(ATLAS_KEY) : null;
    const cw = 40 * SCALE, ch = 52 * SCALE, gap = 6;
    const left = Math.round(cx - cw - gap / 2), top = 64 - lift;
    order.slice(0, 2).forEach((v, i) => {
      const x = left + i * (cw + gap), y = top;
      const card = tex?.has('ui/charsel_card') ? this.add.image(x, y, ATLAS_KEY, 'ui/charsel_card').setOrigin(0, 0).setScale(SCALE)
        : this.add.image(x, y, '__WHITE').setOrigin(0, 0).setDisplaySize(cw, ch);
      // 초상(32×40, 원점 (0.5,1)) = 카드 (20, 42)
      const pf = `ui/charsel_portrait_${v}`;
      // T-451 큰 머리 초상(28×34, 발 = 카드 (20, 41)). 진화 외형이 꺼져 있으면 기존 초상
      const big = evo && steps[0] ? evoTexture(this, `player_${v}`, evo, steps[0]) : null;
      if (big) this.add.image(x + 20 * SCALE, y + 41 * SCALE, big).setOrigin(0.5, 1).setScale(SCALE);
      else if (tex?.has(pf)) this.add.image(x + 20 * SCALE, y + 42 * SCALE, ATLAS_KEY, pf).setOrigin(0.5, 1).setScale(SCALE);
      const label = addPixelText(this, 0, 0, str.t(labelOf(v)), { role: 'label', color: ink, align: 'center' });
      placeText(label, x + cw / 2, y + 47 * SCALE, 0.5, 0.5);
      this.cards.push({ v, x, y, w: cw, h: ch, card, label });
    });
    let noteY = top + ch + 10;
    if (evo && steps.length) {
      for (const c of this.cards) steps.forEach((l, i) => {
        const k = evoTexture(this, `player_${c.v}`, evo, l);
        if (k) this.add.image(Math.min(LOGICAL_WIDTH - 14, Math.max(14, c.x + (PREVIEW_X[i] ?? i * 20) + 10)), top + ch + 38, k).setOrigin(0.5, 1);
      });
      const en = addPixelText(this, 0, 0, str.t(evo.noteKey), { role: 'label', color: ink, align: 'center' });
      setWrap(en, LOGICAL_WIDTH - 20); placeText(en, cx, top + ch + 41, 0.5, 0);
      noteY = Math.round(en.getBounds().bottom) + 5;
    }
    const note = addPixelText(this, 0, 0, str.t(pick('settings.character_hint', key('noteKey', 'charsel.note'))), { role: 'label', color: color('dark'), lineSpacing: 2 });
    setWrap(note, LOGICAL_WIDTH - 28); placeText(note, 14, noteY, 0, 0);
    // BUG-026(D-120): 설정 모드 확인 버튼 = settings.character_confirm('바꾸기'), 없으면 첫 출근 문구
    const go = new UiButton(this, 30, LOGICAL_HEIGHT - 62 + (lift ? 11 : 0), LOGICAL_WIDTH - 60, 30, str.t(pick(key('settingsConfirmKey', 'settings.character_confirm'), key('confirmKey', 'charsel.confirm'))), { depth: 10, style: 'primary' });
    go.setEnabled(false);
    let busy = false;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (busy) return;
      const c = this.cards.find((k) => p.x >= k.x && p.x < k.x + k.w && p.y >= k.y && p.y < k.y + k.h);
      if (c) { this.select(c.v); go.setEnabled(true); return; }
      if (!go.contains(p.x, p.y) || !this.chosen) return;
      busy = true;
      const v = this.chosen;
      void savePlayerVariant(getPlatform().storage, v).then(() => {
        if (this.data0.game) this.scene.start(SceneKey.Game, { ...this.data0.game, playerVariant: v } satisfies GameSceneData);
        else if (this.data0.mode === 'first') this.scene.start(SceneKey.Prep, { day: this.data0.day ?? 1, playerVariant: v } satisfies PrepSceneData);
        else this.scene.start(SceneKey.Title, { toastKey: v !== this.data0.current ? key('changedToastKey', 'settings.character_changed') : undefined });
      });
    });
  }

  /** 선택 강조: 두 카드 같은 판, 고른 쪽만 _on(같은 크기) */
  private select(v: PlayerVariant): void {
    this.chosen = v;
    const tex = this.textures.exists(ATLAS_KEY) ? this.textures.get(ATLAS_KEY) : null;
    for (const c of this.cards) {
      const on = c.v === v;
      if (tex?.has('ui/charsel_card_on')) c.card.setFrame(on ? 'ui/charsel_card_on' : 'ui/charsel_card');
      else c.card.setTint(on ? color('cool') : 0xffffff);
    }
  }
}
