export type RaceDistance = '5000' | '10000' | '21097.5' | '42195';

export const raceDistances = [
  { value: '5000', label: '5K' },
  { value: '10000', label: '10K' },
  { value: '21097.5', label: 'HM' },
  { value: '42195', label: 'Full' },
] as const;

export function formatPlanDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}
