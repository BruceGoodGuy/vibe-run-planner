import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { PlanCheckSources } from './ports';
import { checkPlanDraft } from './service';

export function planCheckRoutes(sourcesFor: (c: Context<AppEnv>) => PlanCheckSources | null) {
  const routes = new Hono<AppEnv>();

  routes.get('/draft', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');

    const draft = await checkPlanDraft(session.userId, sourcesFor(c));
    if (draft.ok) return c.json(draft.value);
    const message =
      draft.error === 'plan_inputs_unavailable'
        ? 'Chưa có dữ liệu để lập plan.'
        : 'Chưa sinh được plan từ dữ liệu hiện có.';
    return apiError(c, 409, draft.error, message);
  });

  return routes;
}
