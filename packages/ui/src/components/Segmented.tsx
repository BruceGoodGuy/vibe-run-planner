import { useId } from 'react';
import { cn } from '../lib/cn';

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

export type SegmentedProps<T extends string> = {
  /** Tên nhóm, đọc bởi trình đọc màn hình. */
  label: string;
  /** Ẩn tên nhóm khỏi màn hình (vẫn đọc được). */
  hideLabel?: boolean;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Tên của nhóm radio; mặc định tự sinh. */
  name?: string;
  className?: string;
};

/**
 * Bộ chọn một trong nhiều, dựng trên `input type="radio"` gốc nên có sẵn phím mũi tên.
 * Ô radio phủ trong suốt lên cả nút, nên vùng bấm bằng kích thước nút (>= 44 px).
 */
export function Segmented<T extends string>({
  label,
  hideLabel,
  options,
  value,
  onChange,
  disabled,
  name,
  className,
}: SegmentedProps<T>) {
  const autoName = useId();
  const groupName = name ?? autoName;
  return (
    <fieldset disabled={disabled} className={cn('m-0 min-w-0 border-0 p-0', className)}>
      <legend className={cn(hideLabel ? 'sr-only' : 'mb-1.5 p-0 text-[13px] text-ink-2')}>
        {label}
      </legend>
      <div className="flex gap-1 rounded-full bg-subtle p-1">
        {options.map((option) => (
          <label key={option.value} className="relative flex min-w-0 flex-1">
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed"
            />
            <span
              className={cn(
                'pointer-events-none flex min-h-11 w-full items-center justify-center rounded-full px-1 text-center text-[13px] whitespace-nowrap font-semibold text-ink-2',
                'peer-checked:bg-cobalt peer-checked:text-on-tint',
                'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt',
                'peer-disabled:opacity-60',
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
