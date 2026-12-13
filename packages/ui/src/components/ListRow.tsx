import type { MouseEventHandler, ReactNode } from 'react';
import { IconChevronRight } from '../icons/Icon';
import { cn } from '../lib/cn';

export type ListRowProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  value?: ReactNode;
  disabled?: boolean;
  className?: string;
} & (
  | { href: string; onClick?: MouseEventHandler<HTMLAnchorElement> }
  | { href?: never; onClick?: MouseEventHandler<HTMLButtonElement> }
);

export function ListRow({
  title,
  description,
  icon,
  value,
  disabled,
  className,
  href,
  onClick,
}: ListRowProps) {
  const interactive = href !== undefined || onClick !== undefined;
  const content = (
    <>
      {icon && (
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-data-50 text-cobalt">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-6">{title}</span>
        {description != null && (
          <span className="block text-[13px] leading-[18px] text-ink-2">{description}</span>
        )}
      </span>
      {value != null && (
        <span className="max-w-[45%] text-right text-[15px] text-ink-2">{value}</span>
      )}
      {interactive && <IconChevronRight size={16} className="shrink-0 text-ink-2" />}
    </>
  );
  const classes = cn(
    'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-ink no-underline focus-visible:outline-offset-[-3px]',
    interactive && !disabled && 'cursor-pointer',
    disabled && 'opacity-60',
  );
  return (
    <li
      className={cn(
        'relative before:pointer-events-none before:absolute before:inset-e-0 before:top-0 before:border-t before:border-hairline first:before:hidden',
        icon ? 'before:inset-s-[60px]' : 'before:inset-s-4',
        className,
      )}
    >
      {href !== undefined ? (
        <a
          className={classes}
          href={disabled ? undefined : href}
          onClick={disabled ? undefined : onClick}
          role={disabled ? 'link' : undefined}
          aria-disabled={disabled || undefined}
        >
          {content}
        </a>
      ) : onClick ? (
        <button className={classes} type="button" disabled={disabled} onClick={onClick}>
          {content}
        </button>
      ) : (
        <div className={classes}>{content}</div>
      )}
    </li>
  );
}
