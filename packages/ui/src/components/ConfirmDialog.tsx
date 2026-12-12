import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Button } from './Button';

export type ConfirmDialogProps = {
  title: ReactNode;
  description: ReactNode;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  errorMessage?: string;
};

export function ConfirmDialog({
  title,
  description,
  trigger,
  open,
  onOpenChange,
  confirmLabel = 'Xác nhận',
  danger,
  onConfirm,
  errorMessage = 'Thao tác chưa thành công. Vui lòng thử lại.',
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
        <AlertDialog.Popup initialFocus={cancel} className="rp-confirm">
          <AlertDialog.Title className="text-[19px] font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-[15px] text-ink-2">
            {description}
          </AlertDialog.Description>
          {hasError && (
            <p role="alert" className="mt-2 text-[13px] text-err">
              {errorMessage}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2" aria-busy={pending}>
            <AlertDialog.Close
              render={
                <button
                  ref={cancel}
                  type="button"
                  className="min-h-11 cursor-pointer rounded-[14px] bg-track px-4 text-[17px] font-semibold"
                />
              }
              aria-disabled={pending}
            >
              Huỷ
            </AlertDialog.Close>
            <Button
              variant={danger ? 'danger' : 'primary'}
              aria-disabled={pending}
              onClick={() => void confirm()}
            >
              {pending ? 'Đang xử lý…' : confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
