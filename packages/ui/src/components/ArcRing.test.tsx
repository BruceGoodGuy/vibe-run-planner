import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ArcRing } from './ArcRing';

const C = 2 * Math.PI * 50;

describe('ArcRing', () => {
  it('là role="img" với aria-label "<tên> <giá trị> trên <max>"', () => {
    render(<ArcRing label="Điểm sẵn sàng" value={38} max={100} />);
    expect(screen.getByRole('img', { name: 'Điểm sẵn sàng 38 trên 100' })).toBeInTheDocument();
    expect(screen.getByText('38')).toBeInTheDocument();
    expect(screen.getByText('/ 100')).toBeInTheDocument();
  });

  it('định dạng số kiểu Việt trong aria-label', () => {
    render(<ArcRing label="Km tuần" value={11.4} max={31} />);
    expect(screen.getByRole('img', { name: 'Km tuần 11,4 trên 31' })).toBeInTheDocument();
  });

  it('vòng 270° khớp màn mẫu: rãnh 235,6 và tiến độ 89,5 cho 38/100', () => {
    const { container } = render(<ArcRing label="Điểm" value={38} max={100} />);
    const [track, progress] = container.querySelectorAll('circle');
    expect(track).toHaveAttribute('stroke-dasharray', `235.6 ${C.toFixed(1)}`);
    expect(track).toHaveAttribute('transform', 'rotate(135 60 60)');
    expect(progress).toHaveAttribute('stroke-dasharray', `89.5 ${C.toFixed(1)}`);
    expect(progress).toHaveClass('stroke-cobalt');
  });

  it('vòng 300°, tone lime, kẹp trong [0, max]', () => {
    const { container } = render(
      <ArcRing label="Điểm" value={150} max={100} sweep={300} tone="lime" />,
    );
    const [track, progress] = container.querySelectorAll('circle');
    const arc = ((C * 300) / 360).toFixed(1);
    expect(track).toHaveAttribute('transform', 'rotate(120 60 60)');
    expect(progress).toHaveAttribute('stroke-dasharray', `${arc} ${C.toFixed(1)}`);
    expect(progress).toHaveClass('stroke-lime');
  });

  it.each([
    [132, 'text-[40px]'],
    [112, 'text-[32px]'],
    [88, 'text-2xl'],
  ])('cạnh %i px thì chữ ở tâm là %s', (size, cls) => {
    render(<ArcRing label="Km" value={11.4} max={31} size={size} />);
    expect(screen.getByText('11,4')).toHaveClass(cls);
    // Không bị flex kéo cao khi đặt cạnh vòng lớn hơn (chữ lệch tâm).
    expect(screen.getByRole('img')).toHaveClass('h-fit');
  });

  it('giá trị 0 chỉ vẽ rãnh; chữ ở tâm và aria-label ghi đè được', () => {
    const { container } = render(
      <ArcRing
        label="Điểm"
        value={0}
        max={100}
        centerText="–"
        subText="chưa có"
        ariaLabel="Chưa có điểm"
      />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Chưa có điểm' })).toBeInTheDocument();
    expect(screen.getByText('chưa có')).toBeInTheDocument();
  });
});
