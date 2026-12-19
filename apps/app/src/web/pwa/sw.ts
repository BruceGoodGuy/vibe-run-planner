/**
 * Entry của service worker, build thành `/sw.js` (plugin `apps/app/build/service-worker.ts`).
 * Logic ở `sw-core.ts`; file này chỉ nối sự kiện của trình duyệt.
 *
 * Không `skipWaiting()` khi cài và không `clients.claim()`: bản mới chờ tới khi người dùng bấm
 * "Cập nhật" (docs/PWA.md, `registerType: prompt`). Trang mở trước khi có service worker chỉ
 * được điều khiển từ lần tải sau.
 */
import { createServiceWorker, isSkipWaiting } from './sw-core';
import { fetchNotice, noticeUrl } from './sw-push';

/** Plugin build thay bằng `{ version, precache }` của bản build. */
declare const __RP_SW_BUILD__: { readonly version: string; readonly precache: string[] };

// Lib DOM không có kiểu của service worker; khai báo phần cần dùng.
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface MessageEventLike extends ExtendableEvent {
  readonly data: unknown;
}
interface NotificationEventLike extends ExtendableEvent {
  readonly notification: { readonly data: unknown; close(): void };
}
interface WindowClientLike {
  readonly url: string;
  focus(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
}
interface ServiceWorkerScope {
  readonly location: Location;
  readonly registration: {
    showNotification(
      title: string,
      options: { body: string; data: unknown; icon: string; badge: string; tag: string },
    ): Promise<void>;
  };
  readonly clients: {
    matchAll(options: {
      type: 'window';
      includeUncontrolled: boolean;
    }): Promise<readonly WindowClientLike[]>;
    openWindow(url: string): Promise<unknown>;
  };
  readonly navigator: { setAppBadge?(count: number): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'push', listener: (event: ExtendableEvent) => void): void;
  addEventListener(
    type: 'notificationclick',
    listener: (event: NotificationEventLike) => void,
  ): void;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
}

const scope = self as unknown as ServiceWorkerScope;
const build = __RP_SW_BUILD__;
const sw = createServiceWorker({
  caches,
  fetch: (request) => fetch(request),
  origin: scope.location.origin,
  version: build.version,
  precache: build.precache,
});

scope.addEventListener('install', (event) => event.waitUntil(sw.install()));
scope.addEventListener('activate', (event) => event.waitUntil(sw.activate()));

scope.addEventListener('fetch', (event) => {
  const handled = sw.handle(event.request);
  if (!handled) return;
  event.respondWith(handled.response);
  if (handled.background) event.waitUntil(handled.background);
});

scope.addEventListener('message', (event) => {
  if (isSkipWaiting(event.data)) event.waitUntil(scope.skipWaiting());
});

// Web Push (T30): luôn hiện thông báo cho mỗi push, như iOS yêu cầu.
scope.addEventListener('push', (event) => {
  event.waitUntil(
    fetchNotice((request) => fetch(request), scope.location.origin).then(async (notice) => {
      if (notice.badge !== null) await scope.navigator.setAppBadge?.(notice.badge).catch(() => {});
      await scope.registration.showNotification(notice.title, {
        body: notice.body,
        data: { url: notice.url },
        icon: '/pwa/pwa-192x192.png',
        badge: '/pwa/pwa-192x192.png',
        tag: 'run-planner',
      });
    }),
  );
});

scope.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = noticeUrl(event.notification.data, scope.location.origin);
  event.waitUntil(
    scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return scope.clients.openWindow(url);
      await open.focus();
      return open.navigate(url);
    }),
  );
});
