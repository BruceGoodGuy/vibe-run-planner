import {
  ActivatePlanRequestSchema,
  PlanCursorSchema,
  PlanIdSchema,
  LocalDateSchema,
  PlanIfMatchSchema,
  PlanPreviewRequestSchema,
  SavePlanRequestSchema,
  WeekRescheduleSchema,
  WorkoutEditSchema,
  err,
  type Result,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { parseProfileAttempt } from '../profile';
import { readImportBody } from './import-body';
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
  invalid_import: [400, 'Dữ liệu import chưa hợp lệ.'],
  stale_revision: [412, 'Plan đã đổi. Hãy tải lại trước khi tiếp tục.'],
  invalid_edit: [400, 'Bài tập sau khi sửa chưa hợp lệ.'],
  plan_archived: [409, 'Plan đã lưu trữ nên không sửa được.'],
  plan_par_q_positive: [
    409,
    'PAR-Q trong hồ sơ cần ý kiến bác sĩ nên chưa sửa được bài. Hãy lập plan chạy nhẹ.',
  ],
  workout_not_found: [404, 'Không tìm thấy bài tập.'],
  week_not_found: [404, 'Không tìm thấy tuần này trong plan.'],
  workout_past: [409, 'Bài đã qua ngày nên không sửa được.'],
  workout_locked: [409, 'Bài test do app xếp nên không sửa được.'],
  plan_active: [409, 'Plan đang áp dụng nên chưa xoá được. Hãy huỷ plan trước.'],
  plan_pushing: [409, 'Đang gỡ bài của plan khỏi intervals.icu. Hãy thử lại sau ít phút.'],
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

/** `onScheduleChanged` chạy sau khi lịch của plan đang áp dụng đã đổi, không giữ phản hồi lại. */
export function plansRoutes(
  serviceFor: PlansFor,
  onScheduleChanged: (c: Context<AppEnv>, userId: string) => void,
) {
  const routes = new Hono<AppEnv>();
  const limited = bodyLimit({
    maxSize: 16 * 1024,
    onError: (c) => apiError(c, 413, 'body_too_large', 'Dữ liệu quá lớn'),
  });
  const noSession = (c: Context<AppEnv>) => apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
  const invalid = (c: Context<AppEnv>) =>
    apiError(c, 400, 'invalid_body', 'Dữ liệu plan chưa hợp lệ.');

  for (const mode of ['preview', 'save'] as const) {
    routes.post(mode === 'preview' ? '/import/preview' : '/import', async (c) => {
      const session = c.get('session');
      if (!session) return noSession(c);
      const attempt = parseProfileAttempt(c);
      const revision = PlanIfMatchSchema.safeParse(c.req.header('If-Match'));
      const saveId = PlanIdSchema.safeParse(c.req.header('Idempotency-Key'));
      if (!attempt.success || (mode === 'save' && (!revision.success || !saveId.success)))
        return invalid(c);
      const body = await readImportBody(c.req.raw.body);
      if (!body.ok) {
        const { error } = body;
        if (error.code === 'body_too_large')
          return apiError(c, 413, error.code, 'JSON vượt quá 256 KiB.');
        if (error.code === 'invalid_json')
          return apiError(c, 400, error.code, 'JSON hoặc mã hoá UTF-8 không hợp lệ.');
        return respond(c, err(error));
      }
      const service = serviceFor(c, session.userId);
      return mode === 'save' && revision.success && saveId.success
        ? respond(
            c,
            await service.saveImport(body.value, saveId.data, revision.data, attempt.data),
            201,
          )
        : respond(c, await service.preview({ kind: 'import', document: body.value }, attempt.data));
    });
  }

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

  routes.delete('/:id', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy plan.');
    const removed = await serviceFor(c, session.userId).remove(id.data);
    return removed.ok ? c.body(null, 204) : respond(c, removed);
  });

  routes.post('/:id/cancel', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return apiError(c, 404, 'not_found', 'Không tìm thấy plan.');
    const cancelled = await serviceFor(c, session.userId).cancel(id.data);
    if (!cancelled.ok) return respond(c, cancelled);
    // Lượt gửi gỡ bài từ hôm nay của plan vừa huỷ khỏi intervals.icu.
    onScheduleChanged(c, session.userId);
    return c.body(null, 204);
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
    const activated = await serviceFor(c, session.userId).activate(
      id.data,
      revision.data,
      body.data.expectedActive,
    );
    if (activated.ok) onScheduleChanged(c, session.userId);
    return respond(c, activated);
  });

  const workoutIds = (c: Context<AppEnv>) => {
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    const workoutId = PlanIdSchema.safeParse(c.req.param('workoutId'));
    return id.success && workoutId.success ? { id: id.data, workoutId: workoutId.data } : null;
  };

  routes.get('/:id/workouts/:workoutId', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const ids = workoutIds(c);
    if (!ids) return respond(c, err({ code: 'workout_not_found' }));
    return respond(c, await serviceFor(c, session.userId).workoutEditor(ids.id, ids.workoutId));
  });

  async function editWorkout(c: Context<AppEnv>, mode: 'previewWorkout' | 'saveWorkout') {
    const session = c.get('session');
    if (!session) return noSession(c);
    const ids = workoutIds(c);
    if (!ids) return respond(c, err({ code: 'workout_not_found' }));
    const attempt = parseProfileAttempt(c);
    const body = WorkoutEditSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    const revision = PlanIfMatchSchema.safeParse(c.req.header('If-Match'));
    if (!attempt.success || !body.success || !revision.success) return invalid(c);
    const edited = await serviceFor(c, session.userId)[mode](
      ids.id,
      ids.workoutId,
      revision.data,
      body.data,
      attempt.data,
    );
    if (mode === 'saveWorkout' && edited.ok && edited.value.status === 'active')
      onScheduleChanged(c, session.userId);
    return respond(c, edited);
  }
  routes.post('/:id/workouts/:workoutId/preview', limited, (c) => editWorkout(c, 'previewWorkout'));
  routes.patch('/:id/workouts/:workoutId', limited, (c) => editWorkout(c, 'saveWorkout'));

  const weekIds = (c: Context<AppEnv>) => {
    const id = PlanIdSchema.safeParse(c.req.param('id'));
    const weekStart = LocalDateSchema.safeParse(c.req.param('weekStart'));
    return id.success && weekStart.success ? { id: id.data, weekStart: weekStart.data } : null;
  };

  routes.get('/:id/weeks/:weekStart', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const ids = weekIds(c);
    if (!ids) return respond(c, err({ code: 'week_not_found' }));
    return respond(c, await serviceFor(c, session.userId).weekEditor(ids.id, ids.weekStart));
  });

  async function editWeek(c: Context<AppEnv>, mode: 'previewWeek' | 'saveWeek') {
    const session = c.get('session');
    if (!session) return noSession(c);
    const ids = weekIds(c);
    if (!ids) return respond(c, err({ code: 'week_not_found' }));
    const attempt = parseProfileAttempt(c);
    const body = WeekRescheduleSchema.safeParse(await c.req.json<unknown>().catch(() => null));
    const revision = PlanIfMatchSchema.safeParse(c.req.header('If-Match'));
    if (!attempt.success || !body.success || !revision.success) return invalid(c);
    const edited = await serviceFor(c, session.userId)[mode](
      ids.id,
      ids.weekStart,
      revision.data,
      body.data,
      attempt.data,
    );
    if (mode === 'saveWeek' && edited.ok && edited.value.status === 'active')
      onScheduleChanged(c, session.userId);
    return respond(c, edited);
  }
  routes.post('/:id/weeks/:weekStart/preview', limited, (c) => editWeek(c, 'previewWeek'));
  routes.patch('/:id/weeks/:weekStart', limited, (c) => editWeek(c, 'saveWeek'));

  return routes;
}
