import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Button } from './Button';
import type { PickerWheelColumn } from './PickerWheel';
import { Spinner } from './Spinner';

const PickerWheel = lazy(() => import('./PickerWheel'));

export function WheelInput({
  columns,
  separator,
  input,
  onShowWheel,
  onScrollingChange,
}: {
  columns: PickerWheelColumn[];
  separator?: ReactNode;
  input: () => ReactNode;
  onShowWheel?: () => void;
  onScrollingChange?: (scrolling: boolean) => void;
}) {
  const [keyboard, setKeyboard] = useState(false);
  return (
    <div className="grid gap-1">
      {keyboard ? (
        input()
      ) : (
        <Suspense fallback={<Spinner />}>
          <PickerWheel
            columns={columns}
            separator={separator}
            onScrollingChange={onScrollingChange}
          />
        </Suspense>
      )}
      <Button
        variant="ghost"
        onClick={() => {
          if (keyboard) onShowWheel?.();
          else onScrollingChange?.(false);
          setKeyboard(!keyboard);
        }}
        aria-expanded={keyboard}
      >
        {keyboard ? 'Dùng bánh xe' : 'Nhập bằng bàn phím'}
      </Button>
    </div>
  );
}
