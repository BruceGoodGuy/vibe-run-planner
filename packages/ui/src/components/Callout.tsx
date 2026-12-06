import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export type CalloutProps = {
  /** Badge ở góc trên, ví dụ `Quy tắc app đề xuất` hoặc `AI nhận xét`. */
  badge: string;
  children: ReactNode;
  className?: string;
};

/** Outlined Callout: viền cobalt 1,5 px, chữ nghiêng cobalt, badge cobalt ở góc trên. */
export function Callout({ badge, children, className }: CalloutProps) {
  return (
    <div
      className={cn(
        'relative mt-1.5 rounded-[18px] border-[1.5px] border-cobalt bg-white px-3.5 pt-[18px] pb-3.5 shadow-callout',
        className,
      )}
    >
      <span className="absolute -top-2.5 left-3.5 rounded-full bg-cobalt px-[9px] py-[3px] text-xs font-bold uppercase tracking-[0.04em] text-white">
        {badge}
      </span>
      <div className="text-[15px] leading-normal italic text-cobalt">{children}</div>
    </div>
  );
}
