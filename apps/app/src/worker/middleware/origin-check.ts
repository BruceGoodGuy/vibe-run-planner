import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import { apiError } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD']);

/**
 * Chống CSRF (SECURITY §1): request khác GET/HEAD phải có header `Origin` trùng đúng origin
 * của chính app (scheme + host + cổng). Thiếu, `null` hay khác đều bị 403. Không dùng
 * `hono/csrf` vì nó chỉ kiểm request dạng form, bỏ qua POST JSON.
 */
export function originCheck(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    const origin = c.req.header('Origin');
    if (origin !== new URL(c.req.url).origin) {
      c.var.log.warn('origin_rejected', { method: c.req.method, path: c.req.path });
      return apiError(c, 403, 'forbidden_origin', 'Yêu cầu bị từ chối');
    }
    return next();
  };
}
