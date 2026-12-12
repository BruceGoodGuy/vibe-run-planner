import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';

export function ListGroup({ className, ...props }: ComponentProps<'ul'>) {
  return (
    <ul
      {...props}
      role="list"
      className={cn('m-0 list-none overflow-hidden rounded-2xl bg-card p-0', className)}
    />
  );
}
