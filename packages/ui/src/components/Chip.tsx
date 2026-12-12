import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

export type ChipProps = Omit<ComponentProps<'input'>, 'type' | 'children'> & {
  type?: 'radio' | 'checkbox';
  tone?: 'cobalt' | 'ink';
  children: ReactNode;
};

export function Chip({
  children,
  className,
  tone = 'cobalt',
  type = 'radio',
  ...props
}: ChipProps) {
  return (
    <label className={cn('relative inline-flex max-w-full', className)}>
      <input
        {...props}
        type={type}
        className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span
        className={cn(
          'pointer-events-none flex min-h-11 min-w-11 w-full items-center justify-center rounded-full border border-hairline bg-card px-3 text-center text-[15px] font-medium text-ink peer-checked:border-transparent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt peer-disabled:opacity-60',
          tone === 'ink'
            ? 'peer-checked:bg-hero peer-checked:text-on-hero'
            : 'peer-checked:bg-cobalt peer-checked:text-on-tint',
        )}
      >
        {children}
      </span>
    </label>
  );
}
