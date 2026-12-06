import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StickyHeader } from './StickyHeader';

describe('StickyHeader', () => {
  it('link quay lại cao tối thiểu 44 px, chừa vùng an toàn phía trên', () => {
    const { container } = render(<StickyHeader backHref="/plan" backLabel="Plan" />);
    const link = screen.getByRole('link', { name: 'Plan' });
    expect(link).toHaveAttribute('href', '/plan');
    expect(link).toHaveClass('min-h-11');
    expect((container.firstChild as HTMLElement).tagName).toBe('HEADER');
    expect(container.firstChild).toHaveClass(
      'sticky',
      'top-0',
      'pt-[max(8px,env(safe-area-inset-top))]',
    );
  });
});
