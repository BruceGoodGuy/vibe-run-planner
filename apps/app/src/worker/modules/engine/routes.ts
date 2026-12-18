import {
  CrazyPreviewRequestSchema,
  type CrazyPreviewRequest,
  type PlanReadinessBlocked,
  type ProfileRequiredItem,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { parseProfileAttempt, type ProfileService } from '../profile';
import { previewCrazyPlan } from './crazy-service';
import type { PlanCheckSources } from './ports';
import { checkPlanDraft, hashPlanJson } from './service';

type DraftSources = PlanCheckSources | ProfileService;
type DraftSourceFor = (c: Context<AppEnv>, userId: string) => DraftSources | Promise<DraftSources>;

function blockedDraft(c: Context<AppEnv>, requiredItems: readonly ProfileRequiredItem[]) {
  return c.json<PlanReadinessBlocked>(
    {
      error: {
        code: 'plan_inputs_unavailable',
        message: 'Chưa có dữ liệu để lập plan. Hãy bổ sung dữ liệu lập plan.',
      },
      requiredItems: requiredItems.filter(({ status }) => status !== 'ok'),
    },
    409,
  );
}

async function resolveSources(
  c: Context<AppEnv>,
  source: DraftSources,
  race?: CrazyPreviewRequest['race'],
): Promise<PlanCheckSources | Response> {
  const attempt = parseProfileAttempt(c);
  if (!attempt.success)
    return apiError(c, 400, 'invalid_attempt_id', 'Mã lượt lập plan không hợp lệ.');
  if (!('inspect' in source)) return source;
  const { readiness, inputs, today, verificationInputs } = await source.inspect(attempt.data);
  if (readiness.decision === 'blocked') return blockedDraft(c, readiness.requiredItems);
  if (!inputs) return apiError(c, 409, 'plan_inputs_unavailable', 'Chưa có dữ liệu để lập plan.');
  if (race && (race.date !== inputs.race.date || race.distanceM !== inputs.race.distanceM)) {
    // Giờ xuất phát và tổng leo dốc phải thuộc đúng race đang lập nháp.
    return blockedDraft(
      c,
      readiness.requiredItems.map((item) =>
        item.code === 'race'
          ? { ...item, status: 'missing', source: null, observedAt: null }
          : item,
      ),
    );
  }
  return {
    loadInputs: () => Promise.resolve(inputs),
    today: () => today,
    requiredItems: readiness.requiredItems,
    profileRevision: await hashPlanJson(verificationInputs),
  };
}

export function planCheckRoutes(sourcesFor: DraftSourceFor) {
  const routes = new Hono<AppEnv>();

  routes.get('/draft', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');

    const sources = await resolveSources(c, await sourcesFor(c, session.userId));
    if (sources instanceof Response) return sources;
    const draft = await checkPlanDraft(session.userId, sources);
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
  crazy_needs_advanced: [409, 'Crazy mode cần dữ liệu Nâng cao.'],
  no_available_training_day: [409, 'Hãy thêm ít nhất một ngày chạy vào lịch rảnh để lập plan.'],
  race_not_in_future: [400, 'Ngày race phải sau hôm nay.'],
  unsupported_distance: [400, 'Cự ly này chưa được hỗ trợ.'],
  long_run_day_unavailable: [400, 'Ngày chạy dài phải nằm trong lịch rảnh.'],
} as const;

export function crazyPreviewRoutes(sourcesFor: DraftSourceFor) {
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

      const sources = await resolveSources(c, await sourcesFor(c, session.userId), body.data.race);
      if (sources instanceof Response) return sources;
      const preview = await previewCrazyPlan(session.userId, body.data, sources);
      if (preview.ok) {
        const { revision, ...body } = preview.value;
        return c.json(body, 200, { ETag: `"${revision}"` });
      }
      const { error } = preview;
      if (typeof error === 'object') return c.json(error, 409);
      const [status, message] = previewErrors[error];
      return apiError(c, status, error, message);
    },
  );
  return routes;
}
