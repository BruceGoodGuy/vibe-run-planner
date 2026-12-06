import { formatNumberVi } from '../lib/format';
import { cn } from '../lib/cn';

export type ArcRingProps = {
  /** Tên chỉ số, mở đầu aria-label. Ví dụ `Điểm sẵn sàng`. */
  label: string;
  /** Giá trị đã tính sẵn ở domain. */
  value: number;
  max: number;
  /** Góc mở của vòng: 270° hoặc 300°. */
  sweep?: 270 | 300;
  /** `lime` chỉ cho chỉ số cao nhất hoặc mục đang chọn (DESIGN.md §1); còn lại dùng `cobalt`. */
  tone?: 'cobalt' | 'lime';
  /** Chữ lớn ở tâm; mặc định là `value` định dạng kiểu Việt. */
  centerText?: string;
  /** Chữ nhỏ dưới tâm; mặc định `/ max`. */
  subText?: string;
  /** Ghi đè aria-label; mặc định `<label> <value> trên <max>`. */
  ariaLabel?: string;
  /** Cạnh của vòng (px). */
  size?: number;
  className?: string;
};

/** Cỡ chữ ở tâm theo cạnh vòng, để chữ không chạm nét (132 px ứng với 40 px như màn mẫu). */
function centerTextClass(size: number): string {
  if (size >= 128) return 'text-[40px]';
  if (size >= 104) return 'text-[32px]';
  return 'text-2xl';
}

const R = 50;
const CIRCUMFERENCE = 2 * Math.PI * R;

/** Open-Arc Ring: vòng hở đầu bo tròn, rãnh xám, phần tiến độ cobalt hoặc lime. */
export function ArcRing({
  label,
  value,
  max,
  sweep = 270,
  tone = 'cobalt',
  centerText,
  subText,
  ariaLabel,
  size = 132,
  className,
}: ArcRingProps) {
  const arc = (CIRCUMFERENCE * sweep) / 360;
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const progress = arc * ratio;
  // Xoay để khe hở nằm chính giữa phía dưới.
  const rotate = 90 + (360 - sweep) / 2;
  const transform = `rotate(${rotate} 60 60)`;
  const accessibleName =
    ariaLabel ?? `${label} ${formatNumberVi(value)} trên ${formatNumberVi(max)}`;

  return (
    <div
      role="img"
      aria-label={accessibleName}
      className={cn('inline-grid h-fit flex-none', className)}
    >
      <svg width={size} height={size} viewBox="0 0 120 120" className="col-start-1 row-start-1">
        <circle
          cx={60}
          cy={60}
          r={R}
          fill="none"
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={`${arc.toFixed(1)} ${CIRCUMFERENCE.toFixed(1)}`}
          transform={transform}
          className="stroke-track"
        />
        {progress > 0 && (
          <circle
            cx={60}
            cy={60}
            r={R}
            fill="none"
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${progress.toFixed(1)} ${CIRCUMFERENCE.toFixed(1)}`}
            transform={transform}
            className={tone === 'lime' ? 'stroke-lime' : 'stroke-cobalt'}
          />
        )}
      </svg>
      <div className="col-start-1 row-start-1 flex flex-col items-center justify-center">
        <div
          className={cn(
            'leading-none font-bold tracking-[-0.02em] tabular-nums',
            centerTextClass(size),
          )}
        >
          {centerText ?? formatNumberVi(value)}
        </div>
        <div className="mt-0.5 text-xs text-ink-2">{subText ?? `/ ${formatNumberVi(max)}`}</div>
      </div>
    </div>
  );
}
