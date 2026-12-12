import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: ReactNode;
};

/** Nhãn và ô chọn gốc, cùng kích thước và độ tương phản với Field. */
export function SelectField({ label, id, className, disabled, ...rest }: SelectFieldProps) {
  const autoId = useId();
  const selectId = id ?? autoId;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={selectId} className="text-[13px] text-ink-2">
        {label}
      </label>
      <select
        {...rest}
        id={selectId}
        disabled={disabled}
        className={cn(
          'box-border min-h-[50px] w-full min-w-0 rounded-xl border border-input-border px-3 text-[17px]',
          disabled ? 'cursor-not-allowed bg-subtle text-ink-2' : 'bg-card text-ink',
        )}
      />
    </div>
  );
}
