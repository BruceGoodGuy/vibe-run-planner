import { Dialog } from '@base-ui/react/dialog';
import type { ReactElement, ReactNode } from 'react';
import { IconClose } from '../icons/Icon';
import { Button } from './Button';
import { IconButton } from './IconButton';

export type SheetProps = {
  title: ReactNode;
  trigger?: ReactElement;
  children: ReactNode;
  footer?: ReactNode;
  desktop?: 'drawer' | 'dialog';
  closeDisabled?: boolean;
  finalFocus?: () => HTMLElement | true;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function Sheet({
  title,
  trigger,
  children,
  footer,
  desktop = 'dialog',
  closeDisabled,
  finalFocus,
  open,
  onOpenChange,
}: SheetProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, event) => {
        if (!next && closeDisabled) event.cancel();
        else onOpenChange?.(next);
      }}
    >
      {trigger && <Dialog.Trigger render={trigger} />}
      <Dialog.Portal>
        <Dialog.Backdrop className="rp-overlay-backdrop" />
        <Dialog.Popup finalFocus={finalFocus} className="rp-sheet" data-desktop={desktop}>
          <span aria-hidden="true" className="rp-sheet-handle" />
          <header className="rp-sheet-header">
            <Dialog.Close
              render={
                <Button variant="ghost" className="rp-sheet-cancel" disabled={closeDisabled}>
                  Huỷ
                </Button>
              }
            />
            <Dialog.Title className="rp-sheet-title">{title}</Dialog.Title>
            <Dialog.Close
              render={
                <IconButton aria-label="Đóng" className="rp-sheet-close" disabled={closeDisabled}>
                  <IconClose />
                </IconButton>
              }
            />
          </header>
          <div className="rp-sheet-body" tabIndex={0}>
            {children}
          </div>
          {footer && <footer className="rp-sheet-footer">{footer}</footer>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
