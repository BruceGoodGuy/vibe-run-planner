import { Field } from './Field';
import { isTimeValue, padTime, pickerOptions } from './picker-options';
import { WheelInput } from './WheelInput';

export type TimePickerProps = {
  value: string;
  onChange: (value: string) => void;
  minuteStep?: number;
  onScrollingChange?: (scrolling: boolean) => void;
};

export function TimePicker({
  value,
  onChange,
  minuteStep = 5,
  onScrollingChange,
}: TimePickerProps) {
  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  return (
    <WheelInput
      onScrollingChange={onScrollingChange}
      separator=":"
      columns={[
        {
          label: 'Giờ',
          value: hour,
          options: pickerOptions(0, 23, 1, hour),
          infinite: true,
          format: padTime,
          onChange: (next) => onChange(`${padTime(next)}:${padTime(minute)}`),
        },
        {
          label: 'Phút',
          value: minute,
          options: pickerOptions(0, 59, minuteStep, minute),
          infinite: true,
          format: padTime,
          onChange: (next) => onChange(`${padTime(hour)}:${padTime(next)}`),
        },
      ]}
      input={() => (
        <Field
          label="Giờ (giờ và phút)"
          type="time"
          autoFocus
          value={value}
          onChange={(event) => {
            if (isTimeValue(event.currentTarget.value)) onChange(event.currentTarget.value);
          }}
        />
      )}
    />
  );
}
