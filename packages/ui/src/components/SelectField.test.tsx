import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { SelectField } from './SelectField';

it('nối nhãn với ô chọn và cho đổi ngày', async () => {
  render(
    <SelectField label="Ngày chạy dài" defaultValue="7">
      <option value="6">Thứ Bảy</option>
      <option value="7">Chủ nhật</option>
    </SelectField>,
  );
  const select = screen.getByRole('combobox', { name: 'Ngày chạy dài' });
  expect(select).toHaveClass(
    'min-h-[50px]',
    'appearance-none',
    'border-input-border',
    'text-[17px]',
  );
  expect(select).toHaveValue('7');
  await userEvent.selectOptions(select, '6');
  expect(select).toHaveValue('6');
});
