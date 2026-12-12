import type {
  ActivityAnalysisContext,
  ActivityMetricsV1,
  ActivityRecord,
  TestConditions,
  UnmatchedWorkoutReason,
  WorkoutAssessmentSnapshot,
  WorkoutComparison,
  WorkoutComparisonCandidate,
  WorkoutComparisonWrite,
} from '@run-planner/contracts';
import { compareWorkout, deriveWorkoutCriteria, matchWorkout } from '@run-planner/domain';
import { canonicalJson } from '../engine';

function snapshot(candidate: WorkoutComparisonCandidate): WorkoutAssessmentSnapshot {
  const { trace, claimed, token, criteria, ...workout } = candidate;
  void claimed;
  void token;
  return {
    ...workout,
    criteria: deriveWorkoutCriteria(workout.segments, trace, {
      openingMinPaceSPerKm: criteria?.items.find((item) => item.kind === 'test_opening')
        ?.minPaceSPerKm,
      nonSlowingKm: criteria?.items.some((item) => item.kind === 'test_pacing'),
    }),
  };
}

function content({ planRevision, ...workout }: WorkoutAssessmentSnapshot) {
  void planRevision;
  return canonicalJson(workout);
}

export function assessWorkout(
  activity: ActivityRecord,
  candidates: readonly WorkoutComparisonCandidate[] | null,
  metrics: ActivityMetricsV1,
  previous: ActivityMetricsV1 | undefined,
  context: Pick<ActivityAnalysisContext, 'workoutType' | 'testConditions' | 'fit'>,
  measuredHrMax: number | undefined,
  confirmedEffort: boolean,
): { comparison: WorkoutComparison; write: WorkoutComparisonWrite } {
  const { matchedWorkoutId, localDate, startAt } = activity;
  const expected = { matchedWorkoutId, localDate, startAt };
  const prior = previous?.workoutComparison;
  const saved =
    prior?.status === 'matched' && prior.workout.id === matchedWorkoutId ? prior : undefined;
  const typeEvidence = saved?.typeEvidence ?? context.workoutType ?? prior?.typeEvidence ?? null;
  function unmatched(reason: UnmatchedWorkoutReason, keepId = false) {
    const historical =
      reason === 'historical_workout_missing'
        ? (saved ?? (prior?.status === 'unmatched' ? prior.historical : undefined))
        : undefined;
    return {
      comparison: {
        version: 1,
        status: 'unmatched',
        reason,
        typeEvidence,
        ...(historical ? { historical } : {}),
      } as const,
      write: { expected, matchedWorkoutId: keepId ? matchedWorkoutId : null },
    };
  }
  if (candidates === null) return unmatched('corrupt_candidate');
  const previousClock = previous?.sessionRpe.inputs;
  const clock = metrics.sessionRpe.inputs;
  const durationS =
    clock.durationKind === 'fit_timer' || previousClock?.durationKind !== 'fit_timer'
      ? clock.durationS
      : previousClock.durationS;
  if (!matchedWorkoutId && prior?.status === 'unmatched' && prior.historical)
    return unmatched('historical_workout_missing');
  const match = matchedWorkoutId
    ? undefined
    : matchWorkout(candidates.map(snapshot), typeEvidence ?? undefined, durationS);
  if (match?.status === 'unmatched') return unmatched(match.reason);
  const candidate = candidates.find(({ id }) => id === (matchedWorkoutId ?? match?.workout.id));
  if (!candidate) return unmatched('historical_workout_missing');
  if (!matchedWorkoutId && candidate.claimed) return unmatched('workout_claimed');
  const workout = match?.workout ?? snapshot(candidate);
  const write = { expected, matchedWorkoutId: workout.id, token: candidate.token };
  if (matchedWorkoutId && !saved) return unmatched('historical_basis_missing', true);
  if (saved && (saved.basis === 'workout_changed' || content(saved.workout) !== content(workout))) {
    return { comparison: { ...saved, basis: 'workout_changed' }, write };
  }
  const conditions: TestConditions | undefined = context.testConditions
    ? { ...saved?.conditions, ...context.testConditions }
    : saved?.conditions;
  const retainMeasurements =
    !context.fit &&
    saved &&
    previous?.segments.source.includes('fit') &&
    previous.sessionRpe.inputs.rpe === metrics.sessionRpe.inputs.rpe &&
    canonicalJson(previous.heat.inputs.temperature) ===
      canonicalJson(metrics.heat.inputs.temperature) &&
    context.testConditions === undefined;
  if (retainMeasurements)
    return { comparison: { ...saved, basis: 'retained_measurements' }, write };
  return {
    comparison: {
      version: 1,
      status: 'matched',
      basis: 'current',
      typeEvidence,
      workout,
      ...(conditions ? { conditions } : {}),
      results: compareWorkout({
        workout,
        metrics,
        fit: context.fit,
        distanceM: activity.distanceM,
        conditions,
        measuredHrMax,
        confirmedEffort,
      }),
    },
    write,
  };
}
