import { formatNumberVi } from '../lib/format';
import { ChartReveal } from './ChartReveal';
import { chartLabel, chartScale, type ChartPoint } from './chart-data';

const series = {
  easy: { label: 'Bài nhẹ', fill: 'fill-easy' },
  quality: { label: 'Bài nhanh', fill: 'fill-quality' },
  long: { label: 'Chạy dài', fill: 'fill-long' },
  gym: { label: 'Gym', fill: 'fill-gym' },
  rest: { label: 'Nghỉ', fill: 'fill-rest' },
};

type Column = ChartPoint & { kind: keyof typeof series };

export type ColumnChartProps = {
  label: string;
  data: readonly Column[];
  unit?: string;
  target?: number;
  emptyLabel?: string;
};

export function ColumnChart({
  label,
  data,
  unit,
  target,
  emptyLabel = 'Chưa có dữ liệu',
}: ColumnChartProps) {
  const points = data.filter(({ value }) => Number.isFinite(value));
  if (!points.length)
    return (
      <p role="img" aria-label={`${label}. ${emptyLabel}`} className="text-[13px] text-ink-2">
        {emptyLabel}
      </p>
    );
  const goal =
    target !== undefined && Number.isFinite(target) ? [{ label: 'Mục tiêu', value: target }] : [];
  const scale = chartScale(
    [...points, ...goal].map(({ value }) => value),
    true,
  );
  const zero = 100 * (1 - scale(0));
  const slot = 350 / points.length;
  const bar = Math.min(28, slot * 0.7);
  const kinds = [...new Set(points.map(({ kind }) => kind))];
  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-label={chartLabel(
          label,
          [
            ...points.map((point) => ({
              ...point,
              label: `${point.label} (${series[point.kind].label})`,
            })),
            ...goal,
          ],
          unit,
        )}
        viewBox="0 0 350 104"
        className="block w-full"
      >
        <ChartReveal axis="y">
          {points.map(({ value, kind, label: pointLabel }, index) => {
            const position = 100 * (1 - scale(value));
            return (
              <rect
                key={`${pointLabel}-${index}`}
                x={slot * (index + 0.5) - bar / 2}
                y={Math.min(zero, position)}
                width={bar}
                height={Math.max(2, Math.abs(position - zero))}
                rx={3}
                stroke="none"
                className={series[kind].fill}
              />
            );
          })}
        </ChartReveal>
        {goal.map(({ value }) => (
          <line
            key={value}
            x1={0}
            x2={350}
            y1={100 * (1 - scale(value))}
            y2={100 * (1 - scale(value))}
            fill="none"
            stroke="currentColor"
            strokeDasharray="4 4"
            className="text-ink-2"
          />
        ))}
      </svg>
      <figcaption aria-hidden="true" className="grid gap-2 text-[13px] text-ink-2">
        <div className="flex text-center">
          {points.map(({ label: pointLabel, value }, index) => (
            <span key={`${pointLabel}-${index}`} className="min-w-0 flex-1 break-words">
              <span className="block font-medium text-ink tabular-nums">
                {formatNumberVi(value)}
              </span>
              {pointLabel}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {kinds.map((kind) => (
            <span key={kind} className="flex items-center gap-1">
              <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5">
                <circle cx={5} cy={5} r={5} stroke="none" className={series[kind].fill} />
              </svg>
              {series[kind].label}
            </span>
          ))}
          {goal.length > 0 && <span>Mục tiêu (nét đứt)</span>}
        </div>
      </figcaption>
    </figure>
  );
}
