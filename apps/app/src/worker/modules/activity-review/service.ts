import {
  ActivityMetricsV1Schema,
  err,
  ok,
  type ActivityRecord,
  type ActivityReview,
  type HealthDailyRecord,
  type IsoTimestamp,
  type LocalDate,
  type RepoError,
  type Result,
} from '@run-planner/contracts';

export interface ActivityReviewDeps {
  readonly now: () => IsoTimestamp;
  readonly activities: {
    get(id: string): Promise<Result<ActivityRecord, RepoError>>;
    latestRpe(id: string, asOf: IsoTimestamp): Promise<Result<number | undefined, RepoError>>;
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
      const [rpe, health] = await Promise.all([
        deps.activities.latestRpe(id, deps.now()),
        deps.healthDaily.listBetween(a.localDate, a.localDate),
      ]);
      if (!rpe.ok || !health.ok) return err('internal');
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
      });
    },
  };
}
