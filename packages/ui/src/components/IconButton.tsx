import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { 'aria-label': string };

export function IconButton({ className, type = 'button', ...props }: IconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={cn(
        'inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-track text-ink disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
    />
  );
}
