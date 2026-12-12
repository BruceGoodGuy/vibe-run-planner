import {
  IconCalendar,
  IconChart,
  IconHome,
  IconPulse,
  IconSettings,
  IconSparkles,
  TabBar,
  type TabItem,
} from '@run-planner/ui';
import type { MouseEventHandler, ReactNode } from 'react';

export const SECURITY_PATH = '/settings/security';

const tabs: readonly TabItem[] = [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar /> },
  { href: '/insights', label: 'Chỉ số', icon: <IconChart />, disabled: true },
  { href: '/proposals', label: 'Đề xuất', icon: <IconSparkles />, disabled: true },
  { href: SECURITY_PATH, label: 'Cài đặt', icon: <IconSettings /> },
];

export function AppShell({
  currentHref,
  displayName,
  desktopOnly,
  onNavigate,
  children,
}: {
  currentHref: string;
  displayName?: string;
  desktopOnly?: boolean;
  onNavigate: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <div className="app-content">{children}</div>
      <TabBar
        items={tabs}
        currentHref={currentHref}
        onTabClick={onNavigate}
        className={desktopOnly ? 'app-tabs app-tabs-desktop' : 'app-tabs'}
        brand={
          <>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-cobalt text-on-tint">
              <IconPulse size={20} />
            </span>
            Run Planner
          </>
        }
        account={
          displayName && (
            <>
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-data-50 font-semibold text-cobalt"
              >
                {Array.from(displayName.trim())[0]?.toLocaleUpperCase('vi')}
              </span>
              <div className="min-w-0 wrap-anywhere">
                <p className="text-subhead font-semibold">{displayName}</p>
                <p className="text-footnote text-ink-2">Đăng nhập bằng passkey</p>
              </div>
            </>
          )
        }
      />
    </div>
  );
}
