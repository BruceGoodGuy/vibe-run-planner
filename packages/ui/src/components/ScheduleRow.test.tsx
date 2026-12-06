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
      'text-white',
      'on-cobalt',
      'focus-visible:outline-white',
      'focus-visible:outline-offset-[-6px]',
    );
    expect(button).not.toHaveClass('focus-visible:outline-offset-[-3px]');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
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
