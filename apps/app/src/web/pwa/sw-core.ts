/**
 * Lõi service worker (T03), viết tay bằng Service Worker API chuẩn, không Workbox.
 * Chỉ `sw.ts` import file này. Code của app KHÔNG được import nó: hai entry chung một module thì
 * bundler tách chunk dùng chung và `sw.js` sẽ có `import`, không chạy được như script cổ điển
 * (plugin `apps/app/build/service-worker.ts` báo lỗi build nếu xảy ra).
 */

/** Cache dữ liệu API: xoá khi đăng xuất (`clearOfflineData`), khi server trả 401/403. */
export const DATA_CACHE = 'rp-data-v1';
/** Font và icon tự host: dùng lại bản đã có, cập nhật ngầm (stale-while-revalidate). */
export const STATIC_CACHE = 'rp-static-v1';
/** App shell của một bản build: tên có phiên bản, bản cũ bị xoá khi bản mới kích hoạt. */
export const shellCacheName = (version: string) => `rp-shell-${version}`;
const CACHE_PREFIX = 'rp-';

/**
 * Route API được phép cache, chiến lược network-first. Server bật bằng cách KHÔNG gửi
 * `Cache-Control: no-store` (mặc định của `/api/*`). T03 chưa có route nào bật; T25/T26/T31 bật.
 * Mọi route API khác (`/api/auth/*`, `/api/account/*`, `/api/__test__/*`...) đi thẳng ra mạng.
 */
export const DATA_ROUTES: ReadonlySet<string> = new Set(['/api/today', '/api/plans/active']);
const STATIC_ROUTE = /^\/(?:fonts\/[\w.-]+\.woff2|pwa\/[\w.-]+\.(?:png|svg))$/;

export type Route = 'shell' | 'precached' | 'static' | 'data' | 'bypass';

export interface RequestInfo {
  readonly method: string;
  readonly url: string;
  readonly mode: string;
}

/** Chọn cách xử lý một request. `bypass`: service worker không đụng tới, trình duyệt tự gửi. */
export function routeFor(req: RequestInfo, origin: string, precached: ReadonlySet<string>): Route {
  if (req.method !== 'GET') return 'bypass';
  const url = new URL(req.url);
  if (url.origin !== origin) return 'bypass';
  const path = url.pathname;
  if (path === '/api' || path.startsWith('/api/')) {
    return DATA_ROUTES.has(path) && url.search === '' ? 'data' : 'bypass';
  }
  if (req.mode === 'navigate') return 'shell';
  // Có query thì không dùng cache: khoá cache là cả URL, query tuỳ ý làm phình cache.
  if (url.search !== '') return 'bypass';
  if (precached.has(path)) return 'precached';
  if (STATIC_ROUTE.test(path)) return 'static';
  return 'bypass';
}

/**
 * Response được phép lưu: 200–299, cùng origin, không `no-store`, không đặt cookie.
 * Trình duyệt lọc `Set-Cookie` khỏi response trong service worker, nên điều kiện chính là
 * allowlist route cộng `no-store`; kiểm `Set-Cookie` chỉ để chặn thêm.
 */
export function canStore(res: Response): boolean {
  // `basic`: fetch cùng origin; `default`: response tự tạo. Loại opaque, cors, error.
  if (!res.ok || (res.type !== 'basic' && res.type !== 'default') || res.redirected) return false;
  if (res.headers.has('Set-Cookie')) return false;
  return !/\bno-store\b/i.test(res.headers.get('Cache-Control') ?? '');
}

/** Phần của Cache Storage mà service worker dùng; test thay bằng bản giả. */
export interface CacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
  addAll(requests: ReadonlyArray<Request>): Promise<void>;
}
export interface CacheStorageLike {
  open(name: string): Promise<CacheLike>;
  keys(): Promise<string[]>;
  delete(name: string): Promise<boolean>;
}

export interface SwDeps {
  readonly caches: CacheStorageLike;
  readonly fetch: (request: Request) => Promise<Response>;
  readonly origin: string;
  readonly version: string;
  /** Đường dẫn precache; `/` là `index.html` (tránh `/index.html` bị chuyển hướng về `/`). */
  readonly precache: ReadonlyArray<string>;
  /** Tạo request precache. Mặc định `cache: 'reload'` để bỏ qua HTTP cache (workerd không hỗ trợ). */
  readonly precacheRequest?: (url: string) => Request;
}

const reloadRequest = (url: string) => new Request(url, { cache: 'reload' });

/** Kết quả xử lý một request: response trả về và việc nền cần `waitUntil`. */
export interface Handled {
  readonly response: Promise<Response>;
  readonly background?: Promise<unknown>;
}

export function createServiceWorker(deps: SwDeps) {
  const shell = shellCacheName(deps.version);
  const precached = new Set(deps.precache);

  async function fromShell(key: string, request: Request): Promise<Response> {
    const hit = await (await deps.caches.open(shell)).match(new URL(key, deps.origin).href);
    return hit ?? deps.fetch(request);
  }

  function staleWhileRevalidate(request: Request): Handled {
    const cache = deps.caches.open(STATIC_CACHE);
    const network = deps.fetch(request).then(async (res) => {
      if (canStore(res)) await (await cache).put(request, res.clone());
      return res;
    });
    const response = cache.then((c) => c.match(request)).then((hit) => hit ?? network);
    // Lỗi mạng của lần cập nhật nền không làm hỏng response đã lấy từ cache.
    return { response, background: network.catch(() => undefined) };
  }

  async function networkFirst(request: Request): Promise<Response> {
    const cache = await deps.caches.open(DATA_CACHE);
    let res: Response;
    try {
      res = await deps.fetch(request);
    } catch (error) {
      const hit = await cache.match(request);
      if (hit) return hit;
      throw error;
    }
    if (res.status === 401 || res.status === 403) {
      // Phiên hết hoặc bị thu hồi: bỏ toàn bộ dữ liệu đã lưu, không để lại cho người cầm máy.
      await deps.caches.delete(DATA_CACHE);
    } else if (canStore(res)) {
      await cache.put(request, res.clone());
    }
    return res;
  }

  const route = (req: RequestInfo) => routeFor(req, deps.origin, precached);

  return {
    routeFor: route,

    async install(): Promise<void> {
      const cache = await deps.caches.open(shell);
      // `reload`: bỏ qua HTTP cache để không precache nhầm bản cũ.
      const toRequest = deps.precacheRequest ?? reloadRequest;
      await cache.addAll(deps.precache.map((path) => toRequest(new URL(path, deps.origin).href)));
    },

    /** Xoá cache của bản cũ và cache không còn dùng. Giữ dữ liệu và font, icon. */
    async activate(): Promise<void> {
      const keep = new Set([shell, DATA_CACHE, STATIC_CACHE]);
      const names = await deps.caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name))
          .map((name) => deps.caches.delete(name)),
      );
    },

    /** Trả `undefined` khi không xử lý: trình duyệt gửi request như không có service worker. */
    handle(request: Request): Handled | undefined {
      switch (route(request)) {
        case 'shell':
          return { response: fromShell('/', request) };
        case 'precached':
          return { response: fromShell(new URL(request.url).pathname, request) };
        case 'static':
          return staleWhileRevalidate(request);
        case 'data':
          return { response: networkFirst(request) };
        case 'bypass':
          return undefined;
      }
    },
  };
}

export type ServiceWorkerCore = ReturnType<typeof createServiceWorker>;

/** App gửi `{ type: 'SKIP_WAITING' }` khi người dùng bấm "Cập nhật". */
export function isSkipWaiting(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === 'SKIP_WAITING'
  );
}
