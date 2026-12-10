import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IconCalendar, IconChart, IconHome, IconInbox, IconShield } from '../icons/Icon';
import { TabBar, type TabItem } from './TabBar';

const items: TabItem[] = [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar /> },
  { href: '/insights', label: 'Chỉ số', icon: <IconChart /> },
  { href: '/inbox', label: 'Đề xuất', icon: <IconInbox />, badge: 2, badgeLabel: '2 đề xuất mới' },
  { href: '/settings', label: 'Cài đặt', icon: <IconShield /> },
];

describe('TabBar', () => {
  it('là vùng điều hướng, tab hiện tại có aria-current="page"', () => {
    render(<TabBar items={items} currentHref="/" />);
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(nav).toHaveClass(
      'grid-cols-5',
      'pb-[max(22px,var(--app-safe-area-bottom,env(safe-area-inset-bottom)))]',
    );
    expect(screen.getByRole('link', { name: 'Hôm nay' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Plan' })).not.toHaveAttribute('aria-current');
  });

  it('giữ tab chưa khả dụng trong thanh điều hướng và bỏ đích bấm', () => {
    render(<TabBar items={[{ ...items[1]!, disabled: true }]} currentHref="/plans" />);
    // Lý do tab bị mờ nằm trong tên truy cập, trình đọc màn hình đọc được.
    const tab = screen.getByRole('link', { name: 'Plan Chưa khả dụng' });
    expect(tab).toHaveTextContent('Chưa khả dụng');
    expect(tab).toHaveAttribute('aria-disabled', 'true');
    expect(tab).not.toHaveAttribute('href');
    expect(tab).not.toHaveAttribute('aria-current');
  });

  it('badge có chữ cho trình đọc màn hình, số hiển thị bị ẩn', () => {
    render(<TabBar items={items} currentHref="/" />);
    expect(screen.getByRole('link', { name: 'Đề xuất, 2 đề xuất mới' })).toBeInTheDocument();
  });

  it('mỗi tab cao tối thiểu 52 px', () => {
    render(<TabBar items={items} currentHref="/plans" />);
    for (const link of screen.getAllByRole('link')) expect(link).toHaveClass('min-h-[52px]');
  });

  it('quá 5 tab là lỗi lập trình', () => {
    const six = [...items, { href: '/x', label: 'X', icon: <IconHome /> }];
    expect(() => render(<TabBar items={six} currentHref="/" />)).toThrow(/từ 1 đến 5 tab/);
  });
});
