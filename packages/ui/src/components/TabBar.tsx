import type { MouseEventHandler, ReactNode } from 'react';
import { cn } from '../lib/cn';

export type TabItem = {
  href: string;
  label: string;
  /** Icon trong `packages/ui/icons` (vẽ theo màu chữ). */
  icon: ReactNode;
  /** Tab đã có vị trí trong thanh điều hướng nhưng màn tương ứng chưa khả dụng. */
  disabled?: boolean;
  /** Số mục mới; hiện thành badge. */
  badge?: number;
  /** Chữ cho trình đọc màn hình thay vì số trơn, ví dụ `2 đề xuất mới`. */
  badgeLabel?: string;
};

export type TabBarProps = {
  items: ReadonlyArray<TabItem>;
  /** `href` của tab hiện tại; tab đó có `aria-current="page"`. */
  currentHref: string;
  /** Tên vùng điều hướng. */
  label?: string;
  className?: string;
  brand?: ReactNode;
  account?: ReactNode;
  onTabClick?: MouseEventHandler<HTMLAnchorElement>;
};

export const MAX_TABS = 5;

const gridCols: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
};

/** Thanh tab dính đáy, tối đa 5 tab, chừa vùng an toàn của iPhone. */
export function TabBar({
  items,
  currentHref,
  label = 'Điều hướng chính',
  className,
  brand,
  account,
  onTabClick,
}: TabBarProps) {
  if (items.length === 0 || items.length > MAX_TABS) {
    throw new Error(`TabBar cần từ 1 đến ${MAX_TABS} tab, nhận ${items.length}`);
  }
  // `--app-safe-area-bottom` chỉ để e2e giả lập `env(safe-area-inset-bottom)` (docs/PWA.md
  // test 7). App không đặt biến này; đừng xoá vì test cần nó.
  return (
    <nav
      aria-label={label}
      className={cn(
        'sticky bottom-0 z-10 grid bg-card px-0.5 pt-0.5 pb-[max(22px,var(--app-safe-area-bottom,env(safe-area-inset-bottom)))]',
        gridCols[items.length],
        className,
      )}
    >
      {brand && <div className="app-tabs-brand">{brand}</div>}
      {items.map((item) => {
        const current = !item.disabled && item.href === currentHref;
        return (
          <a
            key={item.href}
            href={item.disabled ? undefined : item.href}
            role={item.disabled ? 'link' : undefined}
            aria-disabled={item.disabled ? true : undefined}
            aria-current={current ? 'page' : undefined}
            onClick={item.disabled ? undefined : onTabClick}
            className={cn(
              'rp-tab relative grid min-h-[52px] grid-rows-[24px_16px_14px] content-start justify-items-center pt-0.5 text-xs leading-4 no-underline',
              current ? 'font-semibold text-cobalt' : 'text-ink-2',
              !current && !item.disabled && 'hover:text-cobalt',
            )}
          >
            <span className="rp-tab-icon relative grid size-6 place-items-center">
              {item.icon}
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 left-1/2 rounded-full bg-err px-1.5 text-xs font-bold text-on-tint"
                >
                  {item.badge}
                </span>
              )}
            </span>
            <span className="rp-tab-label">{item.label}</span>
            {item.disabled && ' '}
            {item.disabled && <span className="rp-tab-status whitespace-nowrap">Sắp có</span>}
            {item.badge !== undefined && item.badge > 0 && (
              <span className="sr-only">, {item.badgeLabel ?? `${item.badge} mục mới`}</span>
            )}
          </a>
        );
      })}
      {account && <div className="app-tabs-account">{account}</div>}
    </nav>
  );
}
