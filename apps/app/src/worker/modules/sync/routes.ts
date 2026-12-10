import { SyncStatusSchema } from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { INTERVALS_SYNC_SOURCE } from './scheduled';

export function syncRoutes(
  stateFor: (c: Context<AppEnv>, userId: string) => UserRepos['syncState'],
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/status', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const state = await stateFor(c, session.userId).get(INTERVALS_SYNC_SOURCE);
    const status = SyncStatusSchema.parse({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: state?.lastSyncedAt ?? null,
    });
    return c.json(status);
  });
  return routes;
}
