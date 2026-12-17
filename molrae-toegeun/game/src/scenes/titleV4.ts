/**
 * T-175 타이틀(features-v4 §2-4 A). 기능 플래그에 따라 칸을 숨긴다(꺼진 기능은 그리지 않음).
 * [설정] [랭킹] / 로고 / 건물 + 회사 간판 / 직급 · 64일 중 n일차 / ★ · 커리어 점수 / [n일차 출근] / [출근부] [동료 보내기] / 랭킹 고지
 */
import Phaser from 'phaser';
import { LOGICAL_WIDTH } from '../config/display';
import { devPlayerVariant, getStrings } from '../content';
import { helperNickKey } from '../meta/invite';
import { rankOfDay } from '../meta/config';
import { stageProgress, totalStars } from '../meta/career';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { loadPlayerVariant } from '../state/playerVariant';
import { loadProgress } from '../state/progress';
import { consumeInviteIntake } from '../state/services';
import { companyNameNow, refreshCompanyName, v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap } from '../ui/pixelText';
import { ensureDaily, newsLines } from '../live';
import { ART, Toast, addArt, tk } from '../ui/v4ui';
import type { CharSelectData } from './CharSelectScene';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';
import type { StageSelectData } from './StageSelectScene';
import { debugParam } from '../config/debugQuery';

export function createTitleV4(scene: Phaser.Scene, toastKey: string | undefined): void {
  const str = getStrings();
  const V = v4();
  const f = V.flags;
  const cx = LOGICAL_WIDTH / 2;
  const ink = color('outline');
  scene.cameras.main.setBackgroundColor(color('wall'));
  const toast = new Toast(scene, 200);
  let forced = 0;
  forced = Number(debugParam('day')) || 0; // T-329: 개발·미리보기 빌드만
  const storage = getPlatform().storage;
  const buttons: { b: UiButton; act: () => void }[] = [];
  let ready = false;

  placeText(addPixelText(scene, 0, 0, str.t('ui.title'), { role: 'body', color: ink, scale: 2 }), cx, 40, 0.5, 0.5);

  void Promise.all([loadProgress(storage), loadPlayerVariant(storage), refreshCompanyName()]).then(([p, v0]) => {
    if (!scene.scene.isActive()) return;
    const variant = devPlayerVariant() ?? v0;
    const day = forced > 0 ? forced : p.unlockedDay;
    // 건물 + 간판(회사 이름, 기능 켜짐일 때만)
    const g = scene.add.graphics().setScrollFactor(0);
    const bld = addArt(scene, cx, 120, ART.building);
    if (!bld) {
      g.fillStyle(color('light'), 1).fillRect(cx - 48, 72, 96, 98);
      g.lineStyle(1, color('mid'), 1).strokeRect(cx - 47.5, 72.5, 96, 98);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.fillStyle(color('cool'), 1).fillRect(cx - 38 + c * 20, 104 + r * 20, 12, 12);
    }
    if (f.company) {
      // 아트 §19: 빌딩 144×96(중심 cx,120 → 왼쪽 위 cx−72, 72), 간판 104×20을 (20, 12)에, 글자 영역 96×12 = 간판 (4, 4)
      const sy = bld ? 72 + 12 + 10 : 88;
      const sign = addArt(scene, bld ? cx - 72 + 20 + 52 : cx, sy, ART.sign);
      if (!sign) { g.fillStyle(0xffffff, 1).fillRect(cx - 44, sy - 10, 88, 18); g.lineStyle(1, ink, 1).strokeRect(cx - 43.5, sy - 9.5, 88, 18); }
      placeText(addPixelText(scene, 0, 0, companyNameNow(), { role: 'label', color: ink }), sign ? sign.x : cx, sy, 0.5, 0.5);
    }
    // 직급 · 진행
    const R = rankOfDay(V.stages, day);
    const sp = stageProgress(V.stages, day);
    const rankName = R ? str.t(R.nameKey) : '';
    const prog = f.stages
      ? (sp.endless ? str.t('stage.progress_endless', { total: sp.total, n: sp.endlessDay }) : str.t('stage.progress', { total: sp.total, n: sp.n }))
      : '';
    placeText(addPixelText(scene, 0, 0, [rankName, prog].filter(Boolean).join(' · '), { role: 'label', color: ink }), cx, 180, 0.5, 0.5);
    const line2: string[] = [];
    if (f.stages) { const ts = totalStars(p, V.stages); line2.push(`★ ${ts.have}`); }
    if (f.leaderboard) line2.push(str.t('lb.career_score', { n: p.careerScore.toLocaleString('ko-KR') }));
    if (line2.length) placeText(addPixelText(scene, 0, 0, line2.join(' · '), { role: 'label', color: color('dark') }), cx, 194, 0.5, 0.5);

    const startDay = (d: number) => {
      if (!variant) scene.scene.start(SceneKey.CharSelect, { mode: 'first', day: d } satisfies CharSelectData);
      else scene.scene.start(SceneKey.Prep, { day: d, playerVariant: variant } satisfies PrepSceneData);
    };
    const go = new UiButton(scene, 10, 204, LOGICAL_WIDTH - 20, 32, str.t('stage.go', { n: day }), { depth: 10, style: 'primary' });
    buttons.push({ b: go, act: () => startDay(day) });
    // 보조 버튼: 출근부(2일차를 ★1 이상으로 마친 뒤 = unlockedDay > selectUnlockAfterDay), 동료 보내기
    const sec: { label: string; act: () => void }[] = [];
    if (f.stages && p.unlockedDay > V.stages.selectUnlockAfterDay) sec.push({ label: str.t('stage.select_button'), act: () => scene.scene.start(SceneKey.StageSelect, { playerVariant: variant } satisfies StageSelectData) });
    // T-335: 공유를 못 쓰는 환경(오프라인 토스)에서는 동료 보내기 숨김(링크를 못 만듦)
    if (f.helper && getPlatform().share.isSupported()) sec.push({ label: str.t('invite.button'), act: () => scene.scene.start(SceneKey.Invite, {}) });
    const sw = sec.length === 1 ? LOGICAL_WIDTH - 20 : Math.floor((LOGICAL_WIDTH - 26) / 2);
    sec.forEach((s, i) => buttons.push({ b: new UiButton(scene, 10 + i * (sw + 6), 242, sw, 26, s.label, { depth: 10, style: 'normal', role: 'label' }), act: s.act }));
    // 상단 [설정] [랭킹]
    buttons.push({ b: new UiButton(scene, 4, 4, 36, 20, tk(str, 'settings.title'), { depth: 10, style: 'normal', role: 'label' }), act: () => scene.scene.start(SceneKey.Settings, {}) });
    const lb = getPlatform().leaderboard;
    if (f.leaderboard && lb.isSupported()) {
      buttons.push({ b: new UiButton(scene, LOGICAL_WIDTH - 40, 4, 36, 20, str.t('lb.button'), { depth: 10, style: 'normal', role: 'label' }), act: () => { void lb.open(); } });
      // D-140 고지: 랭킹 버튼과 같은 화면에 '아이템·이어하기를 쓴 판도 랭킹에 반영돼요'
      const note = addPixelText(scene, 0, 0, str.t(V.leaderboard.noticeKey), { role: 'label', color: color('dark'), align: 'center', lineSpacing: 2 });
      setWrap(note, LOGICAL_WIDTH - 16); placeText(note, cx, 274, 0.5, 0);
    }
    ready = true;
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
    const hit = buttons.find((x) => x.b.contains(ptr.x, ptr.y));
    hit?.act();
  });
}
