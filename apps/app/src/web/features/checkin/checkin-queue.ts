import type { CheckinRequest } from '@run-planner/contracts';

/** Một check-in lưu trên máy khi mất mạng, chờ gửi lại. Khoá là `body.clientId`. */
export interface QueuedCheckin {
  readonly activityId: string;
  readonly body: CheckinRequest;
  readonly queuedAt: string;
}

export interface QueueStore {
  all(): Promise<QueuedCheckin[]>;
  put(item: QueuedCheckin): Promise<void>;
  delete(clientId: string): Promise<void>;
  clear(): Promise<void>;
}

/** Kết quả một lần gửi: `sent` xoá khỏi hàng đợi, `retry` giữ lại, `drop` bỏ vì không bao giờ hợp lệ. */
export type SendOutcome = 'sent' | 'retry' | 'drop';

/** Phân loại mã HTTP của lần gửi lại. 401, 429 và lỗi máy chủ thì giữ để gửi sau. */
export function outcomeForStatus(status: number): SendOutcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 400 || status === 404 || status === 413) return 'drop';
  return 'retry';
}

let running: Promise<number> | null = null;

/**
 * Gửi lần lượt các check-in trong hàng đợi, cũ trước. Chỉ một lượt gửi chạy cùng lúc:
 * gọi khi đang gửi thì nhận chung kết quả. Trả số mục còn chờ.
 */
export function flushQueue(
  store: QueueStore,
  send: (item: QueuedCheckin) => Promise<SendOutcome>,
): Promise<number> {
  running ??= (async () => {
    try {
      const items = (await store.all()).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
      let left = items.length;
      for (const item of items) {
        const outcome = await send(item);
        if (outcome === 'retry') break; // Mất mạng hoặc hết phiên: các mục sau cũng sẽ lỗi.
        await store.delete(item.body.clientId);
        left -= 1;
      }
      return left;
    } finally {
      running = null;
    }
  })();
  return running;
}

const DB_NAME = 'run-planner-offline';
const STORE = 'checkins';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'body.clientId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb_open_failed'));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error('indexeddb_tx_failed'));
      tx.onabort = () => reject(tx.error ?? new Error('indexeddb_tx_aborted'));
    });
  } finally {
    db.close();
  }
}

/** Hàng đợi trong IndexedDB của trình duyệt. */
export const idbQueue: QueueStore = {
  all: () => run('readonly', (store) => store.getAll() as IDBRequest<QueuedCheckin[]>),
  put: async (item) => {
    await run('readwrite', (store) => store.put(item));
  },
  delete: async (clientId) => {
    await run('readwrite', (store) => store.delete(clientId));
  },
  clear: async () => {
    if (typeof indexedDB === 'undefined') return;
    await run('readwrite', (store) => store.clear());
  },
};

/** Sự kiện báo hàng đợi vừa đổi, để màn hình cập nhật số mục chờ gửi. */
export const QUEUE_EVENT = 'run-planner:checkin-queue';

export async function enqueueCheckin(activityId: string, body: CheckinRequest, now: Date) {
  await idbQueue.put({ activityId, body, queuedAt: now.toISOString() });
  // iOS có thể xoá dữ liệu web app ít dùng: xin giữ bộ nhớ (PWA.md).
  void navigator.storage?.persist?.().catch(() => false);
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

/** Xoá hàng đợi khi đăng xuất hoặc hết phiên, để người dùng sau trên máy không gửi nhầm. */
export async function clearCheckinQueue(): Promise<void> {
  await idbQueue.clear().catch(() => undefined);
}
