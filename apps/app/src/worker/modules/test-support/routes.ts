import { Hono } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';

/**
 * `/api/__test__/*`: chỉ hoạt động khi `ENV=test` (e2e, TESTING.md). Ở mọi chế độ khác trả
 * 404 như route không tồn tại. T06/T08 thêm endpoint tạo phiên và dữ liệu.
 */
export function testSupportRoutes(): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.use('*', async (c, next) => {
    if (c.var.config.mode !== 'test') return apiError(c, 404, 'not_found', 'Không tìm thấy');
    return next();
  });
  routes.get('/ping', (c) => c.json({ ok: true }));
  return routes;
}
