import { err } from '@run-planner/contracts';
import { expect, it, vi } from 'vitest';
import { readFit } from './read-fit';

const MAX_FIT_BYTES = 10 * 1024 * 1024;

it('hủy tải theo Content-Length trước khi kéo byte đầu tiên', async () => {
  const pull = vi.fn();
  let finishCancel!: () => void;
  const pendingCancel = new Promise<void>((resolve) => {
    finishCancel = resolve;
  });
  const cancel = vi.fn(() => pendingCancel);
  const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
  try {
    expect(await readFit({ body, contentLength: String(MAX_FIT_BYTES + 1) })).toEqual(
      err('fit_too_large'),
    );
    expect(pull).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  } finally {
    finishCancel();
  }
});

it('đọc đủ FIT đúng 10 MiB theo thứ tự các chunk', async () => {
  const first = new Uint8Array(MAX_FIT_BYTES - 1);
  first[0] = 12;
  first[first.length - 1] = 34;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(first);
      controller.enqueue(new Uint8Array([56]));
      controller.close();
    },
  });
  const result = await readFit({ body, contentLength: String(MAX_FIT_BYTES) });
  if (!result.ok) throw new Error(result.error);
  expect(result.value.byteLength).toBe(MAX_FIT_BYTES);
  expect(result.value[0]).toBe(12);
  expect(Array.from(result.value.subarray(-2))).toEqual([34, 56]);
});

it('giữ lỗi mạng nếu stream ngắt khi tải', async () => {
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new Error('Lỗi truyền dữ liệu'));
    },
  });
  expect(await readFit({ body, contentLength: null })).toEqual(err('network'));
  expect(body.locked).toBe(false);
});

it('từ chối FIT không có byte nào', async () => {
  expect(await readFit({ body: new Blob([]).stream(), contentLength: null })).toEqual(
    err('invalid_response'),
  );
});
