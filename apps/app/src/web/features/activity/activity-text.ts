import type { ActivityReview, WorkoutCriterionResult } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

export const ACTIVITY_PATH = /^\/activities\/([^/]+)$/;
/** Màn Lịch sử chạy (T67). */
export const HISTORY_PATH = '/activities';
export const activityHref = (activityId: string) => `/activities/${encodeURIComponent(activityId)}`;

/** `1278` → `21:18`; trên 1 giờ thì `1:02:03`. */
export function durationText(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export const paceText = (secondsPerKm: number) => durationText(secondsPerKm);

/** "T3 15/12 · 19:00" theo giờ Việt Nam. */
export function startText(startAt: string): string {
  const date = new Date(startAt);
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = get('weekday').replace('Th ', 'T').replace('CN', 'CN');
  return `${weekday} ${get('day')}/${get('month')} · ${get('hour')}:${get('minute')}`;
}

export const CRITERION_LABELS: Record<WorkoutCriterionResult['code'], string> = {
  target_pace: 'Pace mục tiêu',
  target_hr: 'Nhịp tim mục tiêu',
  target_rpe: 'RPE mục tiêu',
  test_opening: 'Mở bài',
  test_pacing: 'Chia sức',
  test_effort: 'Đủ gắng sức để làm mốc',
  test_conditions: 'Điều kiện',
};

export const STATUS_PILLS: Record<
  WorkoutCriterionResult['status'],
  { text: string; tone: 'good' | 'warn' | 'err' | 'neutral' }
> = {
  pass: { text: 'Đạt', tone: 'good' },
  flag: { text: 'Gắn cờ', tone: 'warn' },
  fail: { text: 'Chưa đạt', tone: 'err' },
  insufficient_data: { text: 'Thiếu dữ liệu', tone: 'neutral' },
};

export function actualText(result: WorkoutCriterionResult): string | null {
  const { actual, unit } = result;
  if (typeof actual !== 'number') return null;
  if (unit === 's/km') return `${paceText(actual)}/km`;
  if (unit === 'bpm') return `${formatNumberVi(actual, 0)} bpm`;
  if (unit === 'RPE') return `RPE ${formatNumberVi(actual, 0)}`;
  return null;
}

const REASONS: Record<string, string> = {
  missing_rpe: 'Chưa có RPE. Check-in để app tính.',
  missing_hr_reference: 'Chưa có LTHR hoặc HRmax để chia vùng tim.',
  missing_target_pace: 'Buổi không có pace mục tiêu để so.',
  duration_at_most_40_minutes: 'Chỉ tính cho buổi đều dài hơn 40 phút.',
  not_enough_runs: 'Chưa đủ buổi cùng pace trong 8 tuần.',
};

/** Lý do chỉ số chưa tính được, viết cho người chạy. */
export function reasonText(reason: string): string {
  return REASONS[reason] ?? 'Chưa đủ dữ liệu để tính.';
}

export const UNMATCHED_TEXT =
  'Buổi này không khớp bài nào trong plan đang chạy, nên chưa có gì để so.';

export const isTest = (review: ActivityReview) =>
  review.metrics?.workoutComparison?.typeEvidence?.type === 'benchmark_test' ||
  review.metrics?.heat.inputs.effort?.kind === 'test_or_race';

export function hoursText(seconds: number): string {
  const total = Math.round(seconds / 60);
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`;
}
