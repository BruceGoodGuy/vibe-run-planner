import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ChipGroup } from './ChipGroup';
import { IconButton } from './IconButton';
import { InfoNote } from './InfoNote';
import { ListGroup } from './ListGroup';
import { ListRow } from './ListRow';
import { Spinner } from './Spinner';
import { StatTile } from './StatTile';
import { Stepper } from './Stepper';
import { Switch } from './Switch';

it('dùng radio gốc cho chip đơn và phím mũi tên đổi mục đang chọn', async () => {
  function Example() {
    const [value, setValue] = useState('easy');
    return (
      <ChipGroup
        label="Loại bài"
        value={value}
        onChange={setValue}
        options={[
          { value: 'easy', label: 'Nhẹ' },
          { value: 'long', label: 'Dài' },
          { value: 'rest', label: 'Nghỉ', disabled: true },
        ]}
      />
    );
  }
  const user = userEvent.setup();
  render(<Example />);
  await user.tab();
  expect(screen.getByRole('radio', { name: 'Nhẹ' })).toHaveFocus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('radio', { name: 'Dài' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Nghỉ' })).toBeDisabled();
});

it('chọn nhiều chip độc lập bằng checkbox gốc', async () => {
  const onChange = vi.fn();
  render(
    <ChipGroup
      label="Ngày chạy"
      multiple
      value={['T6']}
      onChange={onChange}
      options={[
        { value: 'T6', label: 'T6' },
        { value: 'T7', label: 'T7' },
      ]}
    />,
  );
  await userEvent.click(screen.getByRole('checkbox', { name: 'T7' }));
  expect(onChange).toHaveBeenLastCalledWith(['T6', 'T7']);
  await userEvent.click(screen.getByRole('checkbox', { name: 'T6' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

it('nhóm danh sách phân biệt link, nút và hàng tĩnh', async () => {
  const click = vi.fn();
  render(
    <ListGroup aria-label="Tuỳ chọn">
      <ListRow title="Hồ sơ" href="/ho-so" />
      <ListRow title="Kiểm tra" onClick={click} />
      <ListRow title="Phiên bản" value="1" />
      <ListRow title="Đã tắt" onClick={click} disabled />
    </ListGroup>,
  );
  expect(screen.getByRole('list', { name: 'Tuỳ chọn' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Hồ sơ' })).toHaveAttribute('href', '/ho-so');
  expect(screen.queryByRole('button', { name: /Phiên bản/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  await userEvent.click(screen.getByRole('button', { name: 'Đã tắt' }));
  expect(click).toHaveBeenCalledOnce();
});

it('Stepper giới hạn giá trị và phát trạng thái đọc được', async () => {
  function Example() {
    const [value, setValue] = useState(2);
    return <Stepper label="số lượt" min={2} max={5} step={2} value={value} onChange={setValue} />;
  }
  const user = userEvent.setup();
  render(<Example />);
  expect(screen.getByRole('button', { name: 'Giảm số lượt' })).toBeDisabled();
  await user.tab();
  await user.keyboard(' ');
  expect(screen.getByRole('status', { name: 'số lượt' })).toHaveTextContent('4');
  await user.keyboard(' ');
  expect(screen.getByRole('status', { name: 'số lượt' })).toHaveTextContent('5');
  expect(screen.getByRole('button', { name: 'Tăng số lượt' })).toBeDisabled();
});

it('Switch có nhãn và đổi trạng thái bằng phím Space', async () => {
  const user = userEvent.setup();
  render(<Switch label="Nhắc giờ chạy" />);
  const control = screen.getByRole('switch', { name: 'Nhắc giờ chạy' });
  expect(control).not.toBeChecked();
  await user.tab();
  expect(control).toHaveFocus();
  await user.keyboard(' ');
  expect(control).toBeChecked();
});

it('IconButton có tên đọc được, StatTile có nguồn và ghi chú, Spinner có trạng thái', () => {
  render(
    <>
      <IconButton aria-label="Đóng" />
      <StatTile label="Quãng đường" value="10 km" source="garmin" note="Buổi sáng" />
      <InfoNote tone="warn" title="Chưa đồng bộ">
        Kiểm tra đồng hồ.
      </InfoNote>
      <Spinner />
    </>,
  );
  expect(screen.getByRole('button', { name: 'Đóng' })).toHaveAttribute('type', 'button');
  for (const text of [
    'Quãng đường',
    '10 km',
    'Garmin',
    'Buổi sáng',
    'Chưa đồng bộ',
    'Kiểm tra đồng hồ.',
  ]) {
    expect(screen.getByText(text)).toBeVisible();
  }
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
});
