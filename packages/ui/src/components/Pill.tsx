import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export type PillTone =
  'neutral' | 'good' | 'warn' | 'err' | 'cobalt' | 'on-cobalt' | 'inverse' | 'lime';

export type PillProps = {
  tone?: PillTone;
  /** Chữ bắt buộc: trạng thái không bao giờ chỉ dựa vào màu (DESIGN.md §1). */
  children: ReactNode;
  /** Chữ in hoa, dùng cho nhãn trạng thái. */
  caps?: boolean;
  /** Chấm lime phía trước (ví dụ nguồn đồng hồ trên HeroCard). */
  dot?: boolean;
  icon?: ReactNode;
  className?: string;
};

const tones: Record<PillTone, string> = {
  neutral: 'bg-track text-ink',
  good: 'bg-good-bg text-good',
  warn: 'bg-warn-bg text-warn',
  err: 'bg-err-bg text-err',
  cobalt: 'bg-cobalt text-on-tint',
  'on-cobalt': 'bg-on-cobalt-surface text-on-tint',
  inverse: 'bg-on-tint text-cobalt',
  lime: 'bg-lime text-ink',
};

export function Pill({ tone = 'neutral', children, caps, dot, icon, className }: PillProps) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-semibold leading-tight',
        caps && 'uppercase tracking-[0.04em]',
        tones[tone],
        className,
      )}
    >
      {dot && <span aria-hidden="true" className="size-[7px] rounded-full bg-lime" />}
      {icon}
      {children}
    </span>
  );
}
