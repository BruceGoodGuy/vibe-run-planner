import {
  PLAN_IMPORT_DAYS,
  PlanImportV1Schema,
  PlanPreparationSnapshotSchema,
  ProfileRequiredCodeSchema,
  type PlanImportV1,
  type PlanImportWorkout,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays } from '../local-date';
import { validatePlan } from '../validate/validate-plan';
import { buildImportedPlan } from './build-imported-plan';
import { generateStandardPlan } from './generate-standard-plan';
import { importedPlanWarnings } from './import-warnings';
import { weekdayIndex } from './standard-plan';
import type { Purpose } from './workouts';

const snapshot = PlanPreparationSnapshotSchema.parse({
  today: '2026-12-14',
  race: { distanceM: 10000, date: '2027-02-22' },
  benchmark: {
    date: '2026-12-12',
    distanceM: 5000,
    timeS: 1265,
    rpe: 9,
    elevationGainM: 10,
    gpsStable: true,
    sleepHoursNightBefore: 7,
    legGymWithin48h: false,
  },
  weeklyKm: Array<number>(12).fill(45),
  longestRunKm: 16,
  availability: [1, 2, 3, 4, 5, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
  longRunWeekday: 7,
  legGymWeekdays: [],
  upperGymWeekdays: [],
  heartRate: { measuredHrMax: 190 },
  parQPositive: false,
});
const ready = {
  requiredItems: ProfileRequiredCodeSchema.options.map((code) => ({ code, status: 'ok' as const })),
};
const kinds: Record<Exclude<Purpose, 'benchmark_test'>, PlanImportWorkout['kind']> = {
  aerobic_endurance: 'easy',
  running_economy: 'easy',
  long_endurance: 'long',
  recovery: 'recovery',
  lactate_threshold: 'tempo',
  vo2max: 'interval',
  race_specific: 'race_specific',
};

function documentOf(inputs = snapshot) {
  const standard = generateStandardPlan(inputs);
  if (!standard.ok) throw new Error(standard.error.code);
  return PlanImportV1Schema.parse({
    format: 'runplanner.plan/v1',
    name: 'Lịch thử',
    start_date: inputs.today,
    goal: { distance_m: inputs.race.distanceM, race_date: inputs.race.date },
    weeks: standard.value.weeks.map(({ workouts }, i) => ({
      week: i + 1,
      workouts: workouts.map(({ date, purpose, segments }) => ({
        day: PLAN_IMPORT_DAYS[weekdayIndex(date)],
        kind: purpose === 'benchmark_test' ? 'easy' : kinds[purpose],
        title: 'Bài thử',
        steps: segments.map(({ zone, distanceM }) => ({ zone, distance_m: distanceM })),
      })),
    })),
  });
}

function build(document = documentOf(), inputs = snapshot) {
  const result = buildImportedPlan(inputs, document);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return { kind: 'import' as const, plan: result.value, snapshot: inputs, document };
}

describe('buildImportedPlan', () => {
  it('phát lại tất định và đạt 15 quy tắc', () => {
    const input = build();
    expect(JSON.stringify(build())).toBe(JSON.stringify(input));
    const check = validatePlan(input, ready);
    expect(check.results.filter(({ status }) => status !== 'pass')).toEqual([]);
    expect(check.approvable).toBe(true);
  });

  it('V13 phát hiện thay đổi số, chỉ dẫn hoặc dữ liệu nguồn', () => {
    const input = build();
    const document = documentOf();
    document.weeks[0]!.workouts[0]!.title = 'Bài đã đổi';
    const changedNumber = { ...input.plan, qualityWeeks: input.plan.qualityWeeks + 1 };
    const changedSnapshot = { ...snapshot, heartRate: { measuredHrMax: 191 } };
    for (const candidate of [
      { ...input, document },
      { ...input, plan: changedNumber },
      { ...input, snapshot: changedSnapshot },
    ]) {
      expect(
        validatePlan(candidate, ready).results.find(({ code }) => code === 'V13')?.status,
      ).toBe('fail');
    }
  });

  it('giữ nguyên thời lượng chạy dài và chặn qua V04, V06, V07, V08, V10', () => {
    const document = documentOf();
    document.weeks[0]!.workouts = PLAN_IMPORT_DAYS.slice(0, 6).map((day) => ({
      kind: 'long',
      day,
      title: 'Bài dài',
      steps: [{ zone: 'E', duration_s: 6000 }],
    }));
    const input = build(document, { ...snapshot, legGymWeekdays: [1] });
    expect(input.plan.weeks[0]?.workouts.every(({ hard }) => hard)).toBe(true);
    const failed = validatePlan(input, ready)
      .results.filter(({ status }) => status === 'fail')
      .map(({ code }) => code);
    expect(failed).toEqual(expect.arrayContaining(['V04', 'V06', 'V07', 'V08', 'V10']));
  });

  it('giữ thời lượng và vùng đã nhập để V05, V09, V14 kiểm', () => {
    const document = documentOf();
    document.weeks[0]!.workouts[0]!.kind = 'tempo';
    document.weeks[0]!.workouts[0]!.steps = [
      { zone: 'E', duration_s: 300 },
      { zone: 'T', distance_m: 40000 },
    ];
    document.weeks.at(-1)!.workouts = [];
    const input = build(document);
    const failed = validatePlan(input, ready)
      .results.filter(({ status }) => status === 'fail')
      .map(({ code }) => code);
    expect(failed).toEqual(expect.arrayContaining(['V05', 'V09', 'V14']));
    expect(input.plan.weeks[0]?.workouts[0]?.segments[0]?.durationS).toBe(300);
  });

  it.each([21, 30])('từ chối bước R quá dài (%s giây) tại vị trí gốc', (duration_s) => {
    const document = documentOf();
    document.weeks[0]!.workouts[0]!.kind = 'easy';
    document.weeks[0]!.workouts[0]!.steps = [{ repeat: 2, steps: [{ zone: 'R', duration_s }] }];
    expect(buildImportedPlan(snapshot, document)).toMatchObject({
      ok: false,
      error: { code: 'STRIDES_LIMIT', path: ['weeks', 0, 'workouts', 0, 'steps', 0, 'steps', 0] },
    });
  });

  it('đếm lượt R sau khi bung khối lặp', () => {
    const document = documentOf();
    document.weeks[0]!.workouts[0]!.kind = 'easy';
    document.weeks[0]!.workouts[0]!.steps = [{ repeat: 5, steps: [{ zone: 'R', duration_s: 20 }] }];
    expect(buildImportedPlan(snapshot, document)).toMatchObject({
      ok: false,
      error: { code: 'STRIDES_LIMIT', path: ['weeks', 0, 'workouts', 0, 'steps', 0, 'steps', 0] },
    });
  });

  const status = (input: ReturnType<typeof build>, code: string) =>
    validatePlan(input, ready).results.find((rule) => rule.code === code)?.status;
  const progressOf = ({ plan }: ReturnType<typeof build>) =>
    plan.goal?.steps.find(({ code }) => code === 'PROGRESS');
  const long = (weeklyKm: number, weekdays: readonly number[], distanceM = HALF_MARATHON_M) => ({
    ...snapshot,
    race: { distanceM, date: addDays(snapshot.today, distanceM === MARATHON_M ? 140 : 112) },
    weeklyKm: Array<number>(12).fill(weeklyKm),
    availability: weekdays.map((weekday) => ({ weekday, maxMinutes: 240 })),
  });
  function shrink(document: PlanImportV1, zones: readonly string[]) {
    for (const { workouts } of document.weeks)
      for (const { steps } of workouts)
        for (const step of steps)
          if ('distance_m' in step && zones.includes(step.zone)) step.distance_m = 1;
    return document;
  }
  function keepThree(document: PlanImportV1) {
    for (const week of document.weeks) week.workouts = week.workouts.slice(0, 3);
    return document;
  }
  const half = long(45, [1, 2, 4, 5, 7]);

  it.each([
    ['lịch do engine sinh', documentOf(), snapshot],
    ['bài T và I dài 1 m', shrink(documentOf(), ['T', 'I']), snapshot],
    ['nhập 3 buổi khi rảnh 6 ngày', keepThree(documentOf()), snapshot],
    ['đoạn HM dài 1 m', shrink(documentOf(half), ['HM']), half],
  ])('không cộng tiến bộ cho plan import: %s', (_, document, inputs) => {
    const input = build(document, inputs);
    expect(input.plan.weeks.some(({ qualityWeek }) => qualityWeek)).toBe(false);
    expect(input.plan.qualityWeeks).toBe(0);
    expect(progressOf(input)).toMatchObject({
      deltaS: 0,
      inputs: {
        capFraction: 0,
        qualityWeeks: 0,
        suppressionReason: 'PROGRESS_SUPPRESSED_IMPORTED_PLAN',
      },
    });
    expect(input.plan.goal?.notes).not.toContain('PROGRESS_RULE_PENDING');
    expect(status(input, 'V12')).toBe('pass');
    expect(status(input, 'V13')).toBe('pass');
  });

  it('V12 và V13 chặn khi dòng tiến bộ của plan import bị sửa', () => {
    const input = build();
    const goal = input.plan.goal!;
    const steps = goal.steps.map((step) =>
      step.code === 'PROGRESS' ? { ...step, deltaS: -1 } : step,
    );
    const tampered = { ...input, plan: { ...input.plan, goal: { ...goal, steps } } };
    expect(status(tampered, 'V12')).toBe('fail');
    expect(status(tampered, 'V13')).toBe('fail');
  });

  it.each([60, 65, 70])('nhập lại lịch HM %s km/tuần của engine vẫn đạt', (weeklyKm) => {
    const inputs = long(weeklyKm, [1, 3, 5, 7]);
    const standard = generateStandardPlan(inputs);
    if (!standard.ok) throw new Error(standard.error.code);
    const input = build(documentOf(inputs), inputs);
    const runs = input.plan.weeks.flatMap(({ workouts }) => workouts);
    // Lịch này có bài E thường trên 90 phút. Spec §7 không tính đó là bài nặng.
    expect(
      runs.some(
        ({ purpose, durationS, hard }) =>
          purpose === 'aerobic_endurance' && durationS > 90 * 60 && !hard,
      ),
    ).toBe(true);
    expect(runs.map(({ hard }) => hard)).toEqual(
      standard.value.weeks.flatMap(({ workouts }) => workouts.map(({ hard }) => hard)),
    );
    const check = validatePlan(input, ready);
    expect(check.results.filter(({ status }) => status !== 'pass')).toEqual([]);
    expect(importedPlanWarnings(input.plan, inputs)).toEqual([]);
  });

  it.each([
    ['easy', 'sun', 5401, true],
    ['recovery', 'sun', 5401, true],
    ['easy', 'sun', 5400, false],
    ['long', 'wed', 5401, true],
    ['easy', 'wed', 5401, false],
  ] as const)('%s vào %s dài %s giây: bài nặng là %s', (kind, day, duration_s, hard) => {
    const document = documentOf();
    document.weeks[0]!.workouts = [
      { kind, day, title: 'Bài thử', steps: [{ zone: 'E', duration_s }] },
    ];
    expect(build(document).plan.weeks[0]?.workouts[0]?.hard).toBe(hard);
  });

  it('buổi gắn easy ở ngày chạy dài vẫn bị V07 chặn khi sát bài nặng', () => {
    const document = documentOf();
    document.weeks[0]!.workouts = [
      {
        kind: 'tempo',
        day: 'sat',
        title: 'Bài T',
        steps: [
          { zone: 'E', duration_s: 1800 },
          { zone: 'T', duration_s: 300 },
        ],
      },
      { kind: 'easy', day: 'sun', title: 'Bài E', steps: [{ zone: 'E', duration_s: 5401 }] },
    ];
    expect(status(build(document), 'V07')).toBe('fail');
  });

  describe('cảnh báo không chặn (spec §4)', () => {
    const easy = (day: 'mon' | 'wed' | 'sun', distance_m: number): PlanImportWorkout => ({
      kind: 'easy',
      day,
      title: 'Bài thử',
      steps: [{ zone: 'E', distance_m }],
    });
    const longRun = (duration_s: number): PlanImportWorkout => ({
      kind: 'long',
      day: 'sun',
      title: 'Bài dài',
      steps: [{ zone: 'E', duration_s }],
    });
    const warningsOf = (document: PlanImportV1, inputs = snapshot) =>
      importedPlanWarnings(build(document, inputs).plan, inputs);

    it('lịch do engine sinh không có cảnh báo', () => {
      expect(warningsOf(documentOf())).toEqual([]);
    });

    it.each([
      [6000, 6000, 8000, false],
      [6000, 5999, 8001, true],
    ])(
      'chạy dài quá 40%% km tuần khi buổi dài nhất trước plan dài hơn: E %s m và %s m, chạy dài %s m (T76)',
      (first, second, meters, warned) => {
        const document = documentOf();
        document.weeks[1]!.workouts = [
          easy('mon', first),
          easy('wed', second),
          easy('sun', meters),
        ];
        const weekM = first + second + meters;
        const warning = {
          code: 'LONG_RUN_SHARE',
          weekIndex: 1,
          date: '2026-12-27',
          actual: (meters * 100) / weekM,
          threshold: { min: null, max: 40 },
        };
        expect(warningsOf(document).filter(({ code }) => code === 'LONG_RUN_SHARE')).toEqual(
          warned ? [warning] : [],
        );
      },
    );

    it('bỏ tỉ lệ 30% ở tuần có taper', () => {
      const document = documentOf();
      document.weeks.at(-1)!.workouts = [easy('sun', 9000)];
      expect(warningsOf(document)).toEqual([]);
    });

    it.each([
      [HALF_MARATHON_M, 150],
      [MARATHON_M, 180],
    ])('trần phút chạy dài của cự ly %s m là %s, gồm cả taper', (distanceM, minutes) => {
      const inputs = long(60, [1, 3, 5, 7], distanceM);
      const document = documentOf(inputs);
      const weekIndex = document.weeks.length - 2;
      const durations = (duration_s: number) => {
        document.weeks[weekIndex]!.workouts = [longRun(duration_s)];
        return warningsOf(document, inputs).filter(({ code }) => code === 'LONG_RUN_DURATION');
      };
      expect(durations(minutes * 60)).toEqual([]);
      expect(durations(minutes * 60 + 1)).toMatchObject([
        { weekIndex, actual: minutes * 60 + 1, threshold: { min: null, max: minutes * 60 } },
      ]);
    });

    it('10K có trần 90 phút chạy dài (T76)', () => {
      const document = documentOf();
      const durations = (duration_s: number) => {
        document.weeks[1]!.workouts = [longRun(duration_s)];
        return warningsOf(document).filter(({ code }) => code === 'LONG_RUN_DURATION');
      };
      expect(durations(5400)).toEqual([]);
      expect(durations(5401)).toMatchObject([{ actual: 5401, threshold: { max: 5400 } }]);
    });

    it.each([
      [8000, null],
      [7000, null],
      [8001, 19.99],
      [6999, 30.01],
      [11_000, -10],
    ])('tuần hồi phục còn %s m so với 10.000 m của tuần trước', (meters, actual) => {
      const document = documentOf();
      const weekIndex = build().plan.weeks.findIndex(({ recovery }) => recovery);
      expect(weekIndex).toBe(3);
      document.weeks[weekIndex - 1]!.workouts = [easy('mon', 10_000)];
      document.weeks[weekIndex]!.workouts = [easy('mon', meters)];
      const found = warningsOf(document).filter(({ code }) => code === 'RECOVERY_REDUCTION');
      expect(found).toHaveLength(actual === null ? 0 : 1);
      if (actual === null) return;
      expect(found[0]).toMatchObject({ weekIndex, date: null, threshold: { min: 20, max: 30 } });
      expect(found[0]?.actual).toBeCloseTo(actual, 6);
    });

    it('cảnh báo không đổi kết quả kiểm tra', () => {
      const document = documentOf();
      // Tuần hồi phục: chạy dài ngắn, dời km sang mà vẫn dưới 90 phút (không thành bài nặng).
      const weekIndex = 3;
      const { workouts } = document.weeks[weekIndex]!;
      const move = (run: PlanImportWorkout | undefined, meters: number) => {
        const step = run?.steps[0];
        if (!step || !('distance_m' in step)) throw new Error('Thiếu bài để dời km');
        step.distance_m += meters;
      };
      const easyRuns = workouts.filter(({ day, steps }) => day !== 'sun' && steps.length === 1);
      move(
        workouts.find(({ day }) => day === 'sun'),
        4600,
      );
      move(easyRuns[0], -2300);
      move(easyRuns[1], -2300);
      const input = build(document);
      expect(importedPlanWarnings(input.plan, snapshot)).toMatchObject([
        { code: 'LONG_RUN_SHARE', weekIndex },
      ]);
      expect(validatePlan(input, ready).approvable).toBe(true);
    });
  });
});
