import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { StickyActionBar } from './StickyActionBar';

describe('StickyActionBar', () => {
  it('mặc định chừa vùng an toàn phía dưới', () => {
    const { container } = render(
      <StickyActionBar>
        <Button fullWidth>Lưu</Button>
      </StickyActionBar>,
    );
    expect(container.firstChild).toHaveClass(
      'sticky',
      'bottom-0',
      'pb-[max(16px,env(safe-area-inset-bottom))]',
    );
    expect(screen.getByRole('button', { name: 'Lưu' })).toHaveClass('w-full');
  });

  it('safeArea={false} khi bên dưới còn TabBar (chỉ chừa một lần)', () => {
    const { container } = render(
      <StickyActionBar safeArea={false}>
        <Button>Lưu</Button>
      </StickyActionBar>,
    );
    expect(container.firstChild).toHaveClass('pb-4');
    expect(container.firstChild).not.toHaveClass('pb-[max(16px,env(safe-area-inset-bottom))]');
  });
});
