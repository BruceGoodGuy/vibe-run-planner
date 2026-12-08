import type { AnyD1Database } from 'drizzle-orm/d1';
import { createDb } from './client';
import { authChallenges, users } from './schema';

/**
 * CHỈ cho endpoint test-only (`/api/__test__/*`, chạy khi `ENV=test`) và test: xoá mọi người dùng
 * (dữ liệu của họ xoá theo dây chuyền) và mọi challenge, để e2e chạy lại luồng thiết lập lần đầu.
 */
export async function resetAllUsers(d1: AnyD1Database): Promise<void> {
  const db = createDb(d1);
  await db.batch([db.delete(authChallenges), db.delete(users)]);
}
