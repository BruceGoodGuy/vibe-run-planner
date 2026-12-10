import { useCallback, useEffect, useState } from 'react';

/** Kiểm bản mới mỗi giờ khi app mở lâu, ngoài lần kiểm mỗi khi app quay lại màn hình. */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Đăng ký `/sw.js` (chỉ bản build) và báo khi có bản mới đang chờ.
 * Không tự tải lại: chỉ `update()` (người dùng bấm "Cập nhật") mới kích hoạt bản mới rồi reload,
 * nên form đang nhập không bị mất (docs/PWA.md, `registerType: prompt`).
 */
export function useServiceWorker() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const container = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let live = true;

    // Chỉ coi là "bản mới" khi trang đang được một service worker điều khiển. Lần cài đầu tiên
    // không có controller nên không hiện banner.
    const offer = (worker: ServiceWorker | null) => {
      if (live && worker && container.controller) setWaiting(worker);
    };
    const onUpdateFound = () => {
      const installing = registration?.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed') offer(installing);
      });
    };
    const check = () => {
      if (document.visibilityState !== 'visible' || !registration) return;
      const reg = registration;
      void reg.update().then(
        () => offer(reg.waiting),
        () => {},
      );
    };

    container
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (!live) return;
        registration = reg;
        offer(reg.waiting);
        reg.addEventListener('updatefound', onUpdateFound);
        // Trình duyệt có thể đã bắt đầu cập nhật trước khi register() resolve: updatefound đã qua.
        if (reg.installing) onUpdateFound();
      })
      .catch(() => {
        // Không đăng ký được (chế độ riêng tư, bị chặn): app vẫn chạy, chỉ không có offline.
      });
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, UPDATE_CHECK_MS);
    return () => {
      live = false;
      registration?.removeEventListener('updatefound', onUpdateFound);
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, []);

  const update = useCallback(() => {
    if (!waiting) return;
    // Bản chờ đã bị thay hoặc đã được tab khác kích hoạt: controllerchange có thể không tới.
    if (waiting.state !== 'installed') return window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, [waiting]);

  return {
    updateReady: waiting !== null,
    update,
    dismissUpdate: useCallback(() => setWaiting(null), []),
  };
}

/** Trùng `DATA_CACHE` của `sw-core.ts` (unit test giữ hai bên khớp). Không import để code app không kéo module của service worker vào bundle. */
export const OFFLINE_DATA_CACHE = 'rp-data-v1';

/** Xoá dữ liệu API đã lưu cho offline. Gọi khi đăng xuất; trình duyệt không có Cache API thì bỏ qua. */
export async function clearOfflineData(): Promise<void> {
  if ('caches' in window) await caches.delete(OFFLINE_DATA_CACHE).catch(() => false);
}
