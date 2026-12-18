import { describe, expect, it } from 'vitest';
import {
  flushQueue,
  outcomeForStatus,
  type QueuedCheckin,
  type QueueStore,
  type SendOutcome,
} from './checkin-queue';

function memoryStore(items: QueuedCheckin[]): QueueStore & { items: Map<string, QueuedCheckin> } {
  const map = new Map(items.map((item) => [item.body.clientId, item]));
  return {
    items: map,
    all: () => Promise.resolve([...map.values()]),
    put: (item) => {
      map.set(item.body.clientId, item);
      return Promise.resolve();
    },
    delete: (clientId) => {
      map.delete(clientId);
      return Promise.resolve();
    },
    clear: () => {
      map.clear();
      return Promise.resolve();
    },
  };
}

const item = (clientId: string, queuedAt: string): QueuedCheckin => ({
  activityId: 'a1',
  body: { clientId, rpe: 5, pain: [], shoeId: null, note: '' },
  queuedAt,
});

describe('hàng đợi check-in offline', () => {
  it('gửi theo thứ tự cũ trước và xoá mục đã gửi', async () => {
    const store = memoryStore([
      item('b', '2026-12-18T08:00:00.000Z'),
      item('a', '2026-12-18T07:00:00.000Z'),
    ]);
    const sent: string[] = [];
    const left = await flushQueue(store, (entry) => {
      sent.push(entry.body.clientId);
      return Promise.resolve('sent');
    });
    expect(sent).toEqual(['a', 'b']);
    expect(left).toBe(0);
    expect(store.items.size).toBe(0);
  });

  it('lỗi mạng thì dừng và giữ các mục còn lại', async () => {
    const store = memoryStore([
      item('a', '2026-12-18T07:00:00.000Z'),
      item('b', '2026-12-18T08:00:00.000Z'),
    ]);
    const outcomes: SendOutcome[] = ['sent', 'retry'];
    const left = await flushQueue(store, () => Promise.resolve(outcomes.shift()!));
    expect(left).toBe(1);
    expect([...store.items.keys()]).toEqual(['b']);
  });

  it('hai lần gọi cùng lúc chỉ gửi mỗi mục một lần', async () => {
    const store = memoryStore([item('a', '2026-12-18T07:00:00.000Z')]);
    let calls = 0;
    const send = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return 'sent' as const;
    };
    const [first, second] = await Promise.all([flushQueue(store, send), flushQueue(store, send)]);
    expect(calls).toBe(1);
    expect([first, second]).toEqual([0, 0]);
  });

  it('phân loại mã HTTP: lỗi dữ liệu thì bỏ, hết phiên hoặc máy chủ lỗi thì giữ', () => {
    expect(outcomeForStatus(200)).toBe('sent');
    expect(outcomeForStatus(400)).toBe('drop');
    expect(outcomeForStatus(404)).toBe('drop');
    expect(outcomeForStatus(401)).toBe('retry');
    expect(outcomeForStatus(429)).toBe('retry');
    expect(outcomeForStatus(503)).toBe('retry');
  });
});
