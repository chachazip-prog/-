/**
 * T-274 레이스 설정·날짜·시드·층 키(가벼운 순수 함수 — 초기 번들의 live/index.ts가 정적 import). 경로 검사는 ./race.
 */
type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v ? v : d);

export interface RaceConfig {
  /** 모든 상위 스위치 켜짐 */
  readonly on: boolean;
  /** 이 일차를 완료(= 다음 일차를 연) 사람부터 버튼 표시 */
  readonly unlockAfterDay: number;
  readonly seedFormat: string;
  readonly virtualDayRange: readonly [number, number];
  readonly top: number;
  readonly friendsMax: number;
  readonly maxOnScreen: number;
  readonly showNameTag: boolean;
  readonly upload: { readonly onlyIfBetter: boolean; readonly maxPerDay: number; readonly retentionDays: number };
  readonly validate: { readonly fetchTopN: number; readonly timeMinSec: number; readonly timeMaxSec: number };
  readonly fetch: { readonly friendsPerDay: number };
  readonly consent: {
    readonly noticeOnFirstEntry: boolean;
    readonly titleKey: string; readonly bodyKey: string; readonly settingsKey: string; readonly toggleKey: string;
    readonly uploadDefault: boolean;
  };
  readonly screen: { readonly noAds: boolean; readonly noPurchase: boolean; readonly noRetryNudge: boolean };
}

export function raceConfig(tables: Readonly<Record<string, unknown>>, cloudOn: boolean): RaceConfig {
  const live = obj(tables['live']);
  const g = obj(live['ghostRace']);
  const on = cloudOn && obj(tables['social'])['enabled'] === true && live['enabled'] === true && g['enabled'] === true;
  const map = obj(g['map']), gh = obj(g['ghosts']), up = obj(g['upload']), va = obj(g['validate']), fe = obj(g['fetch']), co = obj(g['consent']), sr = obj(g['screenRules']);
  const vr = Array.isArray(map['virtualDayRange']) ? map['virtualDayRange'] : [];
  const lo = Math.max(1, Math.floor(num(vr[0], 16))), hi = Math.max(lo, Math.floor(num(vr[1], 25)));
  return {
    on,
    unlockAfterDay: num(g['unlockAfterDay'], 15),
    seedFormat: str(map['seedFormat'], 'race-{ymd}'),
    virtualDayRange: [lo, hi],
    top: Math.floor(num(gh['top'], 3)),
    friendsMax: Math.floor(num(gh['friendsMax'], 5)),
    maxOnScreen: Math.max(0, Math.floor(num(gh['maxOnScreen'], 8))),
    showNameTag: gh['showNameTag'] !== false,
    upload: { onlyIfBetter: up['onlyIfBetterThanMyBest'] !== false, maxPerDay: Math.floor(num(up['maxPerUserPerDay'], 3)), retentionDays: num(up['retentionDays'], 2) },
    validate: { fetchTopN: Math.max(1, Math.floor(num(va['fetchTopN'], 10))), timeMinSec: num(va['timeMinSec'], 20), timeMaxSec: num(va['timeMaxSec'], 120) },
    fetch: { friendsPerDay: Math.max(1, Math.floor(num(fe['friendsPerDay'], 1))) },
    consent: {
      noticeOnFirstEntry: co['noticeOnFirstEntry'] !== false,
      titleKey: str(co['noticeTitleKey'], 'live.race.notice_title'), bodyKey: str(co['noticeBodyKey'], 'live.race.notice_body'),
      settingsKey: str(co['settingsNoteKey'], 'live.race.notice_settings'), toggleKey: str(co['uploadToggleKey'], 'live.race.upload_toggle'),
      uploadDefault: co['uploadDefault'] !== false,
    },
    screen: { noAds: sr['noAds'] !== false, noPurchase: sr['noPurchase'] !== false, noRetryNudge: sr['noRetryNudge'] !== false },
  };
}

// ── 날짜·시드·층 키 ─────────────────────────────────────

/** FNV-1a 32비트(social.floorKeyOf와 같은 해시) */
export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** KST 날짜 YYYYMMDD */
export const raceYmd = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '');
export const YMD_RE = /^\d{8}$/;
export const RACE_KEY_RE = /^r\d{8}-g\d{1,3}-[0-9a-f]{8}$/;

export const raceSeed = (cfg: RaceConfig, ymd: string): string => cfg.seedFormat.replace('{ymd}', ymd);

/** 가상 일차 = lo + fnv1a32(seed) % (hi − lo + 1) (기본 16 + h % 10) */
export function raceVirtualDay(cfg: RaceConfig, ymd: string): number {
  const [lo, hi] = cfg.virtualDayRange;
  return lo + (fnv1a32(raceSeed(cfg, ymd)) % (hi - lo + 1));
}

export function raceKeyOf(ymd: string, gen: number, rows: readonly string[]): string {
  return `r${ymd}-g${gen}-${fnv1a32(rows.join('\n')).toString(16).padStart(8, '0')}`;
}

/** 버튼을 보일 진행 단계인가(unlockedDay = 연 일차. 15일 완료 = 16일차 열림) */
export const raceUnlocked = (cfg: RaceConfig, unlockedDay: number): boolean => unlockedDay > cfg.unlockAfterDay;

