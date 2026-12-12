import {
  ActivatePlanRequestSchema,
  PlanCursorSchema,
  PlanIdSchema,
  PlanIfMatchSchema,
  PlanPreviewRequestSchema,
  SavePlanRequestSchema,
  type Result,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { parseProfileAttempt } from '../profile';
import type { createPlansService } from './service';

type Service = ReturnType<typeof createPlansService>;
type PlansFor = (c: Context<AppEnv>, userId: string) => Service;
type PlanError = Extract<Awaited<ReturnType<Service['activate']>>, { ok: false }>['error'];

const errors = {
  not_found: [404, 'Không tìm thấy plan.'],
  corrupt_row: [500, 'Không đọc được plan đã lưu.'],
  plan_inputs_unavailable: [409, 'Hãy bổ sung dữ liệu lập plan.'],
  plan_inputs_changed: [409, 'Dữ liệu lập plan đã đổi. Hãy xem lại bản nháp.'],
  plan_generation_failed: [409, 'Chưa sinh được lịch phù hợp với dữ liệu hiện tại.'],
  plan_conflict: [409, 'Trạng thái plan đã đổi. Hãy tải lại trước khi tiếp tục.'],
  plan_blocked: [409, 'Plan có quy tắc Chặn chưa đạt.'],
  stale_revision: [412, 'Bản nháp đã đổi. Hãy tải lại trước khi tiếp tục.'],
} as const;

function respond<T extends object>(
  c: Context<AppEnv>,
  result: Result<T, PlanError>,
  success: 200 | 201 = 200,
) {
  if (result.ok) return c.json(result.value, success);
  const { code, ...details } = result.error;
  const [status, message] = errors[code];
  if (status === 500) c.var.log.error(code);
  return c.json({ error: { code, message }, ...details }, status);
}

export function plansRoutes(serviceFor: PlansFor) {
  const routes = new Hono<AppEnv>();
  const limited = bodyLimit({
    maxSize: 16 * 1024,
    onError: (c) => apiError(c, 413, 'body_too_large', 'Dữ liệu quá lớn'),
  });
  const noSession = (c: Context<AppEnv>) => apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
  const invalid = (c: Context<AppEnv>) =>
    apiError(c, 400, 'invalid_body', 'Dữ liệu plan chưa hợp lệ.');

  routes.get('/', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const values = c.req.queries('cursor');
    const cursor = PlanCursorSchema.optional().safeParse(values?.length === 1 ? values[0] : values);
    if (!cursor.success) return invalid(c);
    return respond(c, await serviceFor(c, session.userId).list(cursor.data));
  });

  routes.get('/:id', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy plan.');
    return respond(c, await serviceFor(c, session.userId).get(id.data));
  });

  routes.post('/preview', limited, async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const attempt = parseProfileAttempt(c);
    const body = PlanPreviewRequestSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    if (!attempt.success || !body.success) return invalid(c);
    return respond(c, await serviceFor(c, session.userId).preview(body.data, attempt.data));
  });

  routes.post('/', limited, async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const attempt = parseProfileAttempt(c);
    const body = SavePlanRequestSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    if (!attempt.success || !body.success) return invalid(c);
    return respond(c, await serviceFor(c, session.userId).save(body.data, attempt.data), 201);
  });

  routes.post('/:id/activate', limited, async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy plan.');
    const body = ActivatePlanRequestSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    const revision = PlanIfMatchSchema.safeParse(c.req.header('If-Match'));
    if (!body.success || !revision.success) return invalid(c);
    return respond(
      c,
      await serviceFor(c, session.userId).activate(
        id.data,
        revision.data,
        body.data.expectedActive,
      ),
    );
  });

  return routes;
}
