import {
  LocalDateSchema,
  PlanCheckSchema,
  PlanPreparationSnapshotSchema,
  ProfileRequiredCodeSchema,
  type PlanPreparationSnapshot,
  type RequiredDataItem,
  type RuleCode,
  type RuleViolationReason,
} from '@run-planner/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BENCHMARK_RULES } from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays, daysBetween } from '../local-date';
import { generateStandardPlan, type StandardPlan } from '../plan/generate-standard-plan';
import { STANDARD_PLAN_RULES } from '../plan/plan-calendar';
import { weekdayIndex } from '../plan/standard-plan';
import { isApprovable, validatePlan, type PlanReadiness } from './validate-plan';

type Mutable<T> = T extends string | number | boolean | null | undefined
  ? T
  : T extends readonly (infer U)[]
    ? Mutable<U>[]
    : T extends object
      ? { -readonly [K in keyof T]: Mutable<T[K]> }
      : T;
type Draft = Mutable<StandardPlan>;

const today = LocalDateSchema.parse('2026-12-14');
const benchmark = {
  date: '2026-12-12',
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};
const snapshotOf = (overrides: Record<string, unknown> = {}, distanceM = 10000, days = 70) =>
  PlanPreparationSnapshotSchema.parse({
    today,
    race: { distanceM, date: addDays(today, days) },
    benchmark,
    weeklyKm: Array.from({ length: 12 }, () => 45),
    longestRunKm: 16,
    availability: [1, 2, 3, 4, 5, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
    longRunWeekday: 7,
    legGymWeekdays: [],
    upperGymWeekdays: [],
    heartRate: { measuredHrMax: 190 },
    parQPositive: false,
    ...overrides,
  });

const ALL_DATA: readonly RequiredDataItem[] = (
  [
    'race',
    'race_forecast',
    'training_history',
    'benchmark',
    'heart_rate',
    'availability',
    'gym',
    'injury',
    'par_q',
  ] as const
).map((code) => ({ code, status: 'ok' }));
const ready: PlanReadiness = { requiredData: ALL_DATA };

function planOf(snapshot: PlanPreparationSnapshot): StandardPlan {
  const result = generateStandardPlan(snapshot);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const base = snapshotOf();
const basePlan = planOf(base);
const draft = (plan: StandardPlan = basePlan) => JSON.parse(JSON.stringify(plan)) as Draft;

function result(code: RuleCode, plan: StandardPlan | Draft, snapshot = base, readiness = ready) {
  const check = validatePlan({ kind: 'standard', plan: plan as StandardPlan, snapshot }, readiness);
  return check.results.find((r) => r.code === code)!;
}

function expectFail(
  code: RuleCode,
  reason: RuleViolationReason,
  plan: StandardPlan | Draft,
  snapshot = base,
  readiness = ready,
) {
  const r = result(code, plan, snapshot, readiness);
  expect(r.status).toBe('fail');
  expect(r.violations.map((v) => v.reason)).toContain(reason);
  return r;
}

/** Buổi có đoạn chất lượng `zone` đầu tiên, kèm chỉ số tuần. */
function findWorkout(plan: Draft, zone: string) {
  for (const [weekIndex, week] of plan.weeks.entries()) {
    const workout = week.workouts.find(({ segments }) => segments.some((s) => s.zone === zone));
    if (workout) return { week, weekIndex, workout };
  }
  throw new Error(`không có buổi ${zone}`);
}

describe('validatePlan', () => {
  it('plan T14 đủ dữ liệu qua cả 15 quy tắc, DTO đúng contract và tất định', () => {
    const check = validatePlan({ kind: 'standard', plan: basePlan, snapshot: base }, ready);
    expect(PlanCheckSchema.parse(check)).toEqual(check);
    expect(check.results.filter(({ status }) => status !== 'pass')).toEqual([]);
    expect(check.approvable).toBe(true);
    expect(
      JSON.stringify(validatePlan({ kind: 'standard', plan: basePlan, snapshot: base }, ready)),
    ).toBe(JSON.stringify(check));
  });

  it('V01: chưa kiểm được dữ liệu, thiếu hoặc quá hạn thì Chặn', () => {
    expectFail('V01', 'REQUIRED_DATA_UNCHECKED', basePlan, base, { requiredData: null });
    const r = expectFail('V01', 'DATA_EXPIRED', basePlan, base, {
      requiredData: ALL_DATA.map((item) =>
        item.code === 'training_history' ? { ...item, status: 'expired' } : item,
      ),
    });
    expect(r.violations[0]?.item).toBe('training_history');
    expect(r.actual).toBe(7);
    const missing = expectFail('V01', 'DATA_MISSING', basePlan, base, {
      requiredData: [{ code: 'race', status: 'ok' }],
    });
    expect(missing.violations).toHaveLength(7);
    // T11, câu trả lời 5: thiếu hoặc quá hạn dự báo nhiệt vẫn sinh được plan.
    const noForecast = ALL_DATA.filter(({ code }) => code !== 'race_forecast');
    expect(result('V01', basePlan, base, { requiredData: noForecast }).status).toBe('pass');
    expect(
      result('V01', basePlan, base, {
        requiredData: [...noForecast, { code: 'race_forecast', status: 'expired' }],
      }).status,
    ).toBe('pass');
    expect(
      validatePlan({ kind: 'standard', plan: basePlan, snapshot: base }, { requiredData: null })
        .approvable,
    ).toBe(false);
  });

  it('V01: gộp vi phạm cùng mục và mã, vẫn đếm đủ 12 mục hồ sơ', () => {
    const rule = result('V01', basePlan, base, {
      requiredItems: ProfileRequiredCodeSchema.options.map((code) => ({
        code,
        status:
          code === 'weekly_km' || code === 'weekly_run_count'
            ? 'missing'
            : code === 'longest_run'
              ? 'expired'
              : 'ok',
      })),
    });
    expect(rule.actual).toBe(9);
    expect(rule.violations.map(({ reason, item }) => ({ reason, item }))).toEqual([
      { reason: 'DATA_MISSING', item: 'training_history' },
      { reason: 'DATA_EXPIRED', item: 'training_history' },
    ]);
  });

  it.each([
    ['expired', 'ok', true],
    ['missing', 'ok', false],
    ['expired', 'expired', false],
  ] as const)(
    'T51: sửa bài đang áp dụng với mốc %s và nhịp tim %s',
    (benchmark, heartRate, allowed) => {
      const input = { kind: 'standard', plan: basePlan, snapshot: base } as const;
      const readiness: PlanReadiness = {
        requiredItems: ProfileRequiredCodeSchema.options.map((code) => ({
          code,
          status: code === 'benchmark' ? benchmark : code === 'heart_rate' ? heartRate : 'ok',
        })),
      };
      const regular = validatePlan(input, readiness);
      expect(regular.approvable).toBe(false);
      expect(regular.results[0]?.benchmarkAgeWaiverDays).toBeUndefined();
      const edited = validatePlan(input, readiness, 'active_workout_edit');
      expect(PlanCheckSchema.parse(edited)).toEqual(edited);
      expect(edited.approvable).toBe(allowed);
      expect(edited.results[0]).toMatchObject({
        actual: heartRate === 'ok' ? 11 : 10,
        status: allowed ? 'pass' : 'fail',
        threshold: { min: benchmark === 'expired' ? 11 : 12 },
      });
      expect(edited.results[0]?.benchmarkAgeWaiverDays).toBe(
        benchmark === 'expired' ? BENCHMARK_RULES.maxAgeDays : undefined,
      );
      expect(edited.results[1]).toEqual(regular.results[1]);
    },
  );

  it.each(['missing', 'expired'] as const)('V01: xét trạng thái %s theo nhánh', (status) => {
    const pending = snapshotOf({ benchmark: null });
    const pendingPlan = planOf(pending);
    const parQ = snapshotOf({ parQPositive: true, benchmark: null, heartRate: {} });
    const easy = planOf(parQ);
    const detailed = (
      ...unavailable: (typeof ProfileRequiredCodeSchema.options)[number][]
    ): PlanReadiness => ({
      requiredItems: ProfileRequiredCodeSchema.options.map((code) => ({
        code,
        status: unavailable.includes(code) ? status : 'ok',
      })),
    });
    const reason = status === 'missing' ? 'DATA_MISSING' : 'DATA_EXPIRED';
    expectFail('V01', reason, basePlan, base, detailed('benchmark'));
    expect(result('V01', pendingPlan, pending, detailed('benchmark')).status).toBe('pass');
    expectFail('V01', reason, pendingPlan, pending, detailed('benchmark', 'heart_rate'));
    expect(result('V01', easy, parQ, detailed('benchmark', 'heart_rate')).status).toBe('pass');
    expectFail('V01', reason, easy, parQ, detailed('benchmark', 'heart_rate', 'resting_hr'));
    expectFail('V01', 'DATA_MISSING', easy, parQ, { requiredItems: [] });
    expect(
      result('V01', easy, parQ, {
        requiredData: ALL_DATA.map((entry) =>
          entry.code === 'benchmark' || entry.code === 'heart_rate' ? { ...entry, status } : entry,
        ),
      }).status,
    ).toBe('pass');
  });

  it('V02: chưa có mốc thì tuần 1 phải có buổi test; PAR-Q+ dương thì không có bài nặng', () => {
    const pending = snapshotOf({ benchmark: null });
    const pendingPlan = planOf(pending);
    expect(result('V02', pendingPlan, pending).status).toBe('pass');
    const noTest = draft(pendingPlan);
    noTest.weeks[0]!.workouts = noTest.weeks[0]!.workouts.filter(
      ({ purpose }) => purpose !== 'benchmark_test',
    );
    expectFail('V02', 'BENCHMARK_TEST_MISSING', noTest, pending);

    const parQ = snapshotOf({ parQPositive: true });
    const easy = planOf(parQ);
    expect(result('V02', easy, parQ).status).toBe('pass');
    const withHard = draft(easy);
    withHard.weeks[1]!.workouts[0]!.segments[0]!.zone = 'T';
    expectFail('V02', 'EASY_ONLY_HAS_HARD', withHard, parQ);
  });

  it('V03: mốc km phải là trung bình 4 tuần, không phải tuần cao nhất', () => {
    const peak = snapshotOf({ weeklyKm: [...Array<number>(11).fill(40), 60] });
    const plan = draft(planOf(peak));
    expect(result('V03', plan, peak).status).toBe('pass');
    plan.avgWeeklyKm = 60;
    expectFail('V03', 'BASELINE_MISMATCH', plan, peak);
  });

  it('V04: hai tuần liên tiếp tăng từ 30% trở lên thì Chặn, kể cả ở cửa sổ đầu', () => {
    const plan = draft();
    const first = plan.weeks[0]!;
    // Thêm 60% mốc vào tuần đầu: (k0 + mốc) / (2 × mốc) ≥ 1,30.
    const extraM = 45_000 * 0.6;
    first.workouts[0]!.distanceM += extraM;
    const r = expectFail('V04', 'TWO_WEEK_GROWTH', plan);
    expect(r.violations[0]?.weekIndex).toBe(0);
    expect(r.threshold.max).toBe(1.3);
  });

  it('V04: đúng 1,30 cũng không đạt (ngưỡng nghiêm)', () => {
    const flat = snapshotOf({ weeklyKm: Array<number>(12).fill(40) });
    const plan = draft(planOf(flat));
    const week = plan.weeks[0]!;
    const total = week.workouts.reduce((sum, w) => sum + w.distanceM, 0);
    const slots = week.workouts.length;
    // Quy đổi đủ tuần = total × 6 / slots; đặt sao cho (k0 + mốc) = 1,3 × 2 × mốc.
    const targetFull = 40_000 * 1.6;
    week.workouts[0]!.distanceM += (targetFull * slots) / 6 - total;
    const r = expectFail('V04', 'TWO_WEEK_GROWTH', plan, flat);
    expect(r.violations[0]?.actual).toBeCloseTo(1.3, 9);
  });

  it('V04: tuần cụt không có ngày rảnh dùng km mục tiêu đủ tuần', () => {
    const sunday = snapshotOf({
      today: addDays(today, 6),
      availability: [2, 4, 6].map((weekday) => ({ weekday, maxMinutes: 120 })),
      longRunWeekday: 6,
    });
    const plan = draft(planOf(sunday));
    const first = plan.weeks[0]!;
    expect(first.startDate).toBe(sunday.today);
    expect(first.endDate).toBe(sunday.today);
    expect(first.workouts).toEqual([]);
    expect(first.fullWeekDistanceM).toBeGreaterThan(0);

    plan.weeks = [first];
    const expected = (45_000 + first.fullWeekDistanceM) / 90_000;
    expect(result('V04', plan, sunday)).toMatchObject({ actual: expected, status: 'pass' });
  });

  it('V04: tăng từ mốc 0 vẫn bị Chặn và không có tỉ lệ hữu hạn', () => {
    const zero = snapshotOf({ weeklyKm: Array<number>(12).fill(0) });
    const [first, ...weeks] = basePlan.weeks;
    const plan = { ...basePlan, weeks: [{ ...first!, workouts: [] }, ...weeks] };
    const r = expectFail('V04', 'TWO_WEEK_GROWTH', plan, zero);
    expect(r.actual).toBeNull();
    expect(r.violations[0]).toMatchObject({ weekIndex: 1, actual: null });
    expect(
      PlanCheckSchema.safeParse(validatePlan({ kind: 'standard', plan, snapshot: zero }, ready))
        .success,
    ).toBe(true);
  });

  it('V05: dưới 75% thời gian ở E trong một tuần thì Chặn', () => {
    const plan = draft();
    const { workout, weekIndex } = findWorkout(plan, 'T');
    workout.segments.find((s) => s.zone === 'T')!.durationS = 10 * 3600;
    const r = expectFail('V05', 'EASY_TIME_LOW', plan);
    expect(r.violations[0]?.weekIndex).toBe(weekIndex);
  });

  it('bài nặng: chạy dài trên 90 phút ở ngày chạy dài là bài nặng dù bộ sinh không đánh dấu', () => {
    const plan = draft();
    const all = plan.weeks.flatMap(({ workouts }) => workouts);
    const index = all.findIndex(
      (x, i) => weekdayIndex(x.date) === 6 && weekdayIndex(all[i + 1]?.date ?? x.date) === 0,
    );
    const sunday = all[index]!;
    const monday = all[index + 1]!;
    expect(daysBetween(sunday.date, monday.date)).toBe(1);
    for (const w of [sunday, monday]) {
      w.hard = false;
      w.segments = w.segments.map((s) => ({ ...s, zone: 'E' }));
    }
    monday.hard = true;
    sunday.durationS = 91 * 60;
    expectFail('V07', 'HARD_TOO_CLOSE', plan);
    sunday.durationS = 90 * 60;
    expect(result('V07', plan).violations.filter((v) => v.date === monday.date)).toEqual([]);
  });

  it('V06: hơn 3 bài nặng trong tuần thì Chặn', () => {
    const plan = draft();
    const week = plan.weeks.find((w) => w.workouts.length >= 4)!;
    for (const workout of week.workouts.slice(0, 4)) workout.hard = true;
    const r = expectFail('V06', 'TOO_MANY_HARD', plan);
    expect(r.actual).toBeGreaterThanOrEqual(4);
  });

  it('V07: hai bài nặng cách dưới 48 giờ, hoặc bài nặng sát race, thì Chặn', () => {
    const plan = draft();
    const { workout, week } = findWorkout(plan, 'T');
    const nextDay = week.workouts.find((w) => daysBetween(workout.date, w.date) === 1);
    expect(nextDay).toBeDefined();
    nextDay!.hard = true;
    const r = expectFail('V07', 'HARD_TOO_CLOSE', plan);
    expect(r.actual).toBe(24);

    const nearRace = draft();
    const last = nearRace.weeks.at(-1)!.workouts.at(-1)!;
    expect(daysBetween(last.date, nearRace.race.date)).toBeLessThan(2);
    last.hard = true;
    expectFail('V07', 'HARD_TOO_CLOSE', nearRace);
  });

  it('V08: gym chân cùng ngày hoặc ngay trước bài nặng, hay trong 7 ngày trước race, thì Chặn', () => {
    const { workout } = findWorkout(draft(), 'T');
    const dayBefore = weekdayIndex(addDays(workout.date, -1)) + 1;
    expectFail('V08', 'LEG_GYM_BEFORE_HARD', basePlan, { ...base, legGymWeekdays: [dayBefore] });

    const plan = draft();
    plan.weeks.at(-1)!.gym.push({ date: addDays(plan.race.date, -3), kind: 'legs' });
    expectFail('V08', 'LEG_GYM_BEFORE_RACE', plan);
  });

  it('V08: gym chân cách bài nặng đủ 2 ngày thì đạt', () => {
    const withGym = snapshotOf({ legGymWeekdays: [3] });
    expect(result('V08', planOf(withGym), withGym).status).toBe('pass');
  });

  it('V09: taper sai độ dài hoặc giữ ngoài 40–59% khối lượng thì Chặn', () => {
    const scale = (factor: number) => {
      const plan = draft();
      for (const week of plan.weeks)
        for (const w of week.workouts) if (w.date >= plan.taper.startDate) w.distanceM *= factor;
      return plan;
    };
    expectFail('V09', 'TAPER_VOLUME_HIGH', scale(2));
    expectFail('V09', 'TAPER_VOLUME_LOW', scale(0.5));
    const kept = result('V09', basePlan).actual!;
    expect(kept).toBeGreaterThanOrEqual(40);
    expect(kept).toBeLessThanOrEqual(59);

    const shifted = draft();
    shifted.taper.startDate = addDays(shifted.taper.startDate, 1);
    expectFail('V09', 'TAPER_LENGTH', shifted);
  });

  it.each([
    [0, 'TAPER_VOLUME_LOW'],
    [1, 'TAPER_VOLUME_HIGH'],
  ] as const)(
    'V09: thiếu mốc taper, %i mét chạy mỗi buổi vẫn bị Chặn và không có tỉ lệ',
    (meters, reason) => {
      const zero = snapshotOf({ weeklyKm: Array<number>(12).fill(0) });
      const plan = draft();
      for (const week of plan.weeks) {
        for (const workout of week.workouts) {
          workout.distanceM = workout.date >= plan.taper.startDate ? meters : 0;
        }
      }
      const r = expectFail('V09', reason, plan, zero);
      expect(r.actual).toBeNull();
      expect(r.violations).toContainEqual(expect.objectContaining({ reason, actual: null }));
    },
  );

  it('V10: buổi ngoài ngày rảnh hoặc dài hơn thời gian rảnh thì Chặn', () => {
    const plan = draft();
    plan.weeks[1]!.workouts[0]!.durationS = 121 * 60;
    expectFail('V10', 'OVER_MAX_DURATION', plan);

    const date = basePlan.weeks[1]!.workouts[0]!.date;
    const weekday = weekdayIndex(date) + 1;
    const fewer = { ...base, availability: base.availability.filter((s) => s.weekday !== weekday) };
    expectFail('V10', 'OUTSIDE_AVAILABILITY', basePlan, fewer);
  });

  it('V11: dải pace hoặc nhịp tim không truy về vùng tập thì Chặn', () => {
    const plan = draft();
    const segment = findWorkout(plan, 'T').workout.segments.find((s) => s.zone === 'T')!;
    if (segment.target.method !== 'pace') throw new Error('T phải có pace');
    segment.target.pace.fastS -= 1;
    expectFail('V11', 'PACE_MISMATCH', plan);

    const pending = snapshotOf({ benchmark: null });
    const hrPlan = draft(planOf(pending));
    const easy = hrPlan.weeks[1]!.workouts[0]!.segments[0]!;
    if (easy.target.method !== 'heart_rate') throw new Error('E chưa có pace phải dùng nhịp tim');
    const maxBpm = easy.target.zone.maxBpm;
    if (maxBpm === null) throw new Error('E phải có nhịp tim trần');
    easy.target.zone.maxBpm = maxBpm + 5;
    expectFail('V11', 'HR_MISMATCH', hrPlan, pending);

    const noSource = draft();
    const first = noSource.weeks[1]!.workouts[0]!.segments[0]!;
    noSource.weeks[1]!.workouts[0]!.segments[0] = {
      ...first,
      zone: 'R',
      target: { method: 'rpe', min: 5, max: 6 },
    };
    expectFail('V11', 'TARGET_WITHOUT_SOURCE', noSource);
  });

  it('V11: LTHR dùng Friel Z1–Z2 cho E, Z3 cho M, Z4 cho T', () => {
    const lthr = snapshotOf({ heartRate: { lthr: 170 }, benchmark: null }, HALF_MARATHON_M, 84);
    const plan = draft(planOf(lthr));
    expect(result('V11', plan, lthr).status).toBe('pass');
    const zones = plan.weeks
      .flatMap(({ workouts }) => workouts)
      .flatMap(({ segments }) => segments)
      .flatMap(({ zone, target }) => (target.method === 'heart_rate' ? [[zone, target.zone]] : []));
    expect(new Set(zones.map(([, z]) => (z as { name: string }).name))).toContain('Z1–Z2');
    const hrSegment = plan.weeks
      .flatMap(({ workouts }) => workouts)
      .flatMap(({ segments }) => segments)
      .find(({ target }) => target.method === 'heart_rate')!;
    if (hrSegment.target.method !== 'heart_rate') throw new Error('cần đoạn nhịp tim');
    hrSegment.target.zone.name = 'Z3';
    expectFail('V11', 'HR_MISMATCH', plan, lthr);
  });

  it('V11: PAR-Q+ dương thì E không được chấm theo pace', () => {
    const parQ = snapshotOf({ parQPositive: true });
    const plan = draft(planOf(parQ));
    expect(result('V11', plan, parQ).status).toBe('pass');
    const first = plan.weeks[1]!.workouts[0]!;
    first.segments[0] = {
      ...first.segments[0]!,
      target: { method: 'pace', pace: { fastS: 330, slowS: 360 } },
    };
    expectFail('V11', 'TARGET_WITHOUT_SOURCE', plan, parQ);
  });

  it('V12: phần tiến bộ vượt trần §3.4 thì Chặn; plan chưa có mục tiêu thì không áp dụng', () => {
    const plan = draft();
    const progress = plan.goal!.steps.find((s) => s.code === 'PROGRESS')!;
    expect(result('V12', plan).actual).toBe(-progress.deltaS);
    progress.deltaS -= 60;
    expectFail('V12', 'PROGRESS_OVER_CAP', plan);

    const pending = snapshotOf({ benchmark: null });
    expect(result('V12', planOf(pending), pending).status).toBe('not_applicable');
  });

  it('V13: lệch phiên bản engine hoặc không tái lập được từ snapshot thì Chặn', () => {
    const old = draft();
    old.engineVersion = ENGINE_VERSION - 1;
    expectFail('V13', 'ENGINE_VERSION_CHANGED', old);

    const edited = draft();
    edited.weeks[0]!.workouts[0]!.distanceM += 1;
    expectFail('V13', 'NOT_REPRODUCIBLE', edited);
    expectFail('V13', 'NOT_REPRODUCIBLE', basePlan, snapshotOf({ longestRunKm: 18 }, 10000, 71));
  });

  it('V14: mét T quá 10% hoặc I quá 8% km tuần thì Chặn', () => {
    const plan = draft();
    const t = findWorkout(plan, 'T');
    const weekM = t.week.workouts.reduce((sum, w) => sum + w.distanceM, 0);
    t.workout.segments.find((s) => s.zone === 'T')!.distanceM = Math.ceil(weekM * 0.1) + 1;
    expectFail('V14', 'THRESHOLD_OVER', plan);

    const iPlan = draft();
    const i = findWorkout(iPlan, 'I');
    const iWeekM = i.week.workouts.reduce((sum, w) => sum + w.distanceM, 0);
    i.workout.segments.find((s) => s.zone === 'I')!.distanceM = Math.ceil(iWeekM * 0.08) + 1;
    expectFail('V14', 'INTERVAL_OVER', iPlan);

    const unmeasured = draft();
    findWorkout(unmeasured, 'T').workout.segments.find((s) => s.zone === 'T')!.distanceM = null;
    const r = expectFail('V14', 'THRESHOLD_OVER', unmeasured);
    expect(r.violations).toContainEqual(
      expect.objectContaining({ reason: 'THRESHOLD_OVER', actual: null }),
    );
  });

  it('V14: có đoạn T khi tổng km tuần bằng 0 vẫn bị Chặn và không có tỉ lệ', () => {
    const plan = draft();
    const { week, workout } = findWorkout(plan, 'T');
    for (const item of week.workouts) item.distanceM = 0;
    const r = expectFail('V14', 'THRESHOLD_OVER', plan);
    expect(r.violations).toContainEqual(
      expect.objectContaining({ reason: 'THRESHOLD_OVER', date: workout.date, actual: null }),
    );
  });

  it('V15: thiếu nguồn pace, sai mục đích hoặc rules rỗng thì Chặn', () => {
    const noPace = draft();
    findWorkout(noPace, 'T').workout.trace.pace_source = null;
    expectFail('V15', 'TRACE_INCOMPLETE', noPace);

    const noRules = draft();
    noRules.weeks[0]!.workouts[0]!.trace.rules = [];
    expectFail('V15', 'TRACE_INCOMPLETE', noRules);

    const wrongPurpose = draft();
    wrongPurpose.weeks[0]!.workouts[0]!.trace.purpose = 'vo2max';
    expectFail('V15', 'TRACE_INCOMPLETE', wrongPurpose);
  });

  it('isApprovable chỉ xét quy tắc Chặn không đạt', () => {
    const results = validatePlan(
      { kind: 'standard', plan: basePlan, snapshot: base },
      ready,
    ).results;
    expect(isApprovable(results)).toBe(true);
    expect(isApprovable(results.map((r) => ({ ...r, status: 'fail', severity: 'warn' })))).toBe(
      true,
    );
    expect(isApprovable(results.map((r, i) => (i === 3 ? { ...r, status: 'fail' } : r)))).toBe(
      false,
    );
  });
});

describe('mọi plan T14 qua mọi quy tắc Chặn', () => {
  it.each([
    ['fresh', false],
    ['missing', false],
    ['stale', false],
    ['fresh', true],
  ] as const)('mốc %s, PAR-Q+ dương %s', (state, parQPositive) => {
    let checked = 0;
    fc.assert(
      fc.property(
        fc
          .constantFrom(5000, 10000, HALF_MARATHON_M, MARATHON_M)
          .chain((distance) =>
            fc
              .integer({ min: STANDARD_PLAN_RULES.distance[distance].minimumWeeks * 7, max: 130 })
              .map((days) => ({ distance, days })),
          ),
        fc.array(fc.integer({ min: 17, max: 65 }), { minLength: 12, maxLength: 12 }),
        fc.uniqueArray(
          fc.record({
            weekday: fc.integer({ min: 1, max: 7 }),
            maxMinutes: fc.integer({ min: 75, max: 210 }),
          }),
          { minLength: 3, maxLength: 7, selector: ({ weekday }) => weekday },
        ),
        fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 2 }),
        fc.integer({ min: 0, max: 6 }),
        fc.constantFrom({ measuredHrMax: 190 }, { lthr: 172 }, { measuredHrMax: 185, lthr: 168 }),
        ({ distance, days }, weeklyKm, availability, legGymWeekdays, shift, heartRate) => {
          const start = addDays(today, shift);
          const snapshot = snapshotOf(
            {
              today: start,
              race: { distanceM: distance, date: addDays(start, days) },
              weeklyKm,
              availability,
              legGymWeekdays,
              heartRate,
              parQPositive,
              benchmark:
                state === 'fresh'
                  ? { ...benchmark, date: addDays(start, -2) }
                  : state === 'stale'
                    ? { ...benchmark, date: addDays(start, -43) }
                    : null,
            },
            distance,
            days,
          );
          const generated = generateStandardPlan(snapshot);
          if (!generated.ok) return;
          checked += 1;
          const planUnderCheck = { kind: 'standard', plan: generated.value, snapshot } as const;
          const check = validatePlan(planUnderCheck, ready);
          expect(JSON.stringify(validatePlan(planUnderCheck, ready))).toBe(JSON.stringify(check));
          expect(check.results.filter(({ status }) => status === 'fail')).toEqual([]);
          expect(check.approvable).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
    expect(checked).toBeGreaterThan(0);
  });
});
