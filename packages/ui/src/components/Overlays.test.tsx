import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { UiProvider } from '../UiProvider';
import { ConfirmDialog } from './ConfirmDialog';
import { Popover } from './Popover';
import { Sheet } from './Sheet';
import { useToast } from './useToast';

it('Sheet và Popover mở bằng Enter, Escape trả focus về nút', async () => {
  const user = userEvent.setup();
  render(
    <UiProvider>
      <Sheet title="Bảng" trigger={<button type="button">Mở bảng</button>}>
        Nội dung bảng
      </Sheet>
      <Popover title="Tuỳ chọn" trigger={<button type="button">Mở tuỳ chọn</button>}>
        <button type="button">Chọn</button>
      </Popover>
    </UiProvider>,
  );
  for (const [trigger, title] of [
    ['Mở bảng', 'Bảng'],
    ['Mở tuỳ chọn', 'Tuỳ chọn'],
  ]) {
    const button = screen.getByRole('button', { name: trigger });
    button.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: title })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  }
});

it('ConfirmDialog giữ hộp khi đang lưu, báo lỗi, cho thử lại và trả focus', async () => {
  let rejectAttempt!: (error: Error) => void;
  const attempt = new Promise<void>((_resolve, reject) => {
    rejectAttempt = reject;
  });
  const onConfirm = vi
    .fn<() => Promise<void>>()
    .mockReturnValueOnce(attempt)
    .mockResolvedValueOnce(undefined);
  const user = userEvent.setup();
  render(
    <UiProvider>
      <ConfirmDialog
        title="Bỏ qua bài?"
        description="Bài sẽ bị bỏ qua."
        danger
        trigger={<button type="button">Mở xác nhận</button>}
        onConfirm={onConfirm}
      >
        <label>
          <input type="checkbox" /> Bận
        </label>
      </ConfirmDialog>
    </UiProvider>,
  );
  const trigger = screen.getByRole('button', { name: 'Mở xác nhận' });
  await user.click(trigger);
  const popup = await screen.findByRole('alertdialog', { name: 'Bỏ qua bài?' });
  expect(popup).toHaveAccessibleDescription('Bài sẽ bị bỏ qua.');
  await waitFor(() => expect(within(popup).getByRole('button', { name: 'Huỷ' })).toHaveFocus());
  expect(within(popup).getByRole('checkbox', { name: 'Bận' })).toBeEnabled();
  await user.click(within(popup).getByRole('button', { name: 'Xác nhận' }));
  expect(within(popup).getByRole('checkbox', { name: 'Bận' })).toBeDisabled();
  expect(within(popup).getByRole('button', { name: 'Đang xử lý…' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await user.keyboard('{Escape}');
  expect(popup).toBeVisible();
  rejectAttempt(new Error('Chi tiết nội bộ'));
  expect(await within(popup).findByRole('alert')).toHaveTextContent('Thao tác chưa thành công');
  expect(within(popup).queryByText('Chi tiết nội bộ')).toBeNull();
  await user.click(within(popup).getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(popup).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
  expect(onConfirm).toHaveBeenCalledTimes(2);
});

it('Toast đọc được và hành động Hoàn tác chỉ gọi một lần', async () => {
  const undo = vi.fn();
  function Example() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() => toast.show({ title: 'Đã lưu', onUndo: undo, timeout: 0 })}
      >
        Mở toast
      </button>
    );
  }
  const user = userEvent.setup();
  render(
    <UiProvider>
      <Example />
    </UiProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Mở toast' }));
  expect(
    (await screen.findAllByText('Đã lưu')).some((element) =>
      element.closest('[role="status"], [aria-live]'),
    ),
  ).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  expect(undo).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Hoàn tác' })).toBeNull());
});

it('Sheet mở từ code và yêu cầu đóng khi nhấn Escape', async () => {
  const onOpenChange = vi.fn();
  const user = userEvent.setup();
  const { rerender } = render(
    <Sheet title="Bảng" open={false} onOpenChange={onOpenChange}>
      Nội dung
    </Sheet>,
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  rerender(
    <Sheet title="Bảng" open onOpenChange={onOpenChange}>
      Nội dung
    </Sheet>,
  );
  expect(screen.getByRole('dialog', { name: 'Bảng' })).toBeVisible();
  await user.keyboard('{Escape}');
  expect(onOpenChange).toHaveBeenCalledOnce();
  expect(onOpenChange.mock.calls[0]?.[0]).toBe(false);
});

it.each(['Huỷ', 'Xác nhận'])(
  'ConfirmDialog mở từ code và yêu cầu đóng khi bấm %s',
  async (action) => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    const props = {
      title: 'Bỏ qua bài?',
      description: 'Bài sẽ bị bỏ qua.',
      onOpenChange,
      onConfirm,
    };
    const { rerender } = render(<ConfirmDialog {...props} open={false} />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    rerender(<ConfirmDialog {...props} open />);
    const dialog = screen.getByRole('alertdialog', { name: 'Bỏ qua bài?' });
    await user.click(within(dialog).getByRole('button', { name: action }));
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(onConfirm).toHaveBeenCalledTimes(action === 'Xác nhận' ? 1 : 0);
    expect(dialog).toBeVisible();
  },
);
