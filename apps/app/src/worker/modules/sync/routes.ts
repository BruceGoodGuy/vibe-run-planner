import { SyncStatusSchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { INTERVALS_SYNC_SOURCE, type SyncStore } from './ports';
import type { WorkoutPush } from './workout-push';

/** Một lượt đồng bộ ngay; `null` khi máy chủ chưa cấu hình nguồn (thiếu key). */
export type PullNow = (() => Promise<unknown>) | null;

export function syncRoutes(
  stateFor: (
    c: Context<AppEnv>,
    userId: string,
  ) => Pick<SyncStore['syncState'], 'get' | 'lastError'>,
  pushFor: (c: Context<AppEnv>, userId: string) => Promise<WorkoutPush>,
  pullFor: (c: Context<AppEnv>, userId: string) => Promise<PullNow>,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  async function status(c: Context<AppEnv>, userId: string) {
    const store = stateFor(c, userId);
    const [state, lastError] = await Promise.all([
      store.get(INTERVALS_SYNC_SOURCE),
      store.lastError(INTERVALS_SYNC_SOURCE),
    ]);
    const parsed = SyncStatusSchema.safeParse({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: state?.lastSyncedAt ?? null,
      lastError,
    });
    return parsed.success ? c.json(parsed.data) : apiError(c, 500, 'internal', 'Lỗi máy chủ');
  }

  routes.get('/status', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    return status(c, session.userId);
  });

  /** Thử lại đồng bộ buổi chạy và sức khoẻ ngay (T62). Lỗi được lưu và trả trong trạng thái. */
  routes.post('/pull', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const pull = await pullFor(c, session.userId);
    if (pull === null) return apiError(c, 409, 'not_configured', 'Chưa cấu hình intervals.icu');
    await pull();
    return status(c, session.userId);
  });

  /** Trạng thái gửi bài tới intervals.icu, và gửi lại các bài lỗi (T18). */
  routes.get('/workouts', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    return c.json(await (await pushFor(c, session.userId)).overview());
  });
  routes.post('/workouts/retry', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    return c.json(await (await pushFor(c, session.userId)).retry());
  });
  return routes;
}
