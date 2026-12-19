import type { PushSubscriptionInput } from '@run-planner/contracts';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { Db, RepoDeps } from '../client';
import { plans, proposals, pushSubscriptions, workouts } from '../schema';

export interface NotificationWorkout {
  readonly title: string;
  /** JSON cấu trúc bài; nơi gọi tự kiểm bằng Zod. */
  readonly structure: string;
  readonly distanceM: number | null;
  readonly durationS: number | null;
}

export interface StoredPushSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** Hết số lần gửi lỗi liên tiếp này thì bỏ đăng ký: máy đã gỡ app hoặc dịch vụ push hỏng lâu. */
const MAX_FAILURES = 5;

/** Đăng ký Web Push của một người dùng (T30). Mọi truy vấn lọc theo `userId`. */
export function userPushSubscriptionRepo(db: Db, deps: RepoDeps, userId: string) {
  const owned = eq(pushSubscriptions.userId, userId);
  const mine = (endpoint: string) => and(owned, eq(pushSubscriptions.endpoint, endpoint));
  return {
    /**
     * Lưu hoặc làm mới đăng ký. Endpoint đã thuộc người khác thì không ghi đè và trả `false`:
     * không ai chiếm được thông báo của máy người khác bằng cách gửi lại endpoint đó.
     */
    async save({ endpoint, keys }: PushSubscriptionInput): Promise<boolean> {
      const rows = await db
        .insert(pushSubscriptions)
        .values({
          id: deps.newId(),
          userId,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          createdAt: deps.now(),
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: { p256dh: keys.p256dh, auth: keys.auth, failureCount: 0 },
          setWhere: owned,
        })
        .returning({ id: pushSubscriptions.id });
      return rows.length > 0;
    },
    async remove(endpoint: string): Promise<void> {
      await db.delete(pushSubscriptions).where(mine(endpoint));
    },
    list(): Promise<StoredPushSubscription[]> {
      return db
        .select({
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
        })
        .from(pushSubscriptions)
        .where(owned);
    },
    /** Bài chưa chạy của plan đang áp dụng trong ngày `date`, theo thứ tự trong ngày. */
    workoutsOn(date: string): Promise<NotificationWorkout[]> {
      return db
        .select({
          title: workouts.title,
          structure: workouts.structure,
          distanceM: workouts.plannedDistanceM,
          durationS: workouts.plannedDurationS,
        })
        .from(workouts)
        .innerJoin(plans, eq(plans.id, workouts.planId))
        .where(
          and(
            eq(workouts.userId, userId),
            eq(plans.userId, userId),
            eq(plans.status, 'active'),
            eq(workouts.localDate, date),
            eq(workouts.status, 'planned'),
          ),
        )
        .orderBy(asc(workouts.seq));
    },
    /** Số đề xuất chờ duyệt, dùng cho badge. */
    async pendingProposals(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(proposals)
        .where(and(eq(proposals.userId, userId), eq(proposals.status, 'pending')));
      return row?.n ?? 0;
    },
    async markSent(endpoint: string): Promise<void> {
      await db
        .update(pushSubscriptions)
        .set({ lastSuccessAt: deps.now(), failureCount: 0 })
        .where(mine(endpoint));
    },
    /** Ghi một lần lỗi; đủ `MAX_FAILURES` lần liên tiếp thì xoá đăng ký. */
    async markFailed(endpoint: string): Promise<void> {
      await db
        .update(pushSubscriptions)
        .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
        .where(mine(endpoint));
      await db
        .delete(pushSubscriptions)
        .where(and(mine(endpoint), sql`${pushSubscriptions.failureCount} >= ${MAX_FAILURES}`));
    },
  };
}
