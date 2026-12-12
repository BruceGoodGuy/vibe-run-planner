import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SOURCE_LABELS, type DataSource } from './source-labels';
import { SourceTag } from './SourceTag';

describe('SourceTag', () => {
  it('đủ 5 nhãn nguồn theo DESIGN.md §2', () => {
    expect(SOURCE_LABELS).toEqual({
      garmin: 'Garmin',
      app: 'Tính trong app',
      formula: 'Công thức trong app',
      rule: 'Quy tắc app',
      ai: 'AI',
    });
  });

  it.each(Object.keys(SOURCE_LABELS) as DataSource[])('hiện nhãn cho %s', (source) => {
    render(<SourceTag source={source} />);
    expect(screen.getByText(SOURCE_LABELS[source])).toBeInTheDocument();
  });

  it('nối chi tiết và đổi màu trên nền cobalt', () => {
    render(<SourceTag source="garmin" detail="06:40" onCobalt />);
    const tag = screen.getByText('Garmin · 06:40');
    expect(tag).toHaveClass('bg-on-cobalt-surface', 'text-on-tint');
    // Không bị kéo giãn hết bề ngang trong khung flex-col (Card).
    expect(tag).toHaveClass('w-fit');
  });
});
