import type { MouseEventHandler, ReactNode } from 'react';
import { Button } from '@run-planner/ui';

export type PlanNavigation = {
  navigate: (href: string) => void;
  onLink: MouseEventHandler<HTMLAnchorElement>;
};

export function PlanLayout({
  title,
  children,
  actions,
  back,
  onLink,
  context,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  onLink: PlanNavigation['onLink'];
  context?: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-[1140px] min-w-0 flex-col gap-4 px-5 pt-[max(20px,env(safe-area-inset-top))] pb-8 tabular-nums min-[900px]:gap-6 min-[900px]:px-10 min-[900px]:pt-8">
      <header>
        {back && (
          <Button href={back.href} onClick={onLink} variant="ghost" className="-ml-4 self-start">
            ‹ {back.label}
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {context && <p className="m-0 text-sm text-ink-2">{context}</p>}
            <h1 className="m-0 text-[28px] leading-tight font-bold tracking-tight wrap-anywhere uppercase min-[900px]:text-[32px]">
              {title}
            </h1>
          </div>
          {actions}
        </div>
      </header>
      {children}
    </main>
  );
}
