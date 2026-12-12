import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Field } from './Field';

describe('Field', () => {
  it('nhãn nối với ô nhập; chữ 16 px, viền #7D8799', async () => {
    render(<Field label="Mục tiêu" defaultValue="1:35:00" />);
    const input = screen.getByLabelText('Mục tiêu');
    expect(input).toHaveValue('1:35:00');
    expect(input).toHaveClass('text-[17px]', 'border-input-border', 'min-h-[50px]');
    expect(input).not.toHaveAttribute('aria-invalid');
    await userEvent.clear(input);
    await userEvent.type(input, '1:37:00');
    expect(input).toHaveValue('1:37:00');
  });

  it('hint và error được nối bằng aria-describedby; lỗi gắn aria-invalid', () => {
    render(<Field label="Ngày race" hint="Dạng ngày/tháng/năm" error="Ngày race đã qua" />);
    const input = screen.getByLabelText('Ngày race');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Dạng ngày/tháng/năm Ngày race đã qua');
    expect(input).toHaveClass('border-err');
  });

  it('error={false} hoặc hint={null} nghĩa là không có', () => {
    const invalid = false;
    render(<Field label="Km" hint={null} error={invalid && 'Sai'} />);
    const input = screen.getByLabelText('Km');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).toHaveClass('border-input-border');
  });

  it('giữ aria-describedby do người gọi truyền vào', () => {
    render(
      <>
        <p id="ghi-chu">Ghi chú chung</p>
        <Field label="Km" aria-describedby="ghi-chu" hint="Km mỗi tuần" />
      </>,
    );
    expect(screen.getByLabelText('Km')).toHaveAccessibleDescription('Ghi chú chung Km mỗi tuần');
  });

  it('disabled', () => {
    render(<Field label="Tên" disabled />);
    const input = screen.getByLabelText('Tên');
    expect(input).toBeDisabled();
    // Nền xám thay vì trắng để nhìn ra là đang tắt (không để hai class nền cùng lúc).
    expect(input).toHaveClass('bg-subtle');
    expect(input).not.toHaveClass('bg-card');
  });
});
