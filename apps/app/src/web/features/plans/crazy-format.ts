import type { CrazyPreviewRequest, CrazyPreviewResponse } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';
import { formatPlanDate, formatPlanPace } from './format';

export type CrazyPlan = CrazyPreviewResponse['plan'];
export type CrazyWorkout = CrazyPlan['weeks'][number]['workouts'][number];
export type RaceDistance = '5000' | '10000' | '21097.5' | '42195';

export const crazyPaths = {
  setup: '/plans/crazy/setup',
  test: '/plans/crazy/test',
  goal: '/plans/crazy/goal',
  plan: '/plans/crazy/plan',
} as const;

export type CrazyPath = (typeof crazyPaths)[keyof typeof crazyPaths];
const crazyPathList: readonly string[] = Object.values(crazyPaths);

export function isCrazyPath(path: string): path is CrazyPath {
  return crazyPathList.includes(path);
}

export const raceDistances = [
  { value: '5000', label: '5K' },
  { value: '10000', label: '10K' },
  { value: '21097.5', label: 'HM' },
  { value: '42195', label: 'Full' },
] as const;

export const weekdayLabels: Record<NonNullable<CrazyPreviewRequest['longRunWeekday']>, string> = {
  1: 'Thứ Hai',
  2: 'Thứ Ba',
  3: 'Thứ Tư',
  4: 'Thứ Năm',
  5: 'Thứ Sáu',
  6: 'Thứ Bảy',
  7: 'Chủ nhật',
};

export const blockLabel: Record<CrazyPlan['blocks'][number]['kind'], string> = {
  easy: 'Chạy nhẹ',
  test_recovery: 'Test và hồi phục',
  build: 'Tăng tải',
  taper: 'Taper',
  race: 'Race',
};

export const workoutLabel: Record<CrazyWorkout['purpose'], string> = {
  aerobic_endurance: 'Chạy nhẹ',
  long_endurance: 'Chạy dài',
  recovery: 'Chạy hồi phục',
  running_economy: 'Chạy nhẹ và tăng tốc',
  lactate_threshold: 'Chạy ngưỡng (T)',
  vo2max: 'Chạy biến tốc (I)',
  race_specific: 'Tập pace race',
  benchmark_test: 'Test thành tích',
};

export function compactKm(meters: number) {
  return formatNumberVi(meters / 1000, 1);
}

export function shortDate(date: string) {
  return formatPlanDate(date).slice(0, 5);
}

export function segmentTarget({ target }: CrazyWorkout['segments'][number]) {
  if (target.method === 'pace') {
    const { fastS, slowS } = target.pace;
    return fastS === slowS
      ? formatPlanPace(fastS)
      : `${formatPlanPace(fastS).replace('/km', '')}–${formatPlanPace(slowS)}`;
  }
  if (target.method === 'rpe') return `RPE ${target.min}–${target.max}`;
  const { minBpm, maxBpm, pctMin, pctMax } = target.zone;
  if (minBpm !== null && maxBpm !== null) return `${minBpm}–${maxBpm} bpm`;
  if (maxBpm !== null) return `≤ ${maxBpm} bpm`;
  if (minBpm !== null) return `≥ ${minBpm} bpm`;
  if (pctMin !== null && pctMax !== null) return `${pctMin}–${pctMax}% nhịp tim tham chiếu`;
  if (pctMax !== null) return `≤ ${pctMax}% nhịp tim tham chiếu`;
  if (pctMin !== null) return `≥ ${pctMin}% nhịp tim tham chiếu`;
  return `Vùng nhịp tim ${target.zone.name}`;
}
