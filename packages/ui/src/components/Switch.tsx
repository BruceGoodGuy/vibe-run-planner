import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { useId, type ComponentProps, type ReactNode } from 'react';

export type SwitchProps = ComponentProps<typeof BaseSwitch.Root> & { label: ReactNode };

export function Switch({ label, id, ...props }: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  return (
    <label
      htmlFor={switchId}
      className="rp-switch relative flex min-h-11 w-fit items-center gap-3 text-[17px]"
    >
      {label}
      <BaseSwitch.Root
        {...props}
        id={switchId}
        nativeButton
        render={<button type="button" />}
        className="group grid h-11 w-14 shrink-0 cursor-pointer place-items-center rounded-full data-disabled:cursor-not-allowed data-disabled:opacity-60"
      >
        <span className="flex h-7 w-12 items-center rounded-full border border-input-border bg-track p-0.5 group-data-checked:border-cobalt group-data-checked:bg-cobalt">
          <BaseSwitch.Thumb className="size-5 rounded-full bg-ink motion-safe:transition-transform data-checked:translate-x-5 data-checked:bg-on-tint" />
        </span>
      </BaseSwitch.Root>
    </label>
  );
}
