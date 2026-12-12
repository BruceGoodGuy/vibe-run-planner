import {
  PLAN_IMPORT_DAYS,
  PlanImportV1Schema,
  PlanPreparationSnapshotSchema,
  ProfileRequiredCodeSchema,
  type PlanImportWorkout,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { validatePlan } from '../validate/validate-plan';
import { buildImportedPlan } from './build-imported-plan';
import { generateStandardPlan } from './generate-standard-plan';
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

function documentOf() {
  const standard = generateStandardPlan(snapshot);
  if (!standard.ok) throw new Error(standard.error.code);
  return PlanImportV1Schema.parse({
    format: 'runplanner.plan/v1',
    name: 'Lịch thử',
    start_date: snapshot.today,
    goal: { distance_m: snapshot.race.distanceM, race_date: snapshot.race.date },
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

  it('giữ nguyên bài easy trên 90 phút và chặn qua V04, V06, V07, V08, V10', () => {
    const document = documentOf();
    document.weeks[0]!.workouts = PLAN_IMPORT_DAYS.slice(0, 6).map((day) => ({
      kind: 'easy',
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
});
