import { Popover as BasePopover } from '@base-ui/react/popover';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '../lib/cn';

export type PopoverProps = {
  title: ReactNode;
  trigger: ReactElement;
  children: ReactNode;
  showTitle?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  insideSheet?: boolean;
};

export function Popover({
  title,
  trigger,
  children,
  showTitle,
  open,
  onOpenChange,
  className,
  insideSheet,
}: PopoverProps) {
  return (
    <BasePopover.Root open={open} onOpenChange={onOpenChange}>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className={insideSheet ? 'z-[62]' : 'z-[60]'}
        >
          <BasePopover.Popup className={cn('rp-popover', className)}>
            <BasePopover.Title className={showTitle ? 'mb-2 text-[17px] font-semibold' : 'sr-only'}>
              {title}
            </BasePopover.Title>
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
