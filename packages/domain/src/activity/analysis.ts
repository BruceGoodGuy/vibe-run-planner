import {
  ACTIVITY_METRICS_VERSION,
  type ActivityAnalysisInput,
  type ActivityMetricsV1,
  type AnalysisKmSplit,
  type LocalDate,
} from '@run-planner/contracts';
import { BENCHMARK_RULES } from '../benchmark/validity';
import { addDays, daysBetween } from '../local-date';
import { hrZones } from '../zones/hr-zones';
import { ACTIVITY_SPLIT_RULES, buildActivityDetail } from './activity-detail';
import { timerPauses, timerRecords, type TimerRecord } from './fit-timer';

export const PACE_HISTORY_DAYS = 56;
const PACE_TOLERANCE = 5;
const MIN_PACE_HISTORY_RUNS = 4;
const MIN_DRIFT_DURATION_S = 40 * 60;

function duration({ activity, fit }: ActivityAnalysisInput) {
  const timer = fit?.session.timerS ?? 0;
  return timer > 0
    ? { durationS: timer, durationKind: 'fit_timer' as const, source: 'fit_timer' }
    : {
        durationS: activity.durationS,
        durationKind: 'activity_duration' as const,
        source: activity.source,
      };
}

type Duration = ReturnType<typeof duration>;

function trace<I>(
  formula: string,
  inputs: I,
  source: string[],
  evidence: ActivityMetricsV1['sessionRpe']['evidence'],
  missingS = 0,
) {
  return {
    version: ACTIVITY_METRICS_VERSION as typeof ACTIVITY_METRICS_VERSION,
    formula,
    inputs,
    source,
    evidence,
    flags: missingS > 0 ? ['HR_COVERAGE_PARTIAL' as const] : [],
  };
}

function paceSPerKm({ durationS, distanceM }: Pick<AnalysisKmSplit, 'durationS' | 'distanceM'>) {
  return distanceM > 0 && durationS > 0 ? (1000 * durationS) / distanceM : null;
}

function splitMetrics(
  input: ActivityAnalysisInput,
  timerFit: ActivityAnalysisInput['fit'],
  durationS: number,
): Pick<ActivityMetricsV1, 'segments' | 'kmSplits'> {
  const detail =
    input.fit &&
    buildActivityDetail(timerFit ?? { ...input.fit, records: [] }, { sampleLimitS: durationS });
  const measured = detail?.kmSplits.filter(({ durationS }) => durationS > 0) ?? [];
  const kmSplits = measured.length
    ? measured.map(({ distanceM, durationS, avgHr }) => ({ distanceM, durationS, avgHr }))
    : (input.storedKmSplits ?? []);
  const laps = detail?.laps.length ? detail.laps : (input.storedLaps ?? []);
  const metadata = trace(
    'pace = 1000 × timer / mét. HR và cadence của split: trung bình theo thời gian có mẫu. Lap và bước bài: T10.',
    { splitM: ACTIVITY_SPLIT_RULES.splitM },
    [
      ...(detail ? ['fit'] : []),
      ...(kmSplits.length > 0 && kmSplits === input.storedKmSplits ? ['activity_metrics_v1'] : []),
      ...(laps.length > 0 && laps === input.storedLaps ? ['stored_laps'] : []),
    ],
    'measured',
  );
  const km =
    kmSplits === input.storedKmSplits
      ? kmSplits.map((split) => ({ paceSPerKm: paceSPerKm(split), avgCadenceSpm: null }))
      : measured.map(({ paceSPerKm, avgCadenceSpm }) => ({
          paceSPerKm,
          avgCadenceSpm,
        }));
  const steps = detail?.steps ?? [];
  return {
    kmSplits,
    segments:
      km.length || laps.length
        ? { ...metadata, status: 'ok', value: { km, laps, steps } }
        : { ...metadata, status: 'insufficient_data', reason: 'missing_segments' },
  };
}

function sessionRpe(rpe: number | undefined, timer: Duration): ActivityMetricsV1['sessionRpe'] {
  const { source, ...clock } = timer;
  const metadata = trace(
    'RPE × (thời lượng toàn buổi / 60)',
    { ...clock, rpe: rpe ?? null },
    ['checkin', source, 'Foster 2001', 'Haddad 2017'],
    'research',
  );
  if (rpe === undefined) return { ...metadata, status: 'insufficient_data', reason: 'missing_rpe' };
  if (timer.durationS <= 0)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_duration' };
  return { ...metadata, status: 'ok', value: rpe * (timer.durationS / 60) };
}

function heat({ effort, temperature }: ActivityAnalysisInput): ActivityMetricsV1['heat'] {
  const hotAboveC = BENCHMARK_RULES.maxTemperatureC;
  const tooHotAboveC = BENCHMARK_RULES.maxUsableTemperatureC;
  const metadata = trace(
    'Giữ thời gian đo. T > 32°C: TOO_HOT, T > 28°C: HOT, thiếu T: TEMPERATURE_UNKNOWN.',
    { effort: effort ?? null, temperature: temperature ?? null, hotAboveC, tooHotAboveC },
    ['spec §2.2, §3.3', ...(temperature ? [temperature.source] : [])],
    'app_rule',
  );
  if (!effort) return { ...metadata, status: 'insufficient_data', reason: 'unknown_effort' };
  if (effort.kind !== 'test_or_race')
    return { ...metadata, status: 'not_applicable', reason: 'not_test_or_race' };
  const celsius = temperature?.celsius;
  const flags =
    celsius === undefined
      ? ['TEMPERATURE_UNKNOWN' as const]
      : celsius > tooHotAboveC
        ? ['TOO_HOT' as const]
        : celsius > hotAboveC
          ? ['HOT' as const]
          : [];
  return { ...metadata, status: 'ok', value: { measuredTimeS: effort.measuredTimeS, flags } };
}

function half(durationS: number) {
  return { durationS, distanceM: 0, weightedHr: 0, observedS: 0 };
}

export function fitOnTimer(
  fit: ActivityAnalysisInput['fit'],
  { durationS, durationKind }: Pick<Duration, 'durationS' | 'durationKind'>,
) {
  if (!fit || durationS <= 0) return undefined;
  const elapsed = fit.session.elapsedS;
  if (elapsed === 0) return fit;
  const pauses = timerPauses(fit.timerEvents);
  const projectedTimer =
    elapsed -
    pauses.reduce(
      (pausedS, { from, to }) => pausedS + Math.max(0, Math.min(elapsed, to) - from),
      0,
    );
  // Timestamp của event chỉ có độ phân giải một giây. Nếu sai khác vượt phần sai số làm tròn
  // của các khoảng pause và toàn phiên thì không thể gán record một cách tin cậy lên trục timer.
  if (durationKind === 'fit_timer' && Math.abs(projectedTimer - durationS) > pauses.length + 1)
    return undefined;
  return { ...fit, records: fit.records.filter(({ t }) => t <= Math.ceil(elapsed)) };
}

function summarizeTimer(
  input: ActivityAnalysisInput,
  { durationS }: Duration,
  fit: ActivityAnalysisInput['fit'],
) {
  const reference = hrZones(input.heartRate ?? {});
  const secondsByHr = new Map<number, number>();
  const midpoint = durationS / 2;
  const first = half(midpoint);
  const second = half(durationS - midpoint);
  if (fit) {
    let previous: TimerRecord | undefined;
    let anchor = { timerS: 0, distanceM: 0 };
    let next = anchor;
    // Giữ điểm cuối tại mỗi timestamp trước khi nội suy, để không làm mất số mét
    // tăng giữa hai record cùng giây (bao gồm cả stop/start cùng giây trên trục timer).
    function advanceDistance() {
      const span = next.timerS - anchor.timerS;
      if (span > 0) {
        const delta = next.distanceM - anchor.distanceM;
        const before = Math.max(0, Math.min(next.timerS, midpoint) - anchor.timerS);
        first.distanceM += delta * (before / span);
        second.distanceM += delta * ((span - before) / span);
      }
      anchor = next;
    }
    for (const point of timerRecords(fit.records, timerPauses(fit.timerEvents), durationS)) {
      const hr = previous?.record.hr;
      if (previous && !previous.paused && hr != null) {
        const end = Math.min(point.timerS, previous.activeUntilS, durationS);
        const before = Math.max(0, Math.min(midpoint, end) - previous.timerS);
        const after = Math.max(0, end - Math.max(midpoint, previous.timerS));
        first.observedS += before;
        first.weightedHr += hr * before;
        second.observedS += after;
        second.weightedHr += hr * after;
        if (before + after > 0) secondsByHr.set(hr, (secondsByHr.get(hr) ?? 0) + before + after);
      }
      if (point.timerS > durationS) break;
      previous = point;
      const { distanceM } = point.record;
      if (!point.paused && distanceM !== null) {
        if (point.timerS > next.timerS) advanceDistance();
        next = { timerS: point.timerS, distanceM: Math.max(next.distanceM, distanceM) };
      }
    }
    advanceDistance();
  }
  const zones = reference.ok ? reference.value.zones : [];
  const zonesS = Object.fromEntries(zones.map(({ name }) => [name, 0]));
  let overlapMtS = 0;
  let outsideS = 0;
  for (const [hr, seconds] of secondsByHr) {
    const matching = zones.filter(
      ({ minBpm, maxBpm }) =>
        (minBpm === null || hr >= minBpm) && (maxBpm === null || hr <= maxBpm),
    );
    if (matching.length > 1) overlapMtS += seconds;
    else if (matching[0]) {
      const { name } = matching[0];
      zonesS[name] = (zonesS[name] ?? 0) + seconds;
    } else outsideS += seconds;
  }
  function withCoverage(part: ReturnType<typeof half>) {
    const { weightedHr, ...rest } = part;
    return {
      ...rest,
      missingS: Math.max(0, part.durationS - part.observedS),
      avgHr: part.observedS > 0 ? weightedHr / part.observedS : null,
    };
  }
  return {
    halves: [withCoverage(first), withCoverage(second)] as [
      ReturnType<typeof withCoverage>,
      ReturnType<typeof withCoverage>,
    ],
    reference: reference.ok ? reference.value : null,
    unreliableTimer: Boolean(input.fit && !fit && durationS > 0),
    coverage: {
      observedS: first.observedS + second.observedS,
      missingS: Math.max(0, durationS - first.observedS - second.observedS),
    },
    zonesS,
    overlapMtS,
    outsideS,
  };
}

type TimerSummary = ReturnType<typeof summarizeTimer>;

function hrTime(timer: Duration, summary: TimerSummary): ActivityMetricsV1['hrTime'] {
  const { coverage, reference, zonesS, overlapMtS, outsideS } = summary;
  const { source, ...clock } = timer;
  const metadata = trace(
    'Cộng giây timer theo HR đo. M/T chồng lấn, ngoài vùng và thiếu HR là các nhóm riêng.',
    {
      ...clock,
      ...coverage,
      reference: reference && {
        basis: reference.basis,
        referenceBpm: reference.referenceBpm,
        source: reference.source,
      },
    },
    ['fit_hr', source, ...(reference ? [reference.source] : [])],
    'measured',
    coverage.missingS,
  );
  if (!reference)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_hr_reference' };
  if (summary.unreliableTimer)
    return { ...metadata, status: 'insufficient_data', reason: 'unreliable_timer' };
  if (coverage.observedS <= 0)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_hr_samples' };
  return { ...metadata, status: 'ok', value: { ...coverage, zonesS, overlapMtS, outsideS } };
}

function drift(
  effort: ActivityAnalysisInput['effort'],
  timer: Duration,
  summary: TimerSummary,
): ActivityMetricsV1['drift'] {
  const { source, ...clock } = timer;
  const { halves, coverage } = summary;
  const applies = effort?.kind === 'steady' && timer.durationS > MIN_DRIFT_DURATION_S;
  const metadata = trace(
    'Chia đôi timer. HRtb = Σ(HR × giây có mẫu) / giây có mẫu. q = (mét / giây) / HRtb. Drift = 100 × (1 − q₂/q₁).',
    {
      ...clock,
      effort: effort ?? null,
      minimumDurationS: MIN_DRIFT_DURATION_S,
      halves: applies ? halves : null,
    },
    ['fit_records', source, 'Coyle & González-Alonso 2001', 'T20'],
    'physiological_basis',
    applies ? coverage.missingS : 0,
  );
  if (timer.durationS <= 0)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_duration' };
  if (timer.durationS <= MIN_DRIFT_DURATION_S)
    return { ...metadata, status: 'not_applicable', reason: 'duration_at_most_40_minutes' };
  if (!effort) return { ...metadata, status: 'insufficient_data', reason: 'unknown_effort' };
  if (!applies) return { ...metadata, status: 'not_applicable', reason: 'not_steady_run' };
  if (summary.unreliableTimer)
    return { ...metadata, status: 'insufficient_data', reason: 'unreliable_timer' };
  const [first, second] = halves;
  if (first.avgHr === null || second.avgHr === null)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_half_hr' };
  if (first.distanceM <= 0 || second.distanceM <= 0)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_half_distance' };
  const q1 = first.distanceM / first.durationS / first.avgHr;
  const q2 = second.distanceM / second.durationS / second.avgHr;
  return { ...metadata, status: 'ok', value: 100 * (1 - q2 / q1) };
}

function hrAtPace(kmSplits: readonly AnalysisKmSplit[], target: number): number | null {
  let weightedHr = 0;
  let meters = 0;
  for (const split of kmSplits) {
    const pace = paceSPerKm(split);
    if (split.avgHr === null || pace === null) continue;
    // Bù sai số phép chia và trừ trên số thực ngay ở biên mà không làm tròn pace.
    if (Math.abs(pace - target) > PACE_TOLERANCE + Math.max(pace, target) * Number.EPSILON)
      continue;
    meters += split.distanceM;
    weightedHr += split.avgHr * split.distanceM;
  }
  return meters > 0 ? weightedHr / meters : null;
}

/** Cận dưới của 56 ngày trước buổi chạy, ghim tại ngày sớm nhất biểu diễn được. */
export function paceHistoryFrom(before: LocalDate): LocalDate {
  const firstDate = '0000-01-01' as LocalDate;
  return daysBetween(firstDate, before) < PACE_HISTORY_DAYS
    ? firstDate
    : addDays(before, -PACE_HISTORY_DAYS);
}

function comparison(
  { targetPaceSPerKm, history, activity }: ActivityAnalysisInput,
  kmSplits: readonly AnalysisKmSplit[],
): ActivityMetricsV1['comparison'] {
  const before = activity.localDate;
  const from = targetPaceSPerKm === undefined ? null : paceHistoryFrom(before);
  const currentHr = targetPaceSPerKm === undefined ? null : hrAtPace(kmSplits, targetPaceSPerKm);
  const runs: ActivityMetricsV1['comparison']['inputs']['runs'] = [];
  const seen = new Set([activity.id]);
  if (targetPaceSPerKm !== undefined && from !== null) {
    for (const { activityId, localDate, kmSplits } of history) {
      if (localDate < from || localDate >= before || seen.has(activityId)) continue;
      const avgHr = hrAtPace(kmSplits, targetPaceSPerKm);
      if (avgHr === null) continue;
      seen.add(activityId);
      runs.push({ activityId, localDate, avgHr });
    }
  }
  const metadata = trace(
    '±5 s/km gồm hai biên. HR buổi = Σ(HR split × mét) / Σmét. Trung bình 56 ngày trước buổi, một giá trị mỗi buổi. s = √(Σ(HR − μ)² / (n − 1)). |Δ| < s: chưa kết luận.',
    {
      targetPaceSPerKm: targetPaceSPerKm ?? null,
      toleranceSPerKm: PACE_TOLERANCE,
      from,
      before,
      minimumRuns: MIN_PACE_HISTORY_RUNS,
      currentHr,
      runs,
    },
    ['km_splits', 'activity_metrics_v1', 'T20'],
    'app_rule',
  );
  if (targetPaceSPerKm === undefined)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_target_pace' };
  if (currentHr === null)
    return { ...metadata, status: 'insufficient_data', reason: 'missing_current_splits' };
  if (runs.length < MIN_PACE_HISTORY_RUNS)
    return { ...metadata, status: 'insufficient_data', reason: 'not_enough_prior_runs' };
  const meanHr = runs.reduce((sum, run) => sum + run.avgHr, 0) / runs.length;
  const squared = runs.reduce((sum, run) => sum + (run.avgHr - meanHr) ** 2, 0);
  const sampleSdHr = Math.sqrt(squared / (runs.length - 1));
  const deltaHr = currentHr - meanHr;
  const conclusion =
    Math.abs(deltaHr) < sampleSdHr
      ? 'inconclusive'
      : deltaHr < 0
        ? 'below_baseline'
        : deltaHr > 0
          ? 'above_baseline'
          : 'at_baseline';
  return {
    ...metadata,
    status: 'ok',
    value: { currentHr, meanHr, sampleSdHr, deltaHr, conclusion },
  };
}

/** Tính trên đầu vào đã validate. Không lưu record FIT hoặc vị trí. */
export function analyzeActivity(input: ActivityAnalysisInput): ActivityMetricsV1 {
  const timer = duration(input);
  const timerFit = fitOnTimer(input.fit, timer);
  const summary = summarizeTimer(input, timer, timerFit);
  const segments = splitMetrics(input, timerFit, timer.durationS);
  return {
    kind: 'activity_analysis',
    version: ACTIVITY_METRICS_VERSION,
    ...segments,
    sessionRpe: sessionRpe(input.rpe, timer),
    hrTime: hrTime(timer, summary),
    drift: drift(input.effort, timer, summary),
    heat: heat(input),
    comparison: comparison(input, segments.kmSplits),
  };
}
