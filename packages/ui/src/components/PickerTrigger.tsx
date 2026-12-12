import type { ComponentPropsWithRef } from 'react';
import { IconChevronRight } from '../icons/Icon';
import { cn } from '../lib/cn';

export type PickerTriggerProps = ComponentPropsWithRef<'button'> & {
  label: string;
  valueLabel: string;
  appearance?: 'row' | 'field';
};

export function PickerTrigger({
  label,
  valueLabel,
  appearance = 'field',
  className,
  ...props
}: PickerTriggerProps) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex w-full min-w-0 cursor-pointer items-center gap-3 bg-card px-3 text-left text-[17px] text-ink disabled:cursor-not-allowed disabled:opacity-60',
        appearance === 'row'
          ? 'min-h-14 rounded-2xl'
          : 'min-h-[50px] rounded-xl border border-input-border',
        className,
      )}
    >
      <span className="min-w-0 flex-1">{label}</span>
      <span className="text-right text-ink-2 tabular-nums">{valueLabel}</span>
      <IconChevronRight size={16} className="shrink-0 text-ink-2" />
    </button>
  );
}
