export type SparklineProps = {
  /** Giá trị theo thứ tự thời gian; `null` là ngày không có số đo (đường bị ngắt). */
  values: readonly (number | null)[];
  className?: string;
};

/**
 * Đường xu hướng nhỏ, chỉ để trang trí: luôn `aria-hidden`, số liệu phải nằm ở chữ đi kèm.
 * Điểm cuối (hôm nay) được tô đậm. Dưới hai điểm có số thì không vẽ.
 */
export function Sparkline({ values, className }: SparklineProps) {
  const known = values.filter((value): value is number => value !== null);
  if (known.length < 2) return null;
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = max - min || 1;
  const step = 100 / Math.max(1, values.length - 1);
  const point = (value: number, index: number) => ({
    x: index * step,
    y: 2 + 20 * (1 - (value - min) / span),
  });
  const runs: { x: number; y: number }[][] = [];
  values.forEach((value, index) => {
    if (value === null) return void runs.push([]);
    const run = runs.at(-1);
    if (run) run.push(point(value, index));
    else runs.push([point(value, index)]);
  });
  const last = values.at(-1);
  const end = last == null ? null : point(last, values.length - 1);
  return (
    <svg
      viewBox="-3 0 106 24"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      className={className ?? 'block h-6 w-full text-cobalt'}
    >
      {runs
        .filter((run) => run.length > 1)
        .map((run) => (
          <polyline
            key={`${run[0]!.x}`}
            points={run.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      {end && <circle cx={end.x} cy={end.y} r={2.5} fill="currentColor" />}
    </svg>
  );
}
