import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StickyHeader } from './StickyHeader';

describe('StickyHeader', () => {
  it('gọi onBackClick khi kích hoạt link bằng bàn phím', async () => {
    const onBackClick = vi.fn((event: React.MouseEvent<HTMLAnchorElement>) =>
      event.preventDefault(),
    );
    render(<StickyHeader backHref="/" backLabel="Hôm nay" onBackClick={onBackClick} />);
    const link = screen.getByRole('link', { name: 'Hôm nay' });
    expect(link).toHaveAttribute('href', '/');
    await userEvent.tab();
    expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onBackClick).toHaveBeenCalledTimes(1);
  });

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
