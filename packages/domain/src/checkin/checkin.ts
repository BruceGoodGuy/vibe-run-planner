import {
  PAIN_LOCATIONS,
  type LocalDate,
  type PainLocation,
  type WorkoutEdit,
} from '@run-planner/contracts';
import { addDays } from '../local-date';
import { STANDARD_PLAN_RULES } from '../plan/plan-calendar';

/**
 * Quy tắc app của check-in (T22, Penn duyệt 2026-12-17). Spec không có các số này: mốc giày lấy
 * theo màn mẫu MCheckin, "đau 2 buổi liên tiếp" theo file task.
 */
export const CHECKIN_RULES = {
  /** Mốc thay giày mặc định khi đôi giày không ghi mốc riêng. */
  shoeReplaceAtM: 700_000,
  /** Cảnh báo khi km còn lại dưới mốc này. */
  shoeWarnRemainingM: 100_000,
  /** Cửa sổ tìm bài nặng sắp tới để đề xuất đổi: 7 ngày tới, từ ngày mai (hôm nay có thể đã chạy). */
  painProposalWindowDays: 7,
} as const;

export interface RunPain {
  readonly activityId: string;
  /** `null`: buổi chưa check-in. Mảng rỗng: không đau. */
  readonly pain: readonly PainLocation[] | null;
}

export interface PainStreak {
  readonly locations: PainLocation[];
  readonly activityIds: [string, string];
}

/**
 * Cùng một vị trí đau ở 2 buổi chạy liền nhau (theo giờ bắt đầu) có chứa buổi vừa check-in.
 * `runs` là các buổi chạy liên tiếp, sắp theo giờ bắt đầu tăng dần.
 */
export function detectPainStreak(runs: readonly RunPain[], targetId: string): PainStreak | null {
  const at = runs.findIndex(({ activityId }) => activityId === targetId);
  if (at < 0) return null;
  for (const [first, second] of [
    [runs[at - 1], runs[at]],
    [runs[at], runs[at + 1]],
  ] as const) {
    if (!first?.pain || !second?.pain) continue;
    const shared = PAIN_LOCATIONS.filter(
      (place) => first.pain?.includes(place) && second.pain?.includes(place),
    );
    if (shared.length > 0)
      return { locations: shared, activityIds: [first.activityId, second.activityId] };
  }
  return null;
}

export interface ShoeWearInput {
  readonly initialM: number;
  readonly runM: number;
  /** `null`: dùng mốc mặc định của app. */
  readonly replaceAtM: number | null;
}

export function shoeWear({ initialM, runM, replaceAtM }: ShoeWearInput) {
  const totalM = initialM + runM;
  const limit = replaceAtM ?? CHECKIN_RULES.shoeReplaceAtM;
  const remainingM = limit - totalM;
  return {
    totalM,
    replaceAtM: limit,
    remainingM,
    warn: remainingM < CHECKIN_RULES.shoeWarnRemainingM,
  };
}

export interface UpcomingWorkout {
  readonly date: LocalDate;
  readonly hard: boolean;
  readonly purpose: string;
}

/**
 * Bài nặng đầu tiên trong cửa sổ đề xuất (mặc định: quy tắc đau, ngày mai tới hết cửa sổ). Buổi
 * test bị khoá sửa nên không chọn. `window` tính bằng số ngày lệch so với hôm nay, gồm cả hai đầu.
 */
export function pickHardWorkout<T extends UpcomingWorkout>(
  workouts: readonly T[],
  today: LocalDate,
  window: { readonly from: number; readonly to: number } = {
    from: 1,
    to: CHECKIN_RULES.painProposalWindowDays,
  },
): T | null {
  const first = addDays(today, window.from);
  const last = addDays(today, window.to);
  return (
    workouts
      .filter(
        ({ date, hard, purpose }) =>
          hard && purpose !== 'benchmark_test' && date >= first && date <= last,
      )
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  );
}

/**
 * Bài chạy nhẹ (E) thay bài nặng: cùng ngày, không dài hơn bài gốc, và không dài quá ngưỡng bài
 * dài nặng để bài thay thế không còn bị tính là bài nặng.
 */
export function easyReplacement({
  date,
  durationS,
}: {
  readonly date: LocalDate;
  readonly durationS: number;
}): WorkoutEdit {
  const capS = STANDARD_PLAN_RULES.heavyLongMinutes * 60;
  return {
    kind: 'easy',
    title: 'Chạy nhẹ thay bài nặng',
    date,
    steps: [{ zone: 'E', duration_s: Math.max(1, Math.min(Math.floor(durationS), capS)) }],
  };
}
