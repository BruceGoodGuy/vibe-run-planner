import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { UiProvider } from '../UiProvider';
import { TZDate } from 'react-day-picker';
import { calendarValue } from './calendar-date';
import { DateField } from './DateField';
import { DatePicker } from './DatePicker';
import { DurationField } from './DurationField';
import { pickerOptions } from './picker-options';
import { TimeField } from './TimeField';

afterEach(() => vi.unstubAllGlobals());

it.each(['Pacific/Kiritimati', 'Pacific/Honolulu', 'Asia/Ho_Chi_Minh'])(
  'giữ chuỗi ngày theo TZ %s',
  (zone) => {
    const original = process.env.TZ;
    try {
      process.env.TZ = zone;
      const day = new TZDate('2027-05-16T12:00:00Z', 'UTC');
      expect(calendarValue(day)).toBe('2027-05-16');
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  },
);

it('lịch tiếng Việt, thứ Hai ở đầu tuần và không bấm được ngày trước min', async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <DatePicker
      value="2027-05-16"
      today="2027-05-07"
      min="2027-05-09"
      max="2027-05-30"
      onChange={onChange}
    />,
  );
  const grid = await screen.findByRole('grid', {}, { timeout: 4_000 });
  expect(screen.getByText('Tháng 5 năm 2027')).toBeVisible();
  expect(grid.querySelector('thead th')).toHaveTextContent('T2');
  expect(within(grid).getByText('8')).toBeDisabled();
  within(grid).getByText('16').focus();
  await user.keyboard('{ArrowRight}');
  expect(within(grid).getByText('17')).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(onChange).toHaveBeenCalledWith('2027-05-17');
});

it('DateField giữ giá trị cho đến khi xác nhận và Huỷ trả focus', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <UiProvider>
      <DateField
        value="2027-05-16"
        today="2027-05-07"
        quickOptions={[{ value: '2027-05-30', label: '30/5' }]}
        onChange={onChange}
      />
    </UiProvider>,
  );
  const trigger = screen.getByRole('button', { name: /Chọn ngày/ });
  await user.click(trigger);
  await user.click(await screen.findByRole('radio', { name: '30/5' }));
  await user.click(screen.getByRole('button', { name: 'Huỷ' }));
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(onChange).not.toHaveBeenCalled();
  await user.click(trigger);
  await user.click(await screen.findByRole('radio', { name: '30/5' }));
  await user.click(screen.getByRole('button', { name: 'Chọn 30/5/2027' }));
  expect(onChange).toHaveBeenCalledWith('2027-05-30');
});

it('TimeField giữ phút 07 và chỉ lưu giờ nhập khi xác nhận', async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <UiProvider>
      <TimeField value="05:07" onChange={onChange} />
    </UiProvider>,
  );
  await user.click(screen.getByRole('button', { name: /Giờ xuất phát/ }));
  expect(await screen.findByRole('spinbutton', { name: 'Phút' })).toHaveAttribute(
    'aria-valuenow',
    '7',
  );
  expect(pickerOptions(0, 59, 5, 7).slice(0, 4)).toEqual([0, 5, 7, 10]);
  await user.click(screen.getByRole('button', { name: 'Nhập bằng bàn phím' }));
  const input = screen.getByLabelText('Giờ (giờ và phút)');
  expect(input).toHaveValue('05:07');
  fireEvent.change(input, { target: { value: '06:13' } });
  expect(onChange).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Chọn 06:13' }));
  expect(onChange).toHaveBeenCalledWith('06:13');
});

it('DurationField kiểm tra số phút ngoài khoảng và lưu giá trị hợp lệ', async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <UiProvider>
      <DurationField value={45} min={5} max={90} onChange={onChange} />
    </UiProvider>,
  );
  await user.click(screen.getByRole('button', { name: /Thời lượng/ }));
  await user.click(await screen.findByRole('button', { name: 'Nhập bằng bàn phím' }));
  const input = screen.getByRole('spinbutton', { name: 'Thời lượng (phút)' });
  fireEvent.change(input, { target: { value: '95' } });
  expect(screen.getByRole('button', { name: 'Chọn 95 phút' })).toBeDisabled();
  expect(input).toHaveAccessibleDescription('Nhập từ 5 đến 90 phút.');
  fireEvent.change(input, { target: { value: '50' } });
  await user.click(screen.getByRole('button', { name: 'Chọn 50 phút' }));
  expect(onChange).toHaveBeenCalledWith(50);
});
