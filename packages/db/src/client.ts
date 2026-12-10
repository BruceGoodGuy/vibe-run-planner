import { getTableColumns, is, SQL, type Table } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { drizzle, type AnyD1Database, type DrizzleD1Database } from 'drizzle-orm/d1';
import { SQLiteAsyncDialect } from 'drizzle-orm/sqlite-core';
import { err, ok, type RepoError, type Result } from '@run-planner/contracts';
import type { z } from 'zod';
import * as schema from './schema';

/** Drizzle trên D1; `$client` là D1 gốc, chỉ `rawBatch` dùng tới. */
export type Db = DrizzleD1Database<typeof schema> & { $client: AnyD1Database };

export function createDb(d1: AnyD1Database): Db {
  return drizzle(d1, { schema });
}

/** Thời gian và id truyền vào (test đóng băng được, repo không tự gọi Date.now/crypto). */
export interface RepoDeps {
  /** ISO-8601 UTC, ví dụ `new Date().toISOString()`. */
  readonly now: () => string;
  /** UUID ngẫu nhiên, ví dụ `crypto.randomUUID()`. */
  readonly newId: () => string;
}

/**
 * Đọc cột JSON qua Zod. JSON hỏng hoặc sai schema thành `corrupt_row` thay vì throw, để một dòng
 * hỏng không làm sập cả request.
 */
export function parseJson<T>(schema: z.ZodType<T>, text: string): Result<T, RepoError> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return err('corrupt_row');
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? ok(parsed.data) : err('corrupt_row');
}

/** Lỗi ràng buộc UNIQUE/PRIMARY KEY của SQLite (D1 báo qua message). */
export function isUniqueViolation(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const text = `${e.message} ${e.cause instanceof Error ? e.cause.message : ''}`;
  return /UNIQUE constraint failed|PRIMARY KEY/i.test(text);
}

/** Lỗi khoá ngoại của SQLite: tham chiếu tới dòng không tồn tại hoặc thuộc người khác. */
export function isForeignKeyViolation(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const text = `${e.message} ${e.cause instanceof Error ? e.cause.message : ''}`;
  return /FOREIGN KEY constraint failed/i.test(text);
}

/**
 * D1 giới hạn 100 tham số bind mỗi câu lệnh (Cloudflare D1 limits). Miniflare không áp giới hạn này,
 * nên test local không bắt được: mọi insert nhiều dòng phải chia nhóm qua `chunkRows`.
 */
export const D1_MAX_BOUND_PARAMS = 100;

/** Chia dòng thành nhóm sao cho mỗi câu INSERT không vượt `D1_MAX_BOUND_PARAMS`. */
export function chunkRows<R>(table: Table, rows: readonly R[]): R[][] {
  const perRow = Object.keys(getTableColumns(table)).length;
  const size = Math.max(1, Math.floor(D1_MAX_BOUND_PARAMS / perRow));
  const out: R[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** `db.batch` cần tuple không rỗng; gọi khi đã chắc có ít nhất một câu. */
export function runBatch(db: Db, stmts: readonly BatchItem<'sqlite'>[]): Promise<unknown> {
  const [first, ...rest] = stmts;
  if (!first) return Promise.resolve([]);
  return db.batch([first, ...rest]);
}

/** Câu lệnh cho `rawBatch`: SQL viết tay (`sql\`…\``) hoặc query builder của Drizzle. */
export type RawStatement = SQL | { toSQL(): { sql: string; params: unknown[] } };

export interface RawResult {
  readonly rows: Record<string, unknown>[];
  readonly changes: number;
}

interface D1Like {
  prepare(query: string): { bind(...values: unknown[]): unknown };
  batch(statements: unknown[]): Promise<{ results?: unknown[]; meta?: { changes?: number } }[]>;
}

const dialect = new SQLiteAsyncDialect();

/**
 * Batch D1 (một transaction) trộn được SQL viết tay có `RETURNING` hay `INSERT … SELECT … WHERE`:
 * `db.batch` của Drizzle không chạy được `db.run(sql)` trên D1. Tham số vẫn bind, không nối chuỗi.
 */
export async function rawBatch(db: Db, stmts: readonly RawStatement[]): Promise<RawResult[]> {
  const client = db.$client as unknown as D1Like;
  const prepared = stmts.map((s) => {
    const q = is(s, SQL) ? dialect.sqlToQuery(s) : s.toSQL();
    return client.prepare(q.sql).bind(...q.params);
  });
  const results = await client.batch(prepared);
  return results.map((r) => ({
    rows: (r.results ?? []) as Record<string, unknown>[],
    changes: r.meta?.changes ?? 0,
  }));
}
