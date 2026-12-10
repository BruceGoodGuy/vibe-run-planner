import { formatNumberVi } from '@run-planner/ui';

export const formatPlanKm = (meters: number) => `${formatNumberVi(meters / 1000, 3)} km`;

export function formatPlanDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function minutesAndSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const formatPlanPace = (secondsPerKm: number) => `${minutesAndSeconds(secondsPerKm)}/km`;
export const formatPlanTime = minutesAndSeconds;
