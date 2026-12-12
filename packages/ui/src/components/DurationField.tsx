import { Field } from './Field';
import { pickerOptions } from './picker-options';
import { PickerSheetField, type PickerSheetFieldProps } from './PickerSheetField';
import { WheelInput } from './WheelInput';

export type DurationFieldProps = Omit<
  PickerSheetFieldProps<number>,
  'children' | 'label' | 'format' | 'valid'
> & {
  label?: string;
  min?: number;
  max?: number;
  step?: number;
};

export function DurationField({
  label = 'Thời lượng',
  min = 1,
  max = 240,
  step = 1,
  ...props
}: DurationFieldProps) {
  const valid = (value: number) => Number.isInteger(value) && value >= min && value <= max;
  return (
    <PickerSheetField
      {...props}
      label={label}
      valid={valid}
      format={(value) => `${value.toLocaleString('vi-VN')} phút`}
    >
      {(draft, onChange) => (
        <WheelInput
          columns={[
            {
              label: 'Phút',
              value: valid(draft) ? draft : min,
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
