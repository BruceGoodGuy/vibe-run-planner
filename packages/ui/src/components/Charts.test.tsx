import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ColumnChart } from './ColumnChart';
import { LineChart } from './LineChart';
import { ProgressBar } from './ProgressBar';

it('biểu đồ hiện số được truyền và có hình đầy đủ khi motion chưa nạp', () => {
  const data = [{ label: 'T2', value: 5.5, kind: 'easy' }] as const;
  render(
    <>
      <ColumnChart label="Cột" data={data} target={6} unit="km" />
      <LineChart label="Đường" data={data} unit="km" />
      <ProgressBar label="Tiến độ" value={38} max={100} />
    </>,
  );
  const column = screen.getByRole('img', { name: /Cột.*5,5 km.*Mục tiêu: 6 km/ });
  expect(Number(column.querySelector('rect')?.getAttribute('height'))).toBeGreaterThan(0);
  const line = screen.getByRole('img', { name: /Đường.*5,5 km/ });
  expect(line.querySelector('circle')).not.toBeNull();
  expect(line.parentElement?.querySelector('figcaption')).toHaveTextContent('5,5T2');
  const bar = screen.getByRole('img', { name: /Tiến độ.*38.*100/ });
  expect(Number(bar.querySelector('g rect')?.getAttribute('width'))).toBeCloseTo(133);
});

it('biểu đồ trống có nhãn và không vẽ hình giả', () => {
  render(
    <>
      <ColumnChart label="Cột" data={[]} />
      <LineChart label="Đường" data={[]} />
      <ProgressBar label="Thanh" max={100} />
    </>,
  );
  expect(screen.getAllByRole('img', { name: /Chưa có dữ liệu/ })).toHaveLength(3);
});
