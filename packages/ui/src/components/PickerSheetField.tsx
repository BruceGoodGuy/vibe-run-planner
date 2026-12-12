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
  emptyLabel: string;
  initialValue: T;
  valid?: (value: T) => boolean;
  appearance?: PickerTriggerProps['appearance'];
  disabled?: boolean;
  quickOptions?: readonly { value: T; label: string; disabled?: boolean }[];
  note?: ReactNode | ((value: T) => ReactNode);
  children: (
    draft: T,
    update: (value: T) => void,
    onScrollingChange: (scrolling: boolean) => void,
  ) => ReactNode;
};

export function PickerSheetField<T extends string | number>({
  label,
  value,
  onChange,
  format,
  emptyLabel,
  initialValue,
  valid = () => true,
  appearance,
  disabled,
  quickOptions,
  note,
  children,
}: PickerSheetFieldProps<T>) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initialValue);
  const [scrolling, setScrolling] = useState(false);
  const trigger = (
    <PickerTrigger
      label={label}
      valueLabel={valid(value) ? format(value) : emptyLabel}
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
        if (next) {
          setDraft(valid(value) ? value : initialValue);
          setScrolling(false);
        }
        setOpen(next);
      }}
      footer={
        <Button
          fullWidth
          disabled={scrolling || !valid(draft)}
          onClick={() => {
            if (scrolling || !valid(draft)) return;
            onChange(draft);
            setOpen(false);
          }}
        >
          {typeof draft === 'number' && !Number.isFinite(draft)
            ? emptyLabel
            : `Chọn ${format(draft)}`}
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
          {children(draft, setDraft, setScrolling)}
          {typeof note === 'function' ? note(draft) : note}
        </div>
      )}
    </Sheet>
  );
}
