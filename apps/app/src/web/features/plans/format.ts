import { formatNumberVi } from '@run-planner/ui';

export const formatPlanKm = (meters: number) => `${formatNumberVi(meters / 1000, 3)} km`;
/** Tổng km tuần: một số lẻ là đủ để đọc. */
export const formatWeekKm = (meters: number) => `${formatNumberVi(meters / 1000, 1)} km`;

const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'short', timeZone: 'UTC' });

export function formatPlanWeekday(date: string): string {
  return weekday.format(new Date(`${date}T00:00:00Z`));
}

export { formatPlanDate } from '../../lib/race-format';

function minutesAndSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const formatPlanPace = (secondsPerKm: number) => `${minutesAndSeconds(secondsPerKm)}/km`;

export function formatRange(min: number | null, max: number | null, unit: string, openMax = false) {
  const number = (value: number) => formatNumberVi(value, 20);
  if (max === null) return min === null ? '—' : `≥ ${number(min)}${unit}`;
  if (min === null) return `${openMax ? '<' : '≤'} ${number(max)}${unit}`;
  if (openMax) return `≥ ${number(min)}${unit} và < ${number(max)}${unit}`;
  return `${number(min)}–${number(max)}${unit}`;
}

export function formatPlanTime(seconds: number): string {
  if (seconds < 3600) return minutesAndSeconds(seconds);
  const hours = Math.floor(seconds / 3600);
  const remainder = minutesAndSeconds(seconds % 3600);
  return `${hours}:${remainder.padStart(5, '0')}`;
}
