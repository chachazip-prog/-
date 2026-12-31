/**
 * 진행 기록 클라우드 저장. 충돌 규칙(단순): 진행 점수(score)가 큰 쪽이 이긴다. 같으면 새로 올린 쪽.
 * 서버는 내용 해석을 하지 않는다(클라이언트가 점수 계산·적용). 본문 크기만 제한.
 */
import { spendWrite } from '../budget';
import { num, type Env } from '../env';
import { HttpError, isInt } from '../http';

export interface SaveRow { score: number; body: string; rev: number; updated_at: number }

export async function getSave(env: Env, userId: string): Promise<{ save: { score: number; body: unknown; rev: number; updatedAt: number } | null }> {
  const r = await env.DB.prepare('SELECT score, body, rev, updated_at FROM saves WHERE user_id = ?1').bind(userId).first<SaveRow>();
  if (!r) return { save: null };
  let body: unknown = null;
  try { body = JSON.parse(r.body) as unknown; } catch { body = null; }
  return { save: { score: r.score, body, rev: r.rev, updatedAt: r.updated_at } };
}

export async function putSave(env: Env, userId: string, input: Record<string, unknown>, nowSec: number): Promise<{ accepted: boolean; rev: number; score: number }> {
  const score = input['score'];
  const body = input['body'];
  if (!isInt(score, 0, 1e15) || !body || typeof body !== 'object') throw new HttpError(400, 'bad_save');
  const text = JSON.stringify(body);
  if (text.length > num(env.MAX_SAVE_BYTES, 16384)) throw new HttpError(413, 'save_too_large');
  const cur = await env.DB.prepare('SELECT score, rev FROM saves WHERE user_id = ?1').bind(userId).first<{ score: number; rev: number }>();
  if (cur && cur.score > score) return { accepted: false, rev: cur.rev, score: cur.score };
  await spendWrite(env, nowSec);
  // 점수가 그 사이 더 커졌으면 덮어쓰지 않음(조건부 upsert)
  const r = await env.DB.prepare(
    `INSERT INTO saves(user_id, score, body, rev, updated_at) VALUES(?1, ?2, ?3, 1, ?4)
     ON CONFLICT(user_id) DO UPDATE SET score = excluded.score, body = excluded.body, rev = saves.rev + 1, updated_at = excluded.updated_at
     WHERE saves.score <= excluded.score`,
  ).bind(userId, score, text, nowSec).run();
  const after = await env.DB.prepare('SELECT score, rev FROM saves WHERE user_id = ?1').bind(userId).first<{ score: number; rev: number }>();
  return { accepted: r.meta.changes > 0, rev: after?.rev ?? 1, score: after?.score ?? score };
}
