import type { AnyD1Database } from 'drizzle-orm/d1';
import { createDb, type RepoDeps } from './client';
import { authLookupRepo, userAuthRepo } from './repositories/auth-repo';
import { userTrainingRepo } from './repositories/training-repo';

/**
 * Điểm vào duy nhất của tầng dữ liệu. Dữ liệu cá nhân chỉ lấy được qua `forUser(userId)`, nên mọi
 * truy vấn đều lọc theo người dùng (chống IDOR khi app có nhiều người). `authLookup` là ngoại lệ có
 * chủ đích cho luồng đăng nhập, khi chưa biết người dùng.
 *
 * Repository của plans, workouts, proposals, insights, checkins, push_subscriptions, shoes viết ở
 * task dùng chúng, khi schema JSON đã chốt (T08, Penn duyệt 2026-12-08).
 */
export function createRepos(d1: AnyD1Database, deps: RepoDeps) {
  const db = createDb(d1);
  return {
    authLookup: authLookupRepo(db, deps),
    forUser(userId: string) {
      return { ...userAuthRepo(db, deps, userId), ...userTrainingRepo(db, deps, userId) };
    },
  };
}

export type Repos = ReturnType<typeof createRepos>;
export type UserRepos = ReturnType<Repos['forUser']>;
