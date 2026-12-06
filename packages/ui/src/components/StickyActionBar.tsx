import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export type StickyActionBarProps = {
  children: ReactNode;
  /**
   * Chừa vùng an toàn phía dưới. Tắt khi bên dưới còn `TabBar`
   * (thanh tab đã chừa rồi; chỉ chừa một lần).
   */
  safeArea?: boolean;
  className?: string;
};

/** Thanh hành động dính đáy, chứa nút chính của màn. */
export function StickyActionBar({ children, safeArea = true, className }: StickyActionBarProps) {
  return (
    <div
      className={cn(
        'sticky bottom-0 flex flex-col gap-2 border-t border-hairline bg-white px-5 pt-3',
        safeArea ? 'pb-[max(16px,env(safe-area-inset-bottom))]' : 'pb-4',
        className,
      )}
    >
      {children}
    </div>
  );
}
