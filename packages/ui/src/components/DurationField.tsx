import { Field } from './Field';
import { pickerOptions } from './picker-options';
import { PickerSheetField, type PickerSheetFieldProps } from './PickerSheetField';
import { WheelInput } from './WheelInput';

export type DurationFieldProps = Omit<
  PickerSheetFieldProps<number>,
  'children' | 'label' | 'format' | 'valid' | 'emptyLabel' | 'initialValue' | 'value'
> & {
  value: number | '';
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  initialValue?: number;
};

export function DurationField({
  label = 'Thời lượng',
  min = 1,
  max = 240,
  step = 1,
  initialValue = min,
  value,
  ...props
}: DurationFieldProps) {
  const valid = (value: number) => Number.isInteger(value) && value >= min && value <= max;
  const firstValue = valid(initialValue) ? initialValue : min;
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
      {(draft, onChange, onScrollingChange) => (
        <WheelInput
          onScrollingChange={onScrollingChange}
          onShowWheel={() => {
            if (!valid(draft)) onChange(firstValue);
          }}
          columns={[
            {
              label: 'Phút',
              value: draft,
              options: pickerOptions(min, max, step, draft),
              onChange,
            },
          ]}
          input={() => (
            <Field
              label="Thời lượng (phút)"
              type="number"
              autoFocus
              min={min}
              max={max}
              step={1}
              value={Number.isFinite(draft) ? draft : ''}
              error={!valid(draft) && `Nhập từ ${min} đến ${max} phút.`}
              onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
            />
          )}
        />
      )}
    </PickerSheetField>
  );
}
