import { isTimeValue } from './picker-options';
import { PickerSheetField, type PickerSheetFieldProps } from './PickerSheetField';
import { TimePicker, type TimePickerProps } from './TimePicker';

export type TimeFieldProps = Omit<
  PickerSheetFieldProps<string>,
  'children' | 'label' | 'format' | 'valid' | 'emptyLabel' | 'initialValue'
> &
  Pick<TimePickerProps, 'minuteStep'> & { label?: string; initialValue?: string };

export function TimeField({
  label = 'Giờ xuất phát',
  minuteStep,
  initialValue = '05:00',
  ...props
}: TimeFieldProps) {
  return (
    <PickerSheetField
      {...props}
      label={label}
      emptyLabel="Chọn giờ"
      initialValue={isTimeValue(initialValue) ? initialValue : '05:00'}
      valid={isTimeValue}
      format={(value) => value}
    >
      {(draft, onChange, onScrollingChange) => (
        <TimePicker
          value={draft}
          onChange={onChange}
          minuteStep={minuteStep}
          onScrollingChange={onScrollingChange}
        />
      )}
    </PickerSheetField>
  );
}
