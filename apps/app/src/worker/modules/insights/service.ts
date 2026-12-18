import {
  err,
  InsightsSchema,
  ok,
  RUN_SPORTS,
  TodayOverviewSchema,
  WorkoutComparisonSchema,
  type ActivitySummary,
  type BenchmarkCandidateDto,
  type HealthDailyRecord,
  type Insights,
  type TodayOverviewDto,
  type LocalDate,
  type PlanDetail,
  type PlansList,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import {
  addDays,
  averageWeeklyKm,
  checkBenchmarkValidity,
  healthTrends,
  hrvBand,
  INSIGHT_RULES,
  loadHeatmap,
  loadTrend,
  pickHardWorkout,
  planReview,
  EXTRA_METRIC_RULES,
  READINESS_PROPOSAL_WINDOW,
  READINESS_RULES,
  readiness,
  racePredictions,
  todayOverview,
  vo2maxTrend,
  weekdayIndex,
  type ReviewRun,
  type ReviewWorkout,
} from '@run-planner/domain';

export interface InsightsDeps {
  readonly today: () => LocalDate;
  readonly activities: {
    listBetween(from: LocalDate, to: LocalDate): Promise<Result<ActivitySummary[], RepoError>>;
  };
  readonly healthDaily: {
    listBetween(from: LocalDate, to: LocalDate): Promise<Result<HealthDailyRecord[], RepoError>>;
  };
  /** Mốc hợp lệ và km 12 tuần, cùng nguồn với bộ sinh plan. */
  readonly profile: () => Promise<{
    readonly readiness: {
      readonly advisory: 'CONSULT_DOCTOR' | null;
      readonly benchmark: BenchmarkCandidateDto | null;
    };
    readonly weeklyKm?: readonly number[] | undefined;
  }>;
  readonly plans: {
    list(): Promise<Result<PlansList, unknown>>;
    get(id: string): Promise<Result<PlanDetail, unknown>>;
  };
}

const runSports = new Set<string>(RUN_SPORTS);
const isRun = (activity: ActivitySummary) => runSports.has(activity.sport.toLowerCase());

function matchedRun(activity: ActivitySummary, planId: string): ReviewRun['matched'] {
  const metrics = activity.metrics;
  if (!metrics || metrics.kind !== 'activity_analysis' || !('workoutComparison' in metrics))
    return null;
  // Metrics bản khác (record JSON) cũng có thể có khoá này: parse lại cho chắc.
  const comparison = WorkoutComparisonSchema.safeParse(metrics.workoutComparison);
  if (!comparison.success || comparison.data.status !== 'matched') return null;
  const { workout, results } = comparison.data;
  if (workout.planId !== planId) return null;
  return { workoutId: workout.id, statuses: results.map(({ status }) => status) };
}

/** Tải session-RPE đã tính của buổi chạy (T64); metrics bản khác hoặc chưa có RPE thì `null`. */
function sessionLoad(activity: ActivitySummary): number | null {
  const metrics = activity.metrics;
  if (!metrics || metrics.kind !== 'activity_analysis' || !('sessionRpe' in metrics)) return null;
  // Metrics là JSON đã lưu: kiểm từng trường thay vì tin kiểu.
  const rpe: unknown = metrics.sessionRpe;
  if (typeof rpe !== 'object' || rpe === null || !('status' in rpe) || !('value' in rpe))
    return null;
  const { status, value } = rpe;
  return status === 'ok' && typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function plannedWorkouts(detail: PlanDetail): ReviewWorkout[] {
  const ids = new Map(detail.workouts.map(({ id, date }) => [date, id]));
  return detail.plan.weeks.flatMap(({ workouts }) =>
    workouts.flatMap(({ date, purpose, distanceM }) => {
      const id = ids.get(date);
      return id ? [{ id, date, purpose, distanceM }] : [];
    }),
  );
}

async function activePlan(plans: InsightsDeps['plans']) {
  const list = await plans.list();
  if (!list.ok) return err('internal' as const);
  if (!list.value.active) return ok(null);
  const detail = await plans.get(list.value.active.id);
  return detail.ok ? ok(detail.value) : err('internal' as const);
}

/** Màn "Chỉ số" (T27). Mọi số do domain tính; route chỉ trả dữ liệu đã kiểm bằng Zod. */
export function createInsightsService(deps: InsightsDeps) {
  return {
    async read(): Promise<Result<Insights, 'internal'>> {
      const today = deps.today();
      const windowFrom = addDays(today, -(INSIGHT_RULES.longWindowDays - 1));
      const plan = await activePlan(deps.plans);
      if (!plan.ok) return plan;
      const startDate = plan.value?.startDate;
      const runsFrom = startDate && startDate < windowFrom ? startDate : windowFrom;
      // Sức khoẻ lấy đủ 60 ngày cho dải HRV (spec §5); các xu hướng khác tự lọc theo ngày.
      const healthFrom = addDays(today, -READINESS_RULES.hrvBaselineDays);
      const loadFrom = addDays(today, -(7 * EXTRA_METRIC_RULES.loadWeeks + 6));
      const fromAll = [runsFrom, loadFrom].sort()[0]!;
      const [activities, health, profile] = await Promise.all([
        deps.activities.listBetween(fromAll, today),
        deps.healthDaily.listBetween(healthFrom, today),
        deps.profile(),
      ]);
      if (!activities.ok || !health.ok) return err('internal');
      const runs = activities.value.filter(isRun);

      // `readiness.benchmark` chỉ có khi mốc dùng được (§2.2). PAR-Q+ dương (§1.1) thì không đặt
      // mục tiêu thành tích nên ẩn dự đoán, kể cả khi hồ sơ còn thiếu mục khác.
      const parQ = profile.readiness.advisory === 'CONSULT_DOCTOR';
      const benchmark = parQ ? null : profile.readiness.benchmark;
      const avgWeeklyKm = profile.weeklyKm?.length ? averageWeeklyKm(profile.weeklyKm) : undefined;
      const detail = plan.value;
      const review =
        detail &&
        planReview(
          detail.startDate,
          plannedWorkouts(detail),
          runs.map((run) => ({
            localDate: run.localDate,
            distanceM: run.distanceM,
            matched: matchedRun(run, detail.id),
          })),
          today,
        );
      const parsed = InsightsSchema.safeParse({
        today,
        health: healthTrends(health.value, today),
        vo2max: vo2maxTrend(health.value, today),
        hrvBand: hrvBand(health.value, today),
        loadHeatmap: loadHeatmap(
          runs.map((run) => ({
            localDate: run.localDate,
            sessionLoad: sessionLoad(run),
          })),
          today,
        ),
        load: loadTrend(runs, today),
        predictions: benchmark && {
          benchmark: {
            date: benchmark.date,
            distanceM: benchmark.distanceM,
            timeS: benchmark.timeS,
            hot: checkBenchmarkValidity(benchmark, today).flags.some(({ code }) => code === 'HOT'),
          },
          avgWeeklyKm: avgWeeklyKm ?? null,
          items: racePredictions(benchmark, avgWeeklyKm),
        },
        predictionsHidden: parQ ? 'par_q' : null,
        review: review &&
          detail && { plan: { id: detail.id, name: detail.request.name }, ...review },
      });
      return parsed.success ? ok(parsed.data) : err('internal');
    },

    /**
     * Màn Hôm nay (T25): bài hôm nay, tuần lịch, tín hiệu hồi phục so với 7 ngày trước, và mức sẵn
     * sàng theo spec §5 (T65, cần 60 ngày sức khoẻ cho nền HRV).
     */
    async today(): Promise<Result<TodayOverviewDto, 'internal'>> {
      const today = deps.today();
      const monday = addDays(today, -weekdayIndex(today));
      const healthFrom = addDays(
        today,
        -Math.max(INSIGHT_RULES.shortWindowDays, READINESS_RULES.hrvBaselineDays),
      );
      const plan = await activePlan(deps.plans);
      if (!plan.ok) return plan;
      const [activities, health] = await Promise.all([
        deps.activities.listBetween(monday, today),
        deps.healthDaily.listBetween(healthFrom, today),
      ]);
      if (!activities.ok || !health.ok) return err('internal');
      const detail = plan.value;
      const workouts = detail?.plan.weeks.flatMap((week) => week.workouts) ?? [];
      const overview = todayOverview(
        today,
        detail && { weeks: detail.plan.weeks, workouts },
        activities.value.filter(isRun),
        health.value,
      );
      const workout = overview.workout;
      const ready = readiness(health.value, today);
      const parsed = TodayOverviewSchema.safeParse({
        today,
        plan: detail && { id: detail.id, name: detail.request.name, week: overview.planWeek },
        workout: workout && {
          purpose: workout.purpose,
          title: workout.title ?? null,
          distanceM: workout.distanceM,
          durationS: workout.durationS,
          paced: workouts.some(
            ({ date, segments }) =>
              date === workout.date && segments.some(({ target }) => target.method === 'pace'),
          ),
          hard: workout.hard,
        },
        week: overview.week,
        signals: overview.signals,
        readiness: {
          ...ready,
          canPropose:
            ready.hrv?.status === 'low' &&
            pickHardWorkout(workouts, today, READINESS_PROPOSAL_WINDOW) !== null,
        },
      });
      return parsed.success ? ok(parsed.data) : err('internal');
    },
  };
}
