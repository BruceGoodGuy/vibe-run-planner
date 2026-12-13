import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { plansApi } from './api';
import { usePlanList } from './use-plan-list';

type ListResult = Awaited<ReturnType<typeof plansApi.list>>;
const available = { data: { active: null, items: [], nextCursor: null } } satisfies ListResult;
const late = { error: { code: 'network', message: 'Phản hồi cũ' } } satisfies ListResult;

async function flush(action: () => void) {
  await act(() => Promise.resolve().then(action));
}

describe('usePlanList', () => {
  let root: Root;
  let list: ReturnType<typeof usePlanList>;

  function Observer({ user }: { user: { id: string } }) {
    const state = usePlanList(user, true);
    useLayoutEffect(() => {
      list = state;
    }, [state]);
    return null;
  }

  async function render(user: { id: string }) {
    await flush(() => root.render(<Observer user={user} />));
  }

  function pendingRequests() {
    const requests: { signal: AbortSignal; resolve: (result: ListResult) => void }[] = [];
    vi.spyOn(plansApi, 'list').mockImplementation((_cursor, signal) => {
      return new Promise((resolve) => requests.push({ signal: signal!, resolve }));
    });
    return requests;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    root = createRoot(document.createElement('div'));
  });

  afterEach(async () => {
    await flush(() => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('bỏ phản hồi A tới sau khi đã tải danh sách của B', async () => {
    const requests = pendingRequests();
    await render({ id: 'A' });
    await render({ id: 'B' });
    expect(requests).toHaveLength(2);
    expect(requests[0]!.signal.aborted).toBe(true);
    await flush(() => requests[1]!.resolve(available));
    await flush(() => requests[0]!.resolve(late));
    expect(list.data).toEqual(available.data);
    expect(list.error).toBeUndefined();
  });

  it('xoá ngay và tải lại khi /me xác nhận cùng người dùng', async () => {
    const requests = pendingRequests();
    await render({ id: 'A' });
    await flush(() => requests[0]!.resolve(available));
    expect(list.data).toEqual(available.data);
    await flush(() => list.clear());
    expect(list.data).toBeUndefined();
    expect(list.activeForSidebar).toBeUndefined();
    await flush(() => list.load());
    expect(requests).toHaveLength(1);

    await render({ id: 'A' });
    expect(requests).toHaveLength(2);
    await flush(() => requests[1]!.resolve(available));
    expect(list.data).toEqual(available.data);
  });

  it('kích hoạt huỷ request cũ và bỏ phản hồi đến muộn', async () => {
    const requests = pendingRequests();
    await render({ id: 'A' });
    await flush(() => list.activated());
    expect(requests).toHaveLength(2);
    expect(requests[0]!.signal.aborted).toBe(true);
    await flush(() => requests[0]!.resolve(late));
    expect(list.error).toBeUndefined();
    expect(list.data).toBeUndefined();
    await flush(() => requests[1]!.resolve(available));
    expect(list.data).toEqual(available.data);
  });
});
