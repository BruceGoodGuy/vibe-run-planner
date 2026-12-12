import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

export type PickerWheelColumn = {
  label: string;
  value: number;
  options: number[];
  onChange: (value: number) => void;
  format?: (value: number) => string;
  infinite?: boolean;
};

// Keep the scroll step equal to the CSS row height.
const rowHeight = 44;

function WheelColumn({
  label,
  value,
  options,
  onChange,
  format,
  infinite = false,
  reportScrolling,
}: PickerWheelColumn & { reportScrolling: (label: string, scrolling: boolean) => void }) {
  const column = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const notify = useRef(onChange);
  const notifyScroll = useRef(reportScrolling);
  const drag = useRef<{ y: number; top: number; index: number }>(null);
  // Two neighbors must remain available even when the list has fewer than three options.
  const copiesPerSide = infinite && options.length > 0 ? Math.ceil(2 / options.length) : 0;
  const middle = copiesPerSide * options.length;
  const selectedIndex = middle + Math.max(0, options.indexOf(value));
  const rows = Array.from({ length: 2 * copiesPerSide + 1 }, () => options).flat();

  useLayoutEffect(() => {
    notify.current = onChange;
    notifyScroll.current = reportScrolling;
  }, [onChange, reportScrolling]);

  useLayoutEffect(() => {
    const element = column.current;
    if (element) element.scrollTop = selectedIndex * rowHeight;
    notifyScroll.current(label, false);
    return () => clearTimeout(scrollTimer.current);
  }, [label, selectedIndex, value]);

  function choose(index: number) {
    const element = column.current;
    if (!element) return;
    clearTimeout(scrollTimer.current);
    const bounded = Math.max(0, Math.min(rows.length - 1, index));
    const option = rows[bounded];
    if (option === undefined) return;
    element.scrollTop = (middle + (bounded % options.length)) * rowHeight;
    if (option !== value) notify.current(option);
    reportScrolling(label, false);
  }

  function onScroll() {
    clearTimeout(scrollTimer.current);
    if (drag.current) return;
    const element = column.current;
    if (!element) return;
    if (element.scrollTop === selectedIndex * rowHeight) {
      reportScrolling(label, false);
      return;
    }
    reportScrolling(label, true);
    // Wait for native momentum and scroll snapping to finish before changing the draft.
    scrollTimer.current = setTimeout(() => choose(Math.round(element.scrollTop / rowHeight)), 120);
  }

  function onScrollEnd() {
    const element = column.current;
    if (!drag.current && element && element.scrollTop !== selectedIndex * rowHeight) {
      choose(Math.round(element.scrollTop / rowHeight));
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const sibling =
      event.key === 'ArrowLeft'
        ? event.currentTarget.previousElementSibling
        : event.key === 'ArrowRight'
          ? event.currentTarget.nextElementSibling
          : null;
    if (sibling instanceof HTMLElement && sibling.matches('[role="spinbutton"]')) {
      event.preventDefault();
      sibling.focus();
    }
    const targets: Record<string, number | undefined> = {
      ArrowUp: selectedIndex - 1,
      ArrowDown: selectedIndex + 1,
      Home: infinite ? undefined : 0,
      End: infinite ? undefined : rows.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(target);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    // Touch and pen use the browser's scrolling. Mouse dragging needs pointer capture.
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const element = event.currentTarget;
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-wheel-index]');
    clearTimeout(scrollTimer.current);
    drag.current = {
      y: event.clientY,
      top: element.scrollTop,
      index: row ? Number(row.dataset.wheelIndex) : selectedIndex,
    };
    element.focus({ preventScroll: true });
    element.setPointerCapture(event.pointerId);
    element.dataset.dragging = '';
    reportScrolling(label, true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current) {
      event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    const element = event.currentTarget;
    const distance = start.y - event.clientY;
    const index =
      event.type === 'pointerup' && Math.abs(distance) < 4
        ? start.index
        : Math.round(element.scrollTop / rowHeight);
    delete element.dataset.dragging;
    choose(index);
  }

  return (
    <div
      ref={column}
      className="rp-wheel-column"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={options[0] ?? value}
      aria-valuemax={options.at(-1) ?? value}
      aria-valuetext={format?.(value)}
      onScroll={onScroll}
      onScrollEnd={onScrollEnd}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onLostPointerCapture={finishDrag}
      onClick={(event) => {
        // Touch taps do not scroll and can select a neighboring row directly.
        if (event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'mouse')
          return;
        const row = (event.target as HTMLElement).closest<HTMLElement>('[data-wheel-index]');
        if (row) choose(Number(row.dataset.wheelIndex));
      }}
    >
      {rows.map((option, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="rp-wheel-row"
          data-wheel-index={index}
          data-selected={selectedIndex === index ? '' : undefined}
        >
          {format?.(option) ?? option}
        </div>
      ))}
    </div>
  );
}

export default function PickerWheel({
  columns,
  separator,
  onScrollingChange,
}: {
  columns: PickerWheelColumn[];
  separator?: ReactNode;
  onScrollingChange?: (scrolling: boolean) => void;
}) {
  const scrollingColumns = useRef(new Set<string>());

  function reportScrolling(label: string, scrolling: boolean) {
    const active = scrollingColumns.current;
    if (scrolling) active.add(label);
    else active.delete(label);
    onScrollingChange?.(active.size > 0);
  }

  return (
    <div className="rp-wheel">
      <span aria-hidden="true" className="rp-wheel-band" />
      {columns.map((column) => (
        <WheelColumn key={column.label} {...column} reportScrolling={reportScrolling} />
      ))}
      {separator && (
        <span aria-hidden="true" className="rp-wheel-separator">
          {separator}
        </span>
      )}
    </div>
  );
}
