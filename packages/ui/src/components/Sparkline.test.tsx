import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Sparkline } from './Sparkline';

it('ngắt đường ở ngày không đo, tô điểm hôm nay và ẩn với trình đọc màn hình', () => {
  const { container } = render(<Sparkline values={[50, 52, null, 48, 41]} />);
  const svg = container.querySelector('svg')!;
  expect(svg.getAttribute('aria-hidden')).toBe('true');
  expect(svg.querySelectorAll('polyline')).toHaveLength(2);
  expect(svg.querySelector('circle')).not.toBeNull();
});

it('dưới hai điểm có số thì không vẽ', () => {
  const { container } = render(<Sparkline values={[null, 41]} />);
  expect(container.querySelector('svg')).toBeNull();
});
