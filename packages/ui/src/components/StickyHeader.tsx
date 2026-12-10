import type { MouseEventHandler, ReactNode } from 'react';
import { IconChevronLeft } from '../icons/Icon';
import { cn } from '../lib/cn';

export type StickyHeaderProps = {
  /** Trang quay về. */
  backHref: string;
  /** Tên trang quay về, ví dụ `Plan`. */
  backLabel: string;
  onBackClick?: MouseEventHandler<HTMLAnchorElement>;
  /** Nội dung bên phải, ví dụ nút phụ. */
  aside?: ReactNode;
  className?: string;
};

/**
 * Thanh "Quay lại" dính đầu. Đã chừa vùng an toàn phía trên,
 * nên nội dung bên dưới không cộng thêm (DESIGN.md §2).
 */
export function StickyHeader({
  backHref,
  backLabel,
  onBackClick,
  aside,
  className,
}: StickyHeaderProps) {
  return (
    <header
      className={cn(
        'sticky top-0 z-10 flex items-center justify-between border-b border-hairline bg-sticky px-3 pt-[max(8px,env(safe-area-inset-top))] pb-2 backdrop-blur-md',
        className,
      )}
    >
      <a
        href={backHref}
        onClick={onBackClick}
        className="inline-flex min-h-11 items-center gap-1 px-2 text-base font-semibold no-underline"
      >
        <IconChevronLeft size={20} />
        {backLabel}
      </a>
      {aside}
    </header>
  );
}
