import {
  PushConfigSchema,
  PushMessageSchema,
  PushSubscriptionInputSchema,
  PushUnsubscribeSchema,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { createNotificationsService } from './service';

type Service = ReturnType<typeof createNotificationsService>;

/** Web Push (T30). Gắn dưới `/api/push`, sau phiên, kiểm Origin và rate limit. */
export function notificationsRoutes(serviceFor: (c: Context<AppEnv>, userId: string) => Service) {
  const routes = new Hono<AppEnv>();
  const userOf = (c: Context<AppEnv>) => c.get('session')?.userId ?? null;
  const noSession = (c: Context<AppEnv>) => apiError(c, 401, 'unauthorized', 'Cần đăng nhập');

  routes.get('/config', (c) => {
    const userId = userOf(c);
    if (!userId) return noSession(c);
    return c.json(PushConfigSchema.parse(serviceFor(c, userId).config()));
  });

  routes.put('/subscription', async (c) => {
    const userId = userOf(c);
    if (!userId) return noSession(c);
    const body = PushSubscriptionInputSchema.safeParse(
      await c.req.json<unknown>().catch(() => null),
    );
    if (!body.success)
      return apiError(c, 400, 'invalid_subscription', 'Trình duyệt này chưa được hỗ trợ.');
    const result = await serviceFor(c, userId).subscribe(body.data);
    if (result.ok) return c.body(null, 204);
    return result.error === 'disabled'
      ? apiError(c, 503, 'push_disabled', 'Máy chủ chưa bật thông báo.')
      : apiError(c, 409, 'endpoint_taken', 'Máy này đang nhận thông báo của tài khoản khác.');
  });

  routes.delete('/subscription', async (c) => {
    const userId = userOf(c);
    if (!userId) return noSession(c);
    const body = PushUnsubscribeSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    if (!body.success) return apiError(c, 400, 'invalid_subscription', 'Yêu cầu không hợp lệ.');
    await serviceFor(c, userId).unsubscribe(body.data.endpoint);
    return c.body(null, 204);
  });

  routes.get('/message', async (c) => {
    const userId = userOf(c);
    if (!userId) return noSession(c);
    return c.json(PushMessageSchema.parse(await serviceFor(c, userId).message()));
  });

  return routes;
}
