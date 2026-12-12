import type { ReactNode } from 'react';
import { IconInfo } from '../icons/Icon';
import { cn } from '../lib/cn';

export type InfoNoteProps = {
  title?: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
  tone?: 'neutral' | 'warn';
};

export function InfoNote({
  title,
  children,
  icon = <IconInfo size={18} />,
  tone = 'neutral',
}: InfoNoteProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-[14px] px-3.5 py-3',
        tone === 'warn' ? 'bg-warn-bg' : 'bg-subtle',
      )}
    >
      <span className={cn('shrink-0', tone === 'warn' ? 'text-warn' : 'text-cobalt')}>{icon}</span>
      <div>
        {title && <div className="text-[17px] font-semibold">{title}</div>}
        {children && <div className="text-[13px] leading-[18px] text-ink-2">{children}</div>}
      </div>
    </div>
  );
}
