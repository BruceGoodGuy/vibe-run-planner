import type { LocalDate, PlanPreparationSnapshot } from '@run-planner/contracts';
import type { BenchmarkCandidate } from '../benchmark/validity';
import { HALF_MARATHON_M } from '../distances';
import { daysBetween } from '../local-date';
import type { PaceRange, TrainingPaces } from '../vdot/training-paces';
import { timeAtVdot } from '../vdot/vdot';
import { VDOT_MAX, VDOT_MIN } from '../vdot/vdot-table';
import type { HrZone, HrZones } from '../zones/hr-zones';
import { STANDARD_PLAN_RULES as rules, type TrainingPhase } from './plan-calendar';
import { weekdayIndex } from './standard-plan';

export type Zone = 'E' | 'M' | 'T' | 'I' | 'R' | 'HM' | 'test';
type QualityZone = Exclude<Zone, 'E' | 'test'>;
export type Purpose =
  | 'aerobic_endurance'
  | 'long_endurance'
  | 'recovery'
  | 'running_economy'
  | 'lactate_threshold'
  | 'vo2max'
  | 'race_specific'
  | 'benchmark_test';
type Adjustment = 'LEG_GYM' | 'HEAVY_SPACING' | 'LIMITED_VOLUME_OR_TIME' | 'LONG_RUN_VOLUME_LIMIT';
type Target =
  | { readonly method: 'pace'; readonly pace: PaceRange }
  | { readonly method: 'heart_rate'; readonly zone: HrZone }
  | { readonly method: 'rpe'; readonly min: number; readonly max: number };

export interface WorkoutSegment {
  readonly zone: Zone;
  /** Đoạn không có pace dùng thời gian và quãng đường làm giới hạn dừng. */
  readonly distanceM: number | null;
  readonly durationS: number;
  readonly target: Target;
}

export interface PaceContext {
  readonly benchmark: BenchmarkCandidate;
  readonly paces: TrainingPaces;
}

export interface WorkoutDraft {
  readonly date: LocalDate;
  readonly title?: string;
  readonly phase: TrainingPhase;
  readonly purpose: Purpose;
  readonly hard: boolean;
  readonly distanceM: number;
  readonly durationS: number;
  readonly segments: readonly WorkoutSegment[];
  readonly adjustments: Adjustment[];
  readonly unpacedEasyLimitS?: number;
}

export interface StandardWorkout extends Omit<WorkoutDraft, 'adjustments' | 'unpacedEasyLimitS'> {
  readonly trace: {
    readonly purpose: Purpose;
    readonly secondary_purpose?: 'race_specific';
    readonly unpaced_easy_limit?: {
      readonly maxDurationS: number;
      readonly evidence: 'app_rule';
    };
    readonly pace_source: {
      readonly benchmark: Pick<BenchmarkCandidate, 'date' | 'distanceM' | 'timeS'>;
      readonly vdot: number;
      readonly vdotSource: 'daniels-gilbert-1979';
      readonly basis?: 'self_reported_result';
      readonly ranges: readonly {
        zone: Zone;
        pace: PaceRange;
        source: TrainingPaces['source'] | 'daniels-gilbert-1979';
        evidence?: 'app_rule';
      }[];
    } | null;
    readonly hr_source: {
      readonly basis: HrZones['basis'];
      readonly source: HrZones['source'];
      readonly referenceBpm: number;
      readonly ranges: readonly { zone: Zone; hr: HrZone; evidence?: 'app_rule' }[];
    } | null;
    readonly volume_rule: {
      readonly weekDistanceM: number;
      readonly quality: readonly {
        zone: Exclude<Zone, 'E'>;
        distanceM: number;
        weekPercent: number;
        maxPercent: number | null;
        source: 'daniels-running-formula' | 'app-rule';
        evidence: 'app_rule';
      }[];
    };
    readonly placement: {
      readonly previousHardHours: number | null;
      readonly nextHardHours: number | null;
      readonly previousLegGymHours: number | null;
      readonly nextLegGymHours: number | null;
    };
    readonly rules: readonly string[];
    readonly adjustments: readonly Adjustment[];
  };
}

export interface RunSlot {
  readonly date: LocalDate;
  readonly maxMinutes: number;
  readonly phase: TrainingPhase;
  readonly long: boolean;
  readonly capacityM: number;
  readonly longAdjustment: Adjustment | null;
}

const EASY_RPE = { method: 'rpe', min: 2, max: 3 } as const;
const ZONES = ['E', 'M', 'T', 'I', 'R', 'HM', 'test'] as const;
export const HARD_ZONES: readonly Zone[] = ['T', 'I', 'test', 'M', 'HM'];

/** Spec §7: buổi chạy dài hay rơi vào ngày chạy dài. */
export function isLongRun(
  { purpose, date }: Pick<StandardWorkout, 'purpose' | 'date'>,
  longRunWeekday: number,
): boolean {
  return purpose === 'long_endurance' || weekdayIndex(date) + 1 === longRunWeekday;
}

/**
 * Bài nặng tính lại theo spec §4, §7 (Penn duyệt 2026-12-10): có đoạn T, I, test, M hoặc HM, hoặc
 * chạy dài (buổi chạy dài hay rơi vào ngày chạy dài) trên 90 phút. Strides không tính. Cờ `hard`
 * của bộ sinh chỉ có thể thêm, không bớt.
 */
export function isHardWorkout(
  workout: Pick<StandardWorkout, 'hard' | 'date' | 'durationS' | 'segments' | 'purpose'>,
  longRunWeekday: number,
): boolean {
  return (
    workout.hard ||
    workout.segments.some(({ zone }) => HARD_ZONES.includes(zone)) ||
    (isLongRun(workout, longRunWeekday) && workout.durationS > rules.heavyLongMinutes * 60)
  );
}

export function paceFor({ paces }: PaceContext, zone: Exclude<Zone, 'test'>): PaceRange {
  switch (zone) {
    case 'E':
      return paces.easy;
    case 'M':
      return paces.marathon;
    case 'T':
      return paces.threshold;
    case 'I':
      return paces.interval;
    case 'R':
      return paces.repetition;
    case 'HM':
      return {
        fastS: Math.ceil(timeAtVdot(HALF_MARATHON_M, paces.vdot) / (HALF_MARATHON_M / 1000)),
        slowS: Math.ceil(
          timeAtVdot(HALF_MARATHON_M, Math.max(VDOT_MIN, paces.vdot - 1)) /
            (HALF_MARATHON_M / 1000),
        ),
      };
  }
}

export function hrFor(hr: HrZones | null, zone: Zone): HrZone | undefined {
  if (!hr) return undefined;
  if (zone !== 'E' && zone !== 'M' && zone !== 'T') return undefined;
  if (hr.basis === 'hrmax') return hr.zones.find(({ name }) => name === zone);
  if (zone !== 'E') return hr.zones.find(({ name }) => name === (zone === 'M' ? 'Z3' : 'Z4'));
  const lower = hr.zones.find(({ name }) => name === 'Z1');
  const upper = hr.zones.find(({ name }) => name === 'Z2');
  return lower && upper
    ? { ...lower, name: 'Z1–Z2', pctMax: upper.pctMax, maxBpm: upper.maxBpm }
    : undefined;
}

export function easySegment(
  distanceM: number | null,
  durationS: number,
  pace: PaceContext | null,
  hr: HrZones | null,
  scoreByEffort: boolean,
): WorkoutSegment {
  const zone = hrFor(hr, 'E');
  const target: Target =
    pace && !scoreByEffort
      ? { method: 'pace', pace: pace.paces.easy }
      : zone
        ? { method: 'heart_rate', zone }
        : EASY_RPE;
  return { zone: 'E', distanceM, durationS, target };
}

export function workout(
  slot: RunSlot,
  distanceM: number,
  purpose: Purpose,
  hard: boolean,
  segments: readonly WorkoutSegment[],
  adjustments: Adjustment[] = [],
): WorkoutDraft {
  return {
    date: slot.date,
    phase: slot.phase,
    purpose,
    distanceM,
    hard,
    durationS: segments.reduce((sum, segment) => sum + segment.durationS, 0),
    segments,
    adjustments,
  };
}

export function unpacedMinutes(slot: RunSlot, easyLimit: number, testDate?: LocalDate): number {
  return slot.long || slot.date === testDate
    ? slot.maxMinutes
    : Math.min(slot.maxMinutes, easyLimit);
}

export function easyWorkout(
  slot: RunSlot,
  distanceM: number,
  pace: PaceContext | null,
  hr: HrZones | null,
  recovery: boolean,
  easyOnly: boolean,
  unpacedEasyLimitMinutes: number,
): WorkoutDraft {
  const durationS = pace
    ? Math.ceil((distanceM * pace.paces.easy.slowS) / 1000)
    : unpacedMinutes(slot, unpacedEasyLimitMinutes) * 60;
  const purpose = recovery ? 'recovery' : slot.long ? 'long_endurance' : 'aerobic_endurance';
  const hard = slot.long && durationS > rules.heavyLongMinutes * 60;
  const adjustments =
    slot.longAdjustment && (!slot.long || distanceM >= slot.capacityM) ? [slot.longAdjustment] : [];
  const draft = workout(
    slot,
    distanceM,
    purpose,
    hard,
    [easySegment(distanceM, durationS, pace, hr, easyOnly)],
    adjustments,
  );
  return !pace && !slot.long
    ? { ...draft, unpacedEasyLimitS: unpacedEasyLimitMinutes * 60 }
    : draft;
}

export function benchmarkTimeBudgetS(
  slot: RunSlot,
  testDistanceM: 3000 | 5000,
  weeklyTimeS: number,
): number | null {
  const timeS = Math.min(
    Math.floor((weeklyTimeS * (100 - rules.easyTimePercent)) / 100),
    Math.floor((slot.maxMinutes * 60) / 2),
  );
  // Chặn cửa sổ quá ngắn để test tạo được mốc trong bảng, không ước lượng pace cá nhân.
  return timeS >= Math.ceil(timeAtVdot(testDistanceM, VDOT_MAX)) ? timeS : null;
}

export function benchmarkWorkout(
  slot: RunSlot,
  distanceM: number,
  testDistanceM: 3000 | 5000,
  testS: number,
  hr: HrZones | null,
): WorkoutDraft {
  const slotTimeS = slot.maxMinutes * 60;
  const warmS = Math.floor((slotTimeS - testS) / 2);
  const coolS = slotTimeS - testS - warmS;
  return workout(slot, distanceM, 'benchmark_test', true, [
    easySegment(null, warmS, null, hr, true),
    {
      zone: 'test',
      distanceM: testDistanceM,
      durationS: testS,
      target: { method: 'rpe', min: 9, max: 10 },
    },
    easySegment(null, coolS, null, hr, true),
  ]);
}

export function pacedSegment(
  zone: Exclude<Zone, 'test'>,
  distanceM: number,
  pace: PaceContext,
): WorkoutSegment {
  const range = paceFor(pace, zone);
  return {
    zone,
    distanceM,
    durationS: Math.ceil((distanceM * range.slowS) / 1000),
    target: { method: 'pace', pace: range },
  };
}

const PURPOSE_BY_ZONE = {
  M: 'race_specific',
  HM: 'race_specific',
  T: 'lactate_threshold',
  I: 'vo2max',
  R: 'running_economy',
} as const;

export function qualityWorkout(
  slot: RunSlot,
  distanceM: number,
  weekDistanceM: number,
  zone: QualityZone,
  pace: PaceContext,
): WorkoutDraft | null {
  const repetitions = zone === 'R' ? 4 : zone === 'I' ? 3 : 1;
  // T nền ngắn hơn T ở các giai đoạn sau. Strides dùng các đoạn tối đa 20 giây.
  const percent =
    zone === 'I' ? rules.intervalPercent : zone === 'T' ? rules.thresholdPercent : null;
  const weekLimitM =
    percent === null
      ? Infinity
      : Math.floor((weekDistanceM * percent) / (zone === 'T' && slot.phase === 'base' ? 200 : 100));
  const easyPace = pace.paces.easy.slowS;
  const qualityPace = paceFor(pace, zone).slowS;
  const qualityTimePercent = 100 - rules.easyTimePercent;
  // Chừa dưới một giây làm tròn cho mỗi lượt nhanh khi quy ngược từ tỉ lệ thời gian E.
  const roundingReserve = repetitions * 1000 * rules.easyTimePercent;
  const sessionLimitM = Math.max(
    0,
    Math.floor(
      (distanceM * easyPace * qualityTimePercent - roundingReserve) /
        (easyPace * qualityTimePercent + qualityPace * rules.easyTimePercent),
    ),
  );
  const repetitionM = Math.min(
    Math.floor(Math.min(weekLimitM, sessionLimitM) / repetitions),
    zone === 'R' ? Math.floor(20_000 / pace.paces.repetition.slowS) : Infinity,
  );
  if (repetitionM === 0) return null;

  const easyM = distanceM - repetitionM * repetitions;
  // Khởi động và hạ nhiệt dài hơn mỗi đoạn hồi phục giữa các lượt.
  const unitM = Math.floor(easyM / (repetitions + 3));
  if (unitM === 0) return null;
  const segments = [pacedSegment('E', 2 * unitM, pace)];
  for (let index = 0; index < repetitions; index += 1) {
    if (index > 0) segments.push(pacedSegment('E', unitM, pace));
    segments.push(pacedSegment(zone, repetitionM, pace));
  }
  segments.push(pacedSegment('E', easyM - (repetitions + 1) * unitM, pace));
  const session = workout(
    slot,
    distanceM,
    slot.long ? 'long_endurance' : PURPOSE_BY_ZONE[zone],
    zone !== 'R',
    segments,
  );
  const qualityS = repetitions * Math.ceil((repetitionM * qualityPace) / 1000);
  return session.durationS <= slot.maxMinutes * 60 &&
    qualityS * 100 <= session.durationS * qualityTimePercent
    ? session
    : null;
}

export function nearestGymDays(
  date: LocalDate,
  { legGymWeekdays, race }: PlanPreparationSnapshot,
  direction: -1 | 1,
): number | null {
  const weekday = weekdayIndex(date);
  const untilRace = daysBetween(date, race.date);
  const searchDays = direction === -1 ? 7 + rules.legGymStopDays : 7;
  for (let days = 0; days < searchDays; days += 1) {
    const offset = direction * days;
    if (untilRace - offset <= rules.legGymStopDays) continue;
    if (legGymWeekdays.includes(((weekday + (offset % 7) + 7) % 7) + 1)) return days;
  }
  return null;
}

export function placementAdjustment(
  date: LocalDate,
  hardDates: readonly LocalDate[],
  snapshot: PlanPreparationSnapshot,
): Adjustment | null {
  const gym = nearestGymDays(date, snapshot, -1);
  if (gym !== null && gym < rules.heavyGapDays) return 'LEG_GYM';
  if (hardDates.some((hardDate) => Math.abs(daysBetween(date, hardDate)) < rules.heavyGapDays)) {
    return 'HEAVY_SPACING';
  }
  return null;
}

export function traceWorkout(
  { adjustments, unpacedEasyLimitS, ...draft }: WorkoutDraft,
  weekDistanceM: number,
  pace: PaceContext | null,
  hr: HrZones | null,
  snapshot: PlanPreparationSnapshot,
  previousHard: LocalDate | null,
  nextHard: LocalDate,
): StandardWorkout {
  const zones = ZONES.filter((zone) => draft.segments.some((segment) => segment.zone === zone));
  const hasRacePace =
    draft.purpose === 'long_endurance' && (zones.includes('M') || zones.includes('HM'));
  const ranges = zones.flatMap((zone) =>
    pace && zone !== 'test'
      ? [
          {
            zone,
            pace: paceFor(pace, zone),
            source: zone === 'HM' ? ('daniels-gilbert-1979' as const) : pace.paces.source,
            ...(zone === 'HM' ? { evidence: 'app_rule' as const } : {}),
          },
        ]
      : [],
  );
  const hrRanges = zones.flatMap((zone) => {
    const range = hrFor(hr, zone);
    return range
      ? [{ zone, hr: range, ...(hr?.basis === 'lthr' ? { evidence: 'app_rule' as const } : {}) }]
      : [];
  });
  const quality = zones.flatMap((zone) => {
    if (zone === 'E') return [];
    const meters = draft.segments
      .filter((segment) => segment.zone === zone)
      .reduce((sum, segment) => sum + (segment.distanceM ?? 0), 0);
    const maxPercent =
      zone === 'T' ? rules.thresholdPercent : zone === 'I' ? rules.intervalPercent : null;
    return [
      {
        zone,
        distanceM: meters,
        weekPercent: (meters * 100) / weekDistanceM,
        maxPercent,
        source: maxPercent === null ? ('app-rule' as const) : ('daniels-running-formula' as const),
        evidence: 'app_rule' as const,
      },
    ];
  });
  const priorGym = nearestGymDays(draft.date, snapshot, -1);
  const followingGym = nearestGymDays(draft.date, snapshot, 1);
  return {
    ...draft,
    trace: {
      purpose: draft.purpose,
      ...(hasRacePace ? { secondary_purpose: 'race_specific' as const } : {}),
      ...(unpacedEasyLimitS === undefined
        ? {}
        : {
            unpaced_easy_limit: { maxDurationS: unpacedEasyLimitS, evidence: 'app_rule' as const },
          }),
      pace_source:
        pace && ranges.length
          ? {
              benchmark: {
                date: pace.benchmark.date,
                distanceM: pace.benchmark.distanceM,
                timeS: pace.benchmark.timeS,
              },
              vdot: pace.paces.vdot,
              vdotSource: 'daniels-gilbert-1979',
              ...(snapshot.paceBasis ? { basis: snapshot.paceBasis } : {}),
              ranges,
            }
          : null,
      hr_source:
        hr && hrRanges.length
          ? {
              basis: hr.basis,
              source: hr.source,
              referenceBpm: hr.referenceBpm,
              ranges: hrRanges,
            }
          : null,
      volume_rule: { weekDistanceM, quality },
      placement: {
        previousHardHours:
          previousHard === null ? null : daysBetween(previousHard, draft.date) * 24,
        nextHardHours: daysBetween(draft.date, nextHard) * 24,
        previousLegGymHours: priorGym === null ? null : priorGym * 24,
        nextLegGymHours: followingGym === null ? null : followingGym * 24,
      },
      rules: [
        'V05',
        'V06',
        ...(draft.hard || adjustments.includes('HEAVY_SPACING') ? ['V07'] : []),
        ...(draft.hard || adjustments.includes('LEG_GYM') ? ['V08'] : []),
        ...(draft.phase === 'taper' ? ['V09'] : []),
        'V10',
        'V11',
        ...(zones.includes('T') || zones.includes('I') ? ['V14'] : []),
      ],
      adjustments,
    },
  };
}
