import type { MouseEventHandler, ReactNode, Ref } from 'react';
import { Button, IconChevronLeft } from '@run-planner/ui';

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
  titleBelowBar,
  layoutRef,
  className,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  onLink: PlanNavigation['onLink'];
  context?: ReactNode;
  titleBelowBar?: boolean;
  layoutRef?: Ref<HTMLElement>;
  className?: string;
}) {
  return (
    <main
      ref={layoutRef}
      className={`plan-layout ${className ?? ''}`}
      data-back={back ? '' : undefined}
    >
      <header className="plan-header">
        {back && (
          <Button
            href={back.href}
            onClick={onLink}
            icon={<IconChevronLeft size={20} />}
            variant="ghost"
            className="plan-back"
          >
            <span className="truncate">{back.label}</span>
          </Button>
        )}
        <div className={`plan-title min-w-0 ${titleBelowBar ? 'max-[899px]:hidden' : ''}`}>
          {context && <div className="plan-context text-subhead text-ink-2">{context}</div>}
          <h1 className="m-0 font-bold wrap-anywhere">{title}</h1>
        </div>
        {actions && <div className="plan-actions">{actions}</div>}
      </header>
      {titleBelowBar && (
        <div className="min-[900px]:hidden">
          <h1 className="m-0 text-large-title font-bold wrap-anywhere">{title}</h1>
          {context && <div className="mt-1 text-subhead text-ink-2">{context}</div>}
        </div>
      )}
      {children}
    </main>
  );
}
