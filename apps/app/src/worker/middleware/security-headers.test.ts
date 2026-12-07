import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../lib/app-env';
import { fakeEnv, url } from '../testing/fake-env';
import { requestContext } from './request-context';
import { contentSecurityPolicy, securityHeaderValues, securityHeaders } from './security-headers';

// Header bắt buộc theo SECURITY §2 (style-src đã bỏ 'unsafe-inline', T05).
const EXPECTED = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; " +
    "font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; " +
    'frame-src https://challenges.cloudflare.com; ' +
    "worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

function appWith(dev = false) {
  const app = new Hono();
  app.use('*', securityHeaders({ dev }));
  app.get('/api/ok', (c) => c.json({ ok: true }));
  app.get('/api/cached', (c) => {
    c.header('Cache-Control', 'max-age=60');
    return c.json({ ok: true });
  });
  app.get('/api/boom', () => {
    throw new Error('boom');
  });
  app.get('/page', (c) => c.html('<p>x</p>'));
  app.onError((_e, c) => c.json({ error: { code: 'internal', message: 'x' } }, 500));
  return app;
}

const expectSecurityHeaders = (res: Response) => {
  for (const [name, value] of Object.entries(EXPECTED)) {
    expect(res.headers.get(name), name).toBe(value);
  }
};

describe('securityHeaders', () => {
  it('production: CSP không có unsafe-inline', () => {
    expect(contentSecurityPolicy({ dev: false })).not.toContain('unsafe-inline');
    expect(securityHeaderValues({ dev: false })).toEqual(EXPECTED);
  });

  it('dev: chỉ thêm unsafe-inline cho script và style (Vite HMR)', () => {
    const csp = contentSecurityPolicy({ dev: true });
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it.each([
    ['/api/ok', 200],
    ['/page', 200],
    ['/api/khong-co', 404],
    ['/api/boom', 500],
  ])('đặt đủ header trên %s (%i)', async (path, status) => {
    const res = await appWith().request(path);
    expect(res.status).toBe(status);
    expectSecurityHeaders(res);
  });

  it('/api/* mặc định no-store, giữ Cache-Control route đã đặt', async () => {
    expect((await appWith().request('/api/ok')).headers.get('Cache-Control')).toBe('no-store');
    expect((await appWith().request('/api/cached')).headers.get('Cache-Control')).toBe(
      'max-age=60',
    );
    expect((await appWith().request('/page')).headers.get('Cache-Control')).toBeNull();
  });

  it('giữ nguyên status, body và header gốc', async () => {
    const res = await appWith().request('/page');
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toBe('<p>x</p>');
  });
});

describe('securityHeaders: điều kiện nới CSP cho vite dev', () => {
  // Dựng app có requestContext để có config.mode thật từ env.
  const devApp = (mode: string | undefined) => {
    const app = new Hono<AppEnv>();
    app.use('*', securityHeaders({ dev: true }));
    app.use('*', requestContext());
    app.get('*', (c) => c.text('ok'));
    return app.request(url('/'), {}, fakeEnv({ ENV: mode }));
  };

  it.each(['development', 'test'])('vite dev + ENV=%s: nới cho HMR', async (mode) => {
    const csp = (await devApp(mode)).headers.get('Content-Security-Policy');
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it.each([
    ['production', 'production'],
    ['env sai', 'staging'],
    ['thiếu ENV', undefined],
  ])('vite dev + %s: vẫn CSP chặt', async (_name, mode) => {
    const csp = (await devApp(mode)).headers.get('Content-Security-Policy');
    expect(csp).toBe(EXPECTED['Content-Security-Policy']);
  });

  it('bản build (dev=false) luôn chặt, kể cả ENV=development', async () => {
    const app = new Hono<AppEnv>();
    app.use('*', securityHeaders({ dev: false }));
    app.use('*', requestContext());
    app.get('*', (c) => c.text('ok'));
    const res = await app.request(url('/'), {}, fakeEnv({ ENV: 'development' }));
    expect(res.headers.get('Content-Security-Policy')).toBe(EXPECTED['Content-Security-Policy']);
  });
});
