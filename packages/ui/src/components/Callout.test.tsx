import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Callout } from './Callout';

describe('Callout', () => {
  it('có badge và nội dung chữ nghiêng màu cobalt trong viền cobalt', () => {
    const { container } = render(
      <Callout badge="Quy tắc app đề xuất">Đổi threshold thành 40&apos; easy.</Callout>,
    );
    expect(screen.getByText('Quy tắc app đề xuất')).toHaveClass('bg-cobalt', 'text-on-tint');
    expect(screen.getByText(/Đổi threshold/)).toHaveClass('italic', 'text-cobalt');
    expect(container.firstChild).toHaveClass('border-cobalt', 'border-[1.5px]');
  });
});
