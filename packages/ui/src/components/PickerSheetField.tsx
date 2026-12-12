import { useState, type ReactNode } from 'react';
import { Button } from './Button';
import { ChipGroup } from './ChipGroup';
import { PickerTrigger, type PickerTriggerProps } from './PickerTrigger';
import { Sheet } from './Sheet';

export type PickerSheetFieldProps<T extends string | number> = {
  label: string;
  value: T;
  onChange: (value: T) => void;
  format: (value: T) => string;
  valid?: (value: T) => boolean;
  appearance?: PickerTriggerProps['appearance'];
  disabled?: boolean;
  quickOptions?: readonly { value: T; label: string; disabled?: boolean }[];
  note?: ReactNode | ((value: T) => ReactNode);
  children: (draft: T, update: (value: T) => void) => ReactNode;
};

export function PickerSheetField<T extends string | number>({
  label,
  value,
  onChange,
  format,
  valid = () => true,
  appearance,
  disabled,
  quickOptions,
  note,
  children,
}: PickerSheetFieldProps<T>) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const trigger = (
    <PickerTrigger
      label={label}
      valueLabel={format(value)}
      appearance={appearance}
      disabled={disabled}
    />
  );
  return (
    <Sheet
      title={label}
      trigger={trigger}
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value);
        setOpen(next);
      }}
      footer={
        <Button
          fullWidth
          disabled={!valid(draft)}
          onClick={() => {
            onChange(draft);
            setOpen(false);
          }}
        >
          Chọn {format(draft)}
        </Button>
      }
    >
      {open && (
        <div className="grid gap-3">
          {quickOptions && (
            <ChipGroup
              label="Chọn nhanh"
              hideLabel
              equalWidth
              value={String(draft)}
              options={quickOptions.map((option) => ({
                ...option,
                value: String(option.value),
                disabled: option.disabled || !valid(option.value),
              }))}
              onChange={(next) => {
                const option = quickOptions.find((item) => String(item.value) === next);
                if (option) setDraft(option.value);
              }}
            />
          )}
          {children(draft, setDraft)}
          {typeof note === 'function' ? note(draft) : note}
        </div>
      )}
    </Sheet>
  );
}
