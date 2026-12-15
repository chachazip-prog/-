/**
 * 사운드 큐 키 → 파일 키 매핑(S-D-002). 게임 코드는 큐 키만 쓴다.
 * 현재 파일은 몰래퇴근 효과음 임시 재사용. 예고음(warn*)은 B안 전용으로 교체 예정 → 이 표의 오른쪽만 바꾸면 된다.
 */
export const CUES = {
  bossSteps: 'sfx_footsteps_1',     // 예고: 상사 발소리 루프(좌우 패닝·거리 볼륨)
  bossCough: 'sfx_cough',           // 예고: 도착 직전 헛기침
  watchWarn: 'sfx_heartbeat',       // 예고: 질주 중 동료가 고개 돌리려 함
  turn: 'sfx_look_swish',
  caught: 'sfx_caught',             // 들킴(S-D-002: 큰 소리만, 흔들림·번쩍임 없음)
  spotted: 'sfx_gasp',
  safe: 'sfx_safe',
  tap: 'sfx_tap',
  escaped: 'sfx_clockout_fanfare',
  elevator: 'sfx_elevator_ding',
  fail: 'sfx_hey',
} as const;
export type CueKey = keyof typeof CUES;

/** 예고음 큐(교체 대상 목록) */
export const WARN_CUES: readonly CueKey[] = ['bossSteps', 'bossCough', 'watchWarn'];

/** 번들된 효과음 파일 URL(assets/audio/sfx/*.mp3) */
const files = import.meta.glob('../../assets/audio/sfx/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const SFX_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(files).map(([p, url]) => [p.slice(p.lastIndexOf('/') + 1, -4), url]),
);
