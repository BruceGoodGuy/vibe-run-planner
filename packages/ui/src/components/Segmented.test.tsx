import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Segmented } from './Segmented';

const options = [
  { value: '4w', label: '4 tuần' },
  { value: '12w', label: '12 tuần' },
  { value: 'all', label: 'Tất cả', disabled: true },
] as const;

function Controlled({ onChange }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState<'4w' | '12w' | 'all'>('4w');
  return (
    <Segmented
      label="Khoảng thời gian"
      options={options}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe('Segmented', () => {
  it('là nhóm radio có tên, chọn đúng giá trị hiện tại', () => {
    render(<Controlled />);
    expect(screen.getByRole('group', { name: 'Khoảng thời gian' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '4 tuần' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '12 tuần' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Tất cả' })).toBeDisabled();
  });

  it('phím mũi tên đổi lựa chọn và gọi onChange', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Controlled onChange={onChange} />);
    await user.tab();
    expect(screen.getByRole('radio', { name: '4 tuần' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('12w');
    expect(screen.getByRole('radio', { name: '12 tuần' })).toBeChecked();
  });

  it('bấm vào nút chọn giá trị', async () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '12 tuần' }));
    expect(onChange).toHaveBeenCalledWith('12w');
  });

  it('disabled cả nhóm', () => {
    render(
      <Segmented
        label="Nhóm"
        hideLabel
        disabled
        options={options}
        value="4w"
        onChange={() => undefined}
      />,
    );
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.getByText('Nhóm')).toHaveClass('sr-only');
  });
});
