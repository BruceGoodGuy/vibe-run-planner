import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Button } from './Button';

export type ConfirmDialogProps = {
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  errorMessage?: string;
  finalFocus?: () => HTMLElement | true;
};

export function ConfirmDialog({
  title,
  description,
  children,
  trigger,
  open,
  onOpenChange,
  confirmLabel = 'Xác nhận',
  danger,
  onConfirm,
  errorMessage = 'Thao tác chưa thành công. Vui lòng thử lại.',
  finalFocus,
}: ConfirmDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [hasError, setHasError] = useState(false);
  const confirming = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);

  function changeOpen(next: boolean) {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  }

  async function confirm() {
    if (confirming.current) return;
    confirming.current = true;
    setPending(true);
    setHasError(false);
    try {
      await onConfirm();
    } catch {
      setHasError(true);
      return;
    } finally {
      confirming.current = false;
      setPending(false);
    }
    changeOpen(false);
  }

  return (
    <AlertDialog.Root
      open={open ?? internalOpen}
      onOpenChange={(next, event) => {
        if (confirming.current) event.cancel();
        else {
          setHasError(false);
          changeOpen(next);
        }
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setHasError(false);
      }}
    >
      {trigger && <AlertDialog.Trigger render={trigger} />}
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="rp-overlay-backdrop" />
        <AlertDialog.Popup initialFocus={cancel} finalFocus={finalFocus} className="rp-confirm">
          <div className="rp-confirm-copy">
            <AlertDialog.Title className="rp-confirm-title">{title}</AlertDialog.Title>
            <AlertDialog.Description className="rp-confirm-description">
              {description}
            </AlertDialog.Description>
            {children && (
              <fieldset disabled={pending} className="mt-1 min-w-0">
                {children}
              </fieldset>
            )}
            {hasError && (
              <p role="alert" className="mt-2 text-footnote text-err">
                {errorMessage}
              </p>
            )}
          </div>
          <AlertDialog.Close
            render={<button ref={cancel} type="button" className="rp-confirm-cancel" />}
            aria-disabled={pending}
          >
            Huỷ
          </AlertDialog.Close>
          <Button
            variant={danger ? 'danger' : 'primary'}
            className="rp-confirm-action"
            data-danger={danger || undefined}
            aria-disabled={pending}
            aria-busy={pending}
            onClick={() => void confirm()}
          >
            {pending ? 'Đang xử lý…' : confirmLabel}
          </Button>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
