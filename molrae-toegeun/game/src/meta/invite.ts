/**
 * T-175 동료 초대(REQ-025, D-143) — 순수 함수.
 * 링크에는 숫자 코드만: '{version}.{look}.{nick}' (외형 번호·프리셋 별명 번호). 자유 텍스트·토스 식별키·닉네임·회사 이름 없음.
 * 받은 쪽은 화이트리스트로 검사해 하나라도 어긋나면 링크 전체를 조용히 무시한다. 보내는 쪽 보상 없음.
 */
import type { HelperConfig } from './config';

export interface HelperCode { readonly look: number; readonly nick: number }

export interface HelpersStore {
  v: 1;
  /** 받은 동료(오래된 순). 최대 receivedMax, 넘치면 가장 오래된 동료를 뺀다 */
  received: HelperCode[];
  /** 내가 보낸 코드(최근 ownCodesKeep개) — 내 링크를 내가 열면 무시 */
  own: HelperCode[];
}

export function freshHelpers(): HelpersStore { return { v: 1, received: [], own: [] }; }

const isCode = (v: unknown): v is HelperCode => !!v && typeof v === 'object'
  && Number.isInteger((v as HelperCode).look) && Number.isInteger((v as HelperCode).nick);

export function normalizeHelpers(raw: unknown): HelpersStore {
  if (!raw || typeof raw !== 'object') return freshHelpers();
  const r = raw as Record<string, unknown>;
  return {
    v: 1,
    received: Array.isArray(r['received']) ? r['received'].filter(isCode).map((c) => ({ look: c.look, nick: c.nick })) : [],
    own: Array.isArray(r['own']) ? r['own'].filter(isCode).map((c) => ({ look: c.look, nick: c.nick })) : [],
  };
}

export function encodeInvite(cfg: HelperConfig, c: HelperCode): string {
  return `${cfg.invite.version}.${c.look}.${c.nick}`;
}

/** 페이로드 검사(정수 3개, 버전 일치, 범위 안). 어긋나면 null */
export function decodeInvite(cfg: HelperConfig, payload: string | null | undefined): HelperCode | null {
  if (!payload || payload.length > 16) return null;
  const parts = payload.split('.');
  if (parts.length !== 3 || !parts.every((p) => /^\d{1,3}$/.test(p))) return null;
  const [v, look, nick] = parts.map(Number) as [number, number, number];
  if (v !== cfg.invite.version) return null;
  if (!cfg.looks.some((l) => l.id === look)) return null;
  if (nick < 1 || nick > cfg.nicknameKeys.length) return null;
  return { look, nick };
}

/** URL(또는 스킴 URI)에서 초대 페이로드 읽기. 쿼리 파라미터 이름은 데이터(invite.queryParam) */
export function invitePayloadFromUrl(cfg: HelperConfig, url: string | null | undefined): string | null {
  if (!url) return null;
  const q = url.indexOf('?');
  if (q < 0) return null;
  try {
    return new URLSearchParams(url.slice(q + 1).split('#')[0]).get(cfg.invite.queryParam);
  } catch { return null; }
}

export type AcceptResult = 'added' | 'duplicate' | 'own' | 'invalid';

/** 받은 동료 저장(중복은 무시, 내 링크면 무시, 꽉 차면 가장 오래된 동료 제거) */
export function acceptInvite(store: HelpersStore, cfg: HelperConfig, code: HelperCode | null): { store: HelpersStore; result: AcceptResult; dropped: boolean } {
  if (!code) return { store, result: 'invalid', dropped: false };
  const same = (a: HelperCode) => a.look === code.look && a.nick === code.nick;
  if (cfg.invite.ignoreOwnLink && store.own.some(same)) return { store, result: 'own', dropped: false };
  if (store.received.some(same)) return { store, result: 'duplicate', dropped: false };
  const list = [...store.received, code];
  const dropped = list.length > cfg.invite.receivedMax;
  return { store: { ...store, received: list.slice(-cfg.invite.receivedMax) }, result: 'added', dropped };
}

export function rememberOwn(store: HelpersStore, cfg: HelperConfig, code: HelperCode): HelpersStore {
  const own = [...store.own.filter((c) => !(c.look === code.look && c.nick === code.nick)), code].slice(-cfg.invite.ownCodesKeep);
  return { ...store, own };
}

export function helperNickKey(cfg: HelperConfig, c: HelperCode): string {
  return cfg.nicknameKeys[c.nick - 1] ?? cfg.nicknameKeys[0] ?? 'helper.name';
}
