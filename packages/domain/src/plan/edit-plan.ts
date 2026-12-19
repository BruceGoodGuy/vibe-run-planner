import {
  err,
  ok,
  PLAN_IMPORT_LIMITS,
  type LocalDate,
  type PlanImportStep,
  type PlanInstruction,
  type PlanPreparationSnapshot,
  type PlanWorkoutEdit,
  type Result,
} from '@run-planner/contracts';
import { addDays, daysBetween } from '../local-date';
import { deepEqual } from '../validate/deep-equal';
import { buildWorkout, type ImportError } from './build-imported-plan';
import type { PlanDraft, ReviseDraft } from './generate-standard-plan';
import type { WeekDraft } from './schedule-weeks';
import { weekdayIndex } from './standard-plan';
import { availableSlots, taperReference } from './taper-reference';
import {
  isHardWorkout,
  type Purpose,
  type StandardWorkout,
  type WorkoutDraft,
  type WorkoutSegment,
} from './workouts';

export type WorkoutEditError =
  | {
      readonly code:
        /** Bài test do engine quản lý, hoặc lịch gốc không có bài này. */
        | 'EDIT_WORKOUT_LOCKED'
        | 'EDIT_DATE_UNAVAILABLE'
        | 'EDIT_DATE_TAKEN'
        | 'EDIT_PACE_UNAVAILABLE'
        | 'EDIT_TOO_MANY_STEPS';
      readonly path: readonly (string | number)[];
    }
  | ImportError;

const KINDS: Record<Purpose, PlanInstruction['kind'] | null> = {
  aerobic_endurance: 'easy',
  running_economy: 'easy',
  recovery: 'recovery',
  long_endurance: 'long',
  lactate_threshold: 'tempo',
  vo2max: 'interval',
  race_specific: 'race_specific',
  benchmark_test: null,
};

const flatten = (steps: PlanInstruction['steps']): PlanImportStep[] =>
  steps.flatMap((node) =>
    'repeat' in node ? Array.from({ length: node.repeat }, () => node.steps).flat() : [node],
  );

/** Gộp các nhóm bước giống nhau liền kề thành khối lặp, ưu tiên khối phủ nhiều bước nhất. */
export function compactSteps<T extends object>(
  steps: readonly T[],
): (T | { repeat: number; steps: T[] })[] {
  const nodes: (T | { repeat: number; steps: T[] })[] = [];
  for (let at = 0; at < steps.length;) {
    let best = { size: 1, repeat: 1 };
    for (let size = 1; at + size * 2 <= steps.length; size += 1) {
      let repeat = 1;
      while (
        repeat < 12 &&
        at + size * (repeat + 1) <= steps.length &&
        steps
          .slice(at, at + size)
          .every((step, i) => deepEqual(step, steps[at + size * repeat + i]))
      )
        repeat += 1;
      if (repeat > 1 && size * repeat > best.size * best.repeat) best = { size, repeat };
    }
    const group = steps.slice(at, at + best.size);
    if (best.repeat > 1) nodes.push({ repeat: best.repeat, steps: group });
    else nodes.push(...group);
    at += best.size * best.repeat;
  }
  return nodes;
}

/** Đọc ngược một bài thành loại và các bước để điền sẵn màn sửa. Bài test đọc như bài nhẹ. */
export function workoutInstruction({
  purpose,
  segments,
}: Pick<StandardWorkout, 'purpose' | 'segments'>): Pick<PlanInstruction, 'kind' | 'steps'> {
  return {
    kind: KINDS[purpose] ?? 'easy',
    steps: compactSteps<PlanImportStep>(
      segments.map(({ zone, distanceM, durationS }) => {
        const step = { zone: zone === 'test' ? ('E' as const) : zone };
        return distanceM ? { ...step, distance_m: distanceM } : { ...step, duration_s: durationS };
      }),
    ),
  };
}

/** Các đoạn ngoài vùng E, gộp đoạn liền kề cùng vùng, kèm đoạn nghỉ E dài nhất nằm giữa. */
function effort(segments: readonly WorkoutSegment[]) {
  const blocks: { zone: string; meters: number }[] = [];
  let pauseM = 0;
  let longestPauseM = 0;
  for (const { zone, distanceM } of segments) {
    const meters = distanceM ?? 0;
    if (zone === 'E') {
      pauseM += meters;
      continue;
    }
    const last = blocks.at(-1);
    if (last && pauseM > 0) longestPauseM = Math.max(longestPauseM, pauseM);
    if (last && pauseM === 0 && last.zone === zone) last.meters += meters;
    else blocks.push({ zone, meters });
    pauseM = 0;
  }
  blocks.sort((a, b) => b.meters - a.meters);
  return { blocks, longestPauseM };
}

/**
 * Bài nặng sau khi sửa có nhẹ hơn bài gốc không. Thận trọng và không cần ngưỡng mới: chỉ coi là
 * không nhẹ đi khi giữ loại bài, không ngắn hơn (km và thời gian), từng đoạn nhanh không ngắn hơn
 * đoạn tương ứng, và không có đoạn nghỉ giữa dài hơn.
 */
function isLighter(base: WorkoutDraft, next: WorkoutDraft): boolean {
  if (
    next.purpose !== base.purpose ||
    next.distanceM < base.distanceM ||
    next.durationS < base.durationS
  )
    return true;
  const before = effort(base.segments);
  const after = effort(next.segments);
  if (after.longestPauseM > before.longestPauseM) return true;
  for (const zone of new Set(before.blocks.map((block) => block.zone))) {
    const kept = after.blocks.filter((block) => block.zone === zone);
    const needed = before.blocks.filter((block) => block.zone === zone);
    if (needed.some(({ meters }, i) => (kept[i]?.meters ?? 0) < meters)) return true;
  }
  return false;
}

function reviseWorkout(
  base: WorkoutDraft,
  run: PlanWorkoutEdit,
  { pace }: Pick<PlanDraft, 'pace'>,
  { longRunWeekday, parQPositive }: PlanPreparationSnapshot,
): Result<WorkoutDraft, WorkoutEditError> {
  const { title, date } = run;
  const sameKind = KINDS[base.purpose] === run.kind;
  const moved = {
    ...base,
    title,
    date,
    // Lý do engine đổi bài gắn với ngày cũ.
    adjustments: date === base.date ? base.adjustments : [],
  };
  // Xét lại từ đầu theo ngày mới: bài dễ dài chỉ nặng khi rơi vào ngày chạy dài (§7).
  const kept = { ...moved, hard: isHardWorkout({ ...moved, hard: false }, longRunWeekday) };
  if (!pace || parQPositive) {
    // Không có pace thì không tính được thời gian cho quãng đường mới, và ngược lại.
    const steps = flatten(run.steps);
    const unchanged =
      sameKind &&
      steps.length === base.segments.length &&
      steps.every((step, i) => {
        const segment = base.segments[i]!;
        return (
          step.zone === segment.zone &&
          ('distance_m' in step
            ? step.distance_m === segment.distanceM
            : segment.distanceM === null && step.duration_s === segment.durationS)
        );
      });
    return unchanged ? ok(kept) : err({ code: 'EDIT_PACE_UNAVAILABLE', path: ['steps'] });
  }
  const built = buildWorkout(run, pace, date, base.phase, longRunWeekday, []);
  return built.ok && sameKind && deepEqual(built.value.segments, base.segments) ? ok(kept) : built;
}

/**
 * Áp chỉ dẫn sửa lên lịch gốc trước khi engine tính mục tiêu và trace (T26). Km tuần, mốc taper và
 * tuần chất lượng tính lại. Sửa bài chỉ có thể bớt tuần chất lượng, không bao giờ thêm.
 */
export function planRevision(
  snapshot: PlanPreparationSnapshot,
  edits: readonly PlanWorkoutEdit[] | undefined,
): ReviseDraft<WorkoutEditError> | undefined {
  if (!edits?.length) return undefined;
  return (draft) => {
    const bySeq = new Map(edits.map((run) => [run.seq, run]));
    const { crazy } = draft;
    let seq = 0;
    let steps = 0;
    let applied = 0;
    let lighter = false;
    const weeks: WeekDraft[] = [];
    for (const week of draft.weeks) {
      let changed = false;
      let { qualityWeek } = week;
      const workouts: WorkoutDraft[] = [];
      for (const base of week.workouts) {
        seq += 1;
        const run = bySeq.get(seq);
        if (!run) {
          workouts.push(base);
          steps += base.segments.length;
          continue;
        }
        applied += 1;
        if (KINDS[base.purpose] === null) return err({ code: 'EDIT_WORKOUT_LOCKED', path: [] });
        const period = week.periods.find(
          ({ startDate, endDate }) => base.date >= startDate && base.date <= endDate,
        );
        if (
          !period ||
          run.date < period.startDate ||
          run.date > period.endDate ||
          // Ngày đã chạy buổi lấy mốc thì không xếp thêm bài.
          (run.date === snapshot.benchmark?.date && run.date !== base.date)
        )
          return err({ code: 'EDIT_DATE_UNAVAILABLE', path: ['date'] });
        const next = reviseWorkout(base, run, draft, snapshot);
        if (!next.ok) return next;
        if (isHardWorkout(base, snapshot.longRunWeekday) && isLighter(base, next.value)) {
          qualityWeek = false;
          lighter = true;
        }
        changed = true;
        steps += next.value.segments.length;
        workouts.push(next.value);
      }
      if (!changed) {
        weeks.push(week);
        continue;
      }
      workouts.sort((a, b) => a.date.localeCompare(b.date));
      if (workouts.some(({ date }, i) => date === workouts[i - 1]?.date))
        return err({ code: 'EDIT_DATE_TAKEN', path: ['date'] });
      const distanceM = workouts.reduce((sum, run) => sum + run.distanceM, 0);
      const slots = availableSlots(snapshot, week.startDate, week.endDate);
      weeks.push({
        ...week,
        distanceM,
        fullWeekDistanceM: slots
          ? (distanceM * snapshot.availability.length) / slots
          : week.fullWeekDistanceM,
        qualityWeek,
        workouts,
      });
    }
    if (applied < bySeq.size) return err({ code: 'EDIT_WORKOUT_LOCKED', path: [] });
    if (steps > PLAN_IMPORT_LIMITS.planSteps)
      return err({ code: 'EDIT_TOO_MANY_STEPS', path: ['steps'] });
    return ok({
      weeks,
      referenceWeekM: taperReference(
        snapshot,
        weeks,
        weeks.map(({ fullWeekDistanceM }) => fullWeekDistanceM),
        crazy,
      ),
      lighter,
    });
  };
}

/** `seq` gốc của từng bài theo thứ tự ngày của lịch đã sửa. */
export function workoutSeqs(
  plan: { readonly weeks: readonly { workouts: readonly { date: LocalDate }[] }[] },
  edits: readonly PlanWorkoutEdit[] = [],
): number[] {
  const byDate = new Map(edits.map(({ date, seq }) => [date, seq]));
  const taken = new Set(byDate.values());
  let next = 0;
  // Bài chưa sửa không dời ngày nên vẫn đúng thứ tự gốc.
  return plan.weeks
    .flatMap(({ workouts }) => workouts)
    .map(({ date }) => {
      const seq = byDate.get(date);
      if (seq !== undefined) return seq;
      do next += 1;
      while (taken.has(next));
      return next;
    });
}

/**
 * Các ngày có thể xếp bài đang ở `date`: cùng tuần, cùng giai đoạn, còn trống. Ngày ngoài lịch tập
 * cũng được (T78); giao diện cảnh báo bằng `isScheduledDay`.
 */
export function workoutEditDates(
  plan: {
    readonly weeks: readonly {
      periods: readonly { startDate: LocalDate; endDate: LocalDate }[];
      workouts: readonly { date: LocalDate }[];
    }[];
  },
  snapshot: Pick<PlanPreparationSnapshot, 'availability' | 'benchmark'>,
  date: LocalDate,
  from: LocalDate,
): LocalDate[] {
  const week = plan.weeks.find(({ workouts }) => workouts.some((run) => run.date === date));
  const period = week?.periods.find(
    ({ startDate, endDate }) => date >= startDate && date <= endDate,
  );
  if (!week || !period) return [];
  const taken = new Set(week.workouts.map((run) => run.date));
  return Array.from({ length: daysBetween(period.startDate, period.endDate) + 1 }, (_, i) =>
    addDays(period.startDate, i),
  ).filter(
    (day) => day >= from && (day === date || (!taken.has(day) && day !== snapshot.benchmark?.date)),
  );
}

/** Ngày nằm trong lịch tập người dùng đã chọn. Ngày ngoài lịch vẫn dời bài vào được (T78). */
export function isScheduledDay(
  snapshot: Pick<PlanPreparationSnapshot, 'availability'>,
  date: LocalDate,
): boolean {
  return snapshot.availability.some(({ weekday }) => weekday === weekdayIndex(date) + 1);
}

/** Lý do một ngày không nhận được bài khi đổi lịch tuần (khớp `RescheduleDayReasonSchema`). */
type RescheduleDayReason = 'past' | 'benchmark';

/**
 * Các ngày của một tuần cho màn đổi lịch (T19): giai đoạn chứa ngày, lý do không nhận được bài,
 * và bài đang xếp (khoá nếu đã qua hoặc là bài test mốc). Bài chỉ dời trong cùng giai đoạn.
 */
export function weekRescheduleDays(
  plan: {
    readonly weeks: readonly {
      startDate: LocalDate;
      endDate: LocalDate;
      periods: readonly { startDate: LocalDate; endDate: LocalDate }[];
      workouts: readonly { date: LocalDate; purpose: string }[];
    }[];
  },
  snapshot: Pick<PlanPreparationSnapshot, 'availability' | 'benchmark'>,
  weekStart: LocalDate,
  from: LocalDate,
) {
  const index = plan.weeks.findIndex(({ startDate }) => startDate === weekStart);
  const week = plan.weeks[index];
  if (!week) return null;
  const days = Array.from({ length: daysBetween(week.startDate, week.endDate) + 1 }, (_, i) => {
    const date = addDays(week.startDate, i);
    const period = week.periods.findIndex(
      ({ startDate, endDate }) => date >= startDate && date <= endDate,
    );
    const workout = week.workouts.find((run) => run.date === date);
    const reason: RescheduleDayReason | null =
      date < from ? 'past' : date === snapshot.benchmark?.date ? 'benchmark' : null;
    return {
      date,
      period: period < 0 ? null : period,
      reason,
      outsideSchedule: !isScheduledDay(snapshot, date),
      workout: workout
        ? { date, locked: date < from || workout.purpose === 'benchmark_test' }
        : null,
    };
  });
  return { weekNumber: index + 1, weekStart: week.startDate, weekEnd: week.endDate, days };
}
