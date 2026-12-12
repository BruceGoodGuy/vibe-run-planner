import { WheelPicker, WheelPickerWrapper } from '@ncdai/react-wheel-picker';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export type PickerWheelColumn = {
  label: string;
  value: number;
  options: number[];
  onChange: (value: number) => void;
  format?: (value: number) => string;
  infinite?: boolean;
};

export default function PickerWheel({
  columns,
  separator,
}: {
  columns: PickerWheelColumn[];
  separator?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The wheel exposes keyboard interaction but does not supply ARIA semantics.
    root.current?.querySelectorAll('[data-rwp]').forEach((wheel, index) => {
      const column = columns[index];
      if (!column) return;
      wheel.setAttribute('role', 'spinbutton');
      wheel.setAttribute('aria-label', column.label);
      wheel.setAttribute('aria-valuenow', String(column.value));
      wheel.setAttribute('aria-valuemin', String(column.options[0] ?? column.value));
      wheel.setAttribute('aria-valuemax', String(column.options.at(-1) ?? column.value));
      if (column.format) wheel.setAttribute('aria-valuetext', column.format(column.value));
      wheel.querySelectorAll('ul, [data-rwp-highlight-wrapper]').forEach((decoration) => {
        decoration.setAttribute('aria-hidden', 'true');
      });
    });
  }, [columns]);
  return (
    <div ref={root}>
      <WheelPickerWrapper className="rp-wheel">
        {columns.map(({ label, options, format = String, ...column }) => (
          <WheelPicker
            key={label}
            value={column.value}
            options={options.map((value) => ({ value, label: format(value) }))}
            onValueChange={column.onChange}
            infinite={column.infinite}
            optionItemHeight={44}
            visibleCount={20}
          />
        ))}
        {separator && (
          <span aria-hidden="true" className="rp-wheel-separator">
            {separator}
          </span>
        )}
      </WheelPickerWrapper>
    </div>
  );
}
