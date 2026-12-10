/**
 * Entry của service worker, build thành `/sw.js` (plugin `apps/app/build/service-worker.ts`).
 * Logic ở `sw-core.ts`; file này chỉ nối sự kiện của trình duyệt.
 *
 * Không `skipWaiting()` khi cài và không `clients.claim()`: bản mới chờ tới khi người dùng bấm
 * "Cập nhật" (docs/PWA.md, `registerType: prompt`). Trang mở trước khi có service worker chỉ
 * được điều khiển từ lần tải sau.
 */
import { createServiceWorker, isSkipWaiting } from './sw-core';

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
interface ServiceWorkerScope {
  readonly location: Location;
  skipWaiting(): Promise<void>;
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
