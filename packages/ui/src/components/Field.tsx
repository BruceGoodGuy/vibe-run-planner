import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'> & {
  label: ReactNode;
  /** Gợi ý dưới ô nhập, nối bằng `aria-describedby`. */
  hint?: ReactNode;
  /** Lỗi kiểm tra; khi có thì ô nhập có `aria-invalid` và viền đỏ. */
  error?: ReactNode;
  id?: string;
  className?: string;
};

/** Nhãn + ô nhập 16 px (iOS không tự phóng to), viền #7D8799 đạt 3:1. */
export function Field({
  label,
  hint,
  error,
  id,
  className,
  disabled,
  type = 'text',
  ...rest
}: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  // `false`/`null` là ReactNode hợp lệ (ví dụ `error={sai && '...'}`) nhưng nghĩa là không có.
  const hasHint = hint !== undefined && hint !== null && hint !== false;
  const hasError = error !== undefined && error !== null && error !== false;
  const describedBy =
    [rest['aria-describedby'], hasHint ? hintId : null, hasError ? errorId : null]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={inputId} className="text-[13px] text-ink-2">
        {label}
      </label>
      <input
        {...rest}
        id={inputId}
        type={type}
        disabled={disabled}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'box-border min-h-12 w-full rounded-xl border px-3 text-base',
          hasError ? 'border-err' : 'border-input-border',
          // Chọn một trong hai, vì `cn` không gộp class trùng thuộc tính.
          disabled ? 'cursor-not-allowed bg-subtle text-ink-2' : 'bg-white text-ink',
        )}
      />
      {hasHint && (
        <p id={hintId} className="m-0 text-xs text-ink-2">
          {hint}
        </p>
      )}
      {hasError && (
        <p id={errorId} className="m-0 text-[13px] font-semibold text-err">
          {error}
        </p>
      )}
    </div>
  );
}
