import { Toast as BaseToast } from '@base-ui/react/toast';
import type { ReactNode } from 'react';

export type ToastOptions = {
  title: ReactNode;
  description?: ReactNode;
  timeout?: number;
  onUndo?: () => void;
};

export function useToast() {
  const { add, close } = BaseToast.useToastManager();
  return {
    show({ onUndo, ...options }: ToastOptions) {
      const id = add({
        ...options,
        ...(onUndo && {
          actionProps: {
            children: 'Hoàn tác',
            onClick: () => {
              close(id);
              onUndo();
            },
          },
        }),
      });
      return id;
    },
    close,
  };
}
