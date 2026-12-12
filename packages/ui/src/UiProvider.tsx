import { CSPProvider } from '@base-ui/react/csp-provider';
import { LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { ToastProvider } from './components/Toast';

const loadMotionFeatures = () =>
  import('./motion-features').then(({ domAnimation }) => domAnimation);

export function UiProvider({ children }: { children: ReactNode }) {
  return (
    <CSPProvider disableStyleElements>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={loadMotionFeatures} strict>
          <ToastProvider>{children}</ToastProvider>
        </LazyMotion>
      </MotionConfig>
    </CSPProvider>
  );
}
