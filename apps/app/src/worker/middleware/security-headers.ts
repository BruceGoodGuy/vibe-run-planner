import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import { isApiPath, withHeaders } from '../lib/http';

/**
 * CSP theo SECURITY §2, đã bỏ `'unsafe-inline'` khỏi `style-src` (T05; nới lại ở T07 nếu
 * Turnstile cần). `challenges.cloudflare.com` để sẵn cho Turnstile.
 *
 * `dev`: Vite dev server chèn script inline (react-refresh) và `<style>` bằng JS, nên chỉ khi
 * chạy `vite dev` mới thêm `'unsafe-inline'`. Xem điều kiện ở `securityHeaders`.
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
 *
 * CSP chỉ nới khi CẢ HAI cùng đúng: bản chạy bằng `vite dev` (`import.meta.env.DEV`, Vite thay
 * bằng hằng `false` lúc build) VÀ `ENV` đã kiểm khác `production`. Env sai hay thiếu thì dùng
 * CSP chặt. `e2e/security/headers.spec.ts` kiểm CSP thật trên bản build.
 */
export function securityHeaders({ dev = import.meta.env.DEV } = {}): MiddlewareHandler<AppEnv> {
  const strict = securityHeaderValues({ dev: false });
  const relaxed = securityHeaderValues({ dev: true });
  return async (c, next) => {
    await next();
    const mode = c.get('config')?.mode;
    const headers = dev && mode !== undefined && mode !== 'production' ? relaxed : strict;
    const extra: Record<string, string> = {};
    if (isApiPath(c.req.path) && !c.res.headers.has('Cache-Control')) {
      extra['Cache-Control'] = 'no-store';
    }
    const res = withHeaders(c.res, { ...headers, ...extra });
    c.res = undefined;
    c.res = res;
  };
}
