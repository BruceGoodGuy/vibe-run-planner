import { Toast as BaseToast } from '@base-ui/react/toast';
import { type ReactNode } from 'react';
import { IconClose } from '../icons/Icon';
import { Button } from './Button';
import { IconButton } from './IconButton';

function ToastViewport() {
  const { toasts } = BaseToast.useToastManager();
  return (
    <BaseToast.Portal>
      <BaseToast.Viewport aria-label="Thông báo" className="rp-toast-viewport">
        {toasts.map((toast) => (
          <BaseToast.Root key={toast.id} toast={toast} className="rp-toast">
            <BaseToast.Content className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <BaseToast.Title className="text-[15px] font-semibold" />
                <BaseToast.Description className="text-[13px] text-ink-2" />
              </div>
              {toast.actionProps && (
                <BaseToast.Action render={<Button variant="ghost">Hoàn tác</Button>} />
              )}
              <BaseToast.Close
                aria-label="Đóng thông báo"
                aria-hidden={false}
                render={
                  <IconButton aria-label="Đóng thông báo">
                    <IconClose size={16} />
                  </IconButton>
                }
              />
            </BaseToast.Content>
          </BaseToast.Root>
        ))}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <BaseToast.Provider>
      {children}
      <ToastViewport />
    </BaseToast.Provider>
  );
}
