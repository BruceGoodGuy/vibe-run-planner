import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export type HeroCardProps = {
  /** Nhãn nhỏ in hoa ở góc trên, cũng là tên vùng cho trình đọc màn hình. */
  label: string;
  /** Nguồn số liệu ở góc trên phải, thường là `SourceTag onCobalt` hoặc `Pill tone="on-cobalt"`. */
  source?: ReactNode;
  /** Dòng mô tả trên con số lớn. */
  title?: ReactNode;
  /** Con số KPI lớn (đã định dạng). */
  value: ReactNode;
  /** Đơn vị, hiện trong pill trắng dưới con số. */
  unit?: ReactNode;
  /** Hình bên phải con số, ví dụ sparkline SVG trắng. */
  aside?: ReactNode;
  /** Nội dung phía dưới: ghi chú, nút `variant="inverse"`. */
  children?: ReactNode;
  className?: string;
};

/** Hero Telemetry Card: nền cobalt, chữ trắng. Class `on-cobalt` đổi viền focus sang trắng. */
export function HeroCard({
  label,
  source,
  title,
  value,
  unit,
  aside,
  children,
  className,
}: HeroCardProps) {
  return (
    <section
      aria-label={label}
      className={cn(
        'on-cobalt flex flex-col gap-3.5 rounded-[20px] bg-cobalt p-5 text-white',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.06em] text-on-cobalt">
          {label}
        </span>
        {source}
      </div>
      <div className="flex items-end justify-between gap-2.5">
        <div className="min-w-0">
          {title !== undefined && <h2 className="m-0 mb-1.5 text-[15px] font-semibold">{title}</h2>}
          <div className="text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums">
            {value}
          </div>
          {unit !== undefined && (
            <span className="mt-2.5 inline-block rounded-full bg-white px-2.5 py-1 text-xs font-bold text-cobalt">
              {unit}
            </span>
          )}
        </div>
        {aside !== undefined && <div className="flex-none">{aside}</div>}
      </div>
      {children}
    </section>
  );
}
