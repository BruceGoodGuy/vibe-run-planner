import {
  CrazyPlanSnapshotSchema,
  err,
  PLAN_IMPORT_DAYS,
  PlanImportV1Schema,
  PlanPreparationSnapshotSchema,
  ProfileRequiredCodeSchema,
  type LocalDate,
  type PlanInstruction,
  type PlanPreparationSnapshot,
  type PlanWorkoutEdit,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { HALF_MARATHON_M } from '../distances';
import { addDays } from '../local-date';
import { validatePlan } from '../validate/validate-plan';
import { buildImportedPlan } from './build-imported-plan';
import {
  planRevision,
  weekRescheduleDays,
  workoutEditDates,
  workoutInstruction,
  workoutSeqs,
  type WorkoutEditError,
} from './edit-plan';
import { generateCrazyPlan } from './generate-crazy-plan';
import { generateStandardPlan, type StandardPlan } from './generate-standard-plan';
import { weekdayIndex } from './standard-plan';
import { isHardWorkout, type StandardWorkout } from './workouts';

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
const crazy = CrazyPlanSnapshotSchema.parse({
  ...snapshot,
  race: { distanceM: 10000, date: '2027-01-08' },
  benchmarkChoice: 'reuse',
});

type Weeks = Pick<StandardPlan, 'weeks'>;
const all = (plan: Weeks) => plan.weeks.flatMap(({ workouts }) => workouts);

function base(inputs = snapshot) {
  const plan = generateStandardPlan(inputs);
  if (!plan.ok) throw new Error(plan.error.code);
  return plan.value;
}

/** Chỉ dẫn giữ nguyên bài `seq`, kèm phần cần đổi. */
function editOf(
  plan: Weeks,
  seq: number,
  change: Partial<PlanInstruction & { date: LocalDate }> = {},
): PlanWorkoutEdit {
  const run = all(plan)[seq - 1]!;
  return { seq, title: 'Bài đã sửa', date: run.date, ...workoutInstruction(run), ...change };
}

function edit(edits: readonly PlanWorkoutEdit[], inputs: PlanPreparationSnapshot = snapshot) {
  return generateStandardPlan<WorkoutEditError>(inputs, planRevision(inputs, edits));
}

function edited(edits: readonly PlanWorkoutEdit[], inputs: PlanPreparationSnapshot = snapshot) {
  const plan = edit(edits, inputs);
  if (!plan.ok) throw new Error(JSON.stringify(plan.error));
  return plan.value;
}

const find = (plan: Weeks, test: (run: StandardWorkout) => boolean, from = 0) =>
  all(plan).findIndex((run, i) => i >= from && test(run)) + 1;
const progressOf = ({ goal }: Pick<StandardPlan, 'goal'>) =>
  goal?.steps.find(({ code }) => code === 'PROGRESS')?.deltaS;
const flat = (steps: PlanInstruction['steps']) =>
  steps.flatMap((node) =>
    'repeat' in node ? Array.from({ length: node.repeat }, () => node.steps).flat() : [node],
  );

describe('workoutInstruction', () => {
  it('gộp lặp và bung lại đúng mọi bài của engine', () => {
    let repeats = 0;
    for (const run of all(base())) {
      const { steps } = workoutInstruction(run);
      repeats += steps.filter((node) => 'repeat' in node).length;
      expect(flat(steps)).toEqual(
        run.segments.map(({ zone, distanceM }) => ({ zone, distance_m: distanceM })),
      );
    }
    expect(repeats).toBeGreaterThan(0);
  });
});

describe('sửa bài', () => {
  it('không có chỉ dẫn thì không đụng tới lịch engine', () => {
    expect(planRevision(snapshot, [])).toBeUndefined();
  });

  it('gửi lại đúng các bước thì chỉ đổi tên, mọi số giữ nguyên', () => {
    const original = base();
    const edits = all(original).map((_, i) => editOf(original, i + 1));
    const result = edited(edits);
    expect(all(result).every(({ title }) => title === 'Bài đã sửa')).toBe(true);
    const untitled = {
      ...result,
      weeks: result.weeks.map((week) => ({
        ...week,
        workouts: week.workouts.map((run) => ({ ...run, title: undefined })),
      })),
    };
    expect(untitled).toEqual(original);
    expect(workoutSeqs(result, edits)).toEqual(all(original).map((_, i) => i + 1));
  });

  it('tính lại pace, km tuần và trace; V13 phát lại từ chỉ dẫn', () => {
    const original = base();
    const seq = find(original, ({ purpose }) => purpose === 'aerobic_endurance', 8);
    const run = all(original)[seq - 1]!;
    const edits = [editOf(original, seq, { steps: [{ zone: 'E', distance_m: 5000 }] })];
    const result = edited(edits);
    const weekIndex = result.weeks.findIndex(({ workouts }) =>
      workouts.some(({ date }) => date === run.date),
    );
    const week = result.weeks[weekIndex]!;
    expect(week.distanceM).toBe(original.weeks[weekIndex]!.distanceM - run.distanceM + 5000);
    for (const { trace } of week.workouts)
      expect(trace.volume_rule.weekDistanceM).toBe(week.distanceM);
    const changed = week.workouts.find(({ date }) => date === run.date)!;
    expect(changed.segments[0]!.target).toEqual(run.segments[0]!.target);
    const input = { kind: 'standard' as const, snapshot, plan: result, edits };
    expect(validatePlan(input, ready).results.filter(({ status }) => status !== 'pass')).toEqual(
      [],
    );
    const other = [{ ...edits[0]!, title: 'Khác' }];
    for (const candidate of [
      { ...input, edits: other },
      { ...input, edits: [] },
      { ...input, edits: undefined },
      { ...input, plan: { ...result, qualityWeeks: result.qualityWeeks + 1 } },
    ])
      expect(
        validatePlan(candidate, ready).results.find(({ code }) => code === 'V13')?.status,
      ).toBe('fail');
  });

  it('thêm một lượt nhanh giữ tuần chất lượng, không làm tăng tiến bộ', () => {
    const original = base();
    const seq = find(original, ({ purpose }) => purpose === 'vo2max');
    const { steps } = workoutInstruction(all(original)[seq - 1]!);
    const more = steps.map((node) =>
      'repeat' in node ? { ...node, repeat: node.repeat + 1 } : node,
    );
    expect(flat(more).length).toBeGreaterThan(flat(steps).length);
    const result = edited([editOf(original, seq, { steps: more })]);
    expect(result.qualityWeeks).toBe(original.qualityWeeks);
    expect(progressOf(result)).toBe(progressOf(original));
  });

  it('bài nặng sửa nhẹ đi thì tuần đó hết là tuần chất lượng', () => {
    const original = base();
    const index = original.weeks.findIndex(
      ({ qualityWeek, workouts }) =>
        qualityWeek && workouts.some(({ purpose }) => purpose === 'lactate_threshold'),
    );
    const week = original.weeks[index]!;
    const tempo = week.workouts.find(({ purpose }) => purpose === 'lactate_threshold')!;
    const seq = all(original).indexOf(tempo) + 1;
    const [warm, fast, cool] = workoutInstruction(tempo).steps as { distance_m: number }[];
    const E = (distance_m: number) => ({ zone: 'E' as const, distance_m });
    const T = (distance_m: number) => ({ zone: 'T' as const, distance_m });
    const half = Math.floor(fast!.distance_m / 2);
    const lighter: Partial<PlanInstruction>[] = [
      // Còn 1 m: đúng đường lách của lượt 2.
      { steps: [E(warm!.distance_m + fast!.distance_m - 1), T(1), E(cool!.distance_m)] },
      // Đủ mét ở vùng T nhưng bị chèn đoạn nghỉ.
      {
        steps: [
          E(warm!.distance_m),
          T(half),
          E(500),
          T(fast!.distance_m - half),
          E(cool!.distance_m),
        ],
      },
      { kind: 'easy', steps: [E(tempo.distanceM)] },
      // Cắt khởi động làm bài ngắn hơn.
      { steps: [E(1), T(fast!.distance_m), E(cool!.distance_m)] },
    ];
    for (const change of lighter) {
      const result = edited([editOf(original, seq, change)]);
      expect(result.weeks[index]!.qualityWeek).toBe(false);
      expect(result.qualityWeeks).toBe(original.qualityWeeks - 1);
    }
    const longer = edited([
      editOf(original, seq, {
        steps: [E(warm!.distance_m + 100), T(fast!.distance_m), E(cool!.distance_m)],
      }),
    ]);
    expect(longer.weeks[index]!.qualityWeek).toBe(true);
  });

  it('nghỉ giữa dài hơn bài gốc cũng là nhẹ đi', () => {
    const inputs = { ...snapshot, weeklyKm: Array<number>(12).fill(30) };
    const original = base(inputs);
    const week = original.weeks.find(
      ({ qualityWeek, workouts }) =>
        qualityWeek && workouts.some(({ purpose }) => purpose === 'vo2max'),
    )!;
    const seq =
      all(original).indexOf(week.workouts.find(({ purpose }) => purpose === 'vo2max')!) + 1;
    const steps = workoutInstruction(all(original)[seq - 1]!).steps.map((node) =>
      'repeat' in node
        ? {
            ...node,
            steps: node.steps.map((step) =>
              step.zone === 'E' && 'distance_m' in step
                ? { ...step, distance_m: step.distance_m + 300 }
                : step,
            ),
          }
        : node,
    );
    expect(edited([editOf(original, seq, { steps })], inputs).qualityWeeks).toBe(
      original.qualityWeeks - 1,
    );
  });

  it('chạy dài nặng bị rút ngắn hoặc đổi loại thì mất tuần chất lượng', () => {
    const inputs = PlanPreparationSnapshotSchema.parse({
      ...snapshot,
      race: { distanceM: HALF_MARATHON_M, date: '2027-03-22' },
      weeklyKm: Array<number>(12).fill(60),
      availability: [1, 2, 3, 4, 5, 7].map((weekday) => ({ weekday, maxMinutes: 180 })),
    });
    const original = base(inputs);
    const weekIndex = original.weeks.findIndex(
      ({ qualityWeek, workouts }) =>
        qualityWeek && workouts.some(({ purpose, hard }) => purpose === 'long_endurance' && hard),
    );
    const long = original.weeks[weekIndex]!.workouts.find(
      ({ purpose }) => purpose === 'long_endurance',
    )!;
    const seq = all(original).indexOf(long) + 1;
    for (const change of [
      { steps: [{ zone: 'E' as const, distance_m: long.distanceM - 1000 }] },
      { kind: 'recovery' as const },
    ])
      expect(edited([editOf(original, seq, change)], inputs).weeks[weekIndex]!.qualityWeek).toBe(
        false,
      );
  });

  it('không bài nào bị rút gọn mà làm mục tiêu nhanh hơn lịch engine', () => {
    const original = base();
    all(original).forEach((run, i) => {
      for (const change of [
        { kind: 'easy' as const, steps: [{ zone: 'E' as const, distance_m: 1 }] },
        {
          kind: 'tempo' as const,
          steps: flat([
            { zone: 'E', distance_m: 100 },
            { zone: 'T', distance_m: 5000 },
          ]),
        },
      ]) {
        const result = edited([editOf(original, i + 1, change)]);
        expect(result.qualityWeeks).toBeLessThanOrEqual(original.qualityWeeks);
        expect(result.goal!.targetTimeS).toBeGreaterThanOrEqual(original.goal!.targetTimeS);
      }
      expect(run.date).toBe(all(original)[i]!.date);
    });
    const none = all(original).flatMap((run, i) =>
      isHardWorkout(run, 7)
        ? [editOf(original, i + 1, { kind: 'easy', steps: [{ zone: 'E', distance_m: 3000 }] })]
        : [],
    );
    const result = edited(none);
    expect(result.qualityWeeks).toBe(0);
    expect(progressOf(result)).toBe(0);
  });

  it('biến bài nhẹ thành bài nặng không tạo thêm tuần chất lượng, và bị V07 chặn khi sát nhau', () => {
    const original = base();
    const week = original.weeks.find(({ qualityWeek }) => qualityWeek)!;
    const hard = week.workouts.find((run) => isHardWorkout(run, 7))!;
    const near = all(original).findIndex(({ date }) => date === addDays(hard.date, 1));
    const edits = [
      editOf(original, near + 1, {
        kind: 'tempo',
        steps: [
          { zone: 'E', distance_m: 4000 },
          { zone: 'T', distance_m: 1000 },
        ],
      }),
    ];
    const plan = edited(edits);
    expect(all(plan)[near]!.hard).toBe(true);
    expect(plan.qualityWeeks).toBe(original.qualityWeeks);
    const check = validatePlan({ kind: 'standard', plan, snapshot, edits }, ready);
    expect(check.approvable).toBe(false);
    expect(check.results.find(({ code }) => code === 'V07')?.status).toBe('fail');
    expect(check.results.find(({ code }) => code === 'V13')?.status).toBe('pass');
  });

  it('dời bài trong tuần: giữ số thứ tự gốc, đổi vị trí theo ngày', () => {
    const inputs = PlanPreparationSnapshotSchema.parse({
      ...snapshot,
      availability: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
      // Ít km nên có ngày rảnh không xếp bài sau khi bỏ bài.
    });
    const original = base(inputs);
    const week = original.weeks[1]!;
    const first = all(original).indexOf(week.workouts[0]!) + 1;
    // Cả bảy ngày đều có bài: ngày đích đã có bài thì không dời được.
    const taken = edit([editOf(original, first, { date: week.workouts[1]!.date })], inputs);
    expect(taken).toEqual(err({ code: 'EDIT_DATE_TAKEN', path: ['date'] }));

    const sixDays = base();
    const run = sixDays.weeks[1]!.workouts[3]!;
    const seq = all(sixDays).indexOf(run) + 1;
    const saturday = addDays(sixDays.weeks[1]!.startDate, 5);
    const edits = [editOf(sixDays, seq, { date: saturday })];
    const moved = edited(edits);
    expect(moved.weeks[1]!.workouts.map(({ date }) => date)).toContain(saturday);
    expect(moved.weeks[1]!.workouts.map(({ date }) => date)).not.toContain(run.date);
    expect(workoutSeqs(moved, edits).slice(seq - 1, seq + 1)).toEqual([seq + 1, seq]);
    expect(moved.weeks[1]!.distanceM).toBe(sixDays.weeks[1]!.distanceM);
    // Thứ Bảy không nằm trong lịch rảnh, nhưng người dùng tự dời nên V10 không chặn (T78).
    const v10 = (input: Parameters<typeof validatePlan>[0]) =>
      validatePlan(input, ready).results.find(({ code }) => code === 'V10');
    expect(v10({ kind: 'standard', plan: moved, snapshot, edits })?.status).toBe('pass');
    // Bài engine tự xếp vào ngày ngoài lịch vẫn bị chặn.
    const noTuesday = PlanPreparationSnapshotSchema.parse({
      ...snapshot,
      availability: snapshot.availability.filter(
        ({ weekday }) => weekday !== weekdayIndex(run.date) + 1,
      ),
    });
    expect(v10({ kind: 'standard', plan: sixDays, snapshot: noTuesday })?.status).toBe('fail');
    // Chỉ sửa nội dung tại chỗ (không dời) thì không được miễn.
    const inPlace = [editOf(sixDays, seq)];
    expect(
      v10({ kind: 'standard', plan: edited(inPlace), snapshot: noTuesday, edits: inPlace })?.status,
    ).toBe('fail');
    // Lịch rảnh rỗng thì không có trần nào để miễn.
    const none = { ...snapshot, availability: [] } as PlanPreparationSnapshot;
    expect(v10({ kind: 'standard', plan: moved, snapshot: none, edits })?.status).toBe('fail');
    // Bài đã dời vẫn không được dài hơn trần phút lớn nhất của lịch.
    const tight = PlanPreparationSnapshotSchema.parse({
      ...snapshot,
      availability: snapshot.availability.map(({ weekday }) => ({ weekday, maxMinutes: 10 })),
    });
    expect(
      v10({ kind: 'standard', plan: moved, snapshot: tight, edits })?.violations.map(
        ({ date, reason }) => [date, reason],
      ),
    ).toContainEqual([saturday, 'OVER_MAX_DURATION']);
  });

  it('chỉ dời trong cùng tuần và cùng giai đoạn', () => {
    const original = base();
    const seq = all(original).indexOf(original.weeks[1]!.workouts[0]!) + 1;
    const outside = err({ code: 'EDIT_DATE_UNAVAILABLE', path: ['date'] });
    for (const date of [
      addDays(original.weeks[1]!.startDate, -2),
      addDays(original.weeks[1]!.endDate, 1),
      snapshot.race.date,
      addDays(snapshot.today, -1),
    ])
      expect(edit([editOf(original, seq, { date })])).toEqual(outside);

    // Race giữa tuần: tuần bắt đầu taper có hai giai đoạn.
    const inputs = { ...snapshot, race: { ...snapshot.race, date: '2027-02-25' as LocalDate } };
    const plan = base(inputs);
    const mixed = plan.weeks.find(({ periods }) => periods.length > 1)!;
    const run = mixed.workouts.find(({ phase }) => phase !== 'taper')!;
    const date = mixed.periods.find(({ phase }) => phase === 'taper')!.startDate;
    expect(edit([editOf(plan, all(plan).indexOf(run) + 1, { date })], inputs)).toEqual(outside);
    expect(workoutEditDates(plan, inputs, run.date, inputs.today).every((day) => day < date)).toBe(
      true,
    );
  });

  it('liệt kê ngày dời được: còn trống và từ hôm nay, kể cả ngoài lịch tập', () => {
    const inputs = PlanPreparationSnapshotSchema.parse({
      ...snapshot,
      availability: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
    });
    const plan = base();
    const week = plan.weeks[1]!;
    const [run] = week.workouts;
    const saturday = addDays(week.startDate, 5);
    expect(workoutEditDates(plan, inputs, run!.date, snapshot.today)).toEqual([
      run!.date,
      saturday,
    ]);
    // T78: ngày ngoài lịch tập vẫn dời được.
    expect(workoutEditDates(plan, snapshot, run!.date, snapshot.today)).toEqual([
      run!.date,
      saturday,
    ]);
    expect(workoutEditDates(plan, inputs, run!.date, saturday)).toEqual([saturday]);
  });

  it('từ chối bài không có, vùng sai loại bài và bài test', () => {
    const original = base();
    const seq = find(original, ({ purpose }) => purpose === 'aerobic_endurance');
    expect(edit([editOf(original, seq, { steps: [{ zone: 'T', distance_m: 100 }] })])).toEqual(
      err({ code: 'WORKOUT_ZONE_INVALID', path: ['steps', 0, 'zone'] }),
    );
    expect(edit([{ ...editOf(original, 1), seq: 999 }])).toEqual(
      err({ code: 'EDIT_WORKOUT_LOCKED', path: [] }),
    );
    const pending = { ...snapshot, benchmark: null };
    const plan = base(pending);
    const test = find(plan, ({ purpose }) => purpose === 'benchmark_test');
    expect(edit([editOf(plan, test)], pending)).toEqual(
      err({ code: 'EDIT_WORKOUT_LOCKED', path: [] }),
    );
  });

  it('plan chờ mốc hoặc chỉ chạy nhẹ: đổi được tên, không đổi được bước', () => {
    for (const inputs of [
      { ...snapshot, benchmark: null },
      { ...snapshot, benchmark: null, parQPositive: true },
      { ...snapshot, parQPositive: true },
    ]) {
      const plan = base(inputs);
      const seq = find(plan, ({ purpose }) => purpose === 'aerobic_endurance');
      const edits = [editOf(plan, seq)];
      const result = edited(edits, inputs);
      const { title, ...run } = all(result)[seq - 1]!;
      expect(title).toBe('Bài đã sửa');
      expect(run).toEqual(all(plan)[seq - 1]);
      expect(
        validatePlan({ kind: 'standard', plan: result, snapshot: inputs, edits }, ready).approvable,
      ).toBe(true);
      for (const change of [
        { steps: [{ zone: 'E' as const, distance_m: 1234 }] },
        { kind: 'recovery' as const },
      ])
        expect(edit([editOf(plan, seq, change)], inputs)).toEqual(
          err({ code: 'EDIT_PACE_UNAVAILABLE', path: ['steps'] }),
        );
    }
  });

  it('chặn tổng số bước của plan vượt 3.000', () => {
    const inputs = { ...snapshot, race: { ...snapshot.race, date: '2027-12-13' as LocalDate } };
    const plan = base(inputs);
    const edits = all(plan).map((_, i) =>
      editOf(plan, i + 1, {
        kind: 'easy',
        steps: [
          {
            repeat: 12,
            steps: Array.from({ length: 5 }, () => ({ zone: 'E' as const, distance_m: 100 })),
          },
        ],
      }),
    );
    expect(edit(edits, inputs)).toEqual(err({ code: 'EDIT_TOO_MANY_STEPS', path: ['steps'] }));
  });
});

describe('sửa bài trong lịch Crazy', () => {
  const generate = (edits: readonly PlanWorkoutEdit[], inputs = crazy) => {
    const plan = generateCrazyPlan<WorkoutEditError>(inputs, planRevision(inputs, edits));
    if (!plan.ok) throw new Error(JSON.stringify(plan.error));
    return plan.value;
  };

  it('giữ phần tiến bộ khi chỉ đổi bài nhẹ, bỏ khi bài nặng bị sửa nhẹ đi', () => {
    const original = generate([]);
    expect(progressOf(original)).toBeLessThan(0);
    const easy = find(original, ({ purpose }) => purpose === 'aerobic_endurance');
    const renamed = [editOf(original, easy)];
    const same = generate(renamed);
    expect(same.goal).toEqual(original.goal);
    expect(
      validatePlan({ kind: 'crazy', plan: same, snapshot: crazy, edits: renamed }, ready)
        .approvable,
    ).toBe(true);

    const hard = find(original, ({ purpose }) => purpose === 'lactate_threshold');
    const run = all(original)[hard - 1]!;
    const edits = [
      editOf(original, hard, { kind: 'easy', steps: [{ zone: 'E', distance_m: run.distanceM }] }),
    ];
    const plan = generate(edits);
    expect(progressOf(plan)).toBe(0);
    expect(plan.goal!.targetTimeS).toBeGreaterThan(original.goal!.targetTimeS);
    expect(plan.goal!.steps.find(({ code }) => code === 'PROGRESS')).toMatchObject({
      inputs: { suppressionReason: 'PROGRESS_SUPPRESSED_EDITED_PLAN' },
    });
    const check = validatePlan({ kind: 'crazy', plan, snapshot: crazy, edits }, ready);
    expect(check.results.find(({ code }) => code === 'V13')?.status).toBe('pass');
  });

  it('không dời bài vào ngày vừa chạy test', () => {
    const inputs = CrazyPlanSnapshotSchema.parse({
      ...crazy,
      benchmark: { ...snapshot.benchmark, date: snapshot.today },
      completedTestDate: snapshot.today,
    });
    const plan = generate([], inputs);
    const run = plan.weeks[0]!.workouts.at(-1)!;
    const seq = all(plan).indexOf(run) + 1;
    expect(
      generateCrazyPlan<WorkoutEditError>(
        inputs,
        planRevision(inputs, [editOf(plan, seq, { date: snapshot.today })]),
      ),
    ).toEqual(err({ code: 'EDIT_DATE_UNAVAILABLE', path: ['date'] }));
    expect(workoutEditDates(plan, inputs, run.date, snapshot.today)).not.toContain(snapshot.today);
  });
});

describe('sửa bài trong plan import', () => {
  it('áp chỉ dẫn lên lịch import, phần tiến bộ vẫn 0 giây', () => {
    const document = PlanImportV1Schema.parse({
      format: 'runplanner.plan/v1',
      name: 'Lịch thử',
      start_date: snapshot.today,
      goal: { distance_m: snapshot.race.distanceM, race_date: snapshot.race.date },
      weeks: base().weeks.map(({ workouts }, i) => ({
        week: i + 1,
        workouts: workouts.map((run) => ({
          day: PLAN_IMPORT_DAYS[weekdayIndex(run.date)],
          title: 'Bài nhập',
          ...workoutInstruction(run),
        })),
      })),
    });
    const imported = buildImportedPlan(snapshot, document);
    if (!imported.ok) throw new Error(imported.error.code);
    const seq = find(imported.value, ({ purpose }) => purpose === 'lactate_threshold');
    const edits = [{ ...editOf(imported.value, seq), title: 'Ngưỡng' }];
    const result = buildImportedPlan<WorkoutEditError>(
      snapshot,
      document,
      planRevision(snapshot, edits),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(all(result.value)[seq - 1]!.title).toBe('Ngưỡng');
    expect(result.value.goal).toEqual(imported.value.goal);
    expect(progressOf(result.value)).toBe(0);
    const check = validatePlan(
      { kind: 'import', plan: result.value, snapshot, document, edits },
      ready,
    );
    expect(check.approvable).toBe(true);
  });

  it('dời bài dễ trên 90 phút khỏi ngày chạy dài thì hết là bài nặng (§7)', () => {
    const document = PlanImportV1Schema.parse({
      format: 'runplanner.plan/v1',
      name: 'Lịch thử',
      start_date: snapshot.today,
      goal: { distance_m: snapshot.race.distanceM, race_date: snapshot.race.date },
      weeks: base().weeks.map((_, i) => ({
        week: i + 1,
        workouts:
          i === 1
            ? [
                {
                  day: 'sun',
                  title: 'Chạy dễ',
                  kind: 'easy',
                  steps: [{ zone: 'E', duration_s: 6000 }],
                },
              ]
            : [],
      })),
    });
    const imported = buildImportedPlan(snapshot, document);
    if (!imported.ok) throw new Error(imported.error.code);
    const [sunday] = all(imported.value);
    expect(sunday!.hard).toBe(true);
    const move = (date: LocalDate) => {
      const result = buildImportedPlan<WorkoutEditError>(
        snapshot,
        document,
        planRevision(snapshot, [editOf(imported.value, 1, { date })]),
      );
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      return all(result.value)[0]!;
    };
    expect(move(addDays(sunday!.date, -4))).toMatchObject({ durationS: 6000, hard: false });
    expect(move(sunday!.date).hard).toBe(true);
  });
});

describe('weekRescheduleDays (T19)', () => {
  it('liệt kê đủ ngày của tuần với lý do và bài đang xếp', () => {
    const plan = base();
    const week = plan.weeks[1]!;
    const days = weekRescheduleDays(plan, snapshot, week.startDate, snapshot.today)!;
    expect(days.weekNumber).toBe(2);
    expect(days.days.map(({ date }) => date)).toEqual(
      Array.from({ length: 7 }, (_, i) => addDays(week.startDate, i)),
    );
    for (const day of days.days) {
      const rest = snapshot.availability.some(
        ({ weekday }) => weekday === weekdayIndex(day.date) + 1,
      );
      expect(day.reason).toBeNull();
      expect(day.outsideSchedule).toBe(!rest);
      expect(day.period).not.toBeNull();
      expect(day.workout !== null).toBe(week.workouts.some((run) => run.date === day.date));
    }
  });

  it('khoá bài đã qua và đánh dấu ngày mốc', () => {
    const plan = base();
    const week = plan.weeks[0]!;
    const from = addDays(week.startDate, 3);
    const inputs = { ...snapshot, benchmark: { ...snapshot.benchmark!, date: addDays(from, 1) } };
    const { days } = weekRescheduleDays(plan, inputs, week.startDate, from)!;
    const past = days.filter(({ date }) => date < from);
    expect(past).toHaveLength(3);
    expect(past.every(({ reason }) => reason === 'past')).toBe(true);
    expect(past.every(({ workout }) => !workout || workout.locked)).toBe(true);
    expect(days.filter(({ date }) => date >= from).some(({ reason }) => reason === 'past')).toBe(
      false,
    );
    expect(days.find(({ date }) => date === addDays(from, 1))?.reason).toBe('benchmark');
  });

  it('trả null khi tuần không có trong plan', () => {
    expect(weekRescheduleDays(base(), snapshot, '2020-01-06' as LocalDate, snapshot.today)).toBe(
      null,
    );
  });

  it('đổi chỗ hai bài cùng tuần trong một lần sửa', () => {
    const plan = base();
    const week = plan.weeks[1]!;
    const [a, b] = week.workouts;
    const seqA = all(plan).indexOf(a!) + 1;
    const seqB = all(plan).indexOf(b!) + 1;
    const next = edited([
      editOf(plan, seqA, { date: b!.date, title: a!.title ?? 'A' }),
      editOf(plan, seqB, { date: a!.date, title: b!.title ?? 'B' }),
    ]);
    const moved = next.weeks[1]!.workouts;
    expect(moved.find(({ date }) => date === b!.date)?.purpose).toBe(a!.purpose);
    expect(moved.find(({ date }) => date === a!.date)?.purpose).toBe(b!.purpose);
  });
});
