import { useEffect, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';

export function ChartReveal({ axis, children }: { axis: 'x' | 'y'; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <m.g
      initial={false}
      animate={mounted && !reduced ? { [axis === 'x' ? 'scaleX' : 'scaleY']: [0, 1] } : undefined}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className={axis === 'x' ? 'rp-chart-reveal-x' : 'rp-chart-reveal-y'}
    >
      {children}
    </m.g>
  );
}
