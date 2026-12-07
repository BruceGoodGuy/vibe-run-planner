import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import { parseEnv } from '../lib/env';
import { apiError } from '../lib/errors';
import { isApiPath, withHeaders } from '../lib/http';
import { createLogger } from '../lib/log';

/**
 * Host được phép khi `ENV=test`: máy local và TLD `.test` (RFC 2606, không bao giờ phân giải
 * trên internet; test integration dùng `run-planner.test`).
 */
export const isTestHost = (hostname: string): boolean =>
  hostname === 'localhost' ||
  hostname === '127.0.0.1' ||
  hostname === '[::1]' ||
  hostname.endsWith('.test');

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
    const hostname = new URL(c.req.url).hostname;
    if (!config.ok) {
      log.error('invalid_env', { fields: config.error });
      c.res = apiError(c, 500, 'misconfigured', 'Lỗi máy chủ');
    } else if (config.value.mode === 'test' && !isTestHost(hostname)) {
      // Lớp chặn thứ ba cho endpoint test-only: bản build ENV=test lỡ lên một domain thật thì
      // từ chối mọi request thay vì mở /api/__test__/* ra internet.
      log.error('test_mode_on_public_host');
      c.res = apiError(c, 500, 'misconfigured', 'Lỗi máy chủ');
    } else {
      c.set('config', config.value);
      await next();
    }

    if (isApiPath(c.req.path)) {
      log.info('request', { method: c.req.method, path: c.req.path, status: c.res.status });
    }
    const res = withHeaders(c.res, { 'X-Request-Id': requestId });
    c.res = undefined;
    c.res = res;
  };
}
