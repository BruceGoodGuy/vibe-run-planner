import { CrazyPreviewRequestSchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { previewCrazyPlan } from './crazy-service';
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

const previewErrors = {
  plan_inputs_unavailable: [409, 'Chưa có dữ liệu để lập plan. Hãy bổ sung dữ liệu lập plan.'],
  plan_generation_failed: [409, 'Chưa sinh được plan từ dữ liệu hiện có.'],
  missing_hr_reference: [409, 'Chưa có nhịp tim tối đa hoặc nhịp tim ngưỡng để lập plan.'],
  no_available_training_day: [409, 'Hãy thêm ít nhất một ngày chạy vào lịch rảnh để lập plan.'],
  race_not_in_future: [400, 'Ngày race phải sau hôm nay.'],
  unsupported_distance: [400, 'Cự ly này chưa được hỗ trợ.'],
  long_run_day_unavailable: [400, 'Ngày chạy dài phải nằm trong lịch rảnh.'],
} as const;

export function crazyPreviewRoutes(sourcesFor: (c: Context<AppEnv>) => PlanCheckSources | null) {
  const routes = new Hono<AppEnv>();
  routes.post(
    '/preview',
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => apiError(c, 413, 'payload_too_large', 'Dữ liệu quá lớn'),
    }),
    async (c) => {
      const session = c.get('session');
      if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
      const body = CrazyPreviewRequestSchema.safeParse(
        await c.req.json<unknown>().catch(() => undefined),
      );
      if (!body.success)
        return apiError(c, 400, 'invalid_body', 'Cự ly, ngày race hoặc lựa chọn chưa hợp lệ.');

      const preview = await previewCrazyPlan(session.userId, body.data, sourcesFor(c));
      if (preview.ok) return c.json(preview.value);
      const { error } = preview;
      if (typeof error === 'object') return c.json(error, 409);
      const [status, message] = previewErrors[error];
      return apiError(c, status, error, message);
    },
  );
  return routes;
}
