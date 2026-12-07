import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import { parseEnv } from '../lib/env';
import { apiError } from '../lib/errors';
import { withHeaders } from '../lib/http';
import { createLogger } from '../lib/log';

/**
 * Gắn `requestId`, logger và cấu hình đã kiểm vào request. Cấu hình sai thì từ chối (500),
 * không chạy tiếp với giá trị mặc định. Ghi một dòng log cho mỗi request `/api/*`
 * (method, path, status; không có query, header hay cookie).
 */
export function requestContext(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const requestId = crypto.randomUUID();
    const log = createLogger(requestId);
    c.set('requestId', requestId);
    c.set('log', log);

    const config = parseEnv(c.env);
    if (config.ok) {
      c.set('config', config.value);
      await next();
    } else {
      log.error('invalid_env', { fields: config.error });
      c.res = apiError(c, 500, 'misconfigured', 'Lỗi máy chủ');
    }

    if (c.req.path.startsWith('/api/')) {
      log.info('request', { method: c.req.method, path: c.req.path, status: c.res.status });
    }
    const res = withHeaders(c.res, { 'X-Request-Id': requestId });
    c.res = undefined;
    c.res = res;
  };
}
