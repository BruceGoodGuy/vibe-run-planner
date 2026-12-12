import type {
  ActivityMetricsV1,
  FitActivity,
  WorkoutAssessmentSnapshot,
} from '@run-planner/contracts';
import { BENCHMARK_RULES } from '../benchmark/validity';
import { fitOnTimer } from './analysis';
import { timerPauses, timerRecords, type TimerRecord } from './fit-timer';

export interface TimerWindow {
  readonly fromS: number;
  readonly toS: number;
}

interface Measurement {
  readonly distanceM: number;
  readonly durationS: number;
  readonly source: string;
  readonly window?: TimerWindow;
}

function alignedSteps(workout: WorkoutAssessmentSnapshot, metrics: ActivityMetricsV1) {
  if (metrics.segments.status !== 'ok') return [];
  const { steps } = metrics.segments.value;
  if (steps.length !== workout.segments.length || steps.length === 0) return [];
  let lap = 0;
  for (const [index, step] of steps.entries()) {
    const segment = workout.segments[index]!;
    // FIT có thể đánh dấu bước hồi là active. Dùng thứ tự và các nhãn rõ nghĩa làm mốc.
    if (
      step.durationS <= 0 ||
      !step.lapIndices.every((value) => value === lap++) ||
      (step.kind === 'warmup' && (index !== 0 || segment.zone !== 'E')) ||
      (step.kind === 'cooldown' && (index !== steps.length - 1 || segment.zone !== 'E')) ||
      (step.kind === 'recovery' && segment.zone !== 'E')
    )
      return [];
  }
  return steps;
}

/** Ranh giới bước lấy từ timestamp đầu lap trên trục timer. */
function lapStarts(fit: FitActivity, pauses: ReturnType<typeof timerPauses>) {
  const sessionStart = Date.parse(fit.session.startAt);
  let index = 0;
  let pausedS = 0;
  let previous = -1;
  const starts: number[] = [];
  for (const lap of fit.laps) {
    const elapsedS = (Date.parse(lap.startAt) - sessionStart) / 1000;
    if (elapsedS < 0 || elapsedS < previous || elapsedS > fit.session.elapsedS) return [];
    previous = elapsedS;
    while (pauses[index] && pauses[index]!.to <= elapsedS) {
      const { from, to } = pauses[index++]!;
      pausedS += to - from;
    }
    const pause = pauses[index];
    starts.push(elapsedS - pausedS - (pause ? Math.max(0, elapsedS - pause.from) : 0));
  }
  return starts;
}

export function workoutMeasurements(
  workout: WorkoutAssessmentSnapshot,
  metrics: ActivityMetricsV1,
  distanceM: number,
  rawFit?: FitActivity,
) {
  const clock = metrics.sessionRpe.inputs;
  const fit = fitOnTimer(rawFit, clock);
  const pauses = timerPauses(fit?.timerEvents ?? []);
  const steps = alignedSteps(workout, metrics);
  const starts = fit ? lapStarts(fit, pauses) : [];
  const measures: Measurement[] = steps.map((step, i) => {
    const fromS = starts[step.lapIndices[0]!];
    const next = steps[i + 1];
    const toS = next
      ? starts[next.lapIndices[0]!]
      : (starts[step.lapIndices.at(-1)! + 1] ?? clock.durationS);
    return {
      distanceM: step.distanceM,
      durationS: step.durationS,
      source: 'fit_workout_step',
      window: fromS !== undefined && toS !== undefined && toS > fromS ? { fromS, toS } : undefined,
    };
  });
  if (workout.segments.length === 1 && !measures.length) {
    measures.push({
      distanceM: rawFit?.session.distanceM ?? distanceM,
      durationS: clock.durationS,
      source: clock.durationKind,
      window: clock.durationS > 0 ? { fromS: 0, toS: clock.durationS } : undefined,
    });
  }

  const hrSpans: { fromS: number; toS: number; hr: number }[] = [];
  const points: { timerS: number; distanceM: number }[] = [];
  const hot =
    (metrics.heat.inputs.temperature?.celsius ?? -Infinity) > BENCHMARK_RULES.maxTemperatureC;
  const needHr = workout.criteria.items.some((item) => {
    if (item.kind === 'test_effort') return true;
    if (item.kind !== 'target') return false;
    const zone = workout.segments[item.segmentIndex]?.zone;
    return (
      item.target.method === 'heart_rate' || (hot && (zone === 'E' || zone === 'M' || zone === 'T'))
    );
  });
  const needTestKm = workout.criteria.items.some(
    ({ kind }) => kind === 'test_opening' || kind === 'test_pacing',
  );
  let previous: TimerRecord | undefined;
  const records = needHr || needTestKm ? (fit?.records ?? []) : [];
  for (const point of timerRecords(records, pauses, clock.durationS)) {
    if (needHr && previous && !previous.paused && previous.record.hr !== null) {
      const toS = Math.min(point.timerS, previous.activeUntilS, clock.durationS);
      if (toS > previous.timerS)
        hrSpans.push({ fromS: previous.timerS, toS, hr: previous.record.hr });
    }
    if (point.timerS > clock.durationS) break;
    previous = point;
    if (!needTestKm || point.paused || point.record.distanceM === null) continue;
    const last = points.at(-1);
    const distanceM = Math.max(last?.distanceM ?? 0, point.record.distanceM);
    if (last?.timerS === point.timerS) last.distanceM = distanceM;
    else points.push({ timerS: point.timerS, distanceM });
  }

  function heartRate(window?: TimerWindow) {
    if (!window) return { value: null };
    const { fromS, toS } = window;
    let lo = 0;
    let hi = hrSpans.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (hrSpans[mid]!.toS <= fromS) lo = mid + 1;
      else hi = mid;
    }
    let observedS = 0;
    let weighted = 0;
    for (let i = lo; i < hrSpans.length; i++) {
      const span = hrSpans[i]!;
      if (span.fromS >= toS) break;
      const overlap = Math.min(toS, span.toS) - Math.max(fromS, span.fromS);
      observedS += overlap;
      weighted += overlap * span.hr;
    }
    return {
      value: observedS > 0 ? weighted / observedS : null,
      coverage: { observedS, missingS: Math.max(0, toS - fromS - observedS) },
    };
  }

  function testKm(window: TimerWindow | undefined, count: number) {
    if (!window || points.length < 2 || points[0]!.timerS > window.fromS) return [];
    const { fromS, toS } = window;
    const splits: number[] = [];
    let originM: number | undefined;
    let previousSplitS = fromS;
    for (let i = 1; i < points.length && splits.length < count; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      if (b.timerS <= fromS) continue;
      if (a.timerS >= toS) break;
      const distance = b.distanceM - a.distanceM;
      const seconds = b.timerS - a.timerS;
      originM ??= a.distanceM + distance * ((fromS - a.timerS) / seconds);
      while (distance > 0 && splits.length < count) {
        const targetM = originM + (splits.length + 1) * 1000;
        if (targetM > b.distanceM) break;
        const at = a.timerS + seconds * ((targetM - a.distanceM) / distance);
        if (at > toS) return splits;
        splits.push(at - previousSplitS);
        previousSplitS = at;
      }
    }
    return splits;
  }

  return { measures, heartRate, testKm };
}
