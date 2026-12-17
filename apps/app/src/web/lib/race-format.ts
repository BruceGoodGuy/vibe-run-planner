import type { RaceCourse } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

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

export const raceCourses: readonly { value: RaceCourse; label: string }[] = [
  { value: 'flat', label: 'Đường phẳng' },
  { value: 'hilly', label: 'Có dốc' },
  { value: 'unknown', label: 'Không rõ' },
];

/** Dòng mô tả leo dốc của race: số mét nếu có, nếu không thì mô tả nhanh (T60). */
export function formatRaceElevation(race: {
  readonly elevationGainM?: number | undefined;
  readonly course?: RaceCourse | undefined;
}): string {
  if (race.elevationGainM !== undefined) return `${formatNumberVi(race.elevationGainM)} m leo dốc`;
  if (race.course === 'flat') return 'Đường phẳng';
  if (race.course === 'hilly') return 'Có dốc';
  return 'Leo dốc chưa rõ';
}
