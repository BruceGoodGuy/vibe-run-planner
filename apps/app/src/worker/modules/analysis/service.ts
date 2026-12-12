import {
  ActivityAnalysisContextSchema,
  ActivityAnalysisInputSchema,
  ActivityMetricsV1Schema,
  err,
  LapDetailSchema,
  ok,
  type ActivityAnalysisContext,
  type ActivityMetricsV1,
  type ProfileFacts,
  type RepoError,
  type Result,
  type WorkoutComparisonWrite,
} from '@run-planner/contracts';
import { addDays, analyzeActivity, paceHistoryFrom, selectHrReference } from '@run-planner/domain';
import type { AnalysisDeps } from './ports';
import { assessWorkout } from './workout-comparison';
import { calendarNow } from '../profile';

export type AnalysisError =
  RepoError | 'invalid_input' | 'invalid_metrics' | 'metrics_too_large' | 'comparison_changed';

/** FIT đến từ caller nội bộ. T20 không mở file, lấy thời tiết hay tự suy loại buổi. */
export function createAnalysisService({
  activities,
  planProfile,
  workoutComparison,
}: AnalysisDeps) {
  async function prepare(
    activityId: string,
    context: ActivityAnalysisContext,
  ): Promise<Result<{ metrics: ActivityMetricsV1; write: WorkoutComparisonWrite }, AnalysisError>> {
    const config = ActivityAnalysisContextSchema.safeParse(context);
    if (!activityId || !config.success) return err('invalid_input');
    const { asOf, ...analysis } = config.data;
    const { now, today } = calendarNow({ nowMs: () => Date.parse(asOf) });

    const activity = await activities.get(activityId);
    if (!activity.ok) return activity;
    const current = ActivityAnalysisInputSchema.shape.activity.safeParse(activity.value);
    if (!current.success) return err('corrupt_row');
    const { localDate } = current.data;
    const stored = ActivityMetricsV1Schema.safeParse(activity.value.metrics);
    const previous = stored.success ? stored.data : undefined;
    const typeEvidence = analysis.workoutType ?? previous?.workoutComparison?.typeEvidence;
    const testComparison =
      typeEvidence?.type === 'benchmark_test' || Boolean(activity.value.matchedWorkoutId);
    const needHrReference = Boolean(
      analysis.fit || previous?.hrTime.inputs.observedS || testComparison,
    );
    const effort = analysis.effort ?? previous?.drift.inputs.effort ?? undefined;
    const temperature = analysis.temperature ?? previous?.heat.inputs.temperature ?? undefined;

    // 366 ngày phủ cả năm nhuận, selector của profile xét hạn đúng theo ngày lịch của buổi.
    const hrFrom = addDays(localDate, localDate >= '0001-01-01' ? -366 : 0);
    const noTraining: Pick<ProfileFacts, 'effortConfirmations' | 'hrMaxMeasurements'> = {};
    const [rpe, history, profile, training, candidates] = await Promise.all([
      activities.latestRpe(activityId, now),
      analysis.targetPaceSPerKm === undefined
        ? ok([])
        : activities.listPaceSegments(paceHistoryFrom(localDate), localDate),
      needHrReference ? planProfile.readItems() : {},
      needHrReference ? planProfile.readTraining(hrFrom, localDate, localDate, now) : noTraining,
      typeEvidence || activity.value.matchedWorkoutId
        ? workoutComparison.candidates(activity.value)
        : ok([]),
    ]);
    if (!rpe.ok) return rpe;
    if (!history.ok) return history;
    if (!candidates.ok && candidates.error !== 'corrupt_row') return candidates;
    const { heartRate } = selectHrReference({ ...profile, ...training }, localDate);
    const storedLaps = activity.value.laps.flatMap((lap) => {
      const parsed = LapDetailSchema.safeParse({
        index: lap.lapIndex,
        kind: 'other',
        distanceM: lap.distanceM,
        durationS: lap.durationS,
        paceSPerKm:
          lap.distanceM > 0 && lap.durationS > 0 ? (1000 * lap.durationS) / lap.distanceM : null,
        avgHr: lap.avgHr,
        maxHr: lap.maxHr,
        avgCadenceSpm: lap.avgCadence,
      });
      return parsed.success ? [parsed.data] : [];
    });
    const metrics = analyzeActivity({
      ...analysis,
      effort,
      temperature,
      activity: current.data,
      rpe: rpe.value,
      heartRate,
      history: history.value,
      storedKmSplits: previous?.kmSplits,
      storedLaps,
    });
    // Một lượt chỉ có summary vẫn dùng số đã đo nếu dữ liệu thô cần để tính lại không có.
    if (
      previous?.segments.status === 'ok' &&
      previous.segments.source.includes('fit') &&
      metrics.kmSplits === previous.kmSplits &&
      !analysis.fit?.laps.length
    ) {
      metrics.segments = previous.segments;
    }
    if (previous && metrics.hrTime.inputs.observedS === 0) {
      const clock = metrics.sessionRpe.inputs;
      const compatibleDuration = (past: Pick<typeof clock, 'durationKind' | 'durationS'>) =>
        past.durationS === clock.durationS ||
        (past.durationKind === 'fit_timer' && clock.durationKind === 'activity_duration');
      const currentReference = metrics.hrTime.inputs.reference;
      const storedReference = previous.hrTime.inputs.reference;
      if (
        previous.hrTime.status === 'ok' &&
        compatibleDuration(previous.hrTime.inputs) &&
        currentReference?.basis === storedReference?.basis &&
        currentReference?.referenceBpm === storedReference?.referenceBpm
      ) {
        metrics.hrTime = previous.hrTime;
      }
      if (
        effort?.kind === 'steady' &&
        compatibleDuration(previous.drift.inputs) &&
        previous.drift.inputs.halves?.some(
          ({ observedS, distanceM }) => observedS > 0 || distanceM > 0,
        )
      ) {
        metrics.drift = previous.drift;
      }
    }
    const testReference = testComparison
      ? selectHrReference(
          {
            ...profile,
            ...training,
            hrMaxMeasurements: training.hrMaxMeasurements?.filter(
              ({ activityId: id }) => id !== activityId,
            ),
          },
          localDate,
        ).heartRate.measuredHrMax
      : undefined;
    const assessment = assessWorkout(
      activity.value,
      candidates.ok ? candidates.value : null,
      metrics,
      previous,
      analysis,
      testReference,
      training.effortConfirmations?.some(
        ({ activityId: id, confirmedOn }) =>
          id === activityId && confirmedOn >= localDate && confirmedOn <= today,
      ) ?? false,
    );
    const parsed = ActivityMetricsV1Schema.safeParse({
      ...metrics,
      workoutComparison: assessment.comparison,
    });
    return parsed.success
      ? ok({ metrics: parsed.data, write: assessment.write })
      : err('invalid_metrics');
  }

  return {
    async read(
      activityId: string,
      context: ActivityAnalysisContext,
    ): Promise<Result<ActivityMetricsV1, AnalysisError>> {
      const result = await prepare(activityId, context);
      return result.ok ? ok(result.value.metrics) : result;
    },
    async refresh(
      activityId: string,
      context: ActivityAnalysisContext,
    ): Promise<Result<ActivityMetricsV1, AnalysisError>> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = await prepare(activityId, context);
        if (!result.ok) return result;
        const { metrics, write } = result.value;
        const saved = await activities.saveMetrics(activityId, metrics, write);
        if (saved.ok) return ok(metrics);
        if (saved.error !== 'comparison_changed') return saved;
      }
      return err('comparison_changed');
    },
  };
}
