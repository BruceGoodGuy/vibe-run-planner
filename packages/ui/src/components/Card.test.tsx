import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card';

describe('Card', () => {
  it('mặc định là section được đặt tên bằng tiêu đề', () => {
    render(
      <Card title="Tuần này" aside={<span>1 / 4 buổi</span>}>
        <p>Nội dung</p>
      </Card>,
    );
    const region = screen.getByRole('region', { name: 'Tuần này' });
    expect(region.tagName).toBe('SECTION');
    expect(region).toHaveClass('bg-card', 'rounded-[18px]', 'min-[900px]:rounded-[20px]');
    expect(region).not.toHaveClass('border');
    expect(screen.getByRole('heading', { level: 2, name: 'Tuần này' })).toBeInTheDocument();
    expect(screen.getByText('1 / 4 buổi')).toBeInTheDocument();
  });

  it('aria-label truyền vào được ưu tiên hơn tiêu đề', () => {
    render(
      <Card title="Tuần" aria-label="Tổng kết tuần">
        x
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'Tổng kết tuần' })).toBeInTheDocument();
  });

  it('tone warn chỉ dùng nền vàng nhạt, không viền vàng riêng', () => {
    render(
      <Card as="div" tone="warn" title="Kiểm tra mục tiêu" data-testid="c">
        Cảnh báo
      </Card>,
    );
    const card = screen.getByTestId('c');
    expect(card.tagName).toBe('DIV');
    // div không có role thì không gắn aria-labelledby (ARIA 1.2).
    expect(card).not.toHaveAttribute('aria-labelledby');
    expect(card).toHaveClass('bg-warn-bg');
    expect(card).not.toHaveClass('border');
  });
});

it('dùng đúng cấp tiêu đề và giữ tên vùng theo tiêu đề', () => {
  render(
    <Card title="Lịch tập">
      <Card title="Taper" headingAs="h3">
        Chạy nhẹ
      </Card>
    </Card>,
  );
  const schedule = screen.getByRole('region', { name: 'Lịch tập' });
  expect(within(schedule).getByRole('heading', { name: 'Lịch tập', level: 2 })).toBeVisible();
  const week = within(schedule).getByRole('region', { name: 'Taper' });
  expect(within(week).getByRole('heading', { name: 'Taper', level: 3 })).toBeVisible();
});
