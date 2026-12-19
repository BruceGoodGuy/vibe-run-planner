import {
  ProfileRequiredCodeSchema,
  RequiredDataCodeSchema,
  RULE_CODES,
  type CrazyPlanSnapshot,
  type LocalDate,
  type PlanCheck,
  type PlanImportV1,
  type PlanPreparationSnapshot,
  type PlanWorkoutEdit,
  type RequiredDataCode,
  type ProfileRequiredItem,
  type RequiredDataItem,
  type RuleCode,
  type RuleResult,
  type RuleViolation,
} from '@run-planner/contracts';
import { BENCHMARK_RULES, checkBenchmarkValidity } from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { progressCapFraction } from '../goal/goal';
import { HALF_MARATHON_M } from '../distances';
import { addDays, daysBetween } from '../local-date';
import { CRAZY_PROGRESS_SUPPRESS_FLAGS } from '../plan/crazy-benchmark-flags';
import { buildImportedPlan } from '../plan/build-imported-plan';
import { generateCrazyPlan, type CrazyPlan } from '../plan/generate-crazy-plan';
import {
  generateStandardPlan,
  type StandardPlan,
  type StandardPlanWeek,
} from '../plan/generate-standard-plan';
import { planRevision } from '../plan/edit-plan';
import { distanceRules, STANDARD_PLAN_RULES as rules } from '../plan/plan-calendar';
import { availableSlots, taperReference } from '../plan/taper-reference';
import { averageWeeklyKm, weekdayIndex } from '../plan/standard-plan';
import {
  HARD_ZONES,
  isHardWorkout,
  type Purpose,
  type StandardWorkout,
  type Zone,
} from '../plan/workouts';
import { waivedReadinessItem } from '../profile/readiness';
import { trainingPaces, type PaceRange, type TrainingPaces } from '../vdot/training-paces';
import { timeAtVdot, vdotFromPerformance } from '../vdot/vdot';
import { VDOT_MIN } from '../vdot/vdot-table';
import { hrZones, type HrZone, type HrZones } from '../zones/hr-zones';
import { deepEqual } from './deep-equal';
import { VALIDATOR_RULES } from './rule-meta';

/** Theo từng mục T11 hoặc theo nhóm từ các adapter V01 hiện có. */
export type PlanReadiness =
  | { readonly requiredItems: readonly Pick<ProfileRequiredItem, 'code' | 'status'>[] }
  | { readonly requiredData: readonly RequiredDataItem[] | null };

export type PlanUnderCheck = {
  /** Chỉ dẫn sửa bài, V13 phát lại cùng snapshot (T26). */
  readonly edits?: readonly PlanWorkoutEdit[];
} & (
  | {
      readonly kind: 'standard';
      readonly plan: StandardPlan;
      readonly snapshot: PlanPreparationSnapshot;
    }
  | {
      readonly kind: 'import';
      readonly plan: StandardPlan;
      readonly snapshot: PlanPreparationSnapshot;
      readonly document: PlanImportV1;
    }
  | { readonly kind: 'crazy'; readonly plan: CrazyPlan; readonly snapshot: CrazyPlanSnapshot }
);

const PURPOSES = [
  'aerobic_endurance',
  'long_endurance',
  'recovery',
  'running_economy',
  'lactate_threshold',
  'vo2max',
  'race_specific',
  'benchmark_test',
] as const satisfies readonly Purpose[];

const HOURS_PER_DAY = 24;

interface Outcome {
  readonly actual: number | null;
  readonly threshold: RuleResult['threshold'];
  readonly violations: readonly RuleViolation[];
  readonly applicable?: boolean;
  readonly benchmarkAgeWaiverDays?: number;
}

type ValidationPurpose = 'plan_review' | 'active_workout_edit';

type Context = PlanUnderCheck & {
  readonly readiness: PlanReadiness;
  readonly purpose: ValidationPurpose;
  readonly workouts: readonly { workout: StandardWorkout; weekIndex: number }[];
  readonly weekDistanceM: readonly number[];
  readonly fullWeekM: readonly number[];
  readonly hardDates: readonly LocalDate[];
  readonly completedTest: LocalDate | null;
};

const max = (value: number) => ({ min: null, max: value });
const min = (value: number) => ({ min: value, max: null });

function violation(
  reason: RuleViolation['reason'],
  at: { weekIndex?: number; date?: LocalDate } = {},
  values: {
    actual?: number | null;
    threshold?: RuleViolation['threshold'];
    item?: RuleViolation['item'];
  } = {},
): RuleViolation {
  return {
    reason,
    weekIndex: at.weekIndex ?? null,
    date: at.date ?? null,
    actual: values.actual ?? null,
    threshold: values.threshold ?? null,
    ...(values.item ? { item: values.item } : {}),
  };
}

export { isHardWorkout };

function context(
  input: PlanUnderCheck,
  readiness: PlanReadiness,
  purpose: ValidationPurpose,
): Context {
  const { kind, plan, snapshot } = input;
  const workouts = plan.weeks.flatMap((week, weekIndex) =>
    week.workouts.map((workout) => ({ workout, weekIndex })),
  );
  const weekDistanceM = plan.weeks.map((week) =>
    week.workouts.reduce((sum, workout) => sum + workout.distanceM, 0),
  );
  // Km quy đổi đủ tuần (spec §4.1). Tuần không có ngày rảnh dùng km mục tiêu do bộ sinh ghi.
  const fullWeekM = plan.weeks.map((week, index) => {
    const slots = availableSlots(snapshot, week.startDate, week.endDate);
    return slots === 0
      ? week.fullWeekDistanceM
      : (weekDistanceM[index]! * snapshot.availability.length) / slots;
  });
  const hardDates = workouts
    .filter(({ workout }) => isHardWorkout(workout, snapshot.longRunWeekday))
    .map(({ workout }) => workout.date)
    .sort();
  const benchmarkDate = snapshot.benchmark?.date;
  const completedTest =
    kind === 'crazy' &&
    plan.benchmark.status === 'reuse' &&
    benchmarkDate &&
    (benchmarkDate === snapshot.today || benchmarkDate === snapshot.completedTestDate) &&
    daysBetween(benchmarkDate, snapshot.today) <= 1 &&
    daysBetween(benchmarkDate, plan.taper.startDate) >= 2
      ? benchmarkDate
      : null;
  if (completedTest) hardDates.unshift(completedTest);
  return {
    ...input,
    readiness,
    purpose,
    workouts,
    weekDistanceM,
    fullWeekM,
    hardDates,
    completedTest,
  };
}

/** Spec §1.1 và T11, câu trả lời 5: nhiệt ngày race luôn nằm ngoài cổng. */
const LEGACY_REQUIRED_DATA = RequiredDataCodeSchema.options.filter(
  (code) => code !== 'race_forecast',
);

/** DTO PlanCheck vẫn dùng mã nhóm. DTO hồ sơ T11 báo chi tiết đến từng mục. */
const PROFILE_V01_GROUPS = {
  race: 'race',
  weekly_km: 'training_history',
  weekly_run_count: 'training_history',
  longest_run: 'training_history',
  benchmark: 'benchmark',
  heart_rate: 'heart_rate',
  resting_hr: 'heart_rate',
  availability: 'availability',
  gym: 'gym',
  pain: 'injury',
  injury: 'injury',
  par_q: 'par_q',
} as const satisfies Record<ProfileRequiredItem['code'], RequiredDataCode>;

function v01({ plan, snapshot, readiness, purpose }: Context): Outcome {
  const codes =
    'requiredItems' in readiness
      ? ProfileRequiredCodeSchema.options.map((code) => ({ code, item: PROFILE_V01_GROUPS[code] }))
      : LEGACY_REQUIRED_DATA.map((code) => ({ code, item: code }));
  const items = 'requiredItems' in readiness ? readiness.requiredItems : readiness.requiredData;
  const threshold = min(codes.length);
  if (items === null) {
    return { actual: null, threshold, violations: [violation('REQUIRED_DATA_UNCHECKED')] };
  }
  const status = new Map(items.map(({ code, status }) => [code, status]));
  const violations: RuleViolation[] = [];
  const reported = new Set<string>();
  let actual = codes.length;
  const branch =
    plan.status === 'benchmark_pending' || plan.status === 'easy_only' ? plan.status : 'full';
  let benchmarkAgeWaiverDays: number | undefined;
  for (const { code, item } of codes) {
    if (waivedReadinessItem(code, branch, snapshot.parQPositive, snapshot.planMode)) continue;
    const value = status.get(code) ?? 'missing';
    if (value === 'ok') continue;
    actual--;
    if (purpose === 'active_workout_edit' && code === 'benchmark' && value === 'expired') {
      benchmarkAgeWaiverDays = BENCHMARK_RULES.maxAgeDays;
      continue;
    }
    const reason = value === 'expired' ? 'DATA_EXPIRED' : 'DATA_MISSING';
    const key = `${reason}:${item}`;
    if (reported.has(key)) continue;
    reported.add(key);
    violations.push(violation(reason, {}, { item }));
  }
  return benchmarkAgeWaiverDays === undefined
    ? { actual, threshold, violations }
    : { actual, threshold: min(codes.length - 1), violations, benchmarkAgeWaiverDays };
}

function v02({ kind, plan, snapshot, workouts }: Context): Outcome {
  const { benchmark, parQPositive, today } = snapshot;
  if (parQPositive) {
    // PAR-Q+ dương: chỉ chạy E, không test hết sức (spec §1.1). Chạy dài E vẫn là E.
    const hard = workouts.filter(({ workout }) =>
      workout.segments.some(({ zone }) => HARD_ZONES.includes(zone)),
    );
    return {
      actual: hard.length,
      threshold: max(0),
      violations: hard.map(({ workout, weekIndex }) =>
        violation('EASY_ONLY_HAS_HARD', { weekIndex, date: workout.date }),
      ),
    };
  }
  const usable = benchmark !== null && checkBenchmarkValidity(benchmark, today).usable;
  const isCrazy = kind === 'crazy';
  const usesBenchmark = usable && (!isCrazy || plan.benchmark.status === 'reuse');
  const tests = (
    isCrazy
      ? workouts.map(({ workout }) => workout)
      : // Chế độ Cơ bản xếp test ở tuần 2 (spec §1.3), nên tìm trong hai tuần đầu.
        plan.weeks.slice(0, snapshot.planMode === 'basic' ? 2 : 1).flatMap((week) => week.workouts)
  ).filter(({ purpose }) => purpose === 'benchmark_test').length;
  // Crazy cho phép chạy E khi không còn cửa sổ để test. V13 sinh lại từ snapshot để kiểm nhánh này.
  if (
    isCrazy &&
    plan.status === 'easy_only' &&
    plan.benchmark.status === 'none' &&
    workouts.every(({ workout }) => workout.segments.every(({ zone }) => zone === 'E'))
  ) {
    return { actual: null, threshold: min(1), violations: [], applicable: false };
  }
  return {
    actual: usesBenchmark ? 1 : tests,
    threshold: min(1),
    violations:
      usesBenchmark || tests > 0 ? [] : [violation('BENCHMARK_TEST_MISSING', { weekIndex: 0 })],
  };
}

function v03({ plan, snapshot }: Context): Outcome {
  const expectedM = averageWeeklyKm(snapshot.weeklyKm) * 1000;
  const actualM = plan.avgWeeklyKm * 1000;
  return {
    actual: actualM,
    threshold: { min: expectedM, max: expectedM },
    violations:
      actualM === expectedM
        ? []
        : [violation('BASELINE_MISMATCH', {}, { actual: actualM, threshold: max(expectedM) })],
  };
}

function v04({ snapshot, fullWeekM, plan }: Context): Outcome {
  // Cửa sổ đầu lấy mốc V03 (spec §4.1); so bằng nhân 100 và 130 để tránh lỗi làm tròn của 1,3.
  const baselineM = Math.floor(averageWeeklyKm(snapshot.weeklyKm) * 1000);
  const history = [baselineM, baselineM, baselineM, ...fullWeekM];
  const threshold = max(rules.twoWeekGrowthPercent / 100);
  let worst: number | null = null;
  const violations: RuleViolation[] = [];
  for (let index = 0; index < fullWeekM.length; index += 1) {
    const [older, previous, last, current] = history.slice(index, index + 4) as [
      number,
      number,
      number,
      number,
    ];
    const before = older + previous;
    const after = last + current;
    if (before === 0 && after === 0) continue;
    const ratio = before === 0 ? null : after / before;
    if (ratio !== null) worst = worst === null ? ratio : Math.max(worst, ratio);
    if (after * 100 >= before * rules.twoWeekGrowthPercent) {
      violations.push(
        violation(
          'TWO_WEEK_GROWTH',
          { weekIndex: index, date: plan.weeks[index]!.startDate },
          { actual: ratio, threshold },
        ),
      );
    }
  }
  // Tăng từ 0 là cửa sổ xấu nhất nhưng không tính được tỉ lệ.
  const actual = violations.some((entry) => entry.actual === null) ? null : worst;
  return { actual, threshold, violations };
}

function v05({ plan }: Context): Outcome {
  let worst: number | null = null;
  const violations: RuleViolation[] = [];
  plan.weeks.forEach((week, weekIndex) => {
    const segments = week.workouts.flatMap(({ segments }) => segments);
    const totalS = segments.reduce((sum, { durationS }) => sum + durationS, 0);
    if (totalS === 0) return;
    const easyS = segments
      .filter(({ zone }) => zone === 'E')
      .reduce((sum, { durationS }) => sum + durationS, 0);
    const percent = (easyS * 100) / totalS;
    worst = worst === null ? percent : Math.min(worst, percent);
    if (easyS * 100 < totalS * rules.easyTimePercent) {
      violations.push(
        violation(
          'EASY_TIME_LOW',
          { weekIndex, date: week.startDate },
          { actual: percent, threshold: min(rules.easyTimePercent) },
        ),
      );
    }
  });
  return { actual: worst, threshold: min(rules.easyTimePercent), violations };
}

function v06({ plan, snapshot }: Context): Outcome {
  let worst = 0;
  const violations: RuleViolation[] = [];
  plan.weeks.forEach((week, weekIndex) => {
    const hard = week.workouts.filter((workout) =>
      isHardWorkout(workout, snapshot.longRunWeekday),
    ).length;
    worst = Math.max(worst, hard);
    if (hard > rules.maxHardPerWeek) {
      violations.push(
        violation(
          'TOO_MANY_HARD',
          { weekIndex, date: week.startDate },
          { actual: hard, threshold: max(rules.maxHardPerWeek) },
        ),
      );
    }
  });
  return { actual: worst, threshold: max(rules.maxHardPerWeek), violations };
}

function weekOf(plan: Context['plan'], date: LocalDate): number | undefined {
  const index = plan.weeks.findIndex(
    ({ startDate, endDate }) => date >= startDate && date <= endDate,
  );
  return index === -1 ? undefined : index;
}

function v07({ plan, snapshot, hardDates }: Context): Outcome {
  // Race là mốc nặng (Penn duyệt 2026-12-10). Lịch chỉ có ngày: 2 ngày lịch = 48 giờ (§4.1).
  const dates = [...hardDates, snapshot.race.date];
  const limitH = rules.heavyGapDays * HOURS_PER_DAY;
  let worst: number | null = null;
  const violations: RuleViolation[] = [];
  for (let index = 1; index < dates.length; index += 1) {
    const gapH = daysBetween(dates[index - 1]!, dates[index]!) * HOURS_PER_DAY;
    worst = worst === null ? gapH : Math.min(worst, gapH);
    if (gapH < limitH) {
      violations.push(
        violation(
          'HARD_TOO_CLOSE',
          { weekIndex: weekOf(plan, dates[index]!), date: dates[index]! },
          { actual: gapH, threshold: min(limitH) },
        ),
      );
    }
  }
  return { actual: worst, threshold: min(limitH), violations };
}

function legGymDates(snapshot: PlanPreparationSnapshot): LocalDate[] {
  // Tính lại từ lịch gym cố định, gồm cả hôm trước ngày bắt đầu (ảnh hưởng bài nặng hôm nay).
  const dates: LocalDate[] = [];
  const start = addDays(snapshot.today, -1);
  for (let offset = 0; offset < daysBetween(start, snapshot.race.date); offset += 1) {
    const date = addDays(start, offset);
    if (
      snapshot.legGymWeekdays.includes(weekdayIndex(date) + 1) &&
      daysBetween(date, snapshot.race.date) > rules.legGymStopDays
    ) {
      dates.push(date);
    }
  }
  return dates;
}

function v08({ plan, snapshot, hardDates }: Context): Outcome {
  const violations: RuleViolation[] = [];
  const legs = legGymDates(snapshot);
  for (const hard of hardDates) {
    const gym = legs.find((date) => {
      const gap = daysBetween(date, hard);
      return gap >= 0 && gap < rules.heavyGapDays;
    });
    if (gym) {
      violations.push(
        violation(
          'LEG_GYM_BEFORE_HARD',
          { weekIndex: weekOf(plan, hard), date: hard },
          {
            actual: daysBetween(gym, hard) * HOURS_PER_DAY,
            threshold: min(rules.heavyGapDays * HOURS_PER_DAY),
          },
        ),
      );
    }
  }
  plan.weeks.forEach((week, weekIndex) => {
    for (const { date, kind } of week.gym) {
      if (kind === 'legs' && daysBetween(date, snapshot.race.date) <= rules.legGymStopDays) {
        violations.push(
          violation(
            'LEG_GYM_BEFORE_RACE',
            { weekIndex, date },
            {
              actual: daysBetween(date, snapshot.race.date),
              threshold: min(rules.legGymStopDays + 1),
            },
          ),
        );
      }
    }
  });
  return { actual: violations.length, threshold: max(0), violations };
}

function taperReferenceM(ctx: Context): number {
  const { kind, plan, snapshot, fullWeekM } = ctx;
  const testWorkout = ctx.workouts.find(({ workout }) => workout.purpose === 'benchmark_test');
  const testDate = testWorkout?.workout.date ?? ctx.completedTest;
  return taperReference(snapshot, plan.weeks, fullWeekM, kind === 'crazy' ? { testDate } : null);
}

function isTaperWeek(week: StandardPlanWeek): boolean {
  return week.periods.some(({ phase }) => phase === 'taper');
}

function v09(ctx: Context): Outcome {
  const { kind, plan, snapshot, workouts } = ctx;
  const distance = distanceRules(snapshot.race.distanceM);
  const violations: RuleViolation[] = [];
  const taperDays = daysBetween(plan.taper.startDate, snapshot.race.date);
  const expectedDays =
    distance &&
    (kind === 'crazy'
      ? Math.min(distance.taperDays, daysBetween(snapshot.today, snapshot.race.date))
      : distance.taperDays);
  if (taperDays !== expectedDays) {
    violations.push(
      violation(
        'TAPER_LENGTH',
        { date: plan.taper.startDate },
        {
          actual: taperDays,
          threshold: expectedDays === undefined ? null : { min: expectedDays, max: expectedDays },
        },
      ),
    );
  }
  const lastDay = addDays(snapshot.race.date, -1);
  const slots = availableSlots(snapshot, plan.taper.startDate, lastDay);
  const baselineM = (taperReferenceM(ctx) * slots) / snapshot.availability.length;
  const taperM = workouts
    .filter(({ workout }) => workout.date >= plan.taper.startDate)
    .reduce((sum, { workout }) => sum + workout.distanceM, 0);
  const keptPercent = baselineM === 0 ? null : (taperM * 100) / baselineM;
  const threshold = { min: rules.taperMinVolumePercent, max: rules.taperMaxVolumePercent };
  const at = { weekIndex: weekOf(plan, plan.taper.startDate), date: plan.taper.startDate };
  if (taperM === 0 || taperM < (baselineM * rules.taperMinVolumePercent) / 100) {
    violations.push(violation('TAPER_VOLUME_LOW', at, { actual: keptPercent, threshold }));
  } else if (taperM > (baselineM * rules.taperMaxVolumePercent) / 100) {
    violations.push(violation('TAPER_VOLUME_HIGH', at, { actual: keptPercent, threshold }));
  }
  return { actual: keptPercent, threshold, violations };
}

/** Ngày mới của các bài người dùng đã dời khỏi ngày engine xếp (edit có `date` khác ngày gốc). */
function movedDates(ctx: Context): ReadonlySet<LocalDate> {
  if (!ctx.edits?.length) return new Set();
  const base =
    ctx.kind === 'import'
      ? buildImportedPlan(ctx.snapshot, ctx.document)
      : ctx.kind === 'crazy'
        ? generateCrazyPlan(ctx.snapshot)
        : generateStandardPlan(ctx.snapshot);
  // Không phát lại được lịch gốc thì không miễn gì; V13 báo lỗi riêng.
  if (!base.ok) return new Set();
  const original = base.value.weeks.flatMap(({ workouts }) => workouts.map(({ date }) => date));
  return new Set(
    ctx.edits.filter(({ seq, date }) => original[seq - 1] !== date).map(({ date }) => date),
  );
}

function v10(ctx: Context): Outcome {
  const { snapshot, workouts } = ctx;
  const slots = new Map(
    snapshot.availability.map(({ weekday, maxMinutes }) => [weekday, maxMinutes]),
  );
  // Ngoại lệ T78: bài người dùng tự dời sang ngày ngoài lịch tập dùng trần phút lớn nhất của lịch.
  const moved = movedDates(ctx);
  const widest = Math.max(0, ...slots.values());
  const violations: RuleViolation[] = [];
  for (const { workout, weekIndex } of workouts) {
    const maxMinutes =
      slots.get(weekdayIndex(workout.date) + 1) ??
      (moved.has(workout.date) && widest > 0 ? widest : undefined);
    const at = { weekIndex, date: workout.date };
    if (
      maxMinutes === undefined ||
      workout.date < snapshot.today ||
      workout.date >= snapshot.race.date
    ) {
      violations.push(violation('OUTSIDE_AVAILABILITY', at));
    } else if (workout.durationS > maxMinutes * 60) {
      violations.push(
        violation('OVER_MAX_DURATION', at, {
          actual: workout.durationS,
          threshold: max(maxMinutes * 60),
        }),
      );
    }
  }
  return { actual: violations.length, threshold: max(0), violations };
}

function expectedPaces(snapshot: PlanPreparationSnapshot): TrainingPaces | null {
  const { benchmark, today } = snapshot;
  if (!benchmark || !checkBenchmarkValidity(benchmark, today).usable) return null;
  const vdot = vdotFromPerformance(benchmark);
  if (!vdot.ok) return null;
  const paces = trainingPaces(vdot.value.vdot);
  return paces.ok ? paces.value : null;
}

/**
 * Dải pace theo vùng, tính lại độc lập với bộ sinh (spec §2.1, §4.1). HM: đầu nhanh từ bảng
 * thời gian HM tại VDOT hiện tại, đầu chậm tại VDOT thấp hơn một điểm, trong miền bảng.
 */
function zonePace(paces: TrainingPaces, zone: Zone): PaceRange | null {
  const perKm = (vdot: number) =>
    Math.ceil(timeAtVdot(HALF_MARATHON_M, vdot) / (HALF_MARATHON_M / 1000));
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
      return { fastS: perKm(paces.vdot), slowS: perKm(Math.max(VDOT_MIN, paces.vdot - 1)) };
    case 'test':
      return null;
  }
}

/**
 * Vùng nhịp tim theo vùng tập (spec §4.1): HRmax dùng Daniels E/M/T; LTHR dùng Friel với
 * E = Z1–Z2, M = Z3, T = Z4. I, R, HM và test không có dải nhịp tim.
 */
function zoneHr(hr: HrZones | null, zone: Zone): HrZone | null {
  if (!hr || (zone !== 'E' && zone !== 'M' && zone !== 'T')) return null;
  const named = (name: string) => hr.zones.find((z) => z.name === name) ?? null;
  if (hr.basis === 'hrmax') return named(zone);
  if (zone === 'M') return named('Z3');
  if (zone === 'T') return named('Z4');
  const z1 = named('Z1');
  const z2 = named('Z2');
  return z1 && z2 ? { ...z1, name: 'Z1–Z2', pctMax: z2.pctMax, maxBpm: z2.maxBpm } : null;
}

/** Spec §1.1/§4.1: E chưa có pace chấm RPE 2–3, test hết sức RPE 9–10. */
const EASY_RPE = { min: 2, max: 3 };
const TEST_RPE = { min: 9, max: 10 };

function v11({ snapshot, workouts }: Context): Outcome {
  const paces = expectedPaces(snapshot);
  const zones = hrZones(snapshot.heartRate);
  const hr = zones.ok ? zones.value : null;
  const violations: RuleViolation[] = [];
  for (const { workout, weekIndex } of workouts) {
    const at = { weekIndex, date: workout.date };
    for (const { zone, target } of workout.segments) {
      if (target.method === 'pace') {
        // PAR-Q+ dương: E chấm theo nhịp tim hoặc RPE, không theo pace (spec §1.1).
        const expected =
          paces && !(snapshot.parQPositive && zone === 'E') ? zonePace(paces, zone) : null;
        if (!expected) violations.push(violation('TARGET_WITHOUT_SOURCE', at));
        else if (!deepEqual(expected, target.pace)) violations.push(violation('PACE_MISMATCH', at));
      } else if (target.method === 'heart_rate') {
        const expected = zoneHr(hr, zone);
        if (!expected) violations.push(violation('TARGET_WITHOUT_SOURCE', at));
        else if (!deepEqual(expected, target.zone)) violations.push(violation('HR_MISMATCH', at));
      } else {
        const expected =
          zone === 'test' ? TEST_RPE : zone === 'E' && !zoneHr(hr, 'E') ? EASY_RPE : null;
        // E có vùng nhịp tim thì phải chấm theo nhịp tim, không dùng RPE.
        if (!expected) {
          violations.push(violation(zone === 'E' ? 'HR_MISMATCH' : 'TARGET_WITHOUT_SOURCE', at));
        } else if (target.min !== expected.min || target.max !== expected.max) {
          violations.push(violation('TARGET_WITHOUT_SOURCE', at));
        }
      }
    }
  }
  return { actual: violations.length, threshold: max(0), violations };
}

function v12({ kind, plan, snapshot }: Context): Outcome {
  const goal = plan.goal;
  const progress = goal?.steps.find(({ code }) => code === 'PROGRESS');
  const conversion = goal?.steps.find(({ code }) => code.startsWith('CONVERSION_'));
  if (!goal || !progress || !conversion) {
    return { actual: null, threshold: max(0), violations: [], applicable: false };
  }
  let cap: number;
  if (kind === 'crazy') {
    const goalDate = snapshot.completedTestDate ?? snapshot.today;
    const flags = snapshot.benchmark
      ? checkBenchmarkValidity(snapshot.benchmark, snapshot.today).flags
      : [];
    cap =
      plan.taper.startDate === snapshot.today ||
      flags.some(({ code }) => CRAZY_PROGRESS_SUPPRESS_FLAGS.has(code))
        ? 0
        : progressCapFraction('crazy', daysBetween(goalDate, snapshot.race.date));
  } else {
    // Số tuần chất lượng không vượt số tuần thường (không hồi phục, không chứa taper) của plan.
    const normalWeeks = plan.weeks.filter((week) => !week.recovery && !isTaperWeek(week)).length;
    const qualityWeeks = Math.min(plan.qualityWeeks, normalWeeks);
    cap = progressCapFraction('standard', goal.daysToRace, qualityWeeks);
  }
  const allowedS = Math.floor(conversion.deltaS * cap);
  const actualS = Math.max(0, -progress.deltaS);
  return {
    actual: actualS,
    threshold: max(allowedS),
    violations:
      actualS > allowedS
        ? [violation('PROGRESS_OVER_CAP', {}, { actual: actualS, threshold: max(allowedS) })]
        : [],
  };
}

function v13(ctx: Context): Outcome {
  const { kind, plan, snapshot } = ctx;
  const threshold = { min: ENGINE_VERSION, max: ENGINE_VERSION };
  if (plan.engineVersion !== ENGINE_VERSION) {
    return {
      actual: plan.engineVersion,
      threshold,
      violations: [
        violation('ENGINE_VERSION_CHANGED', {}, { actual: plan.engineVersion, threshold }),
      ],
    };
  }
  const revise = planRevision(snapshot, ctx.edits);
  const regenerated =
    kind === 'import'
      ? buildImportedPlan(snapshot, ctx.document, revise)
      : kind === 'crazy'
        ? generateCrazyPlan(ctx.snapshot, revise)
        : generateStandardPlan(snapshot, revise);
  return {
    actual: plan.engineVersion,
    threshold,
    violations:
      regenerated.ok && deepEqual(regenerated.value, plan) ? [] : [violation('NOT_REPRODUCIBLE')],
  };
}

function v14({ workouts, weekDistanceM }: Context): Outcome {
  const violations: RuleViolation[] = [];
  for (const { workout, weekIndex } of workouts) {
    const weekM = weekDistanceM[weekIndex]!;
    for (const [zone, percent, reason] of [
      ['T', rules.thresholdPercent, 'THRESHOLD_OVER'],
      ['I', rules.intervalPercent, 'INTERVAL_OVER'],
    ] as const) {
      const segments = workout.segments.filter((segment) => segment.zone === zone);
      const meters = segments.reduce((sum, segment) => sum + (segment.distanceM ?? 0), 0);
      const unmeasured = segments.some((segment) => segment.distanceM === null);
      if (unmeasured || meters * 100 > weekM * percent) {
        violations.push(
          violation(
            reason,
            { weekIndex, date: workout.date },
            {
              actual: unmeasured || weekM === 0 ? null : (meters * 100) / weekM,
              threshold: max(percent),
            },
          ),
        );
      }
    }
  }
  return { actual: violations.length, threshold: max(0), violations };
}

function v15({ workouts }: Context): Outcome {
  const violations: RuleViolation[] = [];
  for (const { workout, weekIndex } of workouts) {
    const { trace } = workout;
    const methods = new Set(workout.segments.map(({ target }) => target.method));
    const complete =
      (PURPOSES as readonly string[]).includes(workout.purpose) &&
      trace.purpose === workout.purpose &&
      (!methods.has('pace') || trace.pace_source !== null) &&
      (!methods.has('heart_rate') || trace.hr_source !== null) &&
      trace.volume_rule !== undefined &&
      trace.placement !== undefined &&
      trace.rules.length > 0;
    if (!complete)
      violations.push(violation('TRACE_INCOMPLETE', { weekIndex, date: workout.date }));
  }
  return { actual: violations.length, threshold: max(0), violations };
}

const CHECKS: Record<RuleCode, (ctx: Context) => Outcome> = {
  V01: v01,
  V02: v02,
  V03: v03,
  V04: v04,
  V05: v05,
  V06: v06,
  V07: v07,
  V08: v08,
  V09: v09,
  V10: v10,
  V11: v11,
  V12: v12,
  V13: v13,
  V14: v14,
  V15: v15,
};

/** Spec §7 (T16). Thuần và tất định: chạy lại 15 quy tắc, không tin cờ của bộ sinh. */
export function validatePlan(
  input: PlanUnderCheck,
  readiness: PlanReadiness,
  purpose: ValidationPurpose = 'plan_review',
): PlanCheck {
  const ctx = context(input, readiness, purpose);
  const results = RULE_CODES.map((code): RuleResult => {
    const meta = VALIDATOR_RULES[code];
    const outcome = CHECKS[code](ctx);
    return {
      code,
      status:
        outcome.applicable === false
          ? 'not_applicable'
          : outcome.violations.length > 0
            ? 'fail'
            : 'pass',
      severity: meta.severity,
      evidence: meta.evidence,
      sources: [...meta.sources],
      unit: meta.unit,
      actual: outcome.actual,
      threshold: outcome.threshold,
      violations: [...outcome.violations],
      ...(outcome.benchmarkAgeWaiverDays === undefined
        ? {}
        : { benchmarkAgeWaiverDays: outcome.benchmarkAgeWaiverDays }),
    };
  });
  return { engineVersion: ENGINE_VERSION, results, approvable: isApprovable(results) };
}

export function isApprovable(results: readonly RuleResult[]): boolean {
  return results.every(({ severity, status }) => severity !== 'block' || status !== 'fail');
}
