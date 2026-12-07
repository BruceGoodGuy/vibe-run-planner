import type { MiddlewareHandler } from 'hono';
import { withHeaders } from '../lib/http';

/**
 * CSP theo SECURITY §2, đã bỏ `'unsafe-inline'` khỏi `style-src` (T05; nới lại ở T07 nếu
 * Turnstile cần). `challenges.cloudflare.com` để sẵn cho Turnstile.
 *
 * `dev`: Vite dev server chèn script inline (react-refresh) và `<style>` bằng JS, nên chỉ khi
 * chạy `vite dev` mới thêm `'unsafe-inline'`. Cờ lấy từ `import.meta.env.DEV`, Vite thay bằng
 * hằng `false` lúc build; `scripts/assert-build-security.cjs` kiểm bản build không có nó.
 */
export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const inline = dev ? " 'unsafe-inline'" : '';
  return [
    "default-src 'self'",
    `script-src 'self' https://challenges.cloudflare.com${inline}`,
    `style-src 'self'${inline}`,
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    'frame-src https://challenges.cloudflare.com',
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function securityHeaderValues({ dev }: { dev: boolean }): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy({ dev }),
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

/**
 * Đặt header bảo mật cho MỌI response: API, HTML, asset, cả response lỗi. Gắn ngoài cùng
 * để chạy sau mọi middleware và `onError`. `/api/*` mặc định `no-store` (dữ liệu cá nhân).
 */
export function securityHeaders({ dev = import.meta.env.DEV } = {}): MiddlewareHandler {
  const headers = securityHeaderValues({ dev });
  return async (c, next) => {
    await next();
    const extra: Record<string, string> = {};
    if (c.req.path.startsWith('/api/') && !c.res.headers.has('Cache-Control')) {
      extra['Cache-Control'] = 'no-store';
    }
    const res = withHeaders(c.res, { ...headers, ...extra });
    c.res = undefined;
    c.res = res;
  };
}
