import {
  WORKOUT_PUSH_MAX_ATTEMPTS,
  WorkoutPushErrorSchema,
  WorkoutSegmentSchema,
  LocalDateSchema,
  type PushedWorkout,
  type WorkoutPushError,
  type WorkoutPushItem,
} from '@run-planner/contracts';
import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { parseJson, runBatch, type Db, type RepoDeps } from '../client';
import { plans, workouts } from '../schema';

const StructureSchema = z.array(WorkoutSegmentSchema).min(1);

/** Nội dung đã gửi. Lúc ghi kết quả phải còn khớp, nếu không bài vừa bị sửa và cần gửi lại. */
type Content = {
  readonly id: string;
  readonly localDate: string;
  title: string;
  structure: string;
};

/**
 * Trạng thái gửi bài tới intervals.icu (T18). `claim*` giữ bài trong một câu lệnh nên hai lượt chạy
 * cùng lúc (sau khi sửa plan và cron) không gửi chung một bài.
 */
export function userWorkoutPushRepo(db: Db, deps: RepoDeps, userId: string) {
  const owned = eq(workouts.userId, userId);
  const planIs = (active: boolean) =>
    inArray(
      workouts.planId,
      db
        .select({ id: plans.id })
        .from(plans)
        .where(
          and(
            eq(plans.userId, userId),
            active ? eq(plans.status, 'active') : ne(plans.status, 'active'),
          ),
        ),
    );
  const isStale = (before: string) =>
    and(
      eq(workouts.pushStatus, 'sending'),
      or(isNull(workouts.pushAt), lt(workouts.pushAt, before)),
    );

  return {
    /** Trạng thái các bài của plan đang áp dụng, từ ngày `from`. */
    async list(from: string): Promise<WorkoutPushItem[]> {
      const rows = await db
        .select({
          workoutId: workouts.id,
          date: workouts.localDate,
          status: workouts.pushStatus,
          error: workouts.pushError,
          at: workouts.pushAt,
        })
        .from(workouts)
        .where(and(owned, planIs(true), gte(workouts.localDate, from)))
        .orderBy(asc(workouts.localDate));
      return rows.map((row) => ({
        ...row,
        date: LocalDateSchema.parse(row.date),
        error: WorkoutPushErrorSchema.nullable().catch('network').parse(row.error),
      }));
    },

    /** Nhận các bài cần gửi: trong cửa sổ, hoặc đã gửi rồi mới dời ra ngoài cửa sổ. */
    async claimUpserts(window: { from: string; to: string; staleBefore: string }) {
      const now = deps.now();
      const stale = isStale(window.staleBefore);
      const [, rows] = await db.batch([
        // Worker dừng giữa lần thử cuối: chốt lỗi để Penn thấy và gửi lại được.
        db
          .update(workouts)
          .set({ pushStatus: 'error', pushError: 'network', pushAt: now })
          .where(and(owned, stale, gte(workouts.pushAttempts, WORKOUT_PUSH_MAX_ATTEMPTS))),
        db
          .update(workouts)
          .set({
            pushStatus: 'sending',
            pushAttempts: sql`${workouts.pushAttempts} + 1`,
            pushAt: now,
          })
          .where(
            and(
              owned,
              planIs(true),
              eq(workouts.status, 'planned'),
              gte(workouts.localDate, window.from),
              or(lte(workouts.localDate, window.to), isNotNull(workouts.externalEventId)),
              lt(workouts.pushAttempts, WORKOUT_PUSH_MAX_ATTEMPTS),
              or(eq(workouts.pushStatus, 'pending'), stale),
            ),
          )
          .returning({
            id: workouts.id,
            localDate: workouts.localDate,
            title: workouts.title,
            structure: workouts.structure,
          }),
      ]);
      return rows.map((content) => {
        const segments = parseJson(StructureSchema, content.structure);
        return { content, segments: segments.ok ? segments.value : null };
      });
    },

    /** Ghi ID sự kiện. Trả `true` khi có bài đã bị sửa trong lúc gửi nên cần gửi lại. */
    async markSent(sent: readonly { content: Content; eventId: string }[]): Promise<boolean> {
      const now = deps.now();
      let changed = false;
      for (const { content, eventId } of sent) {
        const same = sql`${workouts.localDate} = ${content.localDate} and ${workouts.title} = ${content.title} and ${workouts.structure} = ${content.structure}`;
        const [row] = await db
          .update(workouts)
          .set({
            externalEventId: eventId,
            pushStatus: sql`case when ${same} then 'sent' else 'pending' end`,
            pushAttempts: 0,
            pushError: null,
            pushAt: now,
          })
          .where(and(owned, eq(workouts.id, content.id)))
          .returning({ status: workouts.pushStatus });
        changed ||= row?.status === 'pending';
      }
      return changed;
    },

    /** `stop`: lỗi không tự hết, chờ Penn bấm gửi lại. */
    async markFailed(ids: readonly string[], error: WorkoutPushError, stop: boolean) {
      if (!ids.length) return;
      await db
        .update(workouts)
        .set({
          pushStatus: stop
            ? 'error'
            : sql`case when ${workouts.pushAttempts} >= ${WORKOUT_PUSH_MAX_ATTEMPTS} then 'error' else 'pending' end`,
          pushError: error,
          pushAt: deps.now(),
        })
        .where(and(owned, inArray(workouts.id, [...ids]), eq(workouts.pushStatus, 'sending')));
    },

    /**
     * Bài của plan không còn áp dụng mà intervals.icu có thể đang giữ. Bài đã qua ngày thì để
     * nguyên làm lịch sử. Lỗi tạm thời được thử lại ở lượt sau cho tới khi bài qua ngày.
     */
    async findRemovals(window: { from: string; staleBefore: string }): Promise<PushedWorkout[]> {
      return db
        .select({
          uid: workouts.id,
          date: workouts.localDate,
          eventId: workouts.externalEventId,
        })
        .from(workouts)
        .where(
          and(
            owned,
            planIs(false),
            gte(workouts.localDate, window.from),
            or(isNotNull(workouts.externalEventId), sql`${workouts.pushAttempts} > 0`),
            or(ne(workouts.pushStatus, 'sending'), isStale(window.staleBefore)),
            or(isNull(workouts.pushError), ne(workouts.pushError, 'unauthorized')),
          ),
        )
        .orderBy(asc(workouts.localDate))
        .limit(50);
    },

    async markRemoved(ids: readonly string[]) {
      if (!ids.length) return;
      await db
        .update(workouts)
        .set({
          externalEventId: null,
          pushStatus: 'pending',
          pushAttempts: 0,
          pushError: null,
          pushAt: deps.now(),
        })
        .where(and(owned, planIs(false), inArray(workouts.id, [...ids])));
    },

    /** Key bị từ chối: ngừng xoá cho tới khi Penn bấm gửi lại. */
    async blockRemovals(ids: readonly string[]) {
      if (!ids.length) return;
      await db
        .update(workouts)
        .set({ pushError: 'unauthorized', pushAt: deps.now() })
        .where(and(owned, planIs(false), inArray(workouts.id, [...ids])));
    },

    /** Penn bấm gửi lại: mở khoá các bài lỗi. Plan cũ giữ số lần thử vì nó cho biết bài đã gửi. */
    async retry() {
      const blocked = or(eq(workouts.pushStatus, 'error'), eq(workouts.pushError, 'unauthorized'));
      await runBatch(db, [
        db
          .update(workouts)
          .set({ pushStatus: 'pending', pushAttempts: 0, pushError: null })
          .where(and(owned, planIs(true), blocked, ne(workouts.pushStatus, 'sending'))),
        db
          .update(workouts)
          .set({ pushError: null })
          .where(and(owned, planIs(false), blocked, ne(workouts.pushStatus, 'sending'))),
      ]);
    },
  };
}
