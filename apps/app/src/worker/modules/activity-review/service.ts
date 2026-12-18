import {
  ACTIVITY_HISTORY_PAGE,
  ActivityMetricsV1Schema,
  err,
  ok,
  type ActivityHistory,
  type ActivityRecord,
  type ActivityRoute,
  type ActivitySummary,
  type ActivityReview,
  type HealthDailyRecord,
  type IsoTimestamp,
  type LocalDate,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import { thinRoute } from '@run-planner/domain';

export interface ActivityReviewDeps {
  readonly now: () => IsoTimestamp;
  readonly activities: {
    get(id: string): Promise<Result<ActivityRecord, RepoError>>;
    latestRpe(id: string, asOf: IsoTimestamp): Promise<Result<number | undefined, RepoError>>;
    getRoute(id: string): Promise<Result<ActivityRoute | null, RepoError>>;
    deleteRoute(id: string): Promise<Result<void, RepoError>>;
    listRecent(
      before: string | undefined,
      limit: number,
    ): Promise<
      Result<(ActivitySummary & { route: ActivityRoute | null; rpe: number | null })[], RepoError>
    >;
  };
  readonly healthDaily: {
    listBetween(from: LocalDate, to: LocalDate): Promise<Result<HealthDailyRecord[], RepoError>>;
  };
}

/** Dữ liệu màn Đánh giá sau buổi chạy (T24): buổi chạy, RPE mới nhất, snapshot phân tích, sức khoẻ. */
export function createActivityReviewService(deps: ActivityReviewDeps) {
  return {
    async read(id: string): Promise<Result<ActivityReview, 'not_found' | 'internal'>> {
      const activity = await deps.activities.get(id);
      if (!activity.ok) return err(activity.error === 'not_found' ? 'not_found' : 'internal');
      const a = activity.value;
      const [rpe, health, route] = await Promise.all([
        deps.activities.latestRpe(id, deps.now()),
        deps.healthDaily.listBetween(a.localDate, a.localDate),
        deps.activities.getRoute(id),
      ]);
      if (!rpe.ok || !health.ok || !route.ok) return err('internal');
      // Snapshot bản khác (hoặc hỏng) thì coi như chưa phân tích, không trả dữ liệu lạ.
      const metrics = ActivityMetricsV1Schema.safeParse(a.metrics);
      const day = health.value[0];
      return ok({
        activity: {
          id: a.id,
          name: a.name,
          localDate: a.localDate,
          startAt: a.startAt,
          sport: a.sport,
          source: a.source,
          distanceM: a.distanceM,
          durationS: a.durationS,
          elevationGainM: a.elevationGainM,
          avgHr: a.avgHr,
          maxHr: a.maxHr,
        },
        rpe: rpe.value ?? null,
        metrics: metrics.success ? metrics.data : null,
        health: day
          ? { sleepDurationS: day.sleepDurationS, hrvMs: day.hrvMs, restingHr: day.restingHr }
          : null,
        route: route.value,
      });
    },

    /** Lịch sử chạy (T67): một trang, mới nhất trước. */
    async history(before: string | undefined): Promise<Result<ActivityHistory, 'internal'>> {
      const rows = await deps.activities.listRecent(before, ACTIVITY_HISTORY_PAGE + 1);
      if (!rows.ok) return err('internal');
      const page = rows.value.slice(0, ACTIVITY_HISTORY_PAGE);
      return ok({
        items: page.map(
          ({ id, name, localDate, startAt, distanceM, durationS, avgHr, maxHr, rpe, route }) => ({
            id,
            name,
            localDate,
            startAt,
            distanceM,
            durationS,
            avgHr,
            maxHr,
            rpe,
            // Hình thu nhỏ chỉ cần ít điểm: không trả thừa toạ độ cho danh sách (T67).
            route: route ? thinRoute(route) : null,
          }),
        ),
        nextBefore:
          rows.value.length > ACTIVITY_HISTORY_PAGE ? (page.at(-1)?.startAt ?? null) : null,
      });
    },

    async deleteRoute(id: string): Promise<Result<void, 'not_found' | 'internal'>> {
      const result = await deps.activities.deleteRoute(id);
      if (result.ok) return ok(undefined);
      return err(result.error === 'not_found' ? 'not_found' : 'internal');
    },
  };
}
