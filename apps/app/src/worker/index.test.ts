import { ApiErrorSchema, type WorkerMode } from '@run-planner/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import { ASSET_BODY, ORIGIN, fakeEnv, fakeRateLimit, url } from './testing/fake-env';

const app = createApp();

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** Mọi route `/api/*` đã đăng ký trong app (bỏ middleware), thay tham số bằng giá trị mẫu. */
function registeredApiRoutes(): { method: string; path: string }[] {
  const seen = new Set<string>();
  const routes: { method: string; path: string }[] = [];
  for (const route of app.routes) {
    if (!route.path.startsWith('/api/') || route.path.endsWith('/*')) continue;
    const path = route.path.replace(/:[^/]+/g, 'x');
    const methods = route.method === 'ALL' ? METHODS : [route.method];
    for (const method of methods) {
      const key = `${method} ${path}`;
      if (!seen.has(key)) routes.push({ method, path });
      seen.add(key);
    }
  }
  return routes;
}

const call = (path: string, init: RequestInit = {}, env = fakeEnv()) =>
  app.request(url(path), init, env);

describe('composition: mặc định chặn', () => {
  it('bộ duyệt thấy route thật của app', () => {
    expect(registeredApiRoutes()).toEqual(
      expect.arrayContaining([
        { method: 'GET', path: '/api/health' },
        { method: 'GET', path: '/api/__test__/ping' },
      ]),
    );
  });

  // Viết cứng, không tính bằng isPublicRoute: thêm route công khai phải sửa test này.
  const PUBLIC = [
    'GET /api/health',
    'POST /api/auth/setup/options',
    'POST /api/auth/setup/verify',
    'POST /api/auth/login/options',
    'POST /api/auth/login/verify',
    'GET /api/auth/recovery/config',
    'POST /api/auth/recovery',
    'POST /api/auth/recovery/passkey/options',
    'POST /api/auth/recovery/passkey/verify',
    'POST /api/auth/logout',
  ];
  const EXPECTED_PUBLIC: Record<WorkerMode, readonly string[]> = {
    production: PUBLIC,
    development: PUBLIC,
    test: [
      ...PUBLIC,
      'GET /api/__test__/ping',
      'POST /api/__test__/session',
      'POST /api/__test__/passkey',
      'POST /api/__test__/reset-auth',
    ],
  };

  it.each(['production', 'development', 'test'] as const)(
    'ENV=%s: mọi route /api/* ngoài allowlist trả 401 khi không có phiên',
    async (mode) => {
      for (const { method, path } of registeredApiRoutes()) {
        const res = await call(
          path,
          { method, headers: { Origin: ORIGIN } },
          fakeEnv({ ENV: mode }),
        );
        // Route công khai đi tiếp vào handler (body rỗng, D1 giả nên có thể 400/500), không bị 401.
        if (EXPECTED_PUBLIC[mode].includes(`${method} ${path}`)) {
          expect(res.status, `${mode} ${method} ${path}`).not.toBe(401);
        } else {
          expect(res.status, `${mode} ${method} ${path}`).toBe(401);
        }
      }
    },
  );

  it.each(['/api/khong-co', '/api', '/api/', '/api/health/', '/api/health/x'])(
    'route không tồn tại %s cũng 401 (không lộ route nào có)',
    async (path) => {
      const res = await call(path);
      expect(res.status).toBe(401);
      expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('unauthorized');
    },
  );

  it('POST /api/health: thiếu Origin 403, cùng Origin 401 (không có trong allowlist)', async () => {
    expect((await call('/api/health', { method: 'POST' })).status).toBe(403);
    expect(
      (await call('/api/health', { method: 'POST', headers: { Origin: ORIGIN } })).status,
    ).toBe(401);
  });
});

describe('composition: header và lỗi', () => {
  it('trang SPA lấy từ ASSETS, có CSP và X-Request-Id', async () => {
    const res = await call('/plan/123');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(ASSET_BODY);
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('Cache-Control')).toBe('no-cache');
    expect(res.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('thêm cache cho asset theo pathname và giữ header bảo mật', async () => {
    const path = '/assets/app-abc.js?v=2';
    const fetch = vi.fn((request: Request) => {
      expect(request.url).toBe(url(path));
      return Promise.resolve(
        new Response('export {};', {
          headers: {
            'Content-Type': 'text/javascript',
            'Cache-Control': 'max-age=0, must-revalidate',
            ETag: '"abc"',
          },
        }),
      );
    });
    const res = await call(path, {}, fakeEnv({ ASSETS: { fetch } }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('export {};');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('ETag')).toBe('"abc"');
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains',
    );
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(['max-age=0, must-revalidate', null])(
    'bỏ Cache-Control của ASSETS trên 304 (%s)',
    async (cacheControl) => {
      const headers = new Headers({ ETag: '"abc"' });
      if (cacheControl !== null) headers.set('Cache-Control', cacheControl);
      const fetch = () => Promise.resolve(new Response(null, { status: 304, headers }));
      const res = await call('/assets/app-abc.js', {}, fakeEnv({ ASSETS: { fetch } }));
      expect(res.status).toBe(304);
      expect(res.headers.has('Cache-Control')).toBe(false);
      expect(res.headers.get('ETag')).toBe('"abc"');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.body).toBeNull();
    },
  );

  it.each([
    ['/api/health?path=/assets/app.js', 200],
    ['/api/khong-co.js', 401],
  ])('không gọi ASSETS cho %s (%i)', async (path, status) => {
    const fetch = vi.fn();
    const res = await call(path, {}, fakeEnv({ ASSETS: { fetch } }));
    expect(res.status).toBe(status);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('mỗi request một requestId khác nhau', async () => {
    const a = (await call('/api/health')).headers.get('X-Request-Id');
    const b = (await call('/api/health')).headers.get('X-Request-Id');
    expect(a).not.toBe(b);
  });

  it.each([
    ['401', '/api/plans', {}],
    ['403', '/api/plans', { method: 'POST' }],
  ])('response %s vẫn có header bảo mật và no-store', async (_s, path, init) => {
    const res = await call(path, init);
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('env sai thì 500 (fail closed), vẫn có header bảo mật', async () => {
    const res = await call('/api/health', {}, fakeEnv({ ENV: 'staging' }));
    expect(res.status).toBe(500);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('misconfigured');
    expect(res.headers.get('Strict-Transport-Security')).toContain('max-age=63072000');
  });

  it('API lỗi 500 vẫn có no-store', async () => {
    const res = await call('/api/health', {}, fakeEnv({ ENV: 'staging' }));
    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rate limit chạy trước kiểm phiên', async () => {
    const env = fakeEnv({
      RATE_LIMIT_API: { limit: () => Promise.resolve({ success: false }) },
    });
    const res = await call('/api/plans', {}, env);
    expect(res.status).toBe(429);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('endpoint test-only', () => {
  it('ENV=test: /api/__test__/ping trả 200', async () => {
    const res = await call('/api/__test__/ping', {}, fakeEnv({ ENV: 'test' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it.each(['production', 'development'])('ENV=%s: không dùng được (401)', async (mode) => {
    const res = await call('/api/__test__/ping', {}, fakeEnv({ ENV: mode }));
    expect(res.status).toBe(401);
  });
});

describe('ENV=test chỉ chạy trên host local', () => {
  it.each([
    'https://vibe-run-planner.khoauth.workers.dev',
    'https://vibe-run-planner-test.khoauth.workers.dev',
    'https://example.com',
    'https://localhost.evil.example',
  ])('host %s với ENV=test bị từ chối (500)', async (origin) => {
    const res = await app.request(`${origin}/api/__test__/ping`, {}, fakeEnv({ ENV: 'test' }));
    expect(res.status).toBe(500);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('misconfigured');
  });

  it.each(['http://localhost:4173', 'http://127.0.0.1:5173', 'https://run-planner.test'])(
    'host %s với ENV=test được phục vụ',
    async (origin) => {
      const res = await app.request(`${origin}/api/__test__/ping`, {}, fakeEnv({ ENV: 'test' }));
      expect(res.status).toBe(200);
    },
  );

  it('ENV=production trên domain thật chạy bình thường', async () => {
    const res = await app.request(
      'https://vibe-run-planner.khoauth.workers.dev/api/health',
      {},
      fakeEnv(),
    );
    expect(res.status).toBe(200);
  });
});

describe('/api không có dấu / cuối', () => {
  it('cũng bị rate limit, chặn phiên và no-store', async () => {
    const limiter = fakeRateLimit();
    const res = await call('/api', {}, fakeEnv({ RATE_LIMIT_API: limiter }));
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(limiter.keys).toEqual(['api:unknown']);
  });
});
