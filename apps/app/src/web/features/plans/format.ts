import { formatNumberVi } from '@run-planner/ui';
import type { PlanDetail, PlanPreview } from '@run-planner/contracts';

export const PLAN_DAY_MS = 86_400_000;
export const planDateMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const planDaysRemaining = (draft: PlanDetail) =>
  (planDateMs(draft.plan.race.date) - planDateMs(draft.today)) / PLAN_DAY_MS;

export const planPhases = {
  base: { title: 'Nền', color: 'bg-rest' },
  build: { title: 'Xây dựng', color: 'bg-cobalt' },
  peak: { title: 'Cao điểm', color: 'bg-quality' },
  taper: { title: 'Giảm tải trước race', color: 'bg-lime' },
};

export function weekTitle(week: PlanPreview['plan']['weeks'][number]) {
  return week.recovery
    ? 'Hồi phục'
    : [...new Set(week.periods.map(({ phase }) => planPhases[phase].title))].join(' · ');
}

export const formatPlanKm = (meters: number) => `${formatNumberVi(meters / 1000, 3)} km`;
export const formatStepDistance = (meters: number) =>
  meters < 1000 ? `${formatNumberVi(meters, 0)} m` : formatPlanKm(meters);
/** Tổng km tuần: một số lẻ là đủ để đọc. */
export const formatWeekKm = (meters: number) => `${formatNumberVi(meters / 1000, 1)} km`;

const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'short', timeZone: 'UTC' });
const fullWeekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'UTC' });

export function formatPlanWeekday(date: string, full = false): string {
  return (full ? fullWeekday : weekday).format(planDateMs(date));
}

export function formatShortWeekday(date: string): string {
  const day = new Date(planDateMs(date)).getUTCDay();
  return day === 0 ? 'CN' : `T${day + 1}`;
}

export { formatPlanDate } from '../../lib/race-format';

export function formatMinutesSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const formatPlanPace = (secondsPerKm: number) => `${formatMinutesSeconds(secondsPerKm)}/km`;

export function formatRange(min: number | null, max: number | null, unit: string, openMax = false) {
  const number = (value: number) => formatNumberVi(value, 20);
  if (max === null) return min === null ? '—' : `≥ ${number(min)}${unit}`;
  if (min === null) return `${openMax ? '<' : '≤'} ${number(max)}${unit}`;
  if (openMax) return `≥ ${number(min)}${unit} và < ${number(max)}${unit}`;
  return `${number(min)}–${number(max)}${unit}`;
}

export function formatPlanTime(seconds: number): string {
  if (seconds < 3600) return formatMinutesSeconds(seconds);
  const hours = Math.floor(seconds / 3600);
  const remainder = formatMinutesSeconds(seconds % 3600);
  return `${hours}:${remainder.padStart(5, '0')}`;
}

type WorkoutAmount = {
  distanceM: number;
  durationS: number;
  segments: readonly { target: { method: string } }[];
};

/** Buổi có pace: thời gian dự kiến. Chưa có pace: cả hai là giới hạn dừng, gặp cái nào trước thì dừng (spec §212). */
export const isPacedWorkout = (workout: WorkoutAmount) =>
  workout.segments.some(({ target }) => target.method === 'pace');

export const formatWorkoutMinutes = (workout: WorkoutAmount) =>
  isPacedWorkout(workout)
    ? formatMinutesSeconds(workout.durationS)
    : `${Math.floor(workout.durationS / 60)} phút`;

export function formatWorkoutAmount(workout: WorkoutAmount): string {
  return isPacedWorkout(workout)
    ? `${formatPlanKm(workout.distanceM)} · ${formatMinutesSeconds(workout.durationS)}`
    : `Tối đa ${formatWorkoutMinutes(workout)} hoặc ${formatPlanKm(workout.distanceM)}`;
}
