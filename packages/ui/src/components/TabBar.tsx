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
        'sticky bottom-0 grid border-t border-hairline bg-card px-0.5 pt-1.5 pb-[max(22px,var(--app-safe-area-bottom,env(safe-area-inset-bottom)))]',
        gridCols[items.length],
        className,
      )}
    >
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
              'relative flex min-h-[52px] flex-col items-center justify-center gap-[3px] text-xs no-underline',
              current
                ? 'font-bold text-cobalt before:absolute before:top-0 before:left-1/2 before:-ml-3.5 before:h-[3px] before:w-7 before:rounded-b-[3px] before:bg-cobalt'
                : 'text-ink-2',
              !current && !item.disabled && 'hover:text-cobalt',
            )}
          >
            {item.icon}
            {item.label}
            {/* Không aria-hidden: trình đọc màn hình cần nghe lý do tab bị mờ ("Plan Chưa khả dụng").
                Khoảng trắng tách hai từ trong tên truy cập; flex không vẽ nó. */}
            {item.disabled && ' '}
            {item.disabled && <span className="text-center leading-tight">Chưa khả dụng</span>}
            {item.badge !== undefined && item.badge > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute top-1 left-[56%] rounded-full bg-cobalt px-1.5 text-xs font-bold text-on-tint"
                >
                  {item.badge}
                </span>
                <span className="sr-only">, {item.badgeLabel ?? `${item.badge} mục mới`}</span>
              </>
            )}
          </a>
        );
      })}
    </nav>
  );
}
