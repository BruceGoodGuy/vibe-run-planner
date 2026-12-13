import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from './Button';
import { calendarLabel } from './calendar-date';
import { ChipGroup } from './ChipGroup';
import { DatePicker, type DatePickerProps } from './DatePicker';
import { PickerTrigger, type PickerTriggerProps } from './PickerTrigger';
import { Popover } from './Popover';
import { Sheet } from './Sheet';

export type DateFieldProps = Omit<DatePickerProps, 'desktop'> & {
  label?: string;
  appearance?: PickerTriggerProps['appearance'];
  disabled?: boolean;
  quickOptions?: readonly { value: string; label: string; disabled?: boolean }[];
  note?: ReactNode | ((value: string) => ReactNode);
  insideSheet?: boolean;
};

const desktopQuery = '(min-width: 900px)';
function subscribe(onChange: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function DateField({
  label = 'Chọn ngày',
  appearance,
  disabled,
  quickOptions,
  note,
  insideSheet,
  ...props
}: DateFieldProps) {
  const desktop = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(props.value);
  const [calendarKey, setCalendarKey] = useState(0);

  function onOpenChange(next: boolean) {
    if (next) setDraft(props.value);
    setOpen(next);
  }

  function choose(value: string) {
    props.onChange(value);
    setOpen(false);
  }

  const valid = (value: string) =>
    Boolean(value && (!props.min || value >= props.min) && (!props.max || value <= props.max));
  const selected = desktop ? props.value : draft;
  const trigger = (
    <PickerTrigger
      label={label}
      disabled={disabled}
      appearance={appearance}
      valueLabel={props.value ? calendarLabel(props.value) : 'Chọn ngày'}
    />
  );
  const content = open && (
    <div className="grid gap-3">
      {!desktop && quickOptions && (
        <ChipGroup
          label="Chọn ngày nhanh"
          hideLabel
          equalWidth
          options={quickOptions.map((option) => ({
            ...option,
            disabled: option.disabled || !valid(option.value),
          }))}
          value={draft}
          onChange={(value) => {
            setDraft(value);
            setCalendarKey((key) => key + 1);
          }}
        />
      )}
      <DatePicker
        key={calendarKey}
        {...props}
        desktop={desktop}
        value={selected}
        onChange={desktop ? choose : setDraft}
      />
      {typeof note === 'function' ? note(selected) : note}
    </div>
  );
  if (desktop)
    return (
      <Popover
        title={label}
        trigger={trigger}
        open={open}
        onOpenChange={onOpenChange}
        className="rp-date-popover"
        insideSheet={insideSheet}
      >
        {content}
      </Popover>
    );

  return (
    <Sheet
      title={label}
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      footer={
        <Button fullWidth disabled={!valid(draft)} onClick={() => choose(draft)}>
          {draft ? `Chọn ${calendarLabel(draft)}` : 'Chọn ngày'}
        </Button>
      }
    >
      {content}
    </Sheet>
  );
}
