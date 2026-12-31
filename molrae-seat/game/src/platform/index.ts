/**
 * 플랫폼 어댑터(시제품: 목 전용). 앱인토스 SDK(@apps-in-toss/web-framework 3.x) 연동은 몰래퇴근 platform/toss.ts를
 * 복사해 붙일 자리. 지금은 서버 없이 로컬 저장만(S-D-002).
 */
export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const memory = new Map<string, string>();
const mockStorage: StorageAdapter = {
  async getItem(k) { try { return window.localStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  async setItem(k, v) { try { window.localStorage.setItem(k, v); } catch { memory.set(k, v); } },
};

export const platform = { name: 'mock' as const, storage: mockStorage };
