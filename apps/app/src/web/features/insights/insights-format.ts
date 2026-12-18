import type { Insights } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

type Trend = Insights['health']['restingHr'];
type Prediction = NonNullable<Insights['predictions']>['items'][number];

export const distanceLabels: Record<number, string> = {
  3000: '3K',
  5000: '5K',
  10000: '10K',
  15000: '15K',
  21097.5: 'HM',
  42195: 'Marathon',
};

export const distanceLabel = (meters: number) =>
  distanceLabels[meters] ?? `${formatNumberVi(meters / 1000, 1)} km`;

/** Giấc ngủ dạng `7h05`. */
export function formatSleep(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
}

export const formatKm = (km: number) => `${formatNumberVi(km, 1)} km`;
export const formatRatio = (ratio: number) => formatNumberVi(ratio, 2);

/** Giá trị chính (TB 7 ngày) và ghi chú (TB 28 ngày) của một chỉ số sức khoẻ. */
export function trendText(trend: Trend, format: (value: number) => string) {
  const value = trend.last7 ? format(trend.last7.mean) : 'Chưa đủ dữ liệu';
  const note = trend.last7
    ? `TB 7 ngày trước (${trend.last7.days} ngày đo)` +
      (trend.last28 ? ` · TB 28 ngày trước ${format(trend.last28.mean)}` : '')
    : 'Cần ít nhất 4 ngày có số đo trong 7 ngày trước';
  return { value, note };
}

export const predictionMethod: Record<
  Extract<Prediction, { status: 'predicted' }>['method'],
  string
> = {
  benchmark: 'mốc đo được',
  riegel: 'Riegel',
  marathon_model_1: 'Vickers & Vertosick Model 1',
};

export const predictionUnavailable: Record<
  Extract<Prediction, { status: 'unavailable' }>['reason'],
  string
> = {
  MARATHON_BENCHMARK_DISTANCE: 'Cần mốc 5K, 10K hoặc HM',
  MISSING_WEEKLY_KM: 'Thiếu km tuần đã đồng bộ',
};
