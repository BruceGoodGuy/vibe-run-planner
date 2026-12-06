import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Pill } from './Pill';

describe('Pill', () => {
  it.each([
    ['neutral', 'bg-track'],
    ['good', 'text-good'],
    ['warn', 'text-warn'],
    ['err', 'text-err'],
    ['cobalt', 'bg-cobalt'],
    ['on-cobalt', 'bg-on-cobalt-surface'],
    ['inverse', 'text-cobalt'],
    ['lime', 'bg-lime'],
  ] as const)('tone %s luôn có chữ', (tone, cls) => {
    render(<Pill tone={tone}>Thấp</Pill>);
    expect(screen.getByText('Thấp')).toHaveClass(cls, 'w-fit');
  });

  it('caps in hoa; dot thêm chấm lime ẩn với trình đọc màn hình', () => {
    const { container } = render(
      <Pill caps dot>
        Epix · 06:12
      </Pill>,
    );
    expect(screen.getByText('Epix · 06:12')).toHaveClass('uppercase');
    const dot = container.querySelector('[aria-hidden="true"]');
    expect(dot).toHaveClass('bg-lime');
  });
});
