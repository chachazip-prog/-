/**
 * T-175 타이틀(features-v4 §2-4 A). 기능 플래그에 따라 칸을 숨긴다(꺼진 기능은 그리지 않음).
 * [설정] [랭킹] / 로고 / 건물 + 회사 간판 / 직급 · 64일 중 n일차 / ★ · 커리어 점수 / [n일차 출근] / [출근부] [동료 보내기] / 랭킹 고지
 */
import Phaser from 'phaser';
import { LOGICAL_WIDTH } from '../config/display';
import { devPlayerVariant, getStrings } from '../content';
import { helperNickKey } from '../meta/invite';
import { rankOfDay } from '../meta/config';
import { rankPromoView, stageProgress, totalStars } from '../meta/career';
import { progressUiOf, stageBarModel } from '../meta/stageBar';
import { getDataTables } from '../data/loader';
import { addHeadMarker, addMilestoneIcons, drawStageBar, playerKeyOf } from '../ui/stageBar';
import { cellX } from '../meta/stageBar';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { loadPlayerVariant } from '../state/playerVariant';
import { loadProgress } from '../state/progress';
import { consumeInviteIntake } from '../state/services';
import { companyNameNow, refreshCompanyName, v4 } from '../state/v4';
import { evoLookOfDay } from '../content/evoRules';
import { evoNow, evoTexture } from '../render/evoSprite';
import { loadLookSeen, openEvoCard, saveLookSeen, type EvoCard } from '../ui/evoCard';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap } from '../ui/pixelText';
import { ensureDaily, newsLines } from '../live';
import { ART, Toast, addArt, tk } from '../ui/v4ui';
import type { CharSelectData } from './CharSelectScene';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';
import type { StageSelectData } from './StageSelectScene';
import { ALBUM, loadAlbum } from '../meta/album';
import { armTodayRun, todayOpen, todayRunOf } from '../meta/today';
import { openAlbum } from '../ui/albumUi';
import { practiceSeenHints } from './GhostScene';
import type { GameSceneData } from './GameScene';
import { debugParam } from '../config/debugQuery';

export function createTitleV4(scene: Phaser.Scene, toastKey: string | undefined): void {
  const str = getStrings();
  const V = v4();
  const f = V.flags;
  const cx = LOGICAL_WIDTH / 2;
  const ink = color('outline');
  scene.cameras.main.setBackgroundColor(color('wall'));
  const toast = new Toast(scene, 200), albumToast = new Toast(scene, 28, 400);
  let forced = 0;
  forced = Number(debugParam('day')) || 0; // T-329: 개발·미리보기 빌드만
  const storage = getPlatform().storage;
  const buttons: { b: UiButton; act: () => void }[] = [];
  let ready = false;
  let modal: { hit: (x: number, y: number) => boolean; destroy: () => void } | null = null;
  let card: EvoCard | null = null;

  placeText(addPixelText(scene, 0, 0, str.t('ui.title'), { role: 'body', color: ink, scale: 2 }), cx, 40, 0.5, 0.5);

  void Promise.all([loadProgress(storage), loadPlayerVariant(storage), refreshCompanyName()]).then(([p, v0]) => {
    if (!scene.scene.isActive()) return;
    const variant = devPlayerVariant() ?? v0;
    const day = forced > 0 ? forced : p.unlockedDay;
    // 건물 + 간판(회사 이름, 기능 켜짐일 때만)
    const g = scene.add.graphics().setScrollFactor(0);
    const bld = addArt(scene, cx, 115, ART.building);
    if (!bld) {
      g.fillStyle(color('light'), 1).fillRect(cx - 48, 72, 96, 98);
      g.lineStyle(1, color('mid'), 1).strokeRect(cx - 47.5, 72.5, 96, 98);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.fillStyle(color('cool'), 1).fillRect(cx - 38 + c * 20, 104 + r * 20, 12, 12);
    }
    if (f.company) {
      // 아트 §19: 빌딩 144×96(중심 cx,115 → 왼쪽 위 cx−72, 67), 간판 104×20을 (20, 12)에, 글자 영역 96×12 = 간판 (4, 4)
      const sy = bld ? 67 + 12 + 10 : 88;
      const sign = addArt(scene, bld ? cx - 72 + 20 + 52 : cx, sy, ART.sign);
      if (!sign) { g.fillStyle(0xffffff, 1).fillRect(cx - 44, sy - 10, 88, 18); g.lineStyle(1, ink, 1).strokeRect(cx - 43.5, sy - 9.5, 88, 18); }
      placeText(addPixelText(scene, 0, 0, companyNameNow(), { role: 'label', color: ink }), sign ? sign.x : cx, sy, 0.5, 0.5);
    }
    // T-429 지금 외형(건물 앞, 2배). 외형을 고르기 전에는 없음
    const evo = variant ? evoNow() : null;
    const pk = playerKeyOf(scene, variant);
    const ek = evo ? evoTexture(scene, pk, evo.def, evo.look) : null;
    if (ek) scene.add.image(cx, 167, ek).setOrigin(0.5, 1).setScale(2);
    // 직급 · 진행
    const R = rankOfDay(V.stages, day);
    const sp = stageProgress(V.stages, day);
    const rankName = R ? str.t(R.nameKey) : '';
    const prog = f.stages
      ? (sp.endless ? str.t('stage.progress_endless', { total: sp.total, n: sp.endlessDay }) : str.t('stage.progress', { total: sp.total, n: sp.n }))
      : '';
    // T-353 진행 막대(days.stages.progressUi). 꺼짐 = 지금 한 줄 그대로
    const pu = f.stages ? progressUiOf(getDataTables()) : null;
    const bm = stageBarModel(V.stages, day);
    let line2Y = 194, promo = '';
    const line2: string[] = [];
    if (pu && !bm.endless) {
      const BX = 10, BW = LOGICAL_WIDTH - 20, BY = 187, BH = 5;
      const nx = bm.next ? str.t(bm.next.nameKey) : '';
      const nr = !pu.title.showNextRank ? '' : bm.lastDayOfRank ? str.t('stage.next_rank_today', { rank: rankName }) : bm.next && bm.daysToNext !== null ? str.t('stage.next_rank', { rank: nx, n: bm.daysToNext }) : '';
      // 왼쪽 '과장 · 29/64일차', 오른쪽 '차장까지 12일'. 마지막 날 문구는 직급 이름을 이미 말하므로 왼쪽은 일차만(겹침 방지)
      const bl = str.t('stage.bar_label', { n: bm.day, total: bm.total });
      const lt = addPixelText(scene, 0, 0, (bm.lastDayOfRank && nr) || !rankName ? bl : `${rankName} · ${bl}`, { role: 'label', color: ink });
      placeText(lt, BX, 172, 0, 0.5);
      if (nr) {
        const rt = addPixelText(scene, 0, 0, nr, { role: 'label', color: color('dark') });
        placeText(rt, BX + BW, 172, 1, 0.5);
        if (rt.getBounds().left < lt.getBounds().right + 4) setPixelText(lt, bl);
      }
      drawStageBar(g, BX, BY, BW, BH, bm, bm.day - 1, { today: true, frame: true });
      if (pu.title.showMilestoneIcons) addMilestoneIcons(scene, BX, BW, BY - 1, bm, pu.props, 1);
      addHeadMarker(scene, pk, Math.round((cellX(BX, BW, bm.total, bm.day) + cellX(BX, BW, bm.total, bm.day + 1)) / 2), BY - 1, 9, 2);
      // 직급 마지막 3일: 승진 별 조건 함께(기존 stage.promo_need)
      if (R && bm.daysToNext !== null && bm.daysToNext <= 3) {
        const pv = rankPromoView(p, R);
        if (pv.need !== null && !pv.done && pv.have < pv.need) promo = str.t('stage.promo_need', { n: pv.need - pv.have, have: pv.have, need: pv.need });
      }
      line2Y = 199;
    } else if (pu && bm.endless) {
      const t = addPixelText(scene, 0, 0, str.t('stage.endless_lap', { n: bm.endlessDay, k: bm.lapK, size: bm.lapSize }), { role: 'label', color: ink });
      placeText(t, cx, 180, 0.5, 0.5);
      if (scene.textures.exists(ATLAS_KEY) && scene.textures.get(ATLAS_KEY).has('ui_endless')) scene.add.image(Math.round(t.getBounds().left) - 7, 180, ATLAS_KEY, 'ui_endless');
    } else placeText(addPixelText(scene, 0, 0, [rankName, prog].filter(Boolean).join(' · '), { role: 'label', color: ink }), cx, 180, 0.5, 0.5);
    if (f.stages) { const ts = totalStars(p, V.stages); line2.push(`★ ${ts.have}`); }
    if (f.leaderboard) line2.push(str.t('lb.career_score', { n: p.careerScore.toLocaleString('ko-KR') }));
    if (promo) {
      // 승진 조건을 앞에. 한 줄에 안 들어가면 ★ 합계를 뺌(커리어 점수·승진 조건 우선)
      const t = addPixelText(scene, 0, 0, [promo, ...line2].join(' · '), { role: 'label', color: color('dark') });
      if (t.getBounds().width > LOGICAL_WIDTH - 4) setPixelText(t, [promo, ...line2.filter((x) => !x.startsWith('★'))].join(' · '));
      placeText(t, cx, line2Y, 0.5, 0.5);
    } else if (line2.length) placeText(addPixelText(scene, 0, 0, line2.join(' · '), { role: 'label', color: color('dark') }), cx, line2Y, 0.5, 0.5);

    const startDay = (d: number) => {
      if (!variant) scene.scene.start(SceneKey.CharSelect, { mode: 'first', day: d } satisfies CharSelectData);
      else scene.scene.start(SceneKey.Prep, { day: d, playerVariant: variant } satisfies PrepSceneData);
    };
    // T-457 오늘의 사무실(2일차를 마친 뒤)
    const td = variant && todayOpen(p.unlockedDay) ? todayRunOf() : null, up = td ? 1 : 0;
    const go = new UiButton(scene, 10, 207, LOGICAL_WIDTH - 20, up ? 28 : 32, str.t('stage.go', { n: day }), { depth: 10, style: 'primary' });
    buttons.push({ b: go, act: () => startDay(day) });
    if (td) buttons.push({ b: new UiButton(scene, 10, 238, LOGICAL_WIDTH - 20, 24, str.t('today.button', { habit: str.t(`today.habit.${td.habit}`) }), { depth: 10, style: 'normal', role: 'label' }), act: () => {
      const run = todayRunOf(); // 자정을 넘겼으면 새 날 것으로
      if (!run) return;
      armTodayRun(run);
      scene.scene.start(SceneKey.Game, { day: run.day, playerVariant: variant, seenHints: practiceSeenHints() } satisfies GameSceneData);
    } });
    // 보조 버튼: 출근부(2일차를 ★1 이상으로 마친 뒤 = unlockedDay > selectUnlockAfterDay), 동료 보내기
    const sec: { label: string; act: () => void }[] = [];
    if (f.stages && p.unlockedDay > V.stages.selectUnlockAfterDay) sec.push({ label: str.t('stage.select_button'), act: () => scene.scene.start(SceneKey.StageSelect, { playerVariant: variant } satisfies StageSelectData) });
    // T-335: 공유를 못 쓰는 환경(오프라인 토스)에서는 동료 보내기 숨김(링크를 못 만듦)
    if (f.helper && getPlatform().share.isSupported()) sec.push({ label: str.t('invite.button'), act: () => scene.scene.start(SceneKey.Invite, {}) });
    const sw = sec.length === 1 ? LOGICAL_WIDTH - 20 : Math.floor((LOGICAL_WIDTH - 26) / 2);
    sec.forEach((s, i) => buttons.push({ b: new UiButton(scene, 10 + i * (sw + 6), up ? 265 : 242, sw, up ? 24 : 26, s.label, { depth: 10, style: 'normal', role: 'label' }), act: s.act }));
    // 상단 [설정] [랭킹]
    buttons.push({ b: new UiButton(scene, 4, 4, 36, 20, tk(str, 'settings.title'), { depth: 10, style: 'normal', role: 'label' }), act: () => scene.scene.start(SceneKey.Settings, {}) });
    // T-458 사진첩: 한 장이라도 있으면
    void loadAlbum(storage).then((a) => {
      if (!scene.scene.isActive() || !ALBUM.some((x) => a[x.id])) return;
      buttons.push({ b: new UiButton(scene, 44, 4, 44, 20, str.t('album.button'), { depth: 10, style: 'normal', role: 'label' }), act: () => {
        modal = openAlbum(scene, a, str, { playerKey: pk, share: getPlatform().share, toast: (t) => albumToast.show(t), onClose: () => { modal = null; }, depth: 100 });
      } });
    });
    const lb = getPlatform().leaderboard;
    if (f.leaderboard && lb.isSupported()) {
      buttons.push({ b: new UiButton(scene, LOGICAL_WIDTH - 40, 4, 36, 20, str.t('lb.button'), { depth: 10, style: 'normal', role: 'label' }), act: () => { void lb.open(); } });
      // D-140 고지: 랭킹 버튼과 같은 화면에 '아이템·이어하기를 쓴 판도 랭킹에 반영돼요'
      const note = addPixelText(scene, 0, 0, str.t(V.leaderboard.noticeKey), { role: 'label', color: color('dark'), align: 'center', lineSpacing: 2 });
      setWrap(note, LOGICAL_WIDTH - 16); placeText(note, cx, up ? 292 : 274, 0.5, 0);
    }
    ready = true;
    // T-429 따라잡기 카드: 기존 사용자(사원 이상)에게 업데이트 뒤 한 번. 새 사용자는 지금 직급만 기록. 화면을 막지 않음(톡하면 닫히고 그 톡은 그대로 처리)
    if (evo) void loadLookSeen(storage, evo.def).then((seen) => {
      if (seen !== null || !scene.scene.isActive()) return;
      const to = evoLookOfDay(evo.def, p.unlockedDay), from = evo.def.looks[0]!;
      if (to !== from && evo.def.catchUpKey) card = openEvoCard(scene, { playerKey: pk, def: evo.def, from, to, title: str.t(evo.def.catchUpKey), cy: 126, depth: 100 });
      if (to === from || card) void saveLookSeen(storage, evo.def, to.order);
    });
    // T-271 오늘의 사무실 소식(감사·상사 성격). 플래그 꺼짐·서버 실패 = 그리지 않음. 받아 둔 값이 없으면 오늘 한 번 받아 온 뒤 그림
    const drawNews = () => {
      const n = newsLines(str, null);
      if (!n || !scene.scene.isActive()) return;
      const t = addPixelText(scene, 0, 0, n.head ? `${n.head} · ${n.names}` : n.names, { role: 'label', color: color('point') });
      if (t.getBounds().width > LOGICAL_WIDTH - 8) setPixelText(t, n.names);
      placeText(t, cx, 62, 0.5, 0.5);
    };
    if (newsLines(str, null)) drawNews();
    else void ensureDaily().then((ids) => { if (ids) drawNews(); });
    // 받은 동료 링크 안내(앱 시작 때 저장됨)
    const inv = consumeInviteIntake();
    if (inv?.code) {
      const name = str.t(helperNickKey(V.helper, inv.code));
      toast.show(str.t(p.unlockedDay >= V.helper.unlockDay ? 'helper.joined' : 'helper.joined_locked', { helper: name }) + (inv.dropped ? `\n${str.t('helper.list_full')}` : ''), 3);
    } else if (toastKey && str.has(toastKey)) toast.show(str.t(toastKey));
  });

  scene.input.on(Phaser.Input.Events.POINTER_UP, (ptr: Phaser.Input.Pointer) => {
    if (!ready) return;
    if (modal) { modal.hit(ptr.x, ptr.y); return; }
    card?.close();
    card = null;
    const hit = buttons.find((x) => x.b.contains(ptr.x, ptr.y));
    hit?.act();
  });
}
