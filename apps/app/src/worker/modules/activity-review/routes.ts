import {
  ActivityHistoryBeforeSchema,
  ActivityHistorySchema,
  ActivityReviewSchema,
  CheckinActivitySchema,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { createActivityReviewService } from './service';

type Service = ReturnType<typeof createActivityReviewService>;
const ActivityIdSchema = CheckinActivitySchema.shape.id;

/**
 * `GET /api/activities/:id` (T24), `GET /api/activities` và `DELETE /api/activities/:id/route`
 * (T67). Gắn dưới `/api`, sau phiên, kiểm Origin và rate limit.
 */
export function activityReviewRoutes(serviceFor: (c: Context<AppEnv>, userId: string) => Service) {
  const routes = new Hono<AppEnv>();
  routes.get('/activities/:id', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const id = ActivityIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy buổi chạy.');
    const result = await serviceFor(c, session.userId).read(id.data);
    if (result.ok) return c.json(ActivityReviewSchema.parse(result.value));
    if (result.error === 'not_found')
      return apiError(c, 404, 'not_found', 'Không tìm thấy buổi chạy.');
    c.var.log.error('activity_review', { error: result.error });
    return apiError(c, 500, 'internal', 'Lỗi máy chủ');
  });
  routes.get('/activities', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const before = ActivityHistoryBeforeSchema.safeParse(c.req.query('before'));
    if (!before.success) return apiError(c, 400, 'invalid_body', 'Tham số không hợp lệ.');
    const result = await serviceFor(c, session.userId).history(before.data);
    if (result.ok) return c.json(ActivityHistorySchema.parse(result.value));
    c.var.log.error('activity_history', { error: result.error });
    return apiError(c, 500, 'internal', 'Lỗi máy chủ');
  });
  routes.delete('/activities/:id/route', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const id = ActivityIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy buổi chạy.');
    const result = await serviceFor(c, session.userId).deleteRoute(id.data);
    if (result.ok) return c.body(null, 204);
    if (result.error === 'not_found')
      return apiError(c, 404, 'not_found', 'Không tìm thấy buổi chạy.');
    c.var.log.error('activity_route_delete', { error: result.error });
    return apiError(c, 500, 'internal', 'Lỗi máy chủ');
  });
  return routes;
}
