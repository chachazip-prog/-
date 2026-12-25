/** 테스트용 D1(node:sqlite 위에 같은 모양)·KV. 실제 SQL을 그대로 돌린다 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Result, KVNamespace } from '../src/env';

class Stmt implements D1PreparedStatement {
  private args: unknown[] = [];
  constructor(private readonly db: DatabaseSync, private readonly sql: string) {}
  bind(...values: unknown[]): D1PreparedStatement { const s = new Stmt(this.db, this.sql); s.args = values; return s; }
  private p() { return this.db.prepare(this.sql); }
  private a() { return this.args as (string | number | null)[]; }
  async first<T>(): Promise<T | null> { return (this.p().get(...this.a()) as T | undefined) ?? null; }
  async all<T>(): Promise<D1Result<T>> { return { results: this.p().all(...this.a()) as T[], meta: { changes: 0 } }; }
  async run(): Promise<D1Result> { const r = this.p().run(...this.a()); return { results: [], meta: { changes: Number(r.changes) } }; }
}

export function fakeD1(schemaPath: string): D1Database {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(schemaPath, 'utf8'));
  return {
    prepare: (sql) => new Stmt(db, sql),
    async batch(stmts) { const out: D1Result[] = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
}

export function fakeKV(init: Record<string, string> = {}): KVNamespace {
  const m = new Map(Object.entries(init));
  return { async get(k) { return m.get(k) ?? null; }, async put(k, v) { m.set(k, v); } };
}
