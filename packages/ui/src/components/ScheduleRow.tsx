import type { ReactNode } from 'react';
import { IconArrowRight } from '../icons/Icon';
import { cn } from '../lib/cn';

export type ScheduleRowProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Ô bên trái, ví dụ số tuần. */
  leading?: ReactNode;
  /** Chữ bên phải thay cho nút mũi tên khi hàng không bấm được, ví dụ `Tuần này`. */
  trailing?: ReactNode;
  /** `today`: tô lime (chữ đen); `selected`: tô cobalt (chữ trắng). */
  active?: 'today' | 'selected';
  href?: string;
  onClick?: () => void;
  className?: string;
};

// Viền focus vẽ vào trong (offset âm): ScheduleList có overflow-hidden nên viền ngoài bị cắt.
const rowBase =
  'flex w-full min-h-14 items-center gap-3 px-4 py-3 text-left no-underline focus-visible:outline-offset-[-3px]';

const activeClasses = {
  none: 'text-ink',
  today: 'bg-lime text-ink',
  // Trên nền cobalt viền focus màu trắng (DESIGN.md §2); `.on-cobalt :focus-visible` chỉ áp cho con.
  selected: 'on-cobalt bg-cobalt text-white focus-visible:outline-white',
} as const;

/** Một hàng trong `ScheduleList`. Cả hàng là một vùng bấm khi có `href` hoặc `onClick`. */
export function ScheduleRow({
  title,
  description,
  leading,
  trailing,
  active,
  href,
  onClick,
  className,
}: ScheduleRowProps) {
  const tone = activeClasses[active ?? 'none'];
  const interactive = href !== undefined || onClick !== undefined;
  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold uppercase tracking-[0.01em]">{title}</span>
        {description !== undefined && (
          <span
            className={cn(
              'mt-0.5 block text-[13px]',
              active === 'selected' ? 'text-on-cobalt' : active ? 'text-ink' : 'text-ink-2',
            )}
          >
            {description}
          </span>
        )}
      </span>
      {trailing !== undefined && (
        <span className="text-xs font-bold uppercase tracking-[0.04em]">{trailing}</span>
      )}
      {interactive && (
        <span
          aria-hidden="true"
          className={cn(
            'flex size-9 flex-none items-center justify-center rounded-full border-[1.5px]',
            active === 'selected'
              ? 'border-white text-white'
              : active === 'today'
                ? 'border-ink text-ink'
                : 'border-cobalt text-cobalt',
          )}
        >
          <IconArrowRight size={18} />
        </span>
      )}
    </>
  );

  const classes = cn(rowBase, tone, className);
  return (
    <li className="border-t border-hairline first:border-t-0">
      {href !== undefined ? (
        <a
          href={href}
          aria-current={active === 'today' ? 'date' : undefined}
          className={cn(classes, 'hover:text-current')}
        >
          {content}
        </a>
      ) : onClick !== undefined ? (
        <button
          type="button"
          onClick={onClick}
          aria-pressed={active === 'selected' ? true : undefined}
          className={cn(classes, 'cursor-pointer border-0 font-[inherit]')}
        >
          {content}
        </button>
      ) : (
        <div className={classes}>{content}</div>
      )}
    </li>
  );
}

export type ScheduleListProps = {
  /** Tên danh sách cho trình đọc màn hình. */
  'aria-label'?: string;
  children: ReactNode;
  className?: string;
};

/** Danh sách kẻ lưới chứa các `ScheduleRow`. */
export function ScheduleList({ children, className, ...rest }: ScheduleListProps) {
  return (
    <ul
      {...rest}
      className={cn(
        'm-0 list-none overflow-hidden rounded-[20px] border border-hairline bg-white p-0 shadow-card',
        className,
      )}
    >
      {children}
    </ul>
  );
}
