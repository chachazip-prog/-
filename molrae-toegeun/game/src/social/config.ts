/**
 * T-242(REQ-039, D-197·D-198) 서버 소셜 설정 — 순수 함수. 데이터 `social`(game/data/social.json, 기획 소유).
 * 실제로 켜지는 조건 = server.enabled(cloud on) && social.enabled && 기능별 enabled. 하나라도 꺼지면 해당 UI를 그리지 않는다.
 * 아래 기본값은 테이블에 값이 없을 때만 쓰는 안전값(수치 근거는 design/server-social-spec.md).
 */

export type PlaceRule =
  | 'any'
  | { readonly nearZone: string; readonly withinTiles: number }
  | { readonly nearTileKind: string; readonly withinTiles: number }
  | { readonly adjacentTileFlag: 'cover' }
  | { readonly adjacentTileKind: string };

export interface NotePhrase { readonly id: string; readonly textKey: string; readonly place: PlaceRule }
export interface Reaction { readonly id: string; readonly icon: string; readonly textKey: string; readonly when: 'any' | 'success' | 'fail' }

export interface SocialConfig {
  readonly ghost: {
    readonly on: boolean;
    readonly minDay: number;
    readonly excludeContinued: boolean;
    readonly excludeOvertime: boolean;
    readonly inboxMax: number;
    readonly rec: { readonly sampleSec: number; readonly quant: number; readonly escape: number; readonly maxRunSec: number; readonly maxPathBytes: number; readonly maxEvents: number; readonly eventCodes: readonly string[] };
    readonly alpha: number;
    readonly exitMarkerSec: number;
    readonly toggleInPause: boolean;
    readonly reactions: readonly Reaction[];
    readonly retentionDays: number;
    readonly linkParam: string;
    readonly shareTextKey: string;
    readonly practiceLabelKey: string;
    readonly practiceNoteKey: string;
    readonly boostKey: string;
  };
  readonly notes: {
    readonly on: boolean;
    readonly minDay: number;
    readonly perDay: number;
    readonly forbiddenZones: readonly string[];
    readonly forbiddenKinds: readonly string[];
    readonly minFromStart: number;
    /** BUG-049: 시설 문 반경(칸, 체비셰프) 제외 */
    readonly facilityDoorExclude: number;
    readonly candidateMax: number;
    readonly maxPerFloor: number;
    readonly minSpacing: number;
    readonly icon: string;
    readonly textRadius: number;
    readonly textSec: number;
    readonly topHelpful: number;
    readonly newest: number;
    readonly newestMaxAgeHours: number;
    readonly cacheMin: number;
    readonly helpfulPerDay: number;
    readonly seenMax: number;
    readonly phrases: readonly NotePhrase[];
    readonly retentionDays: number;
  };
  readonly counter: {
    readonly on: boolean;
    readonly minIntervalSec: number;
    readonly maxCallsPerDay: number;
    readonly maxAddPerCall: number;
    readonly minShow: number;
    readonly roundDownTo: number;
    readonly roundFrom: number;
    readonly cacheSec: number;
    readonly textKey: string;
    readonly textKeyRounded: string;
  };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v ? v : d);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');

function placeOf(v: unknown): PlaceRule | null {
  if (v === 'any') return 'any';
  const p = obj(v);
  const w = num(p['withinTiles'], 0);
  if (typeof p['nearZone'] === 'string') return { nearZone: p['nearZone'], withinTiles: w };
  if (typeof p['nearTileKind'] === 'string') return { nearTileKind: p['nearTileKind'], withinTiles: w };
  if (p['adjacentTileFlag'] === 'cover') return { adjacentTileFlag: 'cover' };
  if (typeof p['adjacentTileKind'] === 'string') return { adjacentTileKind: p['adjacentTileKind'] };
  return null; // 모르는 조건 = 그 문구는 쓰지 않음(안전)
}

/** cloudOn = cloud().on(server.enabled && 주소). 꺼져 있으면 세 기능 모두 false */
export function socialConfig(tables: Readonly<Record<string, unknown>>, cloudOn: boolean): SocialConfig {
  const s = obj(tables['social']);
  const master = cloudOn && s['enabled'] === true;
  const g = obj(s['ghost']), gr = obj(g['recording']), gd = obj(g['display']), gl = obj(g['limits']), gp = obj(g['practice']), gc = obj(g['createFrom']);
  const n = obj(s['notes']), np = obj(n['place']), nd = obj(n['display']), pick = obj(nd['pick']), fetch = obj(nd['fetch']), nh = obj(n['helpful']), nl = obj(n['limits']);
  const c = obj(s['counter']), cs = obj(c['sync']), cd = obj(c['display']);
  const reactions: Reaction[] = arr(g['reactions']).map(obj).filter((r) => typeof r['id'] === 'string' && typeof r['textKey'] === 'string').map((r) => ({
    id: r['id'] as string, icon: str(r['icon'], ''), textKey: r['textKey'] as string,
    when: r['when'] === 'success' || r['when'] === 'fail' ? r['when'] : 'any',
  }));
  const phrases: NotePhrase[] = [];
  for (const p of arr(n['phrases']).map(obj)) {
    const place = placeOf(p['place']);
    if (typeof p['id'] === 'string' && typeof p['textKey'] === 'string' && place) phrases.push({ id: p['id'], textKey: p['textKey'], place });
  }
  const hz = num(gr['sampleHz'], 5);
  return {
    ghost: {
      on: master && g['enabled'] === true,
      minDay: num(g['minDay'], 2),
      excludeContinued: gc['excludeContinued'] !== false,
      excludeOvertime: gc['excludeOvertime'] === true,
      inboxMax: Math.max(1, num(g['inboxMax'], 5)),
      rec: {
        sampleSec: 1 / Math.max(1, hz), quant: num(gr['quantTile'], 0.25) || 0.25, escape: num(gr['absEscapeByte'], 136),
        maxRunSec: num(gr['maxRunSec'], 120), maxPathBytes: num(gr['maxPathBytes'], 2048), maxEvents: num(gr['maxEvents'], 128),
        eventCodes: strs(gr['eventCodes']).length ? strs(gr['eventCodes']) : ['walk', 'idle', 'sit', 'disguise', 'mission', 'gate', 'elevator'],
      },
      alpha: num(gd['alpha'], 0.45),
      exitMarkerSec: num(gd['exitMarkerSec'], 1.5),
      toggleInPause: gd['toggleInPause'] !== false,
      reactions,
      retentionDays: num(gl['retentionDays'], 30),
      linkParam: /^[a-z]{1,8}$/.test(str(g['linkParam'], '')) ? g['linkParam'] as string : 'gc',
      shareTextKey: str(g['shareTextKey'], 'ghost.share_text'),
      practiceLabelKey: str(gp['labelKey'], 'ghost.practice_label'),
      practiceNoteKey: str(gp['noteKey'], 'ghost.practice_note'),
      boostKey: str(obj(g['badges'])['usedBoost'], 'ghost.badge_boost'),
    },
    notes: {
      on: master && n['enabled'] === true,
      minDay: num(n['minDay'], 2),
      perDay: num(np['perUserPerRealDay'], 2),
      forbiddenZones: strs(np['forbiddenZones']),
      forbiddenKinds: strs(np['forbiddenTileKinds']),
      minFromStart: num(np['minTilesFromPlayerStart'], 2),
      facilityDoorExclude: num(n['facilityDoorExcludeTiles'], 2),
      candidateMax: num(np['candidateMax'], 8),
      maxPerFloor: num(nd['maxPerFloor'], 3),
      minSpacing: num(nd['minSpacingTiles'], 5),
      icon: str(nd['icon'], 'ui_icon_note_paper'),
      textRadius: num(nd['textShowRadiusTiles'], 1),
      textSec: num(nd['textShowSec'], 2),
      topHelpful: num(pick['topHelpful'], 2),
      newest: num(pick['newest'], 1),
      newestMaxAgeHours: num(pick['newestMaxAgeHours'], 48),
      cacheMin: num(fetch['clientCacheMin'], 30),
      helpfulPerDay: num(nh['perUserPerDay'], 10),
      seenMax: 3,
      phrases,
      retentionDays: num(nl['retentionDays'], 14),
    },
    counter: {
      on: master && c['enabled'] === true,
      minIntervalSec: num(cs['minIntervalSec'], 900),
      maxCallsPerDay: num(cs['maxCallsPerUserPerDay'], 4),
      maxAddPerCall: num(cs['maxAddPerCall'], 12),
      minShow: num(cd['minShow'], 50),
      roundDownTo: Math.max(1, num(cd['roundDownTo'], 10)),
      roundFrom: num(cd['roundFrom'], 100),
      cacheSec: num(cd['clientCacheSec'], 600),
      textKey: str(cd['textKey'], 'counter.today'),
      textKeyRounded: str(cd['textKeyRounded'], 'counter.today_plus'),
    },
  };
}

/** 층 키(같은 시드·같은 층 판별): d{day}-g{gen}-{FNV-1a32(rows.join('\n')) 16진 8자} */
export function floorKeyOf(day: number, gen: number, rows: readonly string[]): string {
  let h = 0x811c9dc5;
  const s = rows.join('\n');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `d${day}-g${gen}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export const FLOOR_KEY_RE = /^d\d{1,4}-g\d{1,3}-[0-9a-f]{8}$/;
export const GHOST_ID_RE = /^[a-z2-9]{8}$/;

/** 카운터 표시 문구 결정: 최소 미만이면 null, roundFrom 이상이면 내림 + '넘게' */
export function counterText(c: SocialConfig['counter'], n: number | null): { key: string; n: number } | null {
  if (n === null || !Number.isFinite(n) || n < c.minShow) return null;
  if (n >= c.roundFrom) return { key: c.textKeyRounded, n: Math.floor(n / c.roundDownTo) * c.roundDownTo };
  return { key: c.textKey, n: Math.floor(n) };
}

/** KST 날짜(카운터 날 경계) */
export const kstDay = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 도전 결과(0.1초 단위 비교, 동점 = 받는 사람 성공) */
export type ChallengeOutcome = { kind: 'win'; diffSec: number } | { kind: 'tie' } | { kind: 'lose'; diffSec: number } | { kind: 'lose_caught' };

/** escaped = 퇴근에 성공(적발 아님). [추정] 야근(overtime)도 퇴근은 한 것으로 보고 시간 비교 */
export function compareChallenge(escaped: boolean, mySec: number, ghostDs: number): ChallengeOutcome {
  if (!escaped) return { kind: 'lose_caught' };
  const mine = Math.round(mySec * 10);
  if (mine === ghostDs) return { kind: 'tie' };
  return mine < ghostDs ? { kind: 'win', diffSec: (ghostDs - mine) / 10 } : { kind: 'lose', diffSec: (mine - ghostDs) / 10 };
}

export const challengeSuccess = (o: ChallengeOutcome): boolean => o.kind === 'win' || o.kind === 'tie';
