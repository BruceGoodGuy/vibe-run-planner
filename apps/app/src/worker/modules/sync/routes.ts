import { SyncStatusSchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { INTERVALS_SYNC_SOURCE, type SyncStore } from './ports';

export function syncRoutes(
  stateFor: (c: Context<AppEnv>, userId: string) => Pick<SyncStore['syncState'], 'get'>,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/status', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const state = await stateFor(c, session.userId).get(INTERVALS_SYNC_SOURCE);
    const status = SyncStatusSchema.safeParse({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: state?.lastSyncedAt ?? null,
    });
    if (!status.success) return apiError(c, 500, 'internal', 'Lỗi máy chủ');
    return c.json(status.data);
  });
  return routes;
}
