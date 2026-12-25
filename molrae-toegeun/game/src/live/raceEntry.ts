/**
 * T-274 ①오늘의 사무실 진입(동적 import 청크): 첫 진입 고지(T-272 compliance T2) → 오늘 층 만들기 → 고스트 받기·검사 → 판 시작.
 * 고스트를 못 받아도 레이스 판은 시작(결과에 '불러올 수 없어요' 한 줄). 화면에 광고·결제·재촉 문구 없음(screenRules).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings, loadRaceContent } from '../content';
import type { PlayerVariant } from '../content/gender';
import { getDataTables } from '../data/loader';
import { color } from '../render/palette';
import type { GameSceneData } from '../scenes/GameScene';
import { practiceSeenHints } from '../scenes/GhostScene';
import { SceneKey } from '../scenes/keys';
import { social } from '../social';
import { generatorVersion } from '../social/floor';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap } from '../ui/pixelText';
import { modalPanel, tk } from '../ui/v4ui';
import { armRaceRun, liveRace, todayVariant, type RaceRun } from './index';
import { pickRaceGhosts, raceFloorOf, raceKeyOf, raceSeed, raceVirtualDay, raceYmd } from './race';
import { fetchFriends, fetchTop, loadBest, loadConsent, saveConsent } from './raceNet';

export interface Modal { hit: (x: number, y: number) => boolean; destroy: () => void }

/**
 * 첫 진입 고지(D-208, compliance §4-1 최종안): [올리고 출근](업로드 동의) / [보기만 하고 출근](업로드 끔) / [돌아가기].
 * 앞 두 버튼만 '본 것'으로 저장하고, 돌아가기는 아무것도 저장하지 않음(다음 진입 때 다시 고지).
 * 문구 키는 검사기 40자 제한 때문에 최종안 문장을 나눠 둔 것(lead, body+_2, _3, settings+_2)을 이어 붙여 그대로 표시.
 * [미구현] 처리방침 링크 한 줄: 앱 안 처리방침 URL·외부 링크 어댑터 없음
 */
export function openRaceNotice(scene: Phaser.Scene, onDone: (go: boolean) => void, depth = 30000): Modal {
  const str = getStrings();
  const C = liveRace().consent;
  const k = (key: string) => tk(str, key);
  const body = [k('live.race.notice_lead'), `${k(C.bodyKey)} ${k('live.race.notice_body_2')}`, k('live.race.notice_body_3'), '', `${k(C.settingsKey)} ${k('live.race.notice_settings_2')}`].join('\n');
  const top = 30, height = LOGICAL_HEIGHT - 60;
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const tt = addPixelText(scene, 0, 0, k(C.titleKey), { role: 'body', color: color('outline'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
  placeText(tt, LOGICAL_WIDTH / 2, top + 14, 0.5, 0.5); objs.push(tt);
  const bt = addPixelText(scene, 0, 0, body, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(bt, LOGICAL_WIDTH - 36); placeText(bt, LOGICAL_WIDTH / 2, top + 28, 0.5, 0); objs.push(bt);
  const btn = (i: number, key: string, style: 'primary' | 'normal') => new UiButton(scene, 20, top + height - 30 - (2 - i) * 28, LOGICAL_WIDTH - 40, 24, k(key), { depth: depth + 2, style, role: 'label' });
  const up = btn(0, 'live.race.notice_upload', 'primary'), view = btn(1, 'live.race.notice_view_only', 'normal'), back = btn(2, 'settings.back', 'normal');
  const destroy = () => { for (const o of objs) o.destroy(); up.destroy(); view.destroy(); back.destroy(); };
  return {
    hit: (x, y) => {
      const u = up.contains(x, y), v = view.contains(x, y);
      if (!u && !v && !back.contains(x, y)) return true;
      destroy();
      if (!u && !v) { onDone(false); return true; }
      void saveConsent({ seen: true, upload: u }).finally(() => onDone(true));
      return true;
    },
    destroy,
  };
}

/** 고지가 필요한가(첫 진입) */
export async function needsNotice(): Promise<boolean> {
  return liveRace().consent.noticeOnFirstEntry && !(await loadConsent()).seen;
}

/** 오늘 층·고스트 준비 → 판 시작. 꺼짐이면 아무것도 안 함 */
export async function startRace(scene: Phaser.Scene, variant: PlayerVariant | null, nowMs = Date.now()): Promise<void> {
  const cfg = liveRace();
  if (!cfg.on) return;
  const ymd = raceYmd(nowMs);
  const seed = raceSeed(cfg, ymd);
  const day = raceVirtualDay(cfg, ymd);
  const content = loadRaceContent(day, seed, variant, todayVariant(nowMs));
  const key = raceKeyOf(ymd, generatorVersion(getDataTables()), content.floor.level.rows);
  const [top, friends, best] = await Promise.all([
    fetchTop(key).catch(() => null), fetchFriends(key, ymd).catch(() => null), loadBest(ymd).catch(() => null),
  ]);
  const pick = top || friends ? pickRaceGhosts(cfg, social().ghost.rec, raceFloorOf(content), top ?? [], friends ?? []) : null;
  if (import.meta.env.DEV && pick) console.info(`[race] ${key} 고스트 ${pick.ghosts.length} · 걸러냄 ${JSON.stringify(pick.rejected)}`);
  const run: RaceRun = { ymd, seed, day, key, pick, unavailable: top === null, ownPath: best?.path ?? null };
  if (!scene.scene.isActive()) return;
  armRaceRun(run);
  scene.scene.start(SceneKey.Game, { day, playerVariant: variant, seenHints: practiceSeenHints() } satisfies GameSceneData);
}
