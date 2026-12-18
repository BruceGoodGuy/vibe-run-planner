import { useEffect, useState } from 'react';
import { checkinApi } from './api';
import { flushQueue, idbQueue, QUEUE_EVENT } from './checkin-queue';

/**
 * Gửi hàng đợi check-in offline khi mở app, khi có mạng lại và khi có mục mới.
 * Không dùng Background Sync (iOS không có): chỉ gửi khi app đang mở. Trả số mục còn chờ.
 */
export function useCheckinQueue(online: boolean, userId: string | undefined): number {
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (userId === undefined || typeof indexedDB === 'undefined') return;
    let current = true;
    const sync = () => {
      const work = navigator.onLine
        ? flushQueue(idbQueue, userId, new Date(), (item) => checkinApi.resend(item))
        : idbQueue.all().then((items) => items.filter((item) => item.userId === userId).length);
      void work.then(
        (left) => current && setPending(left),
        () => undefined, // IndexedDB không mở được (chế độ riêng tư): bỏ qua.
      );
    };
    sync();
    window.addEventListener(QUEUE_EVENT, sync);
    return () => {
      current = false;
      window.removeEventListener(QUEUE_EVENT, sync);
    };
  }, [online, userId]);

  return userId === undefined ? 0 : pending;
}
