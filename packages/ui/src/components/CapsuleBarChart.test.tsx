import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CapsuleBarChart } from './CapsuleBarChart';
import type { CapsuleBar } from './capsule-chart';

const week: CapsuleBar[] = [
  { label: 'T2', value: 0, valueText: '0', kind: 'rest' },
  { label: 'T3', value: 11.4, valueText: '11,4', kind: 'done', isPeak: true },
  {
    label: 'T5',
    value: 9,
    valueText: "55'",
    kind: 'planned',
    isToday: true,
    srText: 'hôm nay threshold 55 phút',
  },
  { label: 'CN', value: 12, valueText: '12', kind: 'planned' },
];

describe('CapsuleBarChart', () => {
  it('là role="img" với aria-label mô tả số liệu kiểu Việt', () => {
    render(<CapsuleBarChart title="Km theo ngày" bars={week} max={12} unit="km" />);
    expect(
      screen.getByRole('img', {
        name: 'Km theo ngày: T2 nghỉ; T3 đã chạy 11,4 km; T5 hôm nay threshold 55 phút; CN kế hoạch 12 km',
      }),
    ).toBeInTheDocument();
  });

  it('ariaLabel ghi đè mô tả tự sinh', () => {
    render(
      <CapsuleBarChart title="Km" bars={week} max={12} ariaLabel="Tuần này 11,4 trên 31 km" />,
    );
    expect(screen.getByRole('img', { name: 'Tuần này 11,4 trên 31 km' })).toBeInTheDocument();
  });

  it('giá trị 0 vẽ thành chấm xám, cột đỉnh có thoi lime, cột kế hoạch nét đứt', () => {
    const { container } = render(<CapsuleBarChart title="Km" bars={week} max={12} />);
    const columns = container.querySelectorAll('svg');
    expect(columns).toHaveLength(4);
    expect(columns[0]?.querySelector('circle')).toHaveClass('fill-track');
    expect(columns[0]?.querySelector('rect')).toBeNull();
    expect(columns[1]?.querySelector('[data-peak]')).toHaveClass('fill-lime');
    expect(columns[1]?.querySelector('rect:not([data-peak])')).toHaveClass('fill-cobalt');
    expect(columns[2]?.querySelector('rect')).toHaveAttribute('stroke-dasharray', '4 3');
    expect(columns[3]?.querySelector('[data-peak]')).toBeNull();
  });

  it('chiều cao cột tỉ lệ với max và không vượt khung', () => {
    const { container } = render(
      <CapsuleBarChart
        title="Km"
        max={10}
        bars={[
          { label: 'A', value: 10, valueText: '10', kind: 'done' },
          { label: 'B', value: 20, valueText: '20', kind: 'done' },
          { label: 'C', value: 0.1, valueText: '0,1', kind: 'done' },
        ]}
      />,
    );
    const heights = [...container.querySelectorAll('svg rect')].map((r) =>
      Number(r.getAttribute('height')),
    );
    expect(heights).toEqual([108, 108, 30]);
  });

  it('có chú giải đã chạy kèm đơn vị và kế hoạch; tắt được bằng legend={false}', () => {
    const { rerender } = render(<CapsuleBarChart title="Km" bars={week} max={12} unit="km" />);
    expect(screen.getByText('Đã chạy (km)')).toBeInTheDocument();
    expect(screen.getByText('Kế hoạch')).toBeInTheDocument();
    rerender(<CapsuleBarChart title="Km" bars={week} max={12} legend={false} />);
    expect(screen.queryByText('Kế hoạch')).toBeNull();
  });

  it('chú giải chỉ có loại cột đang xuất hiện', () => {
    render(
      <CapsuleBarChart
        title="Km"
        max={10}
        bars={[{ label: 'T2', value: 5, valueText: '5', kind: 'done' }]}
      />,
    );
    expect(screen.getByText('Đã chạy')).toBeInTheDocument();
    expect(screen.queryByText('Kế hoạch')).toBeNull();
  });

  it('nhãn hôm nay tô lime', () => {
    render(<CapsuleBarChart title="Km" bars={week} max={12} />);
    expect(screen.getByText('T5')).toHaveClass('bg-lime', 'text-ink');
    expect(screen.getByText('T2')).toHaveClass('text-ink-2');
  });
});
