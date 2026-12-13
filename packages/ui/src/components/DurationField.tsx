import { Button } from './Button';
import { ChipGroup } from './ChipGroup';
import { PickerSheetField, type PickerSheetFieldProps } from './PickerSheetField';
import { useId } from 'react';

export type DurationFieldProps = Omit<
  PickerSheetFieldProps<number>,
  'children' | 'label' | 'format' | 'valid' | 'emptyLabel' | 'initialValue' | 'value'
> & {
  value: number | '';
  label?: string;
  min?: number;
  max?: number;
  initialValue?: number;
};

export function DurationField({
  label = 'Thời lượng',
  min = 1,
  max = 240,
  quickOptions,
  initialValue = min,
  value,
  ...props
}: DurationFieldProps) {
  const valid = (value: number) => Number.isInteger(value) && value >= min && value <= max;
  const firstValue = valid(initialValue) ? initialValue : min;
  const inputId = useId();
  const suggestedOptions =
    value !== '' && valid(value)
      ? [-30, -15, 0, 15, 30].map((offset) => value + offset)
      : [30, 45, 60, 90, 120];
  const presets =
    quickOptions ??
    suggestedOptions
      .filter(valid)
      .map((minutes) => ({ value: minutes, label: String(minutes), disabled: false }));
  return (
    <PickerSheetField
      {...props}
      label={label}
      value={value === '' ? Number.NaN : value}
      emptyLabel="Chọn thời lượng"
      initialValue={firstValue}
      valid={valid}
      format={(value) => `${value.toLocaleString('vi-VN')} phút`}
    >
      {(draft, onChange) => (
        <>
          <div className="mx-auto flex items-center justify-center gap-3">
            <Button
              variant="secondary"
              className="size-14 rounded-full!"
              aria-label="Giảm 5 phút"
              disabled={!valid(draft) || draft <= min}
              onClick={() => onChange(Math.max(min, draft - 5))}
            >
              −
            </Button>
            <div className="flex items-baseline gap-1">
              <label className="sr-only" htmlFor={inputId}>
                Thời lượng (phút)
              </label>
              <input
                id={inputId}
                type="number"
                min={min}
                max={max}
                inputMode="numeric"
                value={Number.isFinite(draft) ? draft : ''}
                className="w-[4ch] appearance-none rounded-lg bg-card py-2 text-center text-[48px] leading-none font-bold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                aria-invalid={!valid(draft) || undefined}
                aria-describedby={valid(draft) ? undefined : `${inputId}-error`}
                onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
              />
              <span aria-hidden="true" className="text-subhead font-semibold text-ink-2">
                phút
              </span>
            </div>
            <Button
              variant="secondary"
              className="size-14 rounded-full!"
              aria-label="Tăng 5 phút"
              disabled={!valid(draft) || draft >= max}
              onClick={() => onChange(Math.min(max, draft + 5))}
            >
              +
            </Button>
          </div>
          {!valid(draft) && (
            <p id={`${inputId}-error`} className="m-0 text-footnote text-err">
              Nhập từ {min} đến {max} phút.
            </p>
          )}
          {presets.length > 0 && (
            <ChipGroup
              label="Chọn nhanh"
              hideLabel
              equalWidth
              value={String(draft)}
              options={presets.map(({ value, label, disabled }) => ({
                value: String(value),
                label,
                disabled: disabled || !valid(value),
              }))}
              onChange={(value) => onChange(Number(value))}
            />
          )}
        </>
      )}
    </PickerSheetField>
  );
}
