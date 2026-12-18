import type { CheckinRequest } from '@run-planner/contracts';

/** Một check-in lưu trên máy khi mất mạng, chờ gửi lại. Khoá là `body.clientId`. */
export interface QueuedCheckin {
  /** Người dùng đã tạo check-in; chỉ gửi bằng phiên của đúng người này. */
  readonly userId: string;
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

/**
 * Kết quả một lần gửi: `sent` xoá khỏi hàng đợi; `retry` giữ lại và dừng lượt (mất mạng, 429, lỗi
 * máy chủ); `auth` hết phiên hoặc bị từ chối, xoá cả hàng đợi; `drop` bỏ vì không bao giờ hợp lệ.
 */
export type SendOutcome = 'sent' | 'retry' | 'auth' | 'drop';

export function outcomeForStatus(status: number): SendOutcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 401 || status === 403) return 'auth';
  if (status === 429 || status >= 500) return 'retry';
  return 'drop';
}

/** Mục chờ quá 7 ngày thì bỏ, không giữ dữ liệu đau và ghi chú trên máy vô thời hạn. */
export const QUEUE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let running: Promise<number> | null = null;

/**
 * Gửi lần lượt các check-in của `userId`, cũ trước. Mục của người khác hoặc quá hạn thì xoá, không
 * gửi. Chỉ một lượt gửi chạy cùng lúc: gọi khi đang gửi thì nhận chung kết quả. Trả số mục còn chờ.
 */
export function flushQueue(
  store: QueueStore,
  userId: string,
  now: Date,
  send: (item: QueuedCheckin) => Promise<SendOutcome>,
): Promise<number> {
  running ??= (async () => {
    try {
      const oldest = now.getTime() - QUEUE_MAX_AGE_MS;
      const items = (await store.all()).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
      let left = 0;
      for (const [index, item] of items.entries()) {
        if (item.userId !== userId || Date.parse(item.queuedAt) < oldest) {
          await store.delete(item.body.clientId);
          continue;
        }
        const outcome = await send(item);
        if (outcome === 'auth') {
          await store.clear();
          return 0;
        }
        if (outcome === 'retry') {
          left = items.slice(index).filter((rest) => rest.userId === userId).length;
          break;
        }
        await store.delete(item.body.clientId);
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

export async function enqueueCheckin(
  userId: string,
  activityId: string,
  body: CheckinRequest,
  now: Date,
) {
  await idbQueue.put({ userId, activityId, body, queuedAt: now.toISOString() });
  // iOS có thể xoá dữ liệu web app ít dùng: xin giữ bộ nhớ (PWA.md).
  void navigator.storage?.persist?.().catch(() => false);
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

/** Xoá hàng đợi khi đăng xuất hoặc hết phiên, để người dùng sau trên máy không gửi nhầm. */
export async function clearCheckinQueue(): Promise<void> {
  await idbQueue.clear().catch(() => undefined);
}
