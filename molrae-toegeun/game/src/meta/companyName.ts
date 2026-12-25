/**
 * T-175 회사 이름(REQ-020, D-136) 정규화·검사 — 순수 함수.
 * 허용: 영문·숫자·공백(가운데, 연속 공백은 1칸) + 한글 완성형 중 'KS X 1001 2,350자' 이면서 화면 글꼴에 글리프가 있는 글자.
 * 글리프 판정은 호출 측이 넘긴다(씬: 로드된 비트맵 글꼴 10px·12px 둘 다에 있는 글자). 판정 함수가 없으면 KS X 1001 표만 본다.
 * 회사 이름은 기기 Storage에만 둔다 — 랭킹·공유·초대 링크·분석 로그로 내보내지 않는다(D-136).
 */

export type CompanyNameError = 'empty' | 'too_long' | 'invalid_char';

export interface CompanyNameCheck {
  /** 정규화한 이름(앞뒤 공백 제거·연속 공백 1칸) */
  readonly name: string;
  /** 코드 포인트 길이 */
  readonly length: number;
  readonly ok: boolean;
  readonly error?: CompanyNameError;
  /** 쓸 수 없는 글자(중복 제거) */
  readonly badChars: readonly string[];
}

export function normalizeCompanyName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

let ksx: Set<string> | null | undefined;
/** KS X 1001 완성형 한글 2,350자(EUC-KR 0xB0A1~0xC8FE). 디코더가 없는 환경이면 null */
export function ksx1001Hangul(): Set<string> | null {
  if (ksx !== undefined) return ksx;
  try {
    const dec = new TextDecoder('euc-kr', { fatal: false });
    const set = new Set<string>();
    const buf = new Uint8Array(2);
    for (let hi = 0xb0; hi <= 0xc8; hi++) for (let lo = 0xa1; lo <= 0xfe; lo++) {
      buf[0] = hi; buf[1] = lo;
      const c = dec.decode(buf);
      if (c.length === 1 && c >= '가' && c <= '힣') set.add(c);
    }
    ksx = set.size >= 2000 ? set : null;
  } catch { ksx = null; }
  return ksx;
}

export function isAllowedChar(c: string, hasGlyph?: (c: string) => boolean): boolean {
  if (/^[A-Za-z0-9 ]$/.test(c)) return true;
  if (c < '가' || c > '힣' || c.length !== 1) return false;
  const k = ksx1001Hangul();
  if (k && !k.has(c)) return false;
  return hasGlyph ? hasGlyph(c) : true;
}

export function checkCompanyName(raw: string, rules: { minLen: number; maxLen: number }, hasGlyph?: (c: string) => boolean): CompanyNameCheck {
  const name = normalizeCompanyName(raw);
  const chars = Array.from(name);
  const bad = [...new Set(chars.filter((c) => !isAllowedChar(c, hasGlyph)))];
  const base = { name, length: chars.length, badChars: bad };
  if (bad.length > 0) return { ...base, ok: false, error: 'invalid_char' };
  if (chars.length < rules.minLen) return { ...base, ok: false, error: 'empty' };
  if (chars.length > rules.maxLen) return { ...base, ok: false, error: 'too_long' };
  return { ...base, ok: true };
}
