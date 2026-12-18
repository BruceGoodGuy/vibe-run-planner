import { formatNumberVi } from '../lib/format';
import { ChartReveal } from './ChartReveal';
import { chartLabel, chartScale, type ChartPoint } from './chart-data';

export type LineChartProps = {
  label: string;
  data: readonly ChartPoint[];
  unit?: string;
  emptyLabel?: string;
  /** Màu đường: mặc định cobalt; `err` cho nhịp tim (T67). */
  tone?: 'cobalt' | 'err';
};

export function LineChart({
  label,
  data,
  unit,
  emptyLabel = 'Chưa có dữ liệu',
  tone = 'cobalt',
}: LineChartProps) {
  const points = data.filter(({ value }) => Number.isFinite(value));
  if (!points.length)
    return (
      <p role="img" aria-label={`${label}. ${emptyLabel}`} className="text-[13px] text-ink-2">
        {emptyLabel}
      </p>
    );
  const scale = chartScale(
    points.map(({ value }) => value),
    false,
  );
  const slot = 350 / points.length;
  const coords = points.map(({ value }, index) => ({
    x: slot * (index + 0.5),
    y: 8 + 84 * (1 - scale(value)),
  }));
  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-label={chartLabel(label, points, unit)}
        viewBox="0 0 350 100"
        className={`block w-full ${tone === 'err' ? 'text-err' : 'text-cobalt'}`}
      >
        <ChartReveal axis="y">
          <polyline
            points={coords.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
          {coords.map(({ x, y }) => (
            <circle key={x} cx={x} cy={y} r={3.5} fill="currentColor" stroke="none" />
          ))}
        </ChartReveal>
      </svg>
      <figcaption aria-hidden="true" className="flex text-center text-[13px] text-ink-2">
        {points.map(({ label: pointLabel, value }, index) => (
          <span key={`${pointLabel}-${index}`} className="min-w-0 flex-1 break-words">
            <span className="block font-medium text-ink tabular-nums">{formatNumberVi(value)}</span>
            {pointLabel}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
