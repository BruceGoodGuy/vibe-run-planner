import { PickerSheetField, type PickerSheetFieldProps } from './PickerSheetField';
import { TimePicker, type TimePickerProps } from './TimePicker';

export type TimeFieldProps = Omit<
  PickerSheetFieldProps<string>,
  'children' | 'label' | 'format' | 'valid'
> &
  Pick<TimePickerProps, 'minuteStep'> & { label?: string };

export function TimeField({ label = 'Giờ xuất phát', minuteStep, ...props }: TimeFieldProps) {
  return (
    <PickerSheetField {...props} label={label} format={(value) => value}>
      {(draft, onChange) => (
        <TimePicker value={draft} onChange={onChange} minuteStep={minuteStep} />
      )}
    </PickerSheetField>
  );
}
