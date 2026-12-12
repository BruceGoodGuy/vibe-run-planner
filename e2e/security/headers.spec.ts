import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { PREVIEW_URL } from '../helpers/urls';
import { expectNoSeriousA11yViolations } from '../helpers/a11y';
import { signInForTest } from '../helpers/auth';

/*
 * Header bảo mật (SECURITY §2) trên bản build production. Chạy trên `vite preview` vì
 * `vite dev` cố ý thêm 'unsafe-inline' cho HMR (T05, câu trả lời 7: bỏ 'unsafe-inline'
 * khỏi style-src).
 */
test.use({ baseURL: PREVIEW_URL });

/** Giá trị kỳ vọng chép từ docs/SECURITY.md §2 (đã bỏ 'unsafe-inline' khỏi style-src). */
const EXPECTED_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
};

const EXPECTED_CSP: Record<string, string> = {
  'default-src': "'self'",
  'script-src': "'self' https://challenges.cloudflare.com",
  'style-src': "'self'",
  'font-src': "'self'",
  'img-src': "'self' data: blob:",
  'connect-src': "'self'",
  'frame-src': 'https://challenges.cloudflare.com',
  'worker-src': "'self'",
  'manifest-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'self'",
  'frame-ancestors': "'none'",
};

const FONT_PATH = '/fonts/be-vietnam-pro-vietnamese-400-normal.woff2';

function parseCsp(value: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of value.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources.join(' ');
  }
  return out;
}

function expectSecurityHeaders(res: APIResponse): void {
  const headers = res.headers();
  for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
    expect(headers[name], `${res.url()} → ${name}`).toBe(value);
  }
  const csp = headers['content-security-policy'];
  expect(csp, `${res.url()} → content-security-policy`).toBeDefined();
  expect(parseCsp(csp ?? '')).toEqual(EXPECTED_CSP);
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
}

/** Lấy JS và CSS mà chính trang chủ (bản build) tham chiếu. */
async function assetsFromHome(request: APIRequestContext) {
  const html = await (await request.get('/')).text();
  const script = /<script[^>]*\stype="module"[^>]*\ssrc="([^"]+\.js)"/.exec(html)?.[1];
  const style =
    /<link[^>]*rel="stylesheet"[^>]*href="([^"]+\.css)"|<link[^>]*href="([^"]+\.css)"[^>]*rel="stylesheet"/.exec(
      html,
    );
  return { script, style: style?.[1] ?? style?.[2] };
}

test.describe('Header bảo mật (SECURITY §2)', () => {
  test('trang chủ HTML', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/html');
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('no-cache');
  });

  test('file JS và CSS của bản build', async ({ request }) => {
    const { script, style } = await assetsFromHome(request);
    expect(script, 'HTML trang chủ phải có <script type="module" src="...js">').toBeTruthy();
    expect(style, 'HTML trang chủ phải có <link rel="stylesheet" href="...css">').toBeTruthy();
    expect(script).toMatch(/^\/assets\//);
    expect(style).toMatch(/^\/assets\//);

    const js = await request.get(script!);
    expect(js.status()).toBe(200);
    expect(js.headers()['content-type']).toContain('javascript');
    expectSecurityHeaders(js);
    expect(js.headers()['cache-control']).toBe('public, max-age=31536000, immutable');

    const css = await request.get(style!);
    expect(css.status()).toBe(200);
    expect(css.headers()['content-type']).toContain('text/css');
    expectSecurityHeaders(css);
    expect(css.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('file font tự host', async ({ request }) => {
    const res = await request.get(FONT_PATH);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('font/woff2');
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('public, max-age=2592000');
  });

  test('icon PWA có cache 30 ngày', async ({ request }) => {
    const res = await request.get('/pwa/pwa-192x192.png');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('public, max-age=2592000');
  });

  test('route SPA sâu', async ({ request }) => {
    const res = await request.get('/plan/abc');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/html');
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('no-cache');
  });

  for (const [path, contentType] of [
    ['/sw.js', 'javascript'],
    ['/theme-init.js', 'javascript'],
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/assets/khong-ton-tai.js', 'text/html'],
  ] as const) {
    test(`${path} có no-cache`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain(contentType);
      expectSecurityHeaders(res);
      expect(res.headers()['cache-control']).toBe('no-cache');
    });
  }

  test('/api/health có header và no-store', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('no-store');
  });

  test('response 401 cũng có header và no-store', async ({ request }) => {
    const res = await request.get('/api/plans');
    expect(res.status()).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: 'unauthorized' } });
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('no-store');
  });

  test('API không tồn tại trả 404 có header và no-store khi đã đăng nhập', async ({
    context,
    request,
  }) => {
    const { sessionId } = await signInForTest(context, PREVIEW_URL);
    const res = await request.get('/api/khong-ton-tai', {
      headers: { Cookie: `__Host-session=${sessionId}` },
    });
    expect(res.status()).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'not_found' } });
    expectSecurityHeaders(res);
    expect(res.headers()['cache-control']).toBe('no-store');
  });

  test('CSP chặt không làm hỏng app: render được, không có vi phạm CSP', async ({ page }) => {
    // Ngày mẫu: thứ Năm 17/12/2026 (docs/TESTING.md).
    await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));

    const cspConsole: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/content security policy|refused to/i.test(text)) cspConsole.push(text);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    // Bắt cả sự kiện DOM chuẩn, không phụ thuộc cách từng engine ghi console.
    await page.addInitScript(() => {
      const w = window as unknown as { __cspViolations: string[] };
      w.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        w.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
      });
    });

    const res = await page.goto('/');
    expect(res?.headers()['content-security-policy']).not.toContain('unsafe-inline');
    const heading = (page.viewportSize()?.width ?? 0) < 900 ? 'Run Planner' : 'Đăng nhập';
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    // Font tự host phải nạp được dưới font-src 'self'.
    await page.evaluate(() => document.fonts.ready);
    await expectNoSeriousA11yViolations(page);

    const violations = await page.evaluate(
      () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
    );
    expect(violations).toEqual([]);
    expect(cspConsole).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
