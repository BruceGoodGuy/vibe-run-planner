import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { createInsightsService } from './service';

type InsightsService = ReturnType<typeof createInsightsService>;

/** `GET /api/insights`: cần phiên; `/api/*` mặc định `no-store`. */
export function insightsRoutes(
  serviceFor: (c: Context<AppEnv>, userId: string) => InsightsService,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const insights = await serviceFor(c, session.userId).read();
    if (!insights.ok) return apiError(c, 500, 'internal', 'Lỗi máy chủ');
    return c.json(insights.value);
  });
  routes.get('/today', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const overview = await serviceFor(c, session.userId).today();
    if (!overview.ok) return apiError(c, 500, 'internal', 'Lỗi máy chủ');
    return c.json(overview.value);
  });
  return routes;
}
