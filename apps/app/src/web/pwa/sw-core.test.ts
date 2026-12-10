import { describe, expect, it } from 'vitest';
import {
  DATA_CACHE,
  STATIC_CACHE,
  canStore,
  createServiceWorker,
  isSkipWaiting,
  routeFor,
  shellCacheName,
  type CacheLike,
  type CacheStorageLike,
} from './sw-core';
import { OFFLINE_DATA_CACHE } from './use-service-worker';

const ORIGIN = 'https://app.test';
const PRECACHE = ['/', '/assets/index-abc.js', '/manifest.webmanifest'];

/** Cache Storage giả trong bộ nhớ, khoá theo URL tuyệt đối như trình duyệt. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href;
  const storage: CacheStorageLike = {
    open(name) {
      let store = stores.get(name);
      if (!store) stores.set(name, (store = new Map<string, Response>()));
      const s = store;
      const cache: CacheLike = {
        match: (r) => Promise.resolve(s.get(key(r))?.clone()),
        put: (r, res) => {
          s.set(key(r), res);
          return Promise.resolve();
        },
        addAll: (requests) => {
          for (const r of requests) s.set(key(r), new Response(`precache ${key(r)}`));
          return Promise.resolve();
        },
      };
      return Promise.resolve(cache);
    },
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name) => Promise.resolve(stores.delete(name)),
  };
  return { storage, stores };
}

function setup(fetchImpl: (request: Request) => Promise<Response>) {
  const { storage, stores } = fakeCaches();
  const calls: string[] = [];
  const sw = createServiceWorker({
    caches: storage,
    fetch: (request) => {
      calls.push(request.url);
      return fetchImpl(request);
    },
    origin: ORIGIN,
    version: 'v1',
    precache: PRECACHE,
    precacheRequest: (url) => new Request(url),
  });
  return { sw, stores, calls };
}

const get = (path: string, mode: RequestMode = 'cors') => ({
  method: 'GET',
  url: `${ORIGIN}${path}`,
  mode,
});
const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', ...headers },
  });
/** Request điều hướng: `new Request` không tạo được mode `navigate` nên gán đè thuộc tính. */
function navigation(path: string): Request {
  const request = new Request(`${ORIGIN}${path}`);
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  return request;
}
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

describe('routeFor', () => {
  const precached = new Set(PRECACHE);

  it('không đụng tới route xác thực, tài khoản, test và mọi API ngoài allowlist', () => {
    for (const path of [
      '/api/auth/me',
      '/api/auth/login/options',
      '/api/account/passkeys',
      '/api/__test__/session',
      '/api/health',
      '/api',
    ]) {
      expect(routeFor(get(path), ORIGIN, precached), path).toBe('bypass');
      expect(routeFor(get(path, 'navigate'), ORIGIN, precached), path).toBe('bypass');
    }
  });

  it('không đụng tới request khác GET và request khác origin', () => {
    expect(routeFor({ ...get('/api/today'), method: 'POST' }, ORIGIN, precached)).toBe('bypass');
    expect(routeFor({ ...get('/'), method: 'HEAD' }, ORIGIN, precached)).toBe('bypass');
    expect(
      routeFor({ method: 'GET', url: 'https://cdn.test/a.js', mode: 'cors' }, ORIGIN, precached),
    ).toBe('bypass');
  });

  it('API trong allowlist dùng network-first, có query thì không', () => {
    expect(routeFor(get('/api/today'), ORIGIN, precached)).toBe('data');
    expect(routeFor(get('/api/plans/active'), ORIGIN, precached)).toBe('data');
    expect(routeFor(get('/api/today?user=x'), ORIGIN, precached)).toBe('bypass');
  });

  it('điều hướng trả app shell; file precache, font và icon có route riêng', () => {
    expect(routeFor(get('/settings/security', 'navigate'), ORIGIN, precached)).toBe('shell');
    expect(routeFor(get('/assets/index-abc.js'), ORIGIN, precached)).toBe('precached');
    expect(routeFor(get('/fonts/be-vietnam-pro-latin-400-normal.woff2'), ORIGIN, precached)).toBe(
      'static',
    );
    expect(routeFor(get('/pwa/pwa-192x192.png'), ORIGIN, precached)).toBe('static');
    // Query tuỳ ý không được tạo mục cache mới.
    expect(routeFor(get('/fonts/a.woff2?v=1'), ORIGIN, precached)).toBe('bypass');
    expect(routeFor(get('/assets/index-abc.js?x'), ORIGIN, precached)).toBe('bypass');
    expect(routeFor(get('/fonts/OFL-BeVietnamPro.txt'), ORIGIN, precached)).toBe('bypass');
    expect(routeFor(get('/sw.js'), ORIGIN, precached)).toBe('bypass');
  });
});

describe('canStore', () => {
  it('chỉ lưu response thành công, không no-store, không đặt cookie', () => {
    expect(canStore(json({ a: 1 }))).toBe(true);
    expect(canStore(json({ a: 1 }, { 'Cache-Control': 'private, no-cache' }))).toBe(true);
    expect(canStore(json({ a: 1 }, { 'Cache-Control': 'no-store' }))).toBe(false);
    expect(canStore(json({ a: 1 }, { 'Cache-Control': 'private, NO-STORE' }))).toBe(false);
    expect(canStore(json({ a: 1 }, { 'Set-Cookie': 'sid=x' }))).toBe(false);
    expect(canStore(new Response('lỗi', { status: 500 }))).toBe(false);
    // Response sau chuyển hướng hoặc opaque (khác origin) không được lưu.
    const redirected = json({ a: 1 });
    Object.defineProperty(redirected, 'redirected', { value: true });
    expect(canStore(redirected)).toBe(false);
    const opaque = json({ a: 1 });
    Object.defineProperty(opaque, 'type', { value: 'opaque' });
    expect(canStore(opaque)).toBe(false);
  });
});

describe('createServiceWorker', () => {
  it('cài: precache đủ danh sách vào cache có phiên bản', async () => {
    const { sw, stores } = setup(offline);
    await sw.install();
    expect([...stores.get(shellCacheName('v1'))!.keys()]).toEqual(
      PRECACHE.map((p) => new URL(p, ORIGIN).href),
    );
  });

  it('kích hoạt: xoá shell bản cũ, giữ dữ liệu, static và cache không thuộc app', async () => {
    const { sw, stores } = setup(offline);
    for (const name of ['rp-shell-v0', shellCacheName('v1'), DATA_CACHE, STATIC_CACHE, 'khac']) {
      stores.set(name, new Map());
    }
    await sw.activate();
    expect([...stores.keys()].sort()).toEqual(
      [DATA_CACHE, STATIC_CACHE, 'khac', shellCacheName('v1')].sort(),
    );
  });

  it('offline: điều hướng tới bất kỳ trang nào cũng mở app shell từ precache', async () => {
    const { sw, calls } = setup(offline);
    await sw.install();
    const res = await sw.handle(navigation('/settings/security'))!.response;
    expect(await res.text()).toBe(`precache ${ORIGIN}/`);
    expect(calls).toEqual([]);
  });

  it('network-first: có mạng thì lưu, mất mạng thì trả bản đã lưu', async () => {
    let online = true;
    const { sw, stores } = setup(() =>
      online ? Promise.resolve(json({ bai: 'Easy 8 km' })) : offline(),
    );
    const first = await sw.handle(new Request(`${ORIGIN}/api/today`))!.response;
    expect(await first.json()).toEqual({ bai: 'Easy 8 km' });
    expect(stores.get(DATA_CACHE)?.size).toBe(1);

    online = false;
    const cached = await sw.handle(new Request(`${ORIGIN}/api/today`))!.response;
    expect(await cached.json()).toEqual({ bai: 'Easy 8 km' });
  });

  it('network-first: response no-store (mặc định của /api) không được lưu', async () => {
    const { sw, stores } = setup(() =>
      Promise.resolve(json({ bai: 'x' }, { 'Cache-Control': 'no-store' })),
    );
    await sw.handle(new Request(`${ORIGIN}/api/today`))!.response;
    expect(stores.get(DATA_CACHE)?.size ?? 0).toBe(0);
  });

  it.each([401, 403])(
    'network-first: server trả %i thì xoá toàn bộ dữ liệu đã lưu',
    async (code) => {
      let status = 200;
      const { sw, stores } = setup(() =>
        Promise.resolve(status === 200 ? json({ bai: 'x' }) : new Response(null, { status })),
      );
      await sw.handle(new Request(`${ORIGIN}/api/plans/active`))!.response;
      expect(stores.has(DATA_CACHE)).toBe(true);
      status = code;
      const res = await sw.handle(new Request(`${ORIGIN}/api/plans/active`))!.response;
      expect(res.status).toBe(code);
      expect(stores.has(DATA_CACHE)).toBe(false);
    },
  );

  it('network-first: mất mạng và chưa có bản lưu thì báo lỗi mạng', async () => {
    const { sw } = setup(offline);
    await expect(sw.handle(new Request(`${ORIGIN}/api/today`))!.response).rejects.toThrow(
      'Failed to fetch',
    );
  });

  it('file precache lấy từ cache, không gọi mạng', async () => {
    const { sw, calls } = setup(offline);
    await sw.install();
    const res = await sw.handle(new Request(`${ORIGIN}/assets/index-abc.js`))!.response;
    expect(await res.text()).toBe(`precache ${ORIGIN}/assets/index-abc.js`);
    expect(calls).toEqual([]);
  });

  it('font: trả bản đã lưu ngay, cập nhật ngầm; mất mạng vẫn trả bản đã lưu', async () => {
    let online = true;
    let body = 'font-1';
    const { sw } = setup(() => (online ? Promise.resolve(new Response(body)) : offline()));
    const url = `${ORIGIN}/fonts/a.woff2`;
    const first = sw.handle(new Request(url))!;
    expect(await (await first.response).text()).toBe('font-1');
    await first.background;

    body = 'font-2';
    const second = sw.handle(new Request(url))!;
    expect(await (await second.response).text()).toBe('font-1');
    await second.background;

    online = false;
    const third = sw.handle(new Request(url))!;
    expect(await (await third.response).text()).toBe('font-2');
    await expect(third.background).resolves.toBeUndefined();
  });

  it('API ngoài allowlist và POST không được xử lý', () => {
    const { sw } = setup(offline);
    expect(sw.handle(new Request(`${ORIGIN}/api/auth/me`))).toBeUndefined();
    expect(sw.handle(new Request(`${ORIGIN}/api/today`, { method: 'POST' }))).toBeUndefined();
  });
});

describe('tin nhắn và tên cache dùng chung', () => {
  it('chỉ nhận SKIP_WAITING', () => {
    expect(isSkipWaiting({ type: 'SKIP_WAITING' })).toBe(true);
    for (const data of [null, 'SKIP_WAITING', { type: 'CLEAR' }, {}]) {
      expect(isSkipWaiting(data)).toBe(false);
    }
  });

  it('tên cache dữ liệu bên app khớp bên service worker', () => {
    expect(OFFLINE_DATA_CACHE).toBe(DATA_CACHE);
  });
});
