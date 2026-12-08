import { drizzle, type AnyD1Database, type DrizzleD1Database } from 'drizzle-orm/d1';
import { err, ok, type RepoError, type Result } from '@run-planner/contracts';
import type { z } from 'zod';
import * as schema from './schema';

export type Db = DrizzleD1Database<typeof schema>;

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
