import { cn } from '../lib/cn';
import { SOURCE_LABELS, type DataSource } from './source-labels';

export type SourceTagProps = {
  source: DataSource;
  /** Chi tiết thêm sau nhãn, ví dụ giờ đồng bộ: `Garmin · 06:40`. */
  detail?: string;
  /** Đặt trên nền cobalt (HeroCard). */
  onCobalt?: boolean;
  className?: string;
};

export function SourceTag({ source, detail, onCobalt, className }: SourceTagProps) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center rounded-md px-[7px] py-0.5 text-xs font-medium',
        onCobalt ? 'bg-on-cobalt-surface text-on-tint' : 'bg-track text-ink-2',
        className,
      )}
    >
      {SOURCE_LABELS[source]}
      {detail ? ` · ${detail}` : null}
    </span>
  );
}
