import { ChartReveal } from './ChartReveal';
import { chartLabel } from './chart-data';

export type ProgressBarProps = {
  label: string;
  value?: number;
  max: number;
  min?: number;
  unit?: string;
  emptyLabel?: string;
};

export function ProgressBar({
  label,
  value,
  min = 0,
  max,
  unit,
  emptyLabel = 'Chưa có dữ liệu',
}: ProgressBarProps) {
  if (value === undefined || ![value, min, max].every(Number.isFinite) || max <= min)
    return (
      <p role="img" aria-label={`${label}. ${emptyLabel}`} className="text-[13px] text-ink-2">
        {emptyLabel}
      </p>
    );
  const width = 350 * Math.min(1, Math.max(0, (value - min) / (max - min)));
  return (
    <svg
      role="img"
      aria-label={chartLabel(
        label,
        [
          { label: 'Giá trị', value },
          { label: 'Thấp nhất', value: min },
          { label: 'Cao nhất', value: max },
        ],
        unit,
      )}
      viewBox="0 0 350 10"
      className="block w-full"
    >
      <rect width={350} height={10} rx={5} stroke="none" className="fill-track" />
      <ChartReveal axis="x">
        <rect width={width} height={10} rx={5} stroke="none" className="fill-cobalt" />
      </ChartReveal>
    </svg>
  );
}
