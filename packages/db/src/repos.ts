import type { AnyD1Database } from 'drizzle-orm/d1';
import { createDb, type RepoDeps } from './client';
import { authLookupRepo, userAuthRepo } from './repositories/auth-repo';
import { userCheckinRepo, userProposalRepo, userShoeRepo } from './repositories/checkin-repo';
import { userInsightRepo } from './repositories/insight-repo';
import { userPlanRepo } from './repositories/plan-repo';
import { userPushSubscriptionRepo } from './repositories/push-subscription-repo';
import { userTrainingRepo } from './repositories/training-repo';
import { userWorkoutPushRepo } from './repositories/workout-push-repo';
import { userWorkoutComparisonRepo } from './repositories/workout-comparison-repo';

/**
 * Điểm vào duy nhất của tầng dữ liệu. Dữ liệu cá nhân chỉ lấy được qua `forUser(userId)`, nên mọi
 * truy vấn đều lọc theo người dùng (chống IDOR khi app có nhiều người). `authLookup` là ngoại lệ có
 * chủ đích cho luồng đăng nhập, khi chưa biết người dùng.
 *
 * Repository của từng bảng viết ở task dùng chúng, khi schema JSON đã chốt (T08, Penn duyệt
 * 2026-12-08).
 */
export function createRepos(d1: AnyD1Database, deps: RepoDeps) {
  const db = createDb(d1);
  return {
    authLookup: authLookupRepo(db, deps),
    forUser(userId: string) {
      const auth = userAuthRepo(db, deps, userId);
      const training = userTrainingRepo(db, deps, userId);
      // Hai repo gộp phẳng: trùng khoá sẽ ghi đè lặng lẽ, nên chặn ngay lúc biên dịch.
      const noOverlap: Extract<keyof typeof auth, keyof typeof training> extends never
        ? true
        : never = true;
      void noOverlap;
      return {
        ...auth,
        ...training,
        plans: userPlanRepo(db, deps, userId),
        checkins: userCheckinRepo(db, deps, userId),
        shoes: userShoeRepo(db, deps, userId),
        proposals: userProposalRepo(db, deps, userId),
        workoutComparison: userWorkoutComparisonRepo(db, userId),
        workoutPush: userWorkoutPushRepo(db, deps, userId),
        insights: userInsightRepo(db, deps, userId),
        pushSubscriptions: userPushSubscriptionRepo(db, deps, userId),
      };
    },
  };
}

export type Repos = ReturnType<typeof createRepos>;
export type UserRepos = ReturnType<Repos['forUser']>;
