import { useId, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Chip, type ChipProps } from './Chip';

type ChipOption = { value: string; label: ReactNode; disabled?: boolean };

export type ChipGroupProps = {
  label: string;
  hideLabel?: boolean;
  options: readonly ChipOption[];
  tone?: ChipProps['tone'];
  name?: string;
  disabled?: boolean;
  className?: string;
  equalWidth?: boolean;
} & (
  | { multiple?: false; value: string; onChange: (value: string) => void }
  | { multiple: true; value: readonly string[]; onChange: (value: string[]) => void }
);

export function ChipGroup(props: ChipGroupProps) {
  const autoName = useId();
  return (
    <fieldset disabled={props.disabled} className={cn('m-0 min-w-0 border-0 p-0', props.className)}>
      <legend className={props.hideLabel ? 'sr-only' : 'mb-2 p-0 text-[17px] font-semibold'}>
        {props.label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map(({ value, label, disabled }) => (
          <Chip
            key={value}
            name={props.name ?? autoName}
            value={value}
            type={props.multiple ? 'checkbox' : 'radio'}
            disabled={disabled}
            tone={props.tone}
            className={props.equalWidth ? 'rp-chip-equal flex-1' : undefined}
            checked={props.multiple ? props.value.includes(value) : props.value === value}
            onChange={(event) => {
              if (props.multiple)
                props.onChange(
                  event.currentTarget.checked
                    ? [...props.value, value]
                    : props.value.filter((item) => item !== value),
                );
              else props.onChange(value);
            }}
          >
            {label}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}
