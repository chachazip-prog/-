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

/** 첫 진입 고지: 제목·본문(저장 2일, 별명·모습·경로 노출)·설정 안내 + [출근하기]/[돌아가기]. 어느 쪽이든 닫으면 '본 것' */
export function openRaceNotice(scene: Phaser.Scene, onDone: (go: boolean) => void, depth = 30000): Modal {
  const str = getStrings();
  const C = liveRace().consent;
  const body = [tk(str, C.bodyKey), tk(str, C.settingsKey)].join('\n\n');
  const top = Math.round(LOGICAL_HEIGHT / 2 - 90), height = 180;
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const tt = addPixelText(scene, 0, 0, tk(str, C.titleKey), { role: 'body', color: color('outline'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
  placeText(tt, LOGICAL_WIDTH / 2, top + 14, 0.5, 0.5); objs.push(tt);
  const bt = addPixelText(scene, 0, 0, body, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(bt, LOGICAL_WIDTH - 36); placeText(bt, LOGICAL_WIDTH / 2, top + 28, 0.5, 0); objs.push(bt);
  const go = new UiButton(scene, 20, top + height - 66, LOGICAL_WIDTH - 40, 26, tk(str, 'ui.start'), { depth: depth + 2, style: 'primary', role: 'label' });
  const back = new UiButton(scene, 20, top + height - 34, LOGICAL_WIDTH - 40, 26, tk(str, 'settings.back'), { depth: depth + 2, style: 'normal', role: 'label' });
  const destroy = () => { for (const o of objs) o.destroy(); go.destroy(); back.destroy(); };
  return {
    hit: (x, y) => {
      const g = go.contains(x, y), b = back.contains(x, y);
      if (!g && !b) return true;
      destroy();
      void loadConsent().then((c) => saveConsent({ ...c, seen: true })).finally(() => onDone(g));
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
