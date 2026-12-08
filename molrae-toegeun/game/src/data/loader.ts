import type { DataTables, JsonValue } from './types';

/**
 * game/data/*.json을 빌드 시점에 번들에 포함 (eager). 파일이 하나도 없어도 빈 객체로 빌드된다.
 * 상대 경로: src/data/ → ../../data/
 */
const modules = import.meta.glob<JsonValue>('../../data/*.json', { eager: true, import: 'default' });

function toTables(mods: Record<string, JsonValue>): DataTables {
  const out: Record<string, JsonValue> = {};
  for (const [path, value] of Object.entries(mods)) {
    const name = path.split('/').pop()?.replace(/\.json$/, '');
    if (name) out[name] = value;
  }
  return Object.freeze(out);
}

let tables = toTables(modules);

export function getDataTables(): DataTables {
  return tables;
}

/**
 * T-216 원격 설정: 허용 목록으로 걸러 만든 테이블로 바꾼다. 앱 시작 직후(씬·v4() 캐시 전)에 한 번만 부른다 — 판 도중에는 바꾸지 않는다
 */
export function replaceTables(next: Readonly<Record<string, unknown>>): void {
  tables = Object.freeze({ ...next }) as DataTables;
}

/** 테이블 조회. 없으면 undefined — 호출 측에서 기본 동작 처리 */
export function getTable<T = JsonValue>(name: string): T | undefined {
  return tables[name] as T | undefined;
}

export function listTables(): string[] {
  return Object.keys(tables);
}
