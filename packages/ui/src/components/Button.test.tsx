import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('mặc định là nút type="button" biến thể primary cao 50 px', () => {
    render(<Button>Lưu plan</Button>);
    const button = screen.getByRole('button', { name: 'Lưu plan' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass(
      'bg-cobalt',
      'text-on-tint',
      'min-h-[50px]',
      'rounded-[14px]',
      'min-[900px]:rounded-xl',
      'text-[17px]',
      'font-semibold',
    );
    expect(button).not.toHaveClass('uppercase');
  });

  it.each([
    ['secondary', 'bg-track'],
    ['tinted', 'bg-data-50'],
    ['danger', 'bg-err'],
    ['inverse', 'bg-on-tint'],
    ['ghost', 'bg-transparent'],
  ] as const)('biến thể %s', (variant, cls) => {
    render(<Button variant={variant}>Bấm</Button>);
    expect(screen.getByRole('button')).toHaveClass(cls);
  });

  it('ghost dùng min-h-11 và px-3, không kèm min-h-12/px-5 của biến thể khác', () => {
    render(<Button variant="ghost">Bỏ qua</Button>);
    const button = screen.getByRole('button');
    expect(button).toHaveClass('min-h-11', 'px-3');
    expect(button).not.toHaveClass('min-h-12');
    expect(button).not.toHaveClass('px-5');
  });

  it('gọi onClick và nhận focus bằng Tab', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Bấm</Button>);
    await user.tab();
    expect(screen.getByRole('button')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('disabled thì không gọi onClick', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Bấm
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    // Nút tắt không đổi màu khi rê chuột như đang bấm được.
    expect(button.className).not.toMatch(/hover:/);
    expect(button).toHaveClass('cursor-not-allowed');
    expect(button).not.toHaveClass('cursor-pointer');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('có href thì là link; disabled thì bỏ href và gắn aria-disabled', () => {
    const { rerender } = render(<Button href="/plan">Xem plan</Button>);
    expect(screen.getByRole('link', { name: 'Xem plan' })).toHaveAttribute('href', '/plan');
    rerender(
      <Button href="/plan" disabled>
        Xem plan
      </Button>,
    );
    const link = screen.getByText('Xem plan');
    expect(link).not.toHaveAttribute('href');
    expect(link).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('link', { name: 'Xem plan' })).toBe(link);
  });

  it('link disabled không gọi onClick', async () => {
    const onClick = vi.fn();
    render(
      <Button href="/plan" disabled onClick={onClick}>
        Xem plan
      </Button>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Xem plan' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
