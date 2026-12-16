/**
 * T-331(D-228) 부팅 멈춤 안내: SDK는 불러왔지만 Storage 첫 호출이 응답하지 않으면(검은 화면 방지) BOOT_STALL_SEC 뒤
 * 라이트 모드 DOM 안내 + [다시 시도](페이지 새로고침)를 띄운다. 저장소는 바꾸지 않는다(진행 분리 방지).
 * 늦게라도 응답이 오면 안내를 지우고 부팅을 그대로 이어 간다.
 * Phaser가 아직 없을 때라 DOM으로 그린다(글꼴은 시스템 글꼴).
 */
import { getStrings } from '../content';
import { color } from '../render/palette';

/** 멈춤으로 볼 시간(초, D-228 '약 8초') */
export const BOOT_STALL_SEC = 8;

// [임시] 문구 키가 없을 때 대체 문구(기획에 boot.stall·boot.retry 키 요청)
const FALLBACK: Readonly<Record<string, string>> = {
  'boot.stall': '연결 중이에요… 잠시 후 다시 시도해 주세요',
  'boot.retry': '다시 시도',
};

function text(key: string): string {
  try { const s = getStrings(); if (s.has(key)) return s.t(key); } catch { /* 데이터 문제면 대체 문구 */ }
  return FALLBACK[key] ?? key;
}

const hex = (role: string, d: string): string => { try { return `#${color(role).toString(16).padStart(6, '0')}`; } catch { return d; } };

let el: HTMLDivElement | null = null;

export function showBootStall(): void {
  if (el || typeof document === 'undefined') return;
  el = document.createElement('div');
  el.setAttribute('role', 'alert');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px',
    background: hex('white', '#ffffff'), color: hex('outline', '#1b1b22'), font: '16px/1.5 system-ui, -apple-system, sans-serif',
    padding: '24px', textAlign: 'center', zIndex: '10', touchAction: 'manipulation',
  } satisfies Partial<CSSStyleDeclaration>);
  const msg = document.createElement('p');
  msg.style.margin = '0';
  msg.textContent = text('boot.stall');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text('boot.retry');
  Object.assign(btn.style, {
    font: 'inherit', padding: '10px 24px', borderRadius: '8px', border: `2px solid ${hex('outline', '#1b1b22')}`,
    background: hex('white', '#ffffff'), color: hex('outline', '#1b1b22'),
  } satisfies Partial<CSSStyleDeclaration>);
  btn.addEventListener('click', () => { location.reload(); });
  el.append(msg, btn);
  document.body.appendChild(el);
}

export function hideBootStall(): void {
  el?.remove();
  el = null;
}

/** Storage 첫 응답을 기다린다(실패도 응답으로 봄). BOOT_STALL_SEC 안에 안 오면 안내를 띄우고, 오면 지운다 */
export async function awaitFirstStorage(first: Promise<unknown>): Promise<void> {
  const timer = setTimeout(showBootStall, BOOT_STALL_SEC * 1000);
  try { await first; } catch { /* 실패 = 응답 있음(각 호출부가 이미 대체 처리) */ }
  clearTimeout(timer);
  hideBootStall();
}
