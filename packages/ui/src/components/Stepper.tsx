import { useId } from 'react';
import { IconMinus, IconPlus } from '../icons/Icon';
import { IconButton } from './IconButton';

export type StepperProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
};

export function Stepper({
  label,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  disabled,
}: StepperProps) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex w-fit items-center gap-2">
      <span id={id} className="sr-only">
        {label}
      </span>
      <IconButton
        aria-label={`Giảm ${label}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <IconMinus />
      </IconButton>
      <output
        aria-labelledby={id}
        className="min-w-8 text-center text-[17px] font-semibold tabular-nums"
      >
        {value.toLocaleString('vi-VN')}
      </output>
      <IconButton
        aria-label={`Tăng ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <IconPlus />
      </IconButton>
    </div>
  );
}
