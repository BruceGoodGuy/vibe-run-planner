import { ActivityReviewSchema, CheckinActivitySchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { createActivityReviewService } from './service';

type Service = ReturnType<typeof createActivityReviewService>;
const ActivityIdSchema = CheckinActivitySchema.shape.id;

/** `GET /api/activities/:id` (T24). Gắn dưới `/api`, sau phiên và rate limit. */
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
  return routes;
}
