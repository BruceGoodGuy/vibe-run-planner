import { cn } from '../lib/cn';
import { capsuleChartLabel, type CapsuleBar } from './capsule-chart';

export type CapsuleBarChartProps = {
  /** Tên biểu đồ, mở đầu aria-label. Ví dụ `Km theo ngày`. */
  title: string;
  bars: CapsuleBar[];
  /** Giá trị ứng với cột cao nhất (đã tính sẵn). */
  max: number;
  /** Đơn vị đọc kèm `valueText` trong aria-label, ví dụ `km`. */
  unit?: string;
  /** Ghi đè toàn bộ aria-label. */
  ariaLabel?: string;
  /** Dòng chú giải cột đặc / nét đứt dưới biểu đồ (mặc định bật). */
  legend?: boolean;
  className?: string;
};

const PLOT_HEIGHT = 108;
const PEAK_SPACE = 12;
const SVG_HEIGHT = PLOT_HEIGHT + PEAK_SPACE;
const BAR_WIDTH = 32;
const MIN_BAR_HEIGHT = 30;
const DOT_SIZE = 14;

function barHeight(value: number, max: number): number {
  if (max <= 0) return MIN_BAR_HEIGHT;
  const ratio = Math.min(1, Math.max(0, value / max));
  return Math.max(MIN_BAR_HEIGHT, Math.round(ratio * PLOT_HEIGHT));
}

function Column({ bar, max }: { bar: CapsuleBar; max: number }) {
  if (bar.kind === 'rest' || bar.value <= 0) {
    return (
      <svg width={BAR_WIDTH} height={SVG_HEIGHT} viewBox={`0 0 ${BAR_WIDTH} ${SVG_HEIGHT}`}>
        <circle
          cx={BAR_WIDTH / 2}
          cy={SVG_HEIGHT - DOT_SIZE / 2}
          r={DOT_SIZE / 2}
          className="fill-track"
        />
      </svg>
    );
  }
  const h = barHeight(bar.value, max);
  const y = SVG_HEIGHT - h;
  const done = bar.kind === 'done';
  // Nét đứt 1,5 px nằm trong khung: lùi 0,75 px mỗi phía.
  const inset = done ? 0 : 0.75;
  return (
    <svg width={BAR_WIDTH} height={SVG_HEIGHT} viewBox={`0 0 ${BAR_WIDTH} ${SVG_HEIGHT}`}>
      {bar.isPeak && (
        <rect
          data-peak=""
          x={BAR_WIDTH / 2 - 4}
          y={y - 10}
          width={8}
          height={8}
          transform={`rotate(45 ${BAR_WIDTH / 2} ${y - 6})`}
          className="fill-lime"
        />
      )}
      <rect
        x={inset}
        y={y + inset}
        width={BAR_WIDTH - inset * 2}
        height={h - inset * 2}
        rx={(BAR_WIDTH - inset * 2) / 2}
        className={done ? 'fill-cobalt' : 'fill-data-50 stroke-cobalt'}
        strokeWidth={done ? undefined : 1.5}
        strokeDasharray={done ? undefined : '4 3'}
      />
      <text
        x={BAR_WIDTH / 2}
        y={y + 20}
        textAnchor="middle"
        className={cn('text-xs font-bold', done ? 'fill-on-tint' : 'fill-cobalt')}
      >
        {bar.valueText}
      </text>
    </svg>
  );
}

/**
 * Capsule Pill Bar Chart. Chỉ vẽ số được truyền vào, không tự tính số liệu.
 * Cả biểu đồ là `role="img"` với aria-label liệt kê từng cột.
 */
export function CapsuleBarChart({
  title,
  bars,
  max,
  unit,
  ariaLabel,
  legend = true,
  className,
}: CapsuleBarChartProps) {
  const hasDone = bars.some((b) => b.kind === 'done' && b.value > 0);
  const hasPlanned = bars.some((b) => b.kind === 'planned' && b.value > 0);
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        role="img"
        aria-label={ariaLabel ?? capsuleChartLabel(title, bars, unit)}
        className="flex items-end justify-between gap-1.5"
      >
        {bars.map((bar, i) => (
          <div // Nhãn có thể trùng (ví dụ biểu đồ theo tuần) nên dùng vị trí làm key.
            key={i}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            <Column bar={bar} max={max} />
            <span
              className={cn(
                'w-full rounded-full py-0.5 text-center text-xs',
                bar.isToday ? 'bg-lime font-bold text-ink' : 'text-ink-2',
              )}
            >
              {bar.label}
            </span>
          </div>
        ))}
      </div>
      {legend && (hasDone || hasPlanned) && (
        // aria-hidden: aria-label của biểu đồ đã nói rõ đã chạy / kế hoạch.
        <div aria-hidden="true" className="flex gap-3.5 text-xs text-ink-2">
          {hasDone && (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-cobalt" />
              {unit ? `Đã chạy (${unit})` : 'Đã chạy'}
            </span>
          )}
          {hasPlanned && (
            <span className="inline-flex items-center gap-1.5">
              <span className="box-border size-2.5 rounded-full border-[1.5px] border-dashed border-cobalt bg-data-50" />
              Kế hoạch
            </span>
          )}
        </div>
      )}
    </div>
  );
}
