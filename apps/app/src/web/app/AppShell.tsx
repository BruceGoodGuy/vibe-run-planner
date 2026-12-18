import type { PlanSummary } from '@run-planner/contracts';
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
import { formatPlanDate } from '../features/plans';

export const SECURITY_PATH = '/settings/security';
export const INSIGHTS_PATH = '/insights';

const tabsWith = (proposals: number): readonly TabItem[] => [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar /> },
  { href: INSIGHTS_PATH, label: 'Chỉ số', icon: <IconChart /> },
  {
    href: '/proposals',
    label: 'Đề xuất',
    icon: <IconSparkles />,
    badge: proposals,
    badgeLabel: `${proposals} đề xuất chờ duyệt`,
  },
  { href: SECURITY_PATH, label: 'Cài đặt', icon: <IconSettings /> },
];

export function AppShell({
  currentHref,
  displayName,
  activePlan,
  desktopOnly,
  proposalCount = 0,
  onNavigate,
  children,
}: {
  proposalCount?: number;
  currentHref: string;
  displayName?: string;
  activePlan?: PlanSummary | null;
  desktopOnly?: boolean;
  onNavigate: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <div className="app-content">{children}</div>
      <TabBar
        items={tabsWith(proposalCount)}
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
              {activePlan && (
                <a
                  href={`/plans/${activePlan.id}`}
                  onClick={onNavigate}
                  className="grid min-w-0 gap-1 rounded-2xl bg-subtle p-3.5 text-ink no-underline hover:text-cobalt focus-visible:outline-offset-[-4px]"
                >
                  <span className="text-footnote text-ink-2">Plan đang chạy</span>
                  <strong className="text-headline wrap-anywhere">{activePlan.name}</strong>
                  <span className="text-footnote text-ink-2">
                    {activePlan.weeks} tuần · race {formatPlanDate(activePlan.raceDate)}
                  </span>
                </a>
              )}
              <div className="flex min-w-0 items-center gap-2.5 px-2">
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
              </div>
            </>
          )
        }
      />
    </div>
  );
}
