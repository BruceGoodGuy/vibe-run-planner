import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ScheduleList, ScheduleRow } from './ScheduleRow';

describe('ScheduleRow', () => {
  it('có href thì cả hàng là một link, có nút mũi tên trang trí', () => {
    render(
      <ScheduleList aria-label="Các tuần">
        <ScheduleRow title="Ngưỡng + VO2" description="21/12 · 12 km" href="/week/3" />
      </ScheduleList>,
    );
    const list = screen.getByRole('list', { name: 'Các tuần' });
    expect(list).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Ngưỡng \+ VO2/ });
    expect(link).toHaveAttribute('href', '/week/3');
    expect(link).toHaveClass('min-h-14');
    // ScheduleList có overflow-hidden: viền focus phải vẽ vào trong để không bị cắt.
    expect(link).toHaveClass('focus-visible:outline-offset-[-3px]');
    expect(link.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
  });

  it('hàng hôm nay tô lime và có aria-current="date"', () => {
    render(
      <ul>
        <ScheduleRow title="Tuần 2" active="today" href="/week/2" />
      </ul>,
    );
    const link = screen.getByRole('link');
    expect(link).toHaveClass('bg-lime', 'text-ink');
    expect(link).toHaveAttribute('aria-current', 'date');
  });

  it('onClick thì là nút; selected tô cobalt và aria-pressed', async () => {
    const onClick = vi.fn();
    render(
      <ul>
        <ScheduleRow title="Plan HM" active="selected" onClick={onClick} />
      </ul>,
    );
    const button = screen.getByRole('button', { name: /Plan HM/ });
    expect(button).toHaveClass(
      'bg-cobalt',
      'text-on-tint',
      'on-cobalt',
      'focus-visible:outline-on-tint',
      'focus-visible:outline-offset-[-6px]',
    );
    expect(button).not.toHaveClass('focus-visible:outline-offset-[-3px]');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('nút chưa chọn vẫn là nút bật/tắt (aria-pressed=false); hàng hôm nay dạng nút có aria-current', () => {
    render(
      <ul>
        <ScheduleRow title="Plan 10K" onClick={() => undefined} />
        <ScheduleRow title="Hôm nay" active="today" onClick={() => undefined} />
      </ul>,
    );
    expect(screen.getByRole('button', { name: /Plan 10K/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /Hôm nay/ })).toHaveAttribute('aria-current', 'date');
  });

  it('link đang chọn có aria-current="true" (không chỉ dựa vào màu)', () => {
    render(
      <ul>
        <ScheduleRow title="Plan HM" active="selected" href="/plans/hm" />
      </ul>,
    );
    expect(screen.getByRole('link')).toHaveAttribute('aria-current', 'true');
  });

  it('disabled: nút bị tắt và không gọi onClick', async () => {
    const onClick = vi.fn();
    render(
      <ul>
        <ScheduleRow title="Plan cũ" onClick={onClick} disabled />
      </ul>,
    );
    const button = screen.getByRole('button', { name: /Plan cũ/ });
    expect(button).toBeDisabled();
    expect(button).toHaveClass('opacity-60');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('disabled: link bỏ href, gắn aria-disabled, vẫn có role link', () => {
    render(
      <ul>
        <ScheduleRow title="Tuần 9" href="/week/9" disabled />
      </ul>,
    );
    const link = screen.getByRole('link', { name: /Tuần 9/ });
    expect(link).not.toHaveAttribute('href');
    expect(link).toHaveAttribute('aria-disabled', 'true');
  });

  it('không có href/onClick thì không bấm được, không có mũi tên', () => {
    render(
      <ul>
        <ScheduleRow title="Tuần 1" trailing="Xong" />
      </ul>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Xong')).toBeInTheDocument();
  });
});
